/**
 * Public Data Hook
 * Custom hook for fetching public data portal API data for station details
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { publicDataApi } from '@/services/api';
import type {
  AccessibilityInfo,
  ExitInfo,
  SubwayAlert,
} from '@/models/publicData';

// ============================================================================
// Types
// ============================================================================

interface UsePublicDataState {
  accessibility: AccessibilityInfo | null;
  exitInfo: ExitInfo[];
  alerts: SubwayAlert[];
  loading: boolean;
  error: string | null;
}

interface UsePublicDataOptions {
  enabled?: boolean;
  lineName?: string;
}

// ============================================================================
// Alert expiry
// ============================================================================

/** setTimeout 이 받을 수 있는 가장 긴 지연. 넘기면 즉시 실행된다. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * 화면을 켜 둔 채 만료된 공지를 빼고 돌려준다. 다시 조회하지는 않는다.
 */
function useUnexpiredAlerts(alerts: SubwayAlert[]): SubwayAlert[] {
  const [checkedAt, setCheckedAt] = useState(0);

  useEffect(() => {
    const pending = alerts.flatMap(({ expiresAt }) =>
      expiresAt && expiresAt.getTime() > Date.now() ? [expiresAt.getTime()] : []
    );
    if (pending.length === 0) return;
    const delay = Math.min(Math.min(...pending) - Date.now(), MAX_TIMEOUT_MS);
    const timer = setTimeout(() => setCheckedAt(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [alerts, checkedAt]);

  return useMemo(() => {
    const now = Math.max(checkedAt, Date.now());
    return alerts.filter(({ expiresAt }) => !expiresAt || expiresAt.getTime() > now);
  }, [alerts, checkedAt]);
}

// ============================================================================
// Hook: usePublicDataForStation
// ============================================================================

/**
 * Fetches public data (accessibility, exits, alerts) for a station
 */
export function usePublicDataForStation(
  stationName: string,
  options: UsePublicDataOptions = {}
) {
  const { enabled = true, lineName } = options;

  const [state, setState] = useState<UsePublicDataState>({
    accessibility: null,
    exitInfo: [],
    alerts: [],
    loading: true,
    error: null,
  });

  const mountedRef = useRef(true);
  const abortControllerRef = useRef<AbortController | null>(null);
  // Monotonic request token: only the latest fetchData call may write state.
  const requestIdRef = useRef(0);
  // lineName of the previous fetch (undefined until the first fetch starts).
  const lastLineRef = useRef<{ lineName: string | undefined } | null>(null);
  // Station whose accessibility/exit data is already committed to state.
  const loadedStationRef = useRef<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!stationName || !enabled) {
      setState((prev) => ({ ...prev, loading: false }));
      return;
    }

    const requestId = ++requestIdRef.current;
    const isLatest = (): boolean =>
      mountedRef.current && requestId === requestIdRef.current;

    // Abort previous request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();

    const lineChanged =
      lastLineRef.current !== null && lastLineRef.current.lineName !== lineName;
    lastLineRef.current = { lineName };
    // Only the line changed and this station's data is already loaded → reuse it.
    const reuseStationData = lineChanged && loadedStationRef.current === stationName;

    setState((prev) => ({
      ...prev,
      alerts: lineChanged ? [] : prev.alerts,
      loading: true,
      error: null,
    }));

    try {
      // Fetch all data in parallel
      const [accessibilityResult, exitResult, alertsResult] = await Promise.allSettled([
        reuseStationData ? null : publicDataApi.getAccessibilityInfo(stationName),
        reuseStationData ? null : publicDataApi.getExitInfoGrouped(stationName),
        lineName
          ? publicDataApi.getAlertsByLine(lineName)
          : publicDataApi.getActiveAlerts(),
      ]);

      if (!isLatest()) return;

      const alerts =
        alertsResult.status === 'fulfilled' ? alertsResult.value : [];

      if (reuseStationData) {
        setState((prev) => ({ ...prev, alerts, loading: false, error: null }));
        return;
      }

      // Extract results with fallbacks
      const accessibility =
        accessibilityResult.status === 'fulfilled' ? accessibilityResult.value : null;
      const exitInfo =
        exitResult.status === 'fulfilled' && exitResult.value ? exitResult.value : [];

      // Only a fully successful fetch marks the station as loaded. A rejected
      // call (publicDataApi throws after its retries on network/API errors)
      // must be retried on the next line switch. A fulfilled null accessibility
      // result means "no data for this station" and an empty exit list means
      // "no exits" — both count as success so they never cause re-fetching.
      const stationFetchOk =
        accessibilityResult.status === 'fulfilled' &&
        exitResult.status === 'fulfilled';
      loadedStationRef.current = stationFetchOk ? stationName : null;
      setState({
        accessibility,
        exitInfo,
        alerts,
        loading: false,
        error: null,
      });
    } catch (error) {
      if (!isLatest()) return;

      const errorMessage =
        error instanceof Error ? error.message : 'Failed to fetch public data';
      setState((prev) => ({
        ...prev,
        loading: false,
        error: errorMessage,
      }));
    }
  }, [stationName, enabled, lineName]);

  // Fetch on mount and when station changes
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Cleanup
  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const alerts = useUnexpiredAlerts(state.alerts);

  return {
    ...state,
    alerts,
    refetch: fetchData,
  };
}

// ============================================================================
// Hook: useAccessibilityInfo
// ============================================================================

/**
 * Fetches accessibility info for a single station
 */
export function useAccessibilityInfo(stationName: string, enabled = true) {
  const [accessibility, setAccessibility] = useState<AccessibilityInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!stationName || !enabled) {
      setLoading(false);
      return;
    }

    let mounted = true;
    setLoading(true);

    publicDataApi
      .getAccessibilityInfo(stationName)
      .then((data) => {
        if (mounted) {
          setAccessibility(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Failed to fetch accessibility info');
        }
      })
      .finally(() => {
        if (mounted) {
          setLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, [stationName, enabled]);

  return { accessibility, loading, error };
}

// ============================================================================
// Hook: useExitInfo
// ============================================================================

/**
 * Fetches exit landmarks for a station
 */
export function useExitInfo(stationName: string, enabled = true) {
  const [exitInfo, setExitInfo] = useState<ExitInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!stationName || !enabled) {
      setLoading(false);
      return;
    }

    let mounted = true;
    setLoading(true);

    publicDataApi
      .getExitInfoGrouped(stationName)
      .then((data) => {
        if (mounted) {
          setExitInfo(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Failed to fetch exit info');
        }
      })
      .finally(() => {
        if (mounted) {
          setLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, [stationName, enabled]);

  return { exitInfo, loading, error };
}

// ============================================================================
// Hook: useSubwayAlerts
// ============================================================================

/**
 * Fetches active subway alerts, optionally filtered by line
 */
export function useSubwayAlerts(lineName?: string, enabled = true) {
  const [alerts, setAlerts] = useState<SubwayAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    let mounted = true;
    setLoading(true);

    const fetchAlerts = lineName
      ? publicDataApi.getAlertsByLine(lineName)
      : publicDataApi.getActiveAlerts();

    fetchAlerts
      .then((data) => {
        if (mounted) {
          setAlerts(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Failed to fetch alerts');
        }
      })
      .finally(() => {
        if (mounted) {
          setLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, [lineName, enabled]);

  return { alerts: useUnexpiredAlerts(alerts), loading, error };
}

export default usePublicDataForStation;
