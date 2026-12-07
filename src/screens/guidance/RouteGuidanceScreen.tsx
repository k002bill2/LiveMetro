/**
 * RouteGuidanceScreen — 실시간 길안내 (live turn-by-turn navigation).
 *
 * "이 경로로 길안내 시작" CTA가 연결되는 화면. claude.ai/design 핸드오프
 * (live-nav.jsx)의 구조를 따른다: ① 목적지 ETA(가장 큰 정보) + 전체 진행
 * 바, ② NOW 카드(현재 구간), ③ 전체 경로 타임라인, ④ 하단 안내 종료.
 *
 * 추적 모델: 지하 GPS 불가 → 시간 기반 자동 진행(useGuidanceProgress) +
 * 수동 보정 버튼. 탑승/환승 대기 단계에서만 해당 역의 실시간 도착
 * (useRealtimeTrains, 30초 폴링)을 구독해 다음 열차 ETA를 보여준다.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { FlatList, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { WANTED_TOKENS, typeStyle, type WantedSemanticTheme } from '@/styles/modernTheme';
import { useRealtimeTrains } from '@/hooks/useRealtimeTrains';
import { useGuidanceProgress } from '@/hooks/useGuidanceProgress';
import { useAdaptiveNow, useIsAppActive } from '@/hooks/useAdaptiveNow';
import { useGuidanceSession } from '@/hooks/useGuidanceSession';
import { useGuidanceKeepAlive, useWaitKeepAliveCap } from '@/hooks/useGuidanceKeepAlive';
import {
  routeToGuidanceSteps,
  computeRideProgress,
  cumulativeRideSecondsTo,
} from '@/services/guidance/guidanceSteps';
import {
  recordDetectionEpisode,
  type DetectionResolution,
} from '@/services/guidance/guidanceDetectionMetrics';
import {
  detectDeparture,
  nearestAwaitedEtaSec,
  ARRIVING_ETA_THRESHOLD_SEC,
} from '@/services/guidance/departureDetection';
import {
  appendDepartedTrains,
  collectDepartures,
  collectEstimates,
  getDepartedTrainLog,
  clearDepartedTrainLog,
  DEPARTED_LOG_RETENTION_MS,
  type DepartedTrainEntry,
} from '@/services/guidance/departedTrainLog';
import {
  scheduleBoardingAlert,
  cancelBoardingAlert,
} from '@/services/notification/boardingAlertService';
import {
  scheduleAlightAlert,
  cancelAlightAlert,
} from '@/services/notification/alightAlertService';
import {
  clearGuidanceSession,
  getGuidanceSession,
  setGuidanceSession,
  updateGuidanceProgressAnchor,
  updateGuidanceLocalCompletion,
  isActiveGuidanceSession,
} from '@/services/guidance/guidanceSessionStore';
import {
  buildBoardingKey,
  destinationOptions,
  partitionWaitingTrains,
} from '@/services/guidance/destinationPreference';
import { updateBoardingPreferences } from '@/services/commute/commuteService';
import { useAuth } from '@/services/auth/AuthContext';
import { DestinationFilterSheet, GuidanceControls, GuidanceHeader, GuidanceNowCard, GuidanceStepRow, TrainSelectSheet, type GuidanceStepStatus, type WaitPreviewItem } from '@/components/guidance';
import { StationRebaseSheet } from '@/components/guidance/StationRebaseSheet';
import type { AppStackParamList } from '@/navigation/types';
import type { GuidanceStep, RideStep } from '@/models/guidance';
import type { Train } from '@/models/train';
import type { RideLeg } from '@/services/route/trainReach';
import { isOnCanonicalLine, resolveCanonicalLineId } from '@/utils/canonicalLine';

type NavigationProp = NativeStackNavigationProp<AppStackParamList>;

/**
 * Snapshot of the step the train-select sheet was opened on. Captured at open
 * time so a 1Hz tick advancing the step behind the modal can't misroute the
 * pick (waiting=confirm/retroactive board, ride=rebase/in-place anchor swap).
 */
interface TrainSelectContext {
  readonly mode: 'confirm' | 'rebase';
  readonly stepIndex: number;
  readonly stationName: string;
  readonly lineId: string;
  /** Travel-direction endpoint name for the captured step, or null. */
  readonly direction: string | null;
}

/**
 * Snapshot of the ride step the station-rebase sheet was opened on. Only the
 * tick-stable step (from the `steps` memo) + its index are frozen here — the
 * current-position marker is computed live and passed as a prop, never stored,
 * so it can move per tick without churning this context (predictions stay
 * tick-invariant per the guidance pattern).
 */
interface StationRebaseContext {
  readonly stepIndex: number;
  readonly step: RideStep;
}

/** Grace window before a detected departure auto-confirms boarding (dismissable). */
const SOFT_CONFIRM_AUTO_MS = 4000;

/** expo-keep-awake tag scoping this screen's wake lock (activate/deactivate pair). */
const KEEP_AWAKE_TAG = 'route-guidance';
/** 승차 중 하차·환승 경계 이 시간 전부터만 화면을 켜 둔다(그 밖엔 OS 자동 잠금 허용). */
const KEEP_AWAKE_LEAD_MS = 3 * 60_000;
/** 닫힌 시트에 넘기는 안정 참조(매 렌더 새 [] → memo 시트 재렌더 방지). */
const EMPTY_DEPARTED_ENTRIES: readonly DepartedTrainEntry[] = [];
const EMPTY_DESTINATION_OPTIONS: ReturnType<typeof destinationOptions> = [];
const EMPTY_SELECTED_DESTINATIONS: readonly string[] = [];

/**
 * attach(저장 선호 원격 읽기) 미확정 창의 상한 — 세션 시작 후 이 시간을 넘기면
 * 확정된 것으로 간주하고 탑승 알림 게이트를 연다.
 *
 * attachDestinationPreferences는 모든 종료 경로에서 settle하지만, 그래도 미확정이
 * 영구화되는 경로가 둘 남는다: ① 네트워크 정체로 `loadCommuteRoutes`가 오래 매달릴
 * 때(Firestore는 자체 오프라인 전환에 10초를 쓴다), ② 미확정 상태로 영속된 세션이
 * 앱 재시작 후 복원될 때 — attach는 세션 시작 시점(useStartCommuteGuidance)에만
 * 발사되므로 복원 경로에는 재발사가 없다. 상한이 없으면 그 세션의 탑승 알림이
 * 영구히 죽는데, 이는 원래 막으려던 결함(제외 열차 알림 1회 — 사용자가 무시하면
 * 그만)보다 나쁜 실패다. SDK 오프라인 전환(10초) 위로 여유를 둔 값.
 */
const PREFERENCE_SETTLE_TIMEOUT_MS = 15_000;

/**
 * 대기 칩 문구. 종점행을 알면 "OO행"으로 지칭한다 — 분기 노선에서 어느 열차의
 * 카운트다운인지가 문구만으로 드러나야 한다. 종착역명이 비었거나 알 수 없으면
 * 기존의 "다음 열차"로 강등한다 ("undefined행" 렌더 방지).
 */
const formatWaitText = (totalSec: number, destination: string | null): string => {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const head = destination != null && destination !== '' ? `${destination}행` : '다음 열차';
  // 60초 초과는 분 단위만 — 표시 시계가 분 경계에서만 깨어나므로 초 자리는 낡는다.
  if (totalSec > 60) return `${head} ${m}분 후 도착`;
  return m > 0
    ? `${head} ${m}분 ${String(s).padStart(2, '0')}초 후 도착`
    : `${head} ${s}초 후 도착`;
};

