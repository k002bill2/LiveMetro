/**
 * useGuidanceProgress — hybrid journey tracking for the live guidance screen.
 *
 * Subway GPS is unreliable underground, so progress is *estimated* from wall
 * clock time and *corrected* by the user: the hook keeps a manual anchor
 * (step index + the moment it was confirmed) and lets elapsed time flow the
 * rider forward through timed steps. Board AND transfer steps hold until the
 * user (or the screen's soft-confirm) taps "탑승했어요"/"환승 열차에 탔어요"
 * (the wait for that train is realtime data, never estimated).
 *
 * All math lives in pure functions (`guidanceSteps.ts`); this hook only owns
 * the 1Hz tick (focus-gated, cleaned up) and the anchor state.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAdaptiveNow, type SecondsWindow } from '@/hooks/useAdaptiveNow';
import {
  computeProgress,
  computeRemainingSeconds,
} from '@/services/guidance/guidanceSteps';
import type { GuidanceStep } from '@/models/guidance';

interface UseGuidanceProgressOptions {
  /** Epoch ms when guidance started (anchor for the first step). */
  readonly startedAt: number;
  /** Gate for the 1Hz tick — pass `useIsFocused()` from the screen. */
  readonly enabled: boolean;
  /**
   * Restored anchor from a persisted session (re-mount / app restart). When
   * provided, tracking resumes from this step + time instead of the first hold.
   */
  readonly initialAnchor?: Anchor;
  /**
   * Notified on every anchor change (incl. the initial mount value — an
   * idempotent write). Screen persists it to survive re-mount / app restart.
   */
  readonly onAnchorChange?: (anchor: Anchor) => void;
}

export interface UseGuidanceProgressResult {
  readonly currentIndex: number;
  /** True while parked on a board or transfer step (auto-progress cannot pass it). */
  readonly isHolding: boolean;
  readonly elapsedInStepSec: number;
  /** Estimated seconds to destination (platform wait excluded while holding). */
  readonly remainingSeconds: number;
  /** Estimated arrival time, epoch ms. */
  readonly etaMs: number;
  /** Shared 1Hz clock for countdown rendering. */
  readonly nowMs: number;
  readonly isAtEnd: boolean;
  /** Manual correction: confirm the current step is done (rebases the anchor). */
  readonly goNext: () => void;
  /** goNext와 동일하되 anchor 시각을 지정(과거 허용, 미래는 now로 clamp). */
  readonly goNextAt: (atMs: number) => void;
  /**
   * 호출자가 캡처한 스텝 인덱스에 anchor 시각을 교체 (ride 중 열차/역 보정용).
   * 라이브 인덱스를 재계산하지 않는다 (TOCTOU 방지) — 인덱스는 [0, last]로 clamp.
   */
  readonly rebaseAt: (atMs: number, stepIndex: number) => void;
  /** Manual correction: step back (rebases the anchor). */
  readonly goPrev: () => void;
}

interface Anchor {
  readonly index: number;
  readonly atMs: number;
}

