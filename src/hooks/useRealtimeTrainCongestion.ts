/**
 * Polls the 서울교통공사 realtime congestion API for one train (lines 2·4·5·7)
 * every 31s. Returns null for unsupported lines, missing ids or no match.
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

export function useRealtimeTrainCongestion(
  lineId: string | undefined,
  trainId: string | undefined,
  direction: 'up' | 'down' | undefined,
  enabled = true
): TrainCongestionSummary | null {
  const [summary, setSummary] = useState<TrainCongestionSummary | null>(null);

  useEffect(() => {
    setSummary(null);
    if (!enabled || !lineId || !trainId || !isRealtimeCongestionLine(lineId)) return;

    let cancelled = false;
    const load = async (): Promise<void> => {
      const train = await getRealtimeTrainCongestion(lineId, trainId);
      if (cancelled) return;
      const next = train ? toTrainCongestionSummary(train, direction) : null;
      setSummary((prev) => (prev === null && next === null ? prev : next));
    };

    void load();
    const intervalId = setInterval(() => {
      void load();
    }, REALTIME_CONGESTION_POLL_MS);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [lineId, trainId, direction, enabled]);

  return summary;
}
