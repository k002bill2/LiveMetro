/**
 * useAdaptiveNow — display clock that only wakes as often as the UI needs.
 *
 * Why: RN iOS keeps its CADisplayLink running every frame while ANY JS timer is
 * due within 1s (RCTTiming.mm kMinimumSleepInterval=1, "> 1s" sleep check), so a
 * 1Hz setInterval keeps the main thread awake at 60–120Hz. This hook ticks at 1Hz
 * only inside an imminent window (a countdown within 60s, or an explicit
 * seconds window) and otherwise schedules ONE setTimeout for the next display
 * change (minute boundary), always > 1000ms. While the app is not 'active' it
 * schedules nothing and recomputes from Date.now() on return.
 *
 * Display only — decision logic must read Date.now() directly.
 */
import { useEffect, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

/** Countdowns closer than this render per second. */
export const IMMINENT_WINDOW_MS = 60_000;
/** Coarse wake-up bounds — the lower bound keeps RCTTiming on its sleep path. */
export const MIN_COARSE_DELAY_MS = 1_001;
export const MAX_COARSE_DELAY_MS = 60_000;

export interface SecondsWindow {
  readonly fromMs: number;
  readonly toMs: number;
}

export interface AdaptiveNowOptions {
  readonly enabled: boolean;
  /** Absolute targets shown as "N분" until the last 60s, then per second. */
  readonly countdownTargetsMs?: readonly number[];
  /** Absolute targets only ever shown at minute resolution (wake, never 1Hz). */
  readonly minuteTargetsMs?: readonly number[];
  /** Absolute intervals that always need per-second display. */
  readonly secondsWindows?: readonly SecondsWindow[];
}

const EMPTY: readonly number[] = [];
const EMPTY_WINDOWS: readonly SecondsWindow[] = [];

// 'unknown'(초기/테스트 환경)은 active로 본다 — background·inactive만 정지.
const isActiveState = (s: AppStateStatus | null | undefined): boolean =>
  s !== 'background' && s !== 'inactive';

/** True while the app is in the foreground ('active'). */
export const useIsAppActive = (): boolean => {
  const [active, setActive] = useState<boolean>(() => isActiveState(AppState.currentState));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(isActiveState(s)));
    // jest RN mock의 addEventListener는 undefined를 반환할 수 있다 — 방어적 해제.
    return () => sub?.remove();
  }, []);
  return active;
};

export const needsSecondResolution = (
  nowMs: number,
  countdownTargetsMs: readonly number[],
  secondsWindows: readonly SecondsWindow[]
): boolean =>
  countdownTargetsMs.some((t) => t > nowMs && t - nowMs <= IMMINENT_WINDOW_MS) ||
  secondsWindows.some((w) => w.fromMs <= nowMs && nowMs < w.toMs);

/** Delay until the next minute-resolution display change, clamped to (1s, 60s]. */
export const computeCoarseDelayMs = (
  nowMs: number,
  targetsMs: readonly number[],
  windowStartsMs: readonly number[]
): number => {
  let best = 60_000 - (nowMs % 60_000); // wall-clock minute (HH:MM displays)
  for (const t of targetsMs) {
    if (t <= nowMs) continue;
    const mod = (t - nowMs) % 60_000;
    best = Math.min(best, (mod === 0 ? 60_000 : mod) + 1);
  }
  for (const f of windowStartsMs) {
    if (f > nowMs) best = Math.min(best, f - nowMs);
  }
  return Math.min(MAX_COARSE_DELAY_MS, Math.max(MIN_COARSE_DELAY_MS, best));
};

export const useAdaptiveNow = (options: AdaptiveNowOptions): number => {
  const countdown = options.countdownTargetsMs ?? EMPTY;
  const minute = options.minuteTargetsMs ?? EMPTY;
  const windows = options.secondsWindows ?? EMPTY_WINDOWS;
  const isActive = useIsAppActive();
  const live = options.enabled && isActive;
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Primitive keys so callers may pass fresh arrays each render.
  const countdownKey = countdown.join(',');
  const minuteKey = minute.join(',');
  const windowsKey = windows.map((w) => `${w.fromMs}-${w.toMs}`).join(',');
  const seconds = live && needsSecondResolution(nowMs, countdown, windows);

  // Rising edge (mount / foreground return / re-enable) or a target change (a poll
  // moved the ETA): recompute immediately so "N분"/1Hz switching uses the real now.
  useEffect(() => {
    if (live) setNowMs(Date.now());
  }, [live, countdownKey, minuteKey, windowsKey]);

  // Imminent: 1Hz.
  useEffect(() => {
    if (!seconds) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [seconds]);

  // Otherwise: one timeout for the next display change, re-armed after it fires.
  useEffect(() => {
    if (!live || seconds) return undefined;
    const toNums = (k: string): number[] => (k === '' ? [] : k.split(',').map(Number));
    const starts = windowsKey === '' ? [] : windowsKey.split(',').map((w) => Number(w.split('-')[0]));
    const now = Date.now();
    const delay = computeCoarseDelayMs(now, [...toNums(countdownKey), ...toNums(minuteKey)], starts);
    const id = setTimeout(() => setNowMs(Date.now()), delay);
    return () => clearTimeout(id);
  }, [live, seconds, countdownKey, minuteKey, windowsKey, nowMs]);

  return nowMs;
};