/** Contextual confirm label for the manual-correction button. */
/**
 * cutoffMs 이후(포함)에 도착하는 가장 이른 열차. 이미 떠난 열차(arrivalTime < cutoffMs)와
 * 도착 시각 미상은 제외한다. 표시 메모와 알림 예약 판정이 같은 규칙을 공유한다.
 */
export const pickEarliestUpcomingTrain = (trains: readonly Train[], cutoffMs: number): Train | null => {
  let best: { train: Train; ms: number } | null = null;
  for (const t of trains) {
    if (t.arrivalTime === null) continue;
    const ms = t.arrivalTime.getTime();
    if (ms - cutoffMs < 0) continue;
    if (best === null || ms < best.ms) best = { train: t, ms };
  }
  return best?.train ?? null;
};

const nextLabelFor = (step: GuidanceStep | undefined, nextStep: GuidanceStep | undefined): string | null => {
  if (!step || step.kind === 'alight') return null;
  switch (step.kind) {
    case 'board':
      return '탑승했어요';
    case 'transfer':
      return '환승 열차에 탔어요';
    case 'ride':
      return nextStep?.kind === 'transfer' ? '환승역에 도착했어요' : '하차했어요';
  }
};

export const RouteGuidanceScreen: React.FC = () => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);
  const navigation = useNavigation<NavigationProp>();
  const isFocused = useIsFocused();
  const { user } = useAuth();

  // Reactive session for the wake-lock gate — the frozen mount snapshot (below)
  // can't observe a completion (commuteLogCompletedAt) transition. (The keep-awake
  // effect lives after useGuidanceProgress so it can also read local completion.)
  const liveSession = useGuidanceSession();
  // SSOT 활성 정의(W1) — 로컬 완주(localCompletedAt)도 비활성 취급(wake lock 해제).
  const isGuidanceActive = isActiveGuidanceSession(liveSession);
  // 복구 게이트는 REMOTE 완료만 본다 — 로컬 완주 마커를 되돌리는 게 복구의 목적이므로
  // isGuidanceActive(로컬 포함)로 게이트하면 복구가 영영 막힌다.
  const isRemotelyActive = liveSession !== null && !liveSession.commuteLogCompletedAt;

  // Session is set by the CTA right before navigating; read once per mount.
  const session = useMemo(() => getGuidanceSession(), []);
  const steps = useMemo(
    () => (session ? routeToGuidanceSteps(session.route) : []),
    [session]
  );

  // Defensive: deep links / state restoration can land here without a session.
  useEffect(() => {
    if (!session || steps.length === 0) {
      navigation.goBack();
    }
  }, [session, steps.length, navigation]);

  // Restore the persisted progress anchor (re-mount / app restart) so a confirmed
  // boarding isn't rewound to the first hold. Validate defensively — a malformed
  // or out-of-range anchor (legacy/corrupt persisted session) falls back to the
  // default first-step start. Computed once at mount (deps stable), so the 1Hz
  // tick can't re-validate atMs against a moving clock.
  const initialAnchor = useMemo((): { index: number; atMs: number } | undefined => {
    const anchor = session?.progressAnchor;
    if (!anchor) return undefined;
    // stepIndex must be a whole index — a fractional value (e.g. 0.5) would pass
    // a finite+range check yet crash `steps[0.5]` downstream.
    if (!Number.isInteger(anchor.stepIndex) || !Number.isFinite(anchor.atMs)) return undefined;
    if (anchor.stepIndex < 0 || anchor.stepIndex >= steps.length) return undefined;
    if (anchor.atMs > Date.now()) return undefined;
    return { index: anchor.stepIndex, atMs: anchor.atMs };
  }, [session, steps.length]);

  // Persist every anchor change (mount + each manual/soft correction) so the
  // progress survives a screen close or app kill mid-journey. Scoped to this
  // screen's originating session (mount-fixed startedAt) — a screen that outlives
  // a session swap must not write its old anchor onto the new session (Q1).
  const handleAnchorChange = useCallback(
    (anchor: { index: number; atMs: number }): void => {
      if (!session) return;
      updateGuidanceProgressAnchor(
        { stepIndex: anchor.index, atMs: anchor.atMs },
        session.startedAt
      );
    },
    [session]
  );

  const {
    currentIndex,
    isHolding,
    elapsedInStepSec,
    remainingSeconds,
    etaMs,
    nowMs,
    isAtEnd,
    goNextAt,
    rebaseAt,
    goPrev,
  } = useGuidanceProgress(steps, {
    startedAt: session?.startedAt ?? 0,
    enabled: isFocused && steps.length > 0,
    initialAnchor,
    onAnchorChange: handleAnchorChange,
  });

  // LOCAL completion (isAtEnd) marker. The location session itself is stopped by
  // useGuidanceKeepAlive (isAtEnd → not eligible, S1/T2 still hold: a session
  // restored at isAtEnd stops on first render). The recovery branch (true→false)
  // only clears the marker; the keep-alive hook re-evaluates and restarts the
  // session if the rider is back on a waiting step.
  const prevIsAtEndRef = useRef(false);
  useEffect(() => {
    const prev = prevIsAtEndRef.current;
    prevIsAtEndRef.current = isAtEnd;
    if (isAtEnd && !prev) {
      // 로컬 완주를 세션에 영속(W1) — 오프라인/비로그인 도착이 재시작으로 뒤집혀
      // 추적이 되살아나지 않게 한다. SSOT active 정의가 이 마커를 자동 반영한다.
      if (session) updateGuidanceLocalCompletion(Date.now(), session.startedAt);
    } else if (!isAtEnd && prev && isRemotelyActive) {
      // 복구(재시도): true→false는 현 UI 기본 컨트롤(종점에서 GuidanceControls가
      // prev/next 쌍을 숨김)로는 미도달 — 역 재베이스로 anchor가 뒤로 돌아가는 경로
      // 대비 defensive. 로컬 완주 마커를 지우고 재시작한다. REMOTE 완료(commuteLog
      // CompletedAt)가 아닐 때만 — 원격 완료면 sync가 이미 inactive 전이를 소진해 다시
      // stop하지 않으므로 여기서 start·marker-clear하면 안 된다(T3). 로컬 완주 마커는
      // 복구가 지우는 대상이므로 isGuidanceActive(로컬 포함)로 게이트하면 안 된다.
      if (session) updateGuidanceLocalCompletion(null, session.startedAt);
    }
  }, [isAtEnd, isRemotelyActive, session]);

  const currentStep = steps[currentIndex];
  const isWaitingStep =
    currentStep !== undefined &&
    (currentStep.kind === 'board' || currentStep.kind === 'transfer');

  // Live next-train ETA — only while waiting on a platform (board/transfer).
  // 30s minimum polling per Seoul API policy; disabled otherwise to keep the
  // rate-limit budget for foreground arrival screens.
  const waitingStationName = isWaitingStep ? currentStep.stationName : '';
  const waitingLineId =
    currentStep?.kind === 'transfer'
      ? currentStep.toLineId
      : currentStep?.kind === 'board'
        ? currentStep.lineId
        : '';
  // 대기 keep-alive 상한(20분, background 한정) — 앱 상태는 폴링·keep-alive가 공유한다.
  const isAppActive = useIsAppActive();
  const waitCapReached = useWaitKeepAliveCap({
    waitKey: isWaitingStep && session ? `${session.startedAt}:${currentIndex}` : null,
    isAppActive,
  });
  const { trains } = useRealtimeTrains(waitingStationName, {
    enabled: isFocused && isWaitingStep,
    refetchInterval: 30000,
    // Departure detection keeps running behind the lock screen during a
    // guidance session (background location keeps the app alive), so this
    // subscription is exempt from the background polling pause — only while the
    // session is ACTIVE (SSOT incl. runtime TTL expiry), so an expired/completed
    // session drops the keep-alive exemption (battery), and only until the wait
    // keep-alive cap (WAIT_KEEPALIVE_CAP_MS in background) is reached.
    pollInBackground: isGuidanceActive && !waitCapReached,
  });

  // Travel-direction endpoint name for the waiting step (board/transfer have it).
  const waitingDirection: string | null =
    currentStep !== undefined && currentStep.kind !== 'alight' ? currentStep.direction : null;

  // 이 대기가 태울 승차 구간 — 감지·칩·알림이 "하차역까지 가는 열차"로 같은 판정을 쓴다.
  const waitingRide = useMemo((): RideLeg | undefined => {
    if (!isWaitingStep) return undefined;
    const ride = steps.slice(currentIndex + 1).find(s => s.kind === 'ride');
    return ride?.kind === 'ride'
      ? { lineId: ride.lineId, boardStationId: ride.fromStationId, alightStationId: ride.toStationId }
      : undefined;
  }, [isWaitingStep, steps, currentIndex]);

  // 환승 도보 카운트다운 중에는 사용자가 아직 승강장에 없다 — 그 사이 출발한 열차로
  // soft-confirm(자동 진행)을 띄우지 않는다. 스냅샷 비교(prev 갱신)는 계속한다.
  const isTransferWalking =
    currentStep?.kind === 'transfer' && elapsedInStepSec < currentStep.durationMinutes * 60;

  // 종점행 선호 — 세션 사본이 SSOT. liveSession(reactive)을 읽어 attach·시트 토글이
  // 즉시 반영된다 (mount-frozen `session`이 아니라).
  const boardingKey =
    currentStep?.kind === 'board' || currentStep?.kind === 'transfer'
      ? buildBoardingKey(currentStep.stationId, waitingLineId)
      : null;
  const selectedDestinations = useMemo((): readonly string[] => {
    if (boardingKey === null) return EMPTY_SELECTED_DESTINATIONS;
    return liveSession?.destinationPreferences?.[boardingKey] ?? EMPTY_SELECTED_DESTINATIONS;
  }, [liveSession, boardingKey]);

  // Canonical-line filter (transfer-station 다노선 혼입 방지) — step lineId와
  // Train.lineId를 같은 도메인으로 모아 비교하므로 확장 노선도 동일하게 걸러진다.
  // 미지의 노선만 빈 풀(fail-closed). 이후 진행 방향(방면)
  // 매칭 열차를 우선한다 — 반대 방향 열차 기준의 칩/알림 방지. 단축 운행
  // 종착역은 방면명과 정당하게 다를 수 있어(detectDeparture와 같은 원칙)
  // 매칭이 전무하면 노선 필터 결과로 폴백한다. display=보조 나열·시트 옵션(선호와
  // 무관한 진행 방향 전체), tracked=칩·알림·감지(선호 적용) 2-풀.
  const trainPools = useMemo(
    () =>
      isWaitingStep
        ? partitionWaitingTrains({
            trains: trains ?? [],
            lineId: waitingLineId,
            directionName: waitingDirection,
            preferredDestinations: selectedDestinations,
            ride: waitingRide,
          })
        : { display: [] as readonly Train[], tracked: [] as readonly Train[] },
    [isWaitingStep, trains, waitingLineId, waitingDirection, selectedDestinations, waitingRide]
  );
  const filteredTrains = trainPools.tracked;

  // 대기 표시 시계 — 진행 방향 도착 열차까지 ≤60초일 때만 1Hz, 그 밖에는 분 경계에서
  // 깨어난다(useAdaptiveNow). 진행 시계(nowMs)는 대기 중 열차 ETA를 모르므로 따로 둔다.
  const waitTargetsMs = useMemo(
    (): readonly number[] =>
      isWaitingStep
        ? trainPools.display.flatMap((t) => (t.arrivalTime !== null ? [t.arrivalTime.getTime()] : []))
        : [],
    [isWaitingStep, trainPools]
  );
  const waitClockMs = useAdaptiveNow({
    enabled: isFocused && isWaitingStep,
    countdownTargetsMs: waitTargetsMs,
  });
  const waitNowMs = Math.max(nowMs, waitClockMs);

  // Earliest train still ahead — feeds both the live chip and the local alert.
  // 컷오프는 Date.now()와의 max — 표시 시계(waitNowMs)는 분 경계 사이·background에서
  // 늦으므로 그것만 쓰면 이미 떠난 열차가 알림 대상이 되어 대기당 1회 dedup을 소진한다.
  // 이 메모는 표시(칩·문구)용이다 — 다시 계산될 때만 Date.now()를 읽으므로 잠금·
  // background에서는 낡는다. 알림 예약 판정은 아래 effect가 Date.now()로 직접 고른다.
  const earliestTrain = useMemo(
    (): Train | null => pickEarliestUpcomingTrain(filteredTrains, Math.max(waitNowMs, Date.now())),
    [filteredTrains, waitNowMs]
  );

  // 선호를 골랐는데 그 종점행이 지금 도착 목록에 없는 상태 — 로딩("불러오는 중")과
  // 구분해 정직하게 알린다. display가 비어 있으면 그냥 정보 없음이므로 제외한다.
  const noMatchingSelection =
    selectedDestinations.length > 0 &&
    trainPools.tracked.length === 0 &&
    trainPools.display.length > 0;
  const liveWaitText = useMemo((): string | null => {
    if (!isWaitingStep) return null;
    if (noMatchingSelection) return '선택한 종점행 열차가 없어요';
    if (earliestTrain?.arrivalTime == null) return null;
    const sec = Math.floor((earliestTrain.arrivalTime.getTime() - waitNowMs) / 1000);
    return sec >= 0 ? formatWaitText(sec, earliestTrain.finalDestination) : null;
  }, [isWaitingStep, noMatchingSelection, earliestTrain, waitNowMs]);

  // 보조 나열 — 진행 방향 다음 도착 2대(선호와 무관). GuidanceNowCard가 memo라
  // 인라인 배열은 메모이제이션을 무력화하므로 반드시 useMemo로 참조를 안정화한다.
  const waitPreview = useMemo((): readonly WaitPreviewItem[] => {
    if (!isWaitingStep) return [];
    const upcoming = trainPools.display
      .filter(t => t.arrivalTime !== null && t.arrivalTime.getTime() >= waitNowMs)
      .sort((a, b) => (a.arrivalTime as Date).getTime() - (b.arrivalTime as Date).getTime())
      .slice(0, 2);
    return upcoming.map(t => {
      const sec = Math.floor(((t.arrivalTime as Date).getTime() - waitNowMs) / 1000);
      return {
        destination: t.finalDestination,
        etaText: sec < 60 ? '곧 도착' : `${Math.floor(sec / 60)}분`,
        isMatch:
          selectedDestinations.length === 0 ||
          selectedDestinations.includes(t.finalDestination),
      };
    });
  }, [isWaitingStep, trainPools, waitNowMs, selectedDestinations]);
  const destinationFilterLabel =
    selectedDestinations.length > 0 ? `${selectedDestinations.join('·')}행만` : null;

  // ── Soft-confirm: auto-advance a board/transfer hold when the awaited train
  // departs (inferred from id disappearance), so the rider rarely needs to tap.
  const [softConfirm, setSoftConfirm] = useState<{ readonly trainId: string } | null>(null);
  const [trainSelectContext, setTrainSelectContext] = useState<TrainSelectContext | null>(null);
  const [stationRebaseContext, setStationRebaseContext] = useState<StationRebaseContext | null>(null);
  const [destinationSheetOpen, setDestinationSheetOpen] = useState(false);
  const prevTrainsRef = useRef<readonly Train[] | null>(null);
  // Identity of the last `trains` value the detection effect actually processed.
  // Guards against non-poll re-runs (step transitions) seeding prevTrainsRef with
  // a stale snapshot — useRealtimeTrains keeps the previous station's array until
  // the new subscription delivers, and enforcing this makes the effect a true
  // onDataReceived hook. NOT reset on step change (it marks the stale array).
  const lastSeenTrainsRef = useRef<readonly Train[] | null | undefined>(null);
  const firedForIndexRef = useRef<number | null>(null);
  const cooldownTrainIdRef = useRef<string | null>(null);
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Detection-metrics bookkeeping for the CURRENT board/transfer hold. Read via
  // refs so `confirmBoardedAt` (the single record site) stays tick-stable — a
  // direct `elapsedInStepSec` dep would churn the callback every second and
  // destabilize the detection effect (which lists `confirmBoarded`).
  // 현재 스텝 시작 시각(anchor 파생 — 표시 시계 갱신 주기와 무관하게 불변).
  const stepStartMsRef = useRef(nowMs - elapsedInStepSec * 1000);
  stepStartMsRef.current = nowMs - elapsedInStepSec * 1000;
  // 열차 선택 시트가 열려 있는 동안 새 출발 기록을 다시 읽게 하는 버전 카운터.
  const [departedLogVersion, setDepartedLogVersion] = useState(0);
  // known-limit (R6-3): 이 refs는 화면 마운트 수명 동안만 유지된다. 앱 재시작으로
  // 세션이 복원되면(progressAnchor 복원) 그 이전 hold의 softFired/dismissedCount는
  // 소실되어, 복원 후 재확정되는 hold는 softFired가 보수적으로 false로 기록된다
  // (감지 성공을 과소 집계하는 방향 — 과대 집계가 아님). v1 진단 목적상 허용이며
  // 이 refs의 영속화는 의도적으로 미구현.
  const episodeSoftFiredRef = useRef(false);
  const episodeDismissCountRef = useRef(0);
  const episodeNearestEtaRef = useRef<number | null>(null);
  const episodePollCountRef = useRef(0);
  const pendingResolutionRef = useRef<DetectionResolution | null>(null);

  const clearAutoTimer = useCallback((): void => {
    if (autoTimerRef.current !== null) {
      clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
  }, []);

  // Single advance funnel — manual button, "예", the auto timeout, and a
  // train-select pick all route here, so a tap during the auto window can never
  // double-advance. `atMs` is the boarding anchor (past for a retroactive pick).
  const confirmBoardedAt = useCallback((atMs: number): void => {
    clearAutoTimer();
    if (firedForIndexRef.current === currentIndex) return;
    firedForIndexRef.current = currentIndex;
    setSoftConfirm(null);
    void cancelBoardingAlert();
    // Polling stops after boarding, so the last snapshot's approaching trains
    // are kept as estimated departures for the ride-time "change train" case.
    // Only when confirming a WAITING step — otherwise waitingLineId/StationName
    // are '' and the (stale) trains would be logged with an empty station.
    if (isWaitingStep) {
      appendDepartedTrains(
        collectEstimates({
          trains: trains ?? [],
          lineId: waitingLineId,
          stationName: waitingStationName,
          nowMs: Date.now(),
        }),
        Date.now()
      );
      // Detection metric: one confirmed board/transfer hold. resolution defaults
      // to 'manual' when no funnel wrapper set a more specific one. Fire-and-forget
      // (never blocks the advance); the service swallows its own failures.
      void recordDetectionEpisode({
        recordedAtMs: Date.now(),
        sessionKey: session ? String(session.startedAt) : null,
        stepIndex: currentIndex,
        stepKind: currentStep?.kind === 'transfer' ? 'transfer' : 'board',
        stationName: waitingStationName,
        lineId: waitingLineId,
        // R6-1: waitedSec은 hold 시작→탑승 시각(atMs) 구간이어야 한다. 소급 열차
        // 선택은 atMs가 과거라 확정 시점까지의 초과분((now - atMs))을 빼야 실제
        // 대기시간이 된다. 즉시 수동 확정은 atMs≈now라 뺄 값이 0(기존과 동일).
        waitedSec: Math.max(
          0,
          Math.round((atMs - stepStartMsRef.current) / 1000)
        ),
        softFired: episodeSoftFiredRef.current,
        dismissedCount: episodeDismissCountRef.current,
        resolution: pendingResolutionRef.current ?? 'manual',
        nearestEtaSec: episodeNearestEtaRef.current,
        pollCount: episodePollCountRef.current,
      });
      episodeSoftFiredRef.current = false;
      episodeDismissCountRef.current = 0;
      episodeNearestEtaRef.current = null;
      episodePollCountRef.current = 0;
      pendingResolutionRef.current = null;
    }
    goNextAt(atMs);
  }, [clearAutoTimer, currentIndex, currentStep, goNextAt, isWaitingStep, session, trains, waitingLineId, waitingStationName]);

  const confirmBoarded = useCallback((): void => confirmBoardedAt(Date.now()), [confirmBoardedAt]);

  // Soft-confirm "예": accept the detected departure. Tags the resolution before
  // funneling through the single advance path.
  const confirmBoardedFromSoftConfirm = useCallback((): void => {
    pendingResolutionRef.current = 'soft-accept';
    confirmBoarded();
  }, [confirmBoarded]);

  const dismissSoftConfirm = useCallback((): void => {
    clearAutoTimer();
    // Only key the cooldown when an active prompt is being dismissed — opening
    // the sheet while inactive must not wipe an existing cooldown to null.
    if (softConfirm !== null) {
      cooldownTrainIdRef.current = softConfirm.trainId;
    }
    setSoftConfirm(null);
  }, [clearAutoTimer, softConfirm]);

  // "아직 안 탔어요" — the ONLY path that counts as a dismissal against this hold
  // (detection metric). The "다른 열차예요" / waiting-card links also route through
  // dismissSoftConfirm (to clear a pending prompt before opening the sheet), but
  // those must NOT inflate dismissedCount — else the same 'train-select' outcome
  // would record 0 or 1 depending on entry path. Keeps the metric's field doc
  // ("아직 안 탔어요 탭 수") honest.
  const dismissSoftConfirmNotYet = useCallback((): void => {
    if (softConfirm !== null) {
      episodeDismissCountRef.current += 1;
    }
    dismissSoftConfirm();
  }, [softConfirm, dismissSoftConfirm]);

  // Opening the sheet always dismisses any pending soft-confirm first, so its
  // 4s auto-advance can never fire behind the sheet. It also captures the step
  // context at open time (mode/index/station/line) so a tick advancing the step
  // behind the modal can't misroute the pick. dismissSoftConfirm is a no-op (bar
  // cooldown bookkeeping) when nothing is pending. Shared by the waiting-card
  // link and the soft-confirm "다른 열차예요" action; alight → no-op.
  const openTrainSelect = useCallback((): void => {
    dismissSoftConfirm();
    if (currentStep === undefined) return;
    if (currentStep.kind === 'board' || currentStep.kind === 'transfer') {
      setTrainSelectContext({
        mode: 'confirm',
        stepIndex: currentIndex,
        stationName: currentStep.stationName,
        lineId: waitingLineId,
        direction: currentStep.direction,
      });
    } else if (currentStep.kind === 'ride') {
      setTrainSelectContext({
        mode: 'rebase',
        stepIndex: currentIndex,
        stationName: currentStep.fromStationName,
        lineId: currentStep.lineId,
        direction: currentStep.direction,
      });
    }
  }, [dismissSoftConfirm, currentStep, currentIndex, waitingLineId]);

  const closeTrainSelect = useCallback((): void => setTrainSelectContext(null), []);

  // Route the pick by the captured context, not the live step. If the step
  // changed underfoot (currentIndex ≠ captured), just close — never act on a
  // stale target.
  const handleTrainSelected = useCallback((departedAtMs: number): void => {
    const ctx = trainSelectContext;
    setTrainSelectContext(null);
    if (ctx === null || currentIndex !== ctx.stepIndex) return;
    if (ctx.mode === 'confirm') {
      // Detection metric: this hold resolved via a train-select pick.
      pendingResolutionRef.current = 'train-select';
      confirmBoardedAt(departedAtMs);
    } else {
      rebaseAt(departedAtMs, ctx.stepIndex);
    }
  }, [trainSelectContext, currentIndex, confirmBoardedAt, rebaseAt]);

  // Estimated current position for the sheet marker — the last station the
  // train has reached (NOT the next stop), so picking it can't over-advance.
  // Live (recomputes per tick); NOT frozen in context.
  const rideCurrentStationId = useMemo((): string | null => {
    if (currentStep?.kind !== 'ride') return null;
    const { nextHopIndex } = computeRideProgress(currentStep, elapsedInStepSec);
    return nextHopIndex === 0
      ? currentStep.fromStationId
      : currentStep.hops[nextHopIndex - 1]?.toStationId ?? currentStep.fromStationId;
  }, [currentStep, elapsedInStepSec]);

  // Ride-only time correction: freeze the active ride step so a tick advancing
  // it behind the modal can't change the list, mirroring trainSelectContext.
  const openStationRebase = useCallback((): void => {
    if (currentStep?.kind !== 'ride') return;
    setStationRebaseContext({ stepIndex: currentIndex, step: currentStep });
  }, [currentStep, currentIndex]);

  const closeStationRebase = useCallback((): void => setStationRebaseContext(null), []);

  // Rebase the anchor to "my train is at station X": now − cumulative ride
  // seconds to that station. Route by the captured context, guarded on the
  // step not changing underfoot — never act on a stale ride.
  const handleStationRebaseSelected = useCallback((stationId: string): void => {
    const ctx = stationRebaseContext;
    setStationRebaseContext(null);
    if (ctx === null || currentIndex !== ctx.stepIndex) return;
    const sec = cumulativeRideSecondsTo(ctx.step, stationId);
    if (sec === null) return;
    rebaseAt(Date.now() - sec * 1000, ctx.stepIndex);
  }, [stationRebaseContext, currentIndex, rebaseAt]);

  // 시트를 열기 전에 pending soft-confirm을 해제한다 (openTrainSelect와 동일 패턴).
  // 감지 effect의 arm 가드(`!destinationSheetOpen`)는 **새 arm만** 막으므로, 이미 걸린
  // 4초 auto-advance 타이머는 모달 뒤에서 발화해 여정을 진행시키고 시트를 stale 스텝
  // 컨텍스트로 남긴다. dismissSoftConfirm은 pending이 없으면 (쿨다운 장부 외) no-op.
  const openDestinationSheet = useCallback((): void => {
    dismissSoftConfirm();
    setDestinationSheetOpen(true);
  }, [dismissSoftConfirm]);
  const closeDestinationSheet = useCallback((): void => setDestinationSheetOpen(false), []);

  // 세션 사본(full map)을 SSOT로 갱신하고, 출퇴근 세션이면 원본(CommuteRoute)에도
  // write-back한다. 원격 쓰기는 **방금 건드린 키만** 보낸다 — 세션 사본은 원격 선호가
  // attach되기 전이면 비어 있을 수 있어, 그 상태의 맵 전체 치환은 같은 leg의 다른 구간
  // 키를 원격에서 지워버린다. 키 단위 쓰기는 그 레이스를 구조적으로 무의미하게 만든다.
  const applyDestinationPreferences = useCallback(
    (
      next: Readonly<Record<string, readonly string[]>>,
      writtenKey: string,
      writtenList: readonly string[] | null
    ): void => {
      // 귀속 가드: mount-frozen session과 같은 여정일 때만 쓴다 (H2 원칙).
      const live = getGuidanceSession();
      if (session === null || live === null || live.startedAt !== session.startedAt) return;
      // 접촉 이력 동반 기록 — attach의 원격 병합이 이 키를 되살리지 못하게 한다.
      // 해제(키 삭제)는 로컬 맵에 흔적을 남기지 않아 "미접촉"과 구분되지 않는다.
      const touched = live.touchedBoardingKeys ?? [];
      setGuidanceSession({
        ...live,
        destinationPreferences: next,
        touchedBoardingKeys: touched.includes(writtenKey) ? touched : [...touched, writtenKey],
      });
      // 소유 귀속 게이트 — 세션을 시작한 계정에서만 원본에 write-back한다. 세션은
      // 영속돼 로그아웃/계정 전환을 넘겨 살아남으므로, 이 검사가 없으면 재개 후
      // 토글이 이전 탑승자의 선택을 새 계정의 commuteSettings에 기록한다.
      // 구세션(ownerUid 부재)은 불통과 = 세션 한정 적용으로 안전 강등.
      // 경로 지문 게이트(sourceRouteVerified) — attach가 "이 세션의 경로 = 저장된
      // leg 경로"를 확인했을 때만 원본에 쓴다. 세션 OD는 profile store에서도 올 수
      // 있어(이중 SSOT) 확인 없이 쓰면 무관한 경로에 선호가 영속된다. 미확인(로드
      // 실패·발산)은 fail-closed = 세션 한정.
      if (
        live.sourceCommuteType !== undefined &&
        user?.id !== undefined &&
        live.ownerUid === user.id &&
        live.sourceRouteVerified === true
      ) {
        // fire-and-forget — 원격 실패해도 세션 필터는 이미 적용됨 (재시도는 다음 토글).
        void updateBoardingPreferences(user.id, live.sourceCommuteType, writtenKey, writtenList);
      }
    },
    [session, user?.id]
  );

  const handleDestinationToggle = useCallback(
    (name: string): void => {
      if (boardingKey === null) return;
      const prev = getGuidanceSession()?.destinationPreferences ?? {};
      const cur = prev[boardingKey] ?? [];
      const nextList = cur.includes(name) ? cur.filter(d => d !== name) : [...cur, name];
      const next: Record<string, readonly string[]> = { ...prev };
      if (nextList.length === 0) {
        delete next[boardingKey];
      } else {
        next[boardingKey] = nextList;
      }
      applyDestinationPreferences(next, boardingKey, nextList.length > 0 ? nextList : null);
    },
    [boardingKey, applyDestinationPreferences]
  );

  const handleDestinationClear = useCallback((): void => {
    if (boardingKey === null) return;
    const prev = getGuidanceSession()?.destinationPreferences ?? {};
    if (!(boardingKey in prev)) return;
    const next: Record<string, readonly string[]> = { ...prev };
    delete next[boardingKey];
    applyDestinationPreferences(next, boardingKey, null);
  }, [boardingKey, applyDestinationPreferences]);

  // Reset per-step guards whenever the active step changes (incl. undo via
  // goPrev). Also auto-closes the sheet so a stale-step pick is impossible.
  useEffect(() => {
    clearAutoTimer();
    setSoftConfirm(null);
    setTrainSelectContext(null);
    setStationRebaseContext(null);
    firedForIndexRef.current = null;
    cooldownTrainIdRef.current = null;
    prevTrainsRef.current = null;
    // Reset detection-metrics bookkeeping for the new hold.
    episodeSoftFiredRef.current = false;
    episodeDismissCountRef.current = 0;
    episodeNearestEtaRef.current = null;
    episodePollCountRef.current = 0;
    pendingResolutionRef.current = null;
  }, [currentIndex, clearAutoTimer]);

  // Departure detection — compare successive fresh snapshots. `trains` only
  // changes on a poll whose content differs (or a loading/error transition;
  // identical re-deliveries are skipped by the hook's render guard), so this is
  // equivalent to an onDataReceived hook but stays mockable. 판정 시각은 Date.now()
  // — 표시 시계(nowMs)는 비임박 구간에서 분 경계에만 갱신되어 최대 60초 낡는다.
  useEffect(() => {
    if (!isWaitingStep) {
      prevTrainsRef.current = null;
      return;
    }
    // Only act on a genuine poll update. A step transition (or other dep change)
    // re-runs this effect with the same (possibly stale) `trains` reference —
    // processing it would seed prevTrainsRef with the previous station's array
    // and mis-detect all of it as departures on the next fresh snapshot.
    if (lastSeenTrainsRef.current === trains) return;
    lastSeenTrainsRef.current = trains;
    const next = trains ?? [];
    const detectedAtMs = Date.now();
    episodePollCountRef.current += 1;
    const awaited = {
      lineId: waitingLineId,
      directionName: waitingDirection,
      preferredDestinations: selectedDestinations,
      ride: waitingRide,
    };
    const nearest = nearestAwaitedEtaSec(next, awaited, detectedAtMs);
    if (nearest !== null && (episodeNearestEtaRef.current === null || nearest < episodeNearestEtaRef.current)) {
      episodeNearestEtaRef.current = nearest;
    }
    const result = detectDeparture({
      prev: prevTrainsRef.current,
      next,
      awaited,
      nowMs: detectedAtMs,
      thresholdSec: ARRIVING_ETA_THRESHOLD_SEC,
    });
    // Log every train that departed between snapshots (all candidates, no
    // direction filter — that happens at the sheet). Must read prev BEFORE
    // reassigning prevTrainsRef.
    const departures = collectDepartures({
      prev: prevTrainsRef.current,
      next,
      lineId: waitingLineId,
      stationName: waitingStationName,
      nowMs: detectedAtMs,
    });
    appendDepartedTrains(departures, detectedAtMs);
    if (departures.length > 0) setDepartedLogVersion((v) => v + 1);
    prevTrainsRef.current = next;
    // Keep logging departures even while a sheet is open (real-time list), but
    // never arm the soft-confirm auto-advance behind the modal — that would
    // advance the journey and force-close the sheet under the user (종점행 선택
    // 시트도 열차 선택 시트와 같은 원칙).
    if (
      result.departed &&
      result.trainId !== null &&
      result.trainId !== cooldownTrainIdRef.current &&
      firedForIndexRef.current !== currentIndex &&
      !isTransferWalking &&
      trainSelectContext === null &&
      !destinationSheetOpen
    ) {
      setSoftConfirm({ trainId: result.trainId });
      // Detection metric: the soft-confirm fired at least once this hold.
      episodeSoftFiredRef.current = true;
      clearAutoTimer();
      // Inline wrapper tags the resolution as 'auto' before the shared funnel —
      // keeps `confirmBoarded` as the referenced identity so the effect deps are
      // unchanged.
      autoTimerRef.current = setTimeout(() => {
        pendingResolutionRef.current = 'auto';
        confirmBoarded();
      }, SOFT_CONFIRM_AUTO_MS);
    }
  }, [
    trains,
    isWaitingStep,
    waitingLineId,
    waitingStationName,
    waitingDirection,
    currentIndex,
    confirmBoarded,
    clearAutoTimer,
    trainSelectContext,
    destinationSheetOpen,
    selectedDestinations,
    waitingRide,
    isTransferWalking,
  ]);

  // Local-notification bridge — schedule/reschedule for the earliest train while
  // waiting. 폴링으로 filteredTrains가 바뀌면 현재 시각으로 재판정한다(표시 tick과 독립).
  // boardingAlertService가 대기 컨텍스트(세션·역·variant) dedup으로 승강장 대기당
  // 최대 1회만 발사한다 — 대기 중 열차가 A→B로 승계돼도(각기 다른 id) 중복 발사를
  // 막는다(발사된 알림은 취소 불가 — pending만 cancel-then-schedule). The screen
  // is foreground when scheduling, so tapping the alert just returns here.
  const notificationSettings = user?.preferences?.notificationSettings ?? null;
  // attach(저장 선호의 원격 읽기) 미확정 창 — 이 동안에는 탑승 알림을 예약하지
  // 않는다. 확정 전에 발사된 알림은 사용자가 이미 제외해 둔 종점행 열차의 것이어도
  // 회수할 수 없다(발사된 알림은 취소 불가 — pending만 cancel 가능). 판정 기준은
  // destinationPreferenceSync의 settled 마커: undefined=미확정, {}=확정·선호 없음.
  // `ownerUid` 동반 조건이 필수다 — attach는 uid가 있을 때만 발사되는데(useStart-
  // CommuteGuidance) ownerUid도 같은 uid로 게이트되므로, 비로그인 출퇴근 진입이
  // 영영 미확정으로 남아 알림이 완전히 죽는 일을 막는다. 일반 검색 세션
  // (sourceCommuteType 부재)은 attach 자체가 없어 게이트 무영향. 칩·보조 나열·
  // 카운트다운은 게이트하지 않는다 — 표시는 되돌릴 수 있고, 가리면 정직성이 깨진다.
  // 마지막 절은 시간 상한(PREFERENCE_SETTLE_TIMEOUT_MS) — settle이 끝내 오지 않는
  // 세션(정체·복원)이 영구히 게이트에 갇히지 않게 한다. 표시 시계는 분 경계에만
  // 깨어나므로 상한은 전용 one-shot 타이머가 연다 — 만료되면 이 값이 false로
  // 뒤집히고 아래 effect가 재실행되어 예약된다.
  const settleCandidate =
    liveSession?.sourceCommuteType !== undefined &&
    liveSession?.ownerUid !== undefined &&
    liveSession?.destinationPreferences === undefined;
  const settleStartedAt = liveSession?.startedAt;
  const [settleExpiredFor, setSettleExpiredFor] = useState<number | null>(null);
  useEffect(() => {
    if (!settleCandidate || settleStartedAt === undefined) return undefined;
    const remainingMs = settleStartedAt + PREFERENCE_SETTLE_TIMEOUT_MS - Date.now();
    if (remainingMs <= 0) {
      setSettleExpiredFor(settleStartedAt);
      return undefined;
    }
    const id = setTimeout(() => setSettleExpiredFor(settleStartedAt), remainingMs);
    return () => clearTimeout(id);
  }, [settleCandidate, settleStartedAt]);
  const destinationPreferencesPending = settleCandidate && settleExpiredFor !== settleStartedAt;
  useEffect(() => {
    if (!session || !isWaitingStep) return;
    // 미확정이면 예약 자체를 보류한다. settle되면 liveSession 갱신 → 이 effect가
    // 재실행되어 자연스럽게 예약된다(별도 재시도 경로 불필요). 취소 분기도 함께
    // 건너뛴다 — 이 창에서는 이 세션 몫으로 예약된 알림이 아직 없다.
    if (destinationPreferencesPending) return;
    // 판정은 표시 메모와 분리해 지금 이 순간의 Date.now()로 고른다(useAdaptiveNow 계약
    // "decision logic must read Date.now() directly"). 표시 시계가 낡아도 이미 떠난 열차를
    // 예약해 즉시 발사하거나 대기당 1회 dedup을 소진하지 않는다(QA2 P1-R1).
    const target = pickEarliestUpcomingTrain(filteredTrains, Date.now());
    if (target?.arrivalTime == null) {
      // 선호가 있고 다가오는 대상이 없으면 제외된 열차의 미발사 pending을 취소한다.
      // 서비스는 과거 fireAt에도 취소 API를 호출하지만 발사 이력 dedup 슬롯은 유지한다.
      // 따라서 다음 폴링에서 같은 대기의 알림을 중복 발사하지 않는다(dedup 창 내).
      // 선호가 없으면 기존처럼 취소하지 않고 다음 유효 폴링을 기다린다.
      if (selectedDestinations.length > 0) void cancelBoardingAlert();
      return;
    }
    void scheduleBoardingAlert({
      context: 'guidance',
      // 화면 마운트 시 고정 read한 세션의 키 — 서비스가 스토어를 다시 읽지 않게
      // 호출자가 전달한다(in-flight 세션 교체 오스탬프 방지, H2).
      sessionKey: String(session.startedAt),
      stationName: waitingStationName,
      finalDestination: target.finalDestination,
      arrivalTime: target.arrivalTime,
      settings: notificationSettings,
      variant: currentStep?.kind === 'transfer' ? 'transfer' : 'board',
    });
  }, [session, isWaitingStep, filteredTrains, selectedDestinations, waitingStationName, currentStep?.kind, notificationSettings, destinationPreferencesPending]);

  // 하차 임박 알림 — ride 스텝의 도착 예정 시각으로 pending 알림을 예약한다.
  // `nowMs - elapsedInStepSec*1000`은 현재 스텝의 시작 시각(anchor 파생)이라
  // 1Hz 틱에 불변 → 이 값이 바뀌는 건 anchor 보정(goNextAt/rebaseAt)이나 스텝
  // 전환뿐이므로, effect 재실행 = 재예약 필요 시점과 정확히 일치한다.
  const rideAlightAtMs =
    currentStep?.kind === 'ride'
      ? Math.round(nowMs - elapsedInStepSec * 1000 + currentStep.durationMinutes * 60_000)
      : null;
  const nextStep = steps[currentIndex + 1];
  // 하차 알림 예약 promise — keep-alive 정지는 이것이 settle된 뒤에 한다.
  const alightScheduleRef = useRef<Promise<unknown> | null>(null);
  useEffect(() => {
    if (
      rideAlightAtMs === null ||
      nextStep === undefined ||
      (nextStep.kind !== 'transfer' && nextStep.kind !== 'alight')
    ) {
      // ride가 아닌 스텝(대기/도착)으로 이동 — 이전 ride의 pending은 더는 유효하지 않다.
      alightScheduleRef.current = null;
      void cancelAlightAlert();
      return;
    }
    if (!session) return;
    alightScheduleRef.current = scheduleAlightAlert({
      stationName: nextStep.stationName,
      nextKind: nextStep.kind,
      toLineName: nextStep.kind === 'transfer' ? nextStep.toLineName : undefined,
      arrivalAtMs: rideAlightAtMs,
      stepKey: `${session.startedAt}:${currentIndex}`,
      sessionKey: String(session.startedAt),
      settings: notificationSettings,
    });
  }, [rideAlightAtMs, nextStep, currentIndex, session, notificationSettings]);

  // Keep the screen awake ONLY where the rider needs to glance at it (배터리):
  // focused + app foreground + journey active (P1') + not arrived (R1, LOCAL
  // completion — commuteLogCompletedAt never lands offline) + (platform wait OR
  // within KEEP_AWAKE_LEAD_MS of the current ride's alight/transfer boundary).
  // Elsewhere (mid-ride) release so the OS can auto-lock. The ride window start is
  // anchor-derived (rideAlightAtMs), so live train updates can't extend it; entry
  // is re-evaluated by a one-shot timer at that instant (no 1Hz tick dependency).
  // expo-keep-awake's useKeepAwake requests on web with no Wake Lock check (→
  // unhandled rejection), so web is a no-op; native activates/deactivates. Branch
  // inside the effect (never a conditional hook call).
  const keepAwakeWindowStartMs =
    rideAlightAtMs !== null ? rideAlightAtMs - KEEP_AWAKE_LEAD_MS : null;
  const [keepAwakeClockMs, setKeepAwakeClockMs] = useState<number>(() => Date.now());
  useEffect(() => {
    if (keepAwakeWindowStartMs === null) return undefined;
    const delay = keepAwakeWindowStartMs - Date.now();
    if (delay <= 0) {
      // 보정·재포커스·앱 복귀로 이미 창 안이면 표시 tick을 기다리지 않는다.
      setKeepAwakeClockMs(Date.now());
      return undefined;
    }
    const id = setTimeout(() => setKeepAwakeClockMs(Date.now()), delay);
    return () => clearTimeout(id);
  }, [keepAwakeWindowStartMs, isFocused, isAppActive]);
  const isInRideKeepAwakeWindow =
    keepAwakeWindowStartMs !== null &&
    keepAwakeClockMs >= keepAwakeWindowStartMs;
  const shouldKeepAwake =
    isFocused &&
    isAppActive &&
    isGuidanceActive &&
    !isAtEnd &&
    (isWaitingStep || isInRideKeepAwakeWindow);

  // 위치 세션(잠금 중 JS 생존) — 승강장 대기 구간 한정. 하차 알림 예약 effect보다
  // 뒤에 선언해야 ride 진입 커밋에서 예약 promise가 먼저 ref에 담긴다.
  const getAlightScheduleBarrier = useCallback(() => alightScheduleRef.current, []);
  useGuidanceKeepAlive({
    shouldKeepAlive: isGuidanceActive && isFocused && isWaitingStep && !isAtEnd && !waitCapReached,
    isAppActive,
    getStopBarrier: getAlightScheduleBarrier,
  });
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    if (!shouldKeepAwake) return undefined;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    return () => {
      try {
        void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
      } catch {
        /* no-op — deactivating an already-released tag is harmless */
      }
    };
  }, [shouldKeepAwake]);

  // Clear only the local auto-advance timer on unmount (subscription-cleanup
  // rule). Boarding/alight alerts are intentionally NOT cancelled here: the
  // guidance session can outlive this screen (rider closes the screen mid-ride),
  // and the alight alert fires at an absolute time regardless of whether the
  // screen is mounted. Cancellation responsibility moves to the session-end sync
  // hook (useGuidanceAlertCleanupSync), which cancels when the session actually
  // ends — not merely when the screen is dismissed.
  useEffect(() => {
    return () => {
      clearAutoTimer();
    };
  }, [clearAutoTimer]);

  const softConfirmHandlers = useMemo(
    () =>
      softConfirm !== null
        ? { onYes: confirmBoardedFromSoftConfirm, onNotYet: dismissSoftConfirmNotYet, onOther: openTrainSelect }
        : null,
    [softConfirm, confirmBoardedFromSoftConfirm, dismissSoftConfirmNotYet, openTrainSelect]
  );

  // Candidates for the sheet: recent departures at the station/line captured
  // when the sheet was opened (not the live step), within this session and not
  // in the future.
  const trainSelectEntries = useMemo((): readonly DepartedTrainEntry[] => {
    if (!session || trainSelectContext === null) return EMPTY_DEPARTED_ENTRIES;
    const { stationName, lineId, direction } = trainSelectContext;
    // Canonical line filter — 대기 풀·출발 로그·출발 감지와 같은 술어(canonicalLine.ts).
    // 예전엔 숫자 노선만 걸러, 확장 노선 대기 중엔 같은 역의 타 노선 출발이 "내가 탄
    // 열차" 후보로 올라왔다. 미지의 노선만 후보 없음(fail-closed) — 위치 API 미지원
    // 노선은 그대로 후보에 남는다. "방금 출발했어요" 폴백은 시트에 항상 남는다.
    const canonicalLine = resolveCanonicalLineId(lineId);
    if (canonicalLine === null) return [];
    // Store prune only runs on non-empty appends, so a long ride without new
    // departures can leave stale entries — filter the retention window here too.
    // 판정 시각은 읽는 순간의 Date.now() — 표시 시계는 최대 60초 낡을 수 있다.
    const readAtMs = Date.now();
    const base = getDepartedTrainLog().filter(
      (e) =>
        e.stationName === stationName &&
        isOnCanonicalLine(canonicalLine, e.lineId) &&
        e.departedAtMs <= readAtMs &&
        e.departedAtMs >= session.startedAt &&
        e.departedAtMs >= readAtMs - DEPARTED_LOG_RETENTION_MS
    );
    // Direction ranking (no drop) — the log records both directions, so surface
    // travel-direction matches first, but keep everything so a same-direction
    // short-turn (종착역명이 방면명과 다름) the rider actually took stays selectable.
    // Stable within each group (base is already departedAtMs desc).
    if (direction === null) return base;
    const matched = base.filter((e) => e.finalDestination === direction);
    const rest = base.filter((e) => e.finalDestination !== direction);
    return [...matched, ...rest];
    // departedLogVersion: 시트가 열린 채 새 출발이 기록되면 다시 읽는다(본문 미참조 의도).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, trainSelectContext, departedLogVersion]);

  // Commute-log COMPLETION is owned solely by the app-level useGuidanceCommuteLogSync
  // hook (Z1): the screen only marks local completion (updateGuidanceLocalCompletion
  // in the isAtEnd transition effect above), and the hook's emit-driven branch writes
  // the arrival with localCompletedAt as the arrival time. Keeping a second writer
  // here raced that branch on the same localCompletedAt emit → duplicate Firestore
  // writes (AA2). The hook covers both first-completion and retry.

  // Whole-journey progress for the header bar. Total excludes platform wait
  // (same basis as remainingSeconds), so the fraction is internally honest.
  const totalSeconds = useMemo(
    () => steps.reduce((acc, s) => acc + s.durationMinutes * 60, 0),
    [steps]
  );
  const progress =
    totalSeconds <= 0 ? 0 : isAtEnd ? 1 : (totalSeconds - remainingSeconds) / totalSeconds;

  const handleExit = useCallback((): void => {
    clearAutoTimer();
    void cancelBoardingAlert();
    void cancelAlightAlert();
    clearDepartedTrainLog();
    clearGuidanceSession();
    navigation.goBack();
  }, [clearAutoTimer, navigation]);

  const renderStep = useCallback(
    ({ item, index }: { item: GuidanceStep; index: number }): React.ReactElement => {
      const status: GuidanceStepStatus =
        index < currentIndex ? 'done' : index === currentIndex ? 'active' : 'upcoming';
      return (
        <GuidanceStepRow
          step={item}
          status={status}
          isFirst={index === 0}
          isLast={index === steps.length - 1}
        />
      );
    },
    [currentIndex, steps.length]
  );

  const keyExtractor = useCallback((item: GuidanceStep): string => item.id, []);

  // FlatList 헤더를 memo — 시트 열림·폴링 등 헤더와 무관한 상위 리렌더에서 새 엘리먼트를
  // 만들지 않는다(Buzz A F-3). Hook 순서 때문에 early return 위에 두고 세션 부재는 null.
  const listHeader = useMemo((): React.ReactElement | null => {
    if (!session) return null;
    return (
      <View>
        <GuidanceHeader
          fromStationName={session.fromStationName}
          toStationName={session.toStationName}
          etaMs={etaMs}
          remainingSeconds={remainingSeconds}
          progress={progress}
          onClose={handleExit}
        />
        {currentStep !== undefined && (
          <View style={styles.nowCardWrap}>
            <GuidanceNowCard
              step={currentStep}
              elapsedInStepSec={currentStep.kind === 'board' ? 0 : elapsedInStepSec}
              liveWaitText={liveWaitText}
              softConfirm={softConfirmHandlers}
              onOpenTrainSelect={openTrainSelect}
              onOpenStationRebase={openStationRebase}
              waitPreview={waitPreview}
              destinationFilterLabel={destinationFilterLabel}
              onOpenDestinationFilter={isWaitingStep ? openDestinationSheet : undefined}
            />
          </View>
        )}
        <Text style={styles.sectionLabel}>전체 경로</Text>
      </View>
    );
  }, [
    session,
    etaMs,
    remainingSeconds,
    progress,
    handleExit,
    styles,
    currentStep,
    elapsedInStepSec,
    liveWaitText,
    softConfirmHandlers,
    openTrainSelect,
    openStationRebase,
    waitPreview,
    destinationFilterLabel,
    isWaitingStep,
    openDestinationSheet,
  ]);

  // 종점행 시트 옵션 — 시트가 열렸을 때만 계산(닫힌 동안은 안정 참조라 memo 시트가 쉰다).
  const destinationSheetOptions = useMemo(
    (): ReturnType<typeof destinationOptions> =>
      destinationSheetOpen
        ? destinationOptions(trainPools.display, selectedDestinations, waitNowMs)
        : EMPTY_DESTINATION_OPTIONS,
    [destinationSheetOpen, trainPools.display, selectedDestinations, waitNowMs]
  );

  if (!session || steps.length === 0) {
    return <SafeAreaView style={styles.container} testID="route-guidance-screen" />;
  }


  return (
    <SafeAreaView style={styles.container} edges={['top']} testID="route-guidance-screen">
      <FlatList
        data={steps}
        renderItem={renderStep}
        keyExtractor={keyExtractor}
        ListHeaderComponent={listHeader}
        contentContainerStyle={styles.listContent}
        testID="guidance-timeline"
      />
      <GuidanceControls
        nextLabel={nextLabelFor(currentStep, steps[currentIndex + 1])}
        prevDisabled={currentIndex === 0}
        onPrev={goPrev}
        onNext={confirmBoarded}
        onExit={handleExit}
        nextEmphasis={isHolding ? 'primary' : 'correction'}
      />
      {/* 열차 선택 시트에는 종점행 필터를 걸지 않는다 — 사용자가 필터 밖 열차를 탔다는
          사실 보고를 막으면 안 되므로 전체 후보를 유지한다. */}
      <TrainSelectSheet
        visible={trainSelectContext !== null}
        entries={trainSelectEntries}
        onSelect={handleTrainSelected}
        onClose={closeTrainSelect}
      />
      <DestinationFilterSheet
        visible={destinationSheetOpen}
        options={destinationSheetOptions}
        selected={selectedDestinations}
        onToggle={handleDestinationToggle}
        onClear={handleDestinationClear}
        onClose={closeDestinationSheet}
      />
      {stationRebaseContext !== null && (
        <StationRebaseSheet
          visible
          step={stationRebaseContext.step}
          currentStationId={rideCurrentStationId}
          onSelect={handleStationRebaseSelected}
          onClose={closeStationRebase}
        />
      )}
    </SafeAreaView>
  );
};

RouteGuidanceScreen.displayName = 'RouteGuidanceScreen';

const createStyles = (semantic: WantedSemanticTheme): ReturnType<typeof StyleSheet.create> =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: semantic.bgSubtlePage,
    },
    listContent: {
      paddingBottom: WANTED_TOKENS.spacing.s6,
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
    },
    nowCardWrap: {
      marginBottom: WANTED_TOKENS.spacing.s3,
    },
    sectionLabel: {
      ...typeStyle('headline1', '700'),
      color: semantic.labelStrong,
      paddingTop: WANTED_TOKENS.spacing.s5,
      paddingBottom: WANTED_TOKENS.spacing.s4,
    },
  });

export default RouteGuidanceScreen;
