/**
 * Polls the 서울교통공사 realtime congestion API for one train (lines 2·4·5·7)
 * every 31s. summary is null for unsupported lines, missing ids or no match.
 * loading is true only while a pollable train waits for its first response.
 */

import { useEffect, useState } from 'react';
import { TrainCongestionSummary } from '@/models/congestion';
import {
  getRealtimeTrainCongestion,
  isRealtimeCongestionLine,
  toTrainCongestionSummary,
} from '@/services/congestion/realtimeCongestionService';

/** API minimum interval is 30s (.claude/rules/seoul-api-limits.md); +1s margin absorbs timer jitter. */
export const REALTIME_CONGESTION_POLL_MS = 31_000;

export interface RealtimeTrainCongestionState {
  readonly summary: TrainCongestionSummary | null;
  /** true until the first API response (or failure) for the current train. */
  readonly loading: boolean;
}

export function useRealtimeTrainCongestion(
  lineId: string | undefined,
  trainId: string | undefined,
  direction: 'up' | 'down' | undefined,
  enabled = true
): RealtimeTrainCongestionState {
  const pollable = enabled && !!lineId && !!trainId && isRealtimeCongestionLine(lineId);
  const [summary, setSummary] = useState<TrainCongestionSummary | null>(null);
  const [loading, setLoading] = useState(pollable);

  useEffect(() => {
    setSummary(null);
    setLoading(pollable);
    if (!pollable || !lineId || !trainId) return;

    let cancelled = false;
    const load = async (): Promise<void> => {
      try {
        const train = await getRealtimeTrainCongestion(lineId, trainId);
        if (cancelled) return;
        const next = train ? toTrainCongestionSummary(train, direction) : null;
        setSummary((prev) => (prev === null && next === null ? prev : next));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    const intervalId = setInterval(() => {
      void load();
    }, REALTIME_CONGESTION_POLL_MS);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [lineId, trainId, direction, pollable]);

  return { summary, loading };
}
