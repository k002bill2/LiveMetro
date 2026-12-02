/**
 * Real-time train positions hook.
 *
 * Server mode (default, contract v1.4 + positions v1): subscribes to the
 * server-derived `realtimePositions/all` doc and keeps only this line's
 * subwayId rows — zero Seoul API calls. A missing/stale (>180s)/unconvertible
 * doc falls back to the direct path below; "last updated" is the doc fetchedAt.
 *
 * Direct path (Seoul `realtimePosition` API):
 * Polls the whole-line position feed at a 30s minimum interval (the service
 * layer's RateLimiter is the second line of defense), with AppState
 * foreground-resume refetch + burst guard, and a module-level last-success
 * cache so transient API failures degrade to stale data instead of an empty
 * screen (project error policy).
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { seoulSubwayApi } from '@/services/api/seoulSubwayApi';
import { toSeoulApiLineName } from '@/utils/formatUtils';
import { getArrivalSource } from '@/services/arrival/arrivalSource';
import { isFresh } from '@/services/arrival/serverArrivalSource';
import { isCollectionPausedKst } from '@/services/arrival/serverFallbackPolicy';
import {
  subscribeServerPositions,
  subwayIdsForLine,
  type ServerPositionsSnapshot,
} from '@/services/arrival/serverPositionSource';
import { isUserIdle, subscribeUserActivity } from '@/services/activity/userActivity';
import type { TrainPosition } from '@/models/trainPosition';

interface UseTrainPositionsState {
  positions: TrainPosition[];
  loading: boolean;
  error: string | null;
  lastUpdated: Date | null;
  /** True when `positions` came from the fallback cache, not a live fetch. */
  isStale: boolean;
}

interface UseTrainPositionsOptions {
  /** Gate polling on screen focus — pass `useIsFocused()` from the screen. */
  enabled?: boolean;
  /** Poll interval in ms; clamped to the 30s Seoul API minimum. */
  refetchInterval?: number;
}

const MIN_POLL_INTERVAL_MS = 30000;
const BURST_GUARD_MS = 5000;
/** Direct-fallback spacing by consecutive attempt count (#468): 30s → 2m → 5m cap. */
const DIRECT_BACKOFF_STEPS_MS: readonly number[] = [30000, 120000, 300000];
const JITTER_MIN = 0.8;
const JITTER_SPAN = 0.4;

/**
 * Wait before the next direct fallback call after `n` consecutive direct
 * attempts in the current streak (0 = the first one just happened). Jitter
 * ×[0.8, 1.2) de-synchronises devices that fell back together; the result is
 * never below the 30s Seoul API minimum. `rand` is injectable for tests.
 */
export const nextDirectDelayMs = (n: number, rand: number = Math.random()): number => {
  const step = Math.min(Math.max(Math.floor(n), 0), DIRECT_BACKOFF_STEPS_MS.length - 1);
  const base = DIRECT_BACKOFF_STEPS_MS[step] ?? MIN_POLL_INTERVAL_MS;
  return Math.max(MIN_POLL_INTERVAL_MS, Math.round(base * (JITTER_MIN + JITTER_SPAN * rand)));
};
const FETCH_ERROR_MESSAGE = '열차 위치를 불러오지 못했습니다';
const QUOTA_ERROR_MESSAGE = '오늘 실시간 조회 한도를 모두 사용했습니다 (자정에 초기화)';

/** Duck-typed SeoulApiError.dailyQuotaExhausted (every key hit ERROR-337). */
const isDailyQuotaExhausted = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { dailyQuotaExhausted?: unknown }).dailyQuotaExhausted === true;

/**
 * This line's positions from a fresh server snapshot. null = not usable
 * (stale, or a row the converter could not handle) → direct fallback. A fresh
 * doc without this line's key is a valid empty result (no trains in the ALL
 * feed), not a fallback trigger (positions contract v1).
 */
const positionsFromServer = (
  snapshot: ServerPositionsSnapshot | null,
  subwayIds: readonly string[],
  now: number
): TrainPosition[] | null => {
  if (!snapshot || !isFresh(snapshot.fetchedAt, now)) return null;
  try {
    return subwayIds.flatMap((id) =>
      (snapshot.lines[id] ?? []).map((row) =>
        seoulSubwayApi.convertToTrainPosition({ ...row, statnId: '', statnTid: '' })
      )
    );
  } catch (error) {
    console.warn('Server train positions conversion failed:', error);
    return null;
  }
};

const samePosition = (a: TrainPosition, b: TrainPosition): boolean =>
  a.trainNo === b.trainNo &&
  a.subwayId === b.subwayId &&
  a.stationId === b.stationId &&
  a.stationName === b.stationName &&
  a.direction === b.direction &&
  a.terminalName === b.terminalName &&
  a.status === b.status &&
  a.isExpress === b.isExpress &&
  a.isLastTrain === b.isLastTrain &&
  a.receivedAt === b.receivedAt;