export const useGuidanceProgress = (
  steps: readonly GuidanceStep[],
  options: UseGuidanceProgressOptions
): UseGuidanceProgressResult => {
  const { startedAt, enabled, initialAnchor, onAnchorChange } = options;
  const [anchor, setAnchor] = useState<Anchor>(
    () => initialAnchor ?? { index: 0, atMs: startedAt }
  );
  // Anchor-derived absolute timeline (now-independent): ride hop arrivals
  // (countdown targets), ride ends (step-boundary transitions) and the transfer
  // walk (per-second window). Stops at the first hold — time can't pass it.
  const timeline = useMemo(() => {
    const targets: number[] = [];
    const boundaries: number[] = [];
    const windows: SecondsWindow[] = [];
    let t = anchor.atMs;
    // 시간 진행만으로 마지막(도착) 스텝에 닿는 시각 — 없으면 null(앞에 hold가 있음).
    let arrivalMs: number | null = null;
    for (let i = Math.max(0, anchor.index); i < steps.length; i++) {
      const s = steps[i]!;
      if (s.kind === 'alight' && i === steps.length - 1 && i > anchor.index) arrivalMs = t;
      if (s.kind === 'board' || s.kind === 'alight') break;
      if (s.kind === 'transfer') {
        windows.push({ fromMs: t, toMs: t + s.durationMinutes * 60_000 });
        break;
      }
      let h = t;
      for (const hop of s.hops) {
        h += hop.minutes * 60_000;
        targets.push(h);
      }
      t += s.durationMinutes * 60_000;
      boundaries.push(t);
    }
    return { targets, boundaries, windows, arrivalMs };
  }, [steps, anchor]);

  // Last step boundary has no further transition → no clock needed after arrival.
  const atEndByAnchor = steps.length > 0 && anchor.index >= steps.length - 1;
  // syncMs는 경계 one-shot이 갱신하는 판정 시계 — 시간 진행으로 도착 스텝에 닿았는지도
  // 이것으로 본다(표시 시계를 정지 조건에 쓰면 자기 자신을 끄는 순환이 된다).
  const [syncMs, setSyncMs] = useState<number>(() => Date.now());
  const atEndByTime = timeline.arrivalMs !== null && syncMs >= timeline.arrivalMs;
  // Display clock — adaptive (1Hz only when imminent), paused while not active.
  const displayNowMs = useAdaptiveNow({
    enabled: enabled && !atEndByAnchor && !atEndByTime,
    countdownTargetsMs: timeline.targets,
    secondsWindows: timeline.windows,
  });

  // Step-boundary transitions (ride → transfer/alight) fire on a one-shot timer
  // at the anchor-derived boundary, independent of AppState: they must happen
  // behind the lock screen too (guidanceBackgroundLocationTask.ts design).
  useEffect(() => {
    setSyncMs(Date.now());
  }, [anchor]);
  // 재포커스(enabled false→true) 때 판정 시계를 한 번 맞춘다 — 꺼진 동안엔 경계 one-shot이
  // 무장되지 않아, 그 사이 도착 시각이 지나면 atEndByTime이 영영 false로 남아 표시
  // 시계가 도착 화면에서도 계속 깨어난다(QA2 P3-R2). 경계 effect는 syncMs를 deps로
  // 가지므로 거기서 setSyncMs를 부르면 재실행 루프가 되어 별도 effect로 둔다.
  useEffect(() => {
    if (enabled) setSyncMs(Date.now());
  }, [enabled]);
  const boundariesKey = timeline.boundaries.join(',');
  useEffect(() => {
    if (!enabled) return undefined;
    const now = Date.now();
    const next = timeline.boundaries.find((b) => b > now);
    if (next === undefined) return undefined;
    const id = setTimeout(() => setSyncMs(Date.now()), next - now);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by boundariesKey
  }, [enabled, boundariesKey, syncMs]);

  // anchor.atMs 포함 — anchor 변경 직후 syncMs 갱신 전 한 커밋에서 경과가 음수로 잘려
  // 하차 시각 등이 이르게 계산되는 것을 막는다(FIX1 P3-2).
  const nowMs = Math.max(displayNowMs, syncMs, anchor.atMs);

  // Notify on every anchor change (mount + each rebase). Held in a ref + read in
  // an effect so a per-render callback identity never re-fires it, and the
  // setState updaters stay side-effect free (no callback inside setAnchor).
  const onAnchorChangeRef = useRef(onAnchorChange);
  onAnchorChangeRef.current = onAnchorChange;
  useEffect(() => {
    onAnchorChangeRef.current?.(anchor);
  }, [anchor]);

  const progress = useMemo(
    () => computeProgress(steps, anchor.index, (nowMs - anchor.atMs) / 1000),
    [steps, anchor, nowMs]
  );

  const remainingSeconds = useMemo(
    () => computeRemainingSeconds(steps, progress),
    [steps, progress]
  );

  // Functional setState recomputes the live index inside the updater, so the
  // callbacks never depend on tick-churned state (no per-second re-creation).
  const lastIndex = Math.max(0, steps.length - 1);

  const goNextAt = useCallback((atMs: number): void => {
    const clamped = Math.min(atMs, Date.now());
    setAnchor(prev => {
      const cur = computeProgress(steps, prev.index, (Date.now() - prev.atMs) / 1000);
      return { index: Math.min(cur.currentIndex + 1, lastIndex), atMs: clamped };
    });
  }, [steps, lastIndex]);

  const goNext = useCallback((): void => goNextAt(Date.now()), [goNextAt]);

  const rebaseAt = useCallback((atMs: number, stepIndex: number): void => {
    const clamped = Math.min(atMs, Date.now());
    setAnchor({ index: Math.min(Math.max(stepIndex, 0), lastIndex), atMs: clamped });
  }, [lastIndex]);

  const goPrev = useCallback(() => {
    setAnchor(prev => {
      const cur = computeProgress(steps, prev.index, (Date.now() - prev.atMs) / 1000);
      return { index: Math.max(cur.currentIndex - 1, 0), atMs: Date.now() };
    });
  }, [steps]);

  return {
    currentIndex: progress.currentIndex,
    isHolding: progress.isHolding,
    elapsedInStepSec: progress.elapsedInStepSec,
    remainingSeconds,
    // Minute-quantized (header shows HH:MM) so the memoized header doesn't churn.
    etaMs: Math.floor((nowMs + remainingSeconds * 1000) / 60_000) * 60_000,
    nowMs,
    isAtEnd: steps.length > 0 && progress.currentIndex === steps.length - 1,
    goNext,
    goNextAt,
    rebaseAt,
    goPrev,
  };
};
