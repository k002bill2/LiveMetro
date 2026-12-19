/**
 * Realtime congestion service — bridges the 서울교통공사 realtime congestion
 * API (lines 2·4·5·7) to app train identities (arrival-API btrainNo) and to
 * the TrainCongestionSummary shape consumed by the congestion UI.
 */

import {
  calculateOverallCongestion,
  CarCongestion,
  RealtimeTrainCongestion,
  TrainCongestionSummary,
} from '@/models/congestion';
import {
  congestionMatchKey,
  fetchLineCongestion,
  isCongestionApiLine,
  LineCongestionResult,
  normalizeTrainNo,
  REALTIME_CONGESTION_MAX_AGE_MS,
} from '@/services/api/seoulMetroCongestionApi';
import { normalizeSeoulLineId } from '@/utils/formatUtils';

/** True when the line (app id, subwayId or display name) has realtime data. */
export function isRealtimeCongestionLine(lineId: string): boolean {
  return lineId.trim() !== '' && isCongestionApiLine(normalizeSeoulLineId(lineId));
}

/**
 * True when realtime congestion can be shown for the line: supported line AND
 * the data.go.kr service key is configured (no key → feature off, SPEC §5 a).
 */
export function isRealtimeCongestionAvailable(lineId: string): boolean {
  const key = process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;
  return !!key && key.trim() !== '' && isRealtimeCongestionLine(lineId);
}

/**
 * One train's realtime congestion, classified so the UI can tell "this train
 * carries no sensor" (notMeasured) apart from "we don't know" (unavailable:
 * no key, API error, stale observation, no graded car, missing train number).
 */
export type TrainCongestionMatch =
  | { readonly status: 'measured'; readonly summary: TrainCongestionSummary }
  | { readonly status: 'notMeasured' }
  | { readonly status: 'unavailable' };

const NOT_MEASURED: TrainCongestionMatch = Object.freeze({ status: 'notMeasured' });
const UNAVAILABLE: TrainCongestionMatch = Object.freeze({ status: 'unavailable' });

/**
 * Realtime snapshot of every measured train on the line (one API call, shared
 * 30s cache), or null when unavailable. Unsupported lines resolve to null
 * without any network call. Never throws.
 */
export async function getRealtimeLineSnapshot(
  lineId: string
): Promise<LineCongestionResult | null> {
  const line = normalizeSeoulLineId(lineId);
  if (!isCongestionApiLine(line)) return null;
  return fetchLineCongestion(line);
}

/** App Train.id is "train_{btrainNo}_{statnId}" (arrivalService); other ids pass through. */
function toArrivalTrainNo(trainId: string): string {
  return trainId.match(/^train_([^_]+)_/)?.[1] ?? trainId;
}

/**
 * Snapshot trains sharing the arrival train's congestionMatchKey. Several
 * candidates are narrowed by direction; null when still ambiguous.
 */
function pickCandidate(
  candidates: readonly RealtimeTrainCongestion[],
  direction: 'up' | 'down' | undefined
): RealtimeTrainCongestion | null {
  if (candidates.length <= 1) return candidates[0] ?? null;
  const sameDirection = candidates.filter((candidate) => candidate.direction === direction);
  return direction !== undefined && sameDirection.length === 1 ? sameDirection[0] ?? null : null;
}

/**
 * Matches one arrival train number (congestionMatchKey per line; direction
 * only breaks ties between several key matches, which stay unavailable when
 * it cannot pick one) against a line snapshot. A null snapshot (error / no key) is unavailable, never
 * notMeasured; so is a train absent from a fallback snapshot (the live poll
 * failed, so absence proves nothing). Observations older than REALTIME_CONGESTION_MAX_AGE_MS are
 * unavailable.
 */
export function matchTrainCongestion(
  snapshot: LineCongestionResult | null,
  trainNo: string,
  fallbackDirection: 'up' | 'down' | undefined,
  now: number = Date.now()
): TrainCongestionMatch {
  const wanted = toArrivalTrainNo(trainNo);
  if (snapshot === null || !normalizeTrainNo(wanted)) return UNAVAILABLE;
  const candidates = snapshot.trains.filter(
    (candidate) =>
      congestionMatchKey(candidate.lineId, candidate.trainNo) ===
      congestionMatchKey(candidate.lineId, wanted)
  );
  if (candidates.length === 0) return snapshot.source === 'fallback' ? UNAVAILABLE : NOT_MEASURED;
  const train = pickCandidate(candidates, fallbackDirection);
  if (!train) return UNAVAILABLE;
  if (now - train.observedAt.getTime() > REALTIME_CONGESTION_MAX_AGE_MS) return UNAVAILABLE;
  const summary = toTrainCongestionSummary(train, fallbackDirection);
  return summary ? { status: 'measured', summary } : UNAVAILABLE;
}

/**
 * Realtime snapshot → TrainCongestionSummary. Ungraded cars are omitted;
 * reportCount is 0 because the data is measured, not crowd-reported.
 * Returns null when no car is graded, so callers fall back to crowd reports.
 * A train without an API direction (e.g. 성수지선) takes fallbackDirection,
 * because TrainCongestionSummary.direction only allows 'up' | 'down'.
 */
export function toTrainCongestionSummary(
  train: RealtimeTrainCongestion,
  fallbackDirection: 'up' | 'down' = 'up'
): TrainCongestionSummary | null {
  const direction = train.direction ?? fallbackDirection;
  const cars: CarCongestion[] = train.cars.flatMap((car) =>
    car.level === null
      ? []
      : [
          {
            carNumber: car.carNumber,
            congestionLevel: car.level,
            reportCount: 0,
            lastUpdated: train.observedAt,
            rate: car.rate,
          },
        ]
  );
  // rate 0 repeats on the same cars across trains = unmeasured (SPEC §4-3): kept for the
  // per-car strip but excluded from the train grade. No measured car → null.
  const measured = cars.filter((car) => car.rate !== 0);
  if (measured.length === 0) return null;
  // Equal weight per measured car (calculateOverallCongestion weighs by reportCount).
  const overallLevel = calculateOverallCongestion(
    measured.map((car) => ({ ...car, reportCount: 1 }))
  );
  return {
    id: `realtime_${train.lineId}_${direction}_${train.trainNo}`,
    trainId: train.trainNo,
    lineId: train.lineId,
    direction,
    cars,
    overallLevel,
    reportCount: 0,
    lastUpdated: train.observedAt,
    source: 'realtime',
  };
}
