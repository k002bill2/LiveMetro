/**
 * Polls the 서울교통공사 realtime congestion API once per line (lines 2·4·5·7)
 * every 31s and matches the snapshot to every requested train, so a screen
 * with N arrival cards still makes one line call per poll.
 */

import { useEffect, useMemo, useState } from 'react';
import { useIsAppActive } from '@/hooks/useAdaptiveNow';
import { LineCongestionResult } from '@/services/api/seoulMetroCongestionApi';
import {
  getRealtimeLineSnapshot,
  isRealtimeCongestionLine,
  matchTrainCongestion,
  TrainCongestionMatch,
} from '@/services/congestion/realtimeCongestionService';

/** API minimum interval is 30s (.claude/rules/seoul-api-limits.md); +1s margin absorbs timer jitter. */
export const REALTIME_CONGESTION_POLL_MS = 31_000;

export interface RealtimeLineCongestionState {
  /** Match per requested train number. Empty while loading or when not pollable. */
  readonly matches: ReadonlyMap<string, TrainCongestionMatch>;
  /** true until the first API response (or failure) for the current line. */
  readonly loading: boolean;
}

interface SnapshotState {
  /** Which line this snapshot belongs to. */
  readonly key: string | null;
  readonly snapshot: LineCongestionResult | null;
  readonly settled: boolean;
}

const EMPTY_STATE: SnapshotState = { key: null, snapshot: null, settled: false };
const NO_MATCHES: ReadonlyMap<string, TrainCongestionMatch> = new Map();

export function useRealtimeLineCongestion(
  lineId: string | undefined,
  trainNos: readonly string[],
  direction: 'up' | 'down' | undefined,
  enabled = true
): RealtimeLineCongestionState {
  const appActive = useIsAppActive();
  const pollable = enabled && appActive && !!lineId && isRealtimeCongestionLine(lineId);
  const key = pollable && lineId ? lineId : null;
  const [fetched, setFetched] = useState<SnapshotState>(EMPTY_STATE);

  useEffect(() => {
    if (!key) return;

    let cancelled = false;
    const load = async (): Promise<void> => {
      let next: LineCongestionResult | null = null;
      try {
        next = await getRealtimeLineSnapshot(key);
      } finally {
        if (!cancelled) {
          setFetched((prev) =>
            prev.key === key && prev.settled && prev.snapshot === null && next === null
              ? prev
              : { key, snapshot: next, settled: true }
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
  }, [key]);

  // Derived during render so a line switch never shows the previous line's
  // snapshot, and a new train list re-matches without another API call.
  const settled = key !== null && fetched.key === key && fetched.settled;
  const trainKey = trainNos.join('|');
  const matches = useMemo<ReadonlyMap<string, TrainCongestionMatch>>(() => {
    if (!settled) return NO_MATCHES;
    const now = Date.now();
    return new Map(
      trainKey
        .split('|')
        .filter((trainNo) => trainNo !== '')
        .map((trainNo) => [trainNo, matchTrainCongestion(fetched.snapshot, trainNo, direction, now)])
    );
    // fetched (new object per settled poll), not fetched.snapshot: a failed poll
    // returns a fallback result, and the 5-minute check must still re-run.
  }, [settled, fetched, trainKey, direction]);

  return { matches, loading: key !== null && !settled };
}