/** Same positions content + lastUpdated/isStale/error/loading → nothing to re-render. */
const sameState = (a: UseTrainPositionsState, b: UseTrainPositionsState): boolean =>
  a.loading === b.loading &&
  a.error === b.error &&
  a.isStale === b.isStale &&
  (a.lastUpdated?.getTime() ?? null) === (b.lastUpdated?.getTime() ?? null) &&
  (a.positions === b.positions ||
    (a.positions.length === b.positions.length &&
      a.positions.every((p, i) => {
        const q = b.positions[i];
        return q !== undefined && samePosition(p, q);
      })));

const INITIAL_STATE: UseTrainPositionsState = Object.freeze({
  positions: [],
  loading: true,
  error: null,
  lastUpdated: null,
  isStale: false,
});

/** Last successful result per lineId — survives unmount for cache fallback. */
const lastSuccessCache = new Map<string, { positions: TrainPosition[]; at: Date }>();

export const useTrainPositions = (
  lineId: string,
  options: UseTrainPositionsOptions = {}
): UseTrainPositionsState & { refetch: () => void; unsupported: boolean } => {
  const { enabled = true, refetchInterval = MIN_POLL_INTERVAL_MS } = options;
  const pollInterval = Math.max(refetchInterval, MIN_POLL_INTERVAL_MS);

  // null = the Seoul realtimePosition API does not cover this line; calling
  // anyway returns INFO-200 (or worse, a digit-extracted wrong line name).
  const apiLineName = lineId ? toSeoulApiLineName(lineId) : null;

  const [state, setState] = useState<UseTrainPositionsState>(INITIAL_STATE);
  // Latest state handed to setState. Returning prev from a functional updater
  // still costs one render before React bails out, so unchanged content (the
  // same server snapshot re-applied every 30s tick) skips setState entirely.
  // Every state write goes through applyState, so this mirror stays exact.
  const latestStateRef = useRef<UseTrainPositionsState>(INITIAL_STATE);
  const applyState = useCallback(
    (update: (prev: UseTrainPositionsState) => UseTrainPositionsState): void => {
      const prev = latestStateRef.current;
      const next = update(prev);
      if (sameState(prev, next)) return;
      latestStateRef.current = next;
      setState(next);
    },
    []
  );

  const mountedRef = useRef(true);
  const lastFetchAtRef = useRef(0);
  /** Start of the last direct call (success or not) — 30s minimum spacing. */
  const lastDirectAttemptRef = useRef(0);
  /** Server-unusable direct attempts in a row (#468); a usable snapshot resets. */
  const directStreakRef = useRef(0);
  /** Required wait after lastDirectAttemptRef, from nextDirectDelayMs. */
  const directDelayRef = useRef(MIN_POLL_INTERVAL_MS);
  const serverSnapshotRef = useRef<ServerPositionsSnapshot | null>(null);

  /** Applies the latest server snapshot; false = not usable, use the direct path. */
  const applyServer = useCallback((): boolean => {
    if (getArrivalSource() !== 'server') return false;
    const positions = positionsFromServer(serverSnapshotRef.current, subwayIdsForLine(lineId), Date.now());
    const fetchedAt = serverSnapshotRef.current?.fetchedAt;
    if (positions === null || !fetchedAt) return false;
    directStreakRef.current = 0;
    directDelayRef.current = MIN_POLL_INTERVAL_MS;
    lastSuccessCache.set(lineId, { positions, at: fetchedAt });
    if (mountedRef.current) {
      applyState(() => ({ positions, loading: false, error: null, lastUpdated: fetchedAt, isStale: false }));
    }
    return true;
  }, [lineId, applyState]);

  const fetchPositions = useCallback(async (): Promise<void> => {
    if (apiLineName === null) return;
    lastDirectAttemptRef.current = Date.now();
    try {
      const rows = await seoulSubwayApi.getRealtimePosition(apiLineName);
      const positions = rows.map((row) => seoulSubwayApi.convertToTrainPosition(row));
      const at = new Date();
      lastSuccessCache.set(lineId, { positions, at });
      lastFetchAtRef.current = at.getTime();
      if (!mountedRef.current) return;
      applyState(() => ({ positions, loading: false, error: null, lastUpdated: at, isStale: false }));
    } catch (error) {
      console.error('Train positions fetch failed:', error);
      if (!mountedRef.current) return;
      const cached = lastSuccessCache.get(lineId);
      applyState(() => ({
        positions: cached?.positions ?? [],
        loading: false,
        error: isDailyQuotaExhausted(error) ? QUOTA_ERROR_MESSAGE : FETCH_ERROR_MESSAGE,
        lastUpdated: cached?.at ?? null,
        isStale: cached != null,
      }));
    }
  }, [lineId, apiLineName, applyState]);

  /**
   * Server mode during the collector's pause window (KST [01:00, 05:30)):
   * no direct call — show an empty, error-free result. true = handled.
   */
  const applyCollectionPause = useCallback((): boolean => {
    if (getArrivalSource() !== 'server' || !isCollectionPausedKst(Date.now())) return false;
    if (mountedRef.current) {
      applyState(() => ({ positions: [], loading: false, error: null, lastUpdated: null, isStale: false }));
    }
    return true;
  }, [applyState]);

  /**
   * Server first; direct only when the server data is unusable and the backoff
   * wait has passed (30s → 2m → 5m with jitter, #468: devices that fall back
   * together must not drain the shared key's daily quota at a fixed 30s).
   */
  const syncPositions = useCallback((): void => {
    if (applyServer() || applyCollectionPause()) return;
    if (Date.now() - lastDirectAttemptRef.current < directDelayRef.current) return;
    directDelayRef.current = nextDirectDelayMs(directStreakRef.current);
    directStreakRef.current += 1;
    void fetchPositions();
  }, [applyServer, applyCollectionPause, fetchPositions]);

  const refetch = useCallback(() => {
    if (apiLineName === null) return;
    applyState((prev) => ({ ...prev, loading: true, error: null }));
    if (applyServer() || applyCollectionPause()) return;
    void fetchPositions();
  }, [applyServer, applyCollectionPause, fetchPositions, apiLineName, applyState]);

  // Polling lifecycle — gated on `enabled` (screen focus) per the inactive
  // screen polling rule. The interval stops in background ('inactive' is
  // ignored, same rule as arrivalService) and ticks are skipped while the user
  // is idle; foreground resume / wake refetch once with the burst guard.
  useEffect(() => {
    mountedRef.current = true;
    if (!enabled || !lineId || apiLineName === null) {
      applyState((prev) => ({ ...prev, loading: false }));
      return undefined;
    }

    applyState((prev) => ({ ...prev, loading: true, error: null }));
    const serverMode = getArrivalSource() === 'server';
    let unsubscribeServer: (() => void) | null = null;
    const attachServerListener = (): void => {
      if (getArrivalSource() !== 'server' || unsubscribeServer !== null) return;
      let released = false;
      let unsubscribe: (() => void) | null = null;
      const release = (): void => {
        if (released) return;
        released = true;
        unsubscribe?.();
        if (unsubscribeServer === release) unsubscribeServer = null;
      };
      unsubscribe = subscribeServerPositions(
        (snapshot) => {
          if (released) return;
          serverSnapshotRef.current = snapshot;
          syncPositions();
        },
        release,
      );
      // Match arrivalService: a synchronous error must not retain a dead
      // handle, and its unsubscribe only becomes available after subscribe.
      if (released) {
        unsubscribe();
        return;
      }
      unsubscribeServer = release;
    };
    // Background / idle: drop the realtimePositions/all listener (a whole-map
    // doc pushed every 30s–2m) and its snapshot, like arrivalService
    // detachServerListener; resume / first touch reattaches it.
    const detachServerListener = (): void => {
      unsubscribeServer?.();
      unsubscribeServer = null;
      serverSnapshotRef.current = null;
    };
    // Server mode waits for the first snapshot (it decides server vs direct);
    // the listener fires once immediately from cache or on the first read.
    if (serverMode) attachServerListener();
    if (!serverMode) void fetchPositions();

    let intervalId: ReturnType<typeof setInterval> | null = null;
    const startInterval = (): void => {
      if (intervalId !== null) return;
      intervalId = setInterval(() => {
        if (isUserIdle()) {
          detachServerListener();
          return;
        }
        // Server mode: a fresh doc needs no tick (the listener pushes); an
        // aged-out or missing one falls back to the direct call here.
        if (serverMode) {
          // Retry ended listeners only here: at most once per >=30s tick.
          attachServerListener();
          syncPositions();
          return;
        }
        void fetchPositions();
      }, pollInterval);
    };
    const stopInterval = (): void => {
      if (intervalId === null) return;
      clearInterval(intervalId);
      intervalId = null;
    };
    const refetchGuarded = (): void => {
      if (serverMode) {
        attachServerListener();
        // A just-reattached listener refills the snapshot and syncs itself;
        // a failed one is retried by the next tick — no direct call here.
        if (serverSnapshotRef.current === null) return;
        if (applyServer() || applyCollectionPause()) return;
      }
      if (Date.now() - lastFetchAtRef.current < BURST_GUARD_MS) return;
      void fetchPositions();
    };

    let appState: AppStateStatus = AppState.currentState;
    if (appState !== 'background') startInterval();

    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      const prev = appState;
      appState = nextState;
      if (nextState === 'background') {
        stopInterval();
        detachServerListener();
        return;
      }
      if ((prev === 'background' || prev === 'inactive') && nextState === 'active') {
        startInterval();
        refetchGuarded();
      }
    });
    const unsubscribeWake = subscribeUserActivity(() => {
      if (appState === 'background') return;
      refetchGuarded();
    });

    return () => {
      mountedRef.current = false;
      // Refocus / line change is user-driven, so it restarts the backoff at the
      // 30s first fallback; lastDirectAttemptRef keeps the 30s floor.
      directStreakRef.current = 0;
      directDelayRef.current = MIN_POLL_INTERVAL_MS;
      detachServerListener();
      stopInterval();
      subscription.remove();
      unsubscribeWake();
    };
  }, [enabled, lineId, apiLineName, pollInterval, fetchPositions, syncPositions, applyServer, applyCollectionPause, applyState]);

  return { ...state, unsupported: apiLineName === null && lineId !== '', refetch };
};
