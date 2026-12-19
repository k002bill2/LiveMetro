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

interface FetchedState {
  /** Which train (line|train|direction) this result belongs to. */
  readonly key: string | null;
  readonly summary: TrainCongestionSummary | null;
  readonly settled: boolean;
}

const EMPTY: FetchedState = { key: null, summary: null, settled: false };

export function useRealtimeTrainCongestion(
  lineId: string | undefined,
  trainId: string | undefined,
  direction: 'up' | 'down' | undefined,
  enabled = true
): RealtimeTrainCongestionState {
  const pollable = enabled && !!lineId && !!trainId && isRealtimeCongestionLine(lineId);
  const key = pollable ? `${lineId}|${trainId}|${direction ?? ''}` : null;
  const [fetched, setFetched] = useState<FetchedState>(EMPTY);

  useEffect(() => {
    if (!key || !lineId || !trainId) return;

    let cancelled = false;
    const load = async (): Promise<void> => {
      let next: TrainCongestionSummary | null = null;
      try {
        const train = await getRealtimeTrainCongestion(lineId, trainId);
        next = train ? toTrainCongestionSummary(train, direction) : null;
      } finally {
        if (!cancelled) {
          setFetched((prev) =>
            prev.key === key && prev.settled && prev.summary === null && next === null
              ? prev
              : { key, summary: next, settled: true }
          );
        }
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
  }, [key, lineId, trainId, direction]);

  // Derived during render so a train switch never shows the previous train's
  // bars or settled state, not even for the frame before the effect runs.
  const current = fetched.key !== null && fetched.key === key;
  return {
    summary: current ? fetched.summary : null,
    loading: key !== null && !(current && fetched.settled),
  };
}
