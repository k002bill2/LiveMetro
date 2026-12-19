/**
 * One-train view over useRealtimeLineCongestion (lines 2·4·5·7, 31s polling).
 * summary is null for unsupported lines, missing ids or no measured match.
 * loading is true only while a pollable train waits for its first response.
 */

import { useMemo } from 'react';
import { TrainCongestionSummary } from '@/models/congestion';
import { useRealtimeLineCongestion } from '@/hooks/useRealtimeLineCongestion';
import { TrainCongestionMatch } from '@/services/congestion/realtimeCongestionService';

export { REALTIME_CONGESTION_POLL_MS } from '@/hooks/useRealtimeLineCongestion';

export interface RealtimeTrainCongestionState {
  readonly summary: TrainCongestionSummary | null;
  /** true until the first API response (or failure) for the current line. */
  readonly loading: boolean;
  /** measured / notMeasured (response OK, train absent) / unavailable (error, stale, loading). */
  readonly status: TrainCongestionMatch['status'];
}

export function useRealtimeTrainCongestion(
  lineId: string | undefined,
  trainId: string | undefined,
  direction: 'up' | 'down' | undefined,
  enabled = true
): RealtimeTrainCongestionState {
  const trainNos = useMemo(() => (trainId ? [trainId] : []), [trainId]);
  const { matches, loading } = useRealtimeLineCongestion(
    lineId,
    trainNos,
    direction,
    enabled && !!trainId
  );
  const match = trainId ? matches.get(trainId) : undefined;
  return {
    summary: match?.status === 'measured' ? match.summary : null,
    loading,
    status: match?.status ?? 'unavailable',
  };
}
