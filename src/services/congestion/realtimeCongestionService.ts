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
  fetchLineCongestion,
  isCongestionApiLine,
  normalizeTrainNo,
} from '@/services/api/seoulMetroCongestionApi';
import { normalizeSeoulLineId } from '@/utils/formatUtils';

/** True when the line (app id, subwayId or display name) has realtime data. */
export function isRealtimeCongestionLine(lineId: string): boolean {
  return lineId.trim() !== '' && isCongestionApiLine(normalizeSeoulLineId(lineId));
}

/**
 * Realtime congestion of one train, matched by the digit part of its number.
 * Unsupported lines resolve to null without any network call. Never throws.
 */
export async function getRealtimeTrainCongestion(
  lineId: string,
  trainNo: string
): Promise<RealtimeTrainCongestion | null> {
  const line = normalizeSeoulLineId(lineId);
  if (!isCongestionApiLine(line)) return null;
  const wanted = normalizeTrainNo(trainNo);
  if (!wanted) return null;
  const trains = await fetchLineCongestion(line);
  return trains?.find((train) => train.trainNo === wanted) ?? null;
}

/**
 * Realtime snapshot → TrainCongestionSummary. Ungraded cars are omitted;
 * reportCount is 0 because the data is measured, not crowd-reported.
 */
export function toTrainCongestionSummary(
  train: RealtimeTrainCongestion,
  fallbackDirection: 'up' | 'down' = 'up'
): TrainCongestionSummary {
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
  // Equal weight per measured car (calculateOverallCongestion weighs by reportCount).
  const overallLevel = calculateOverallCongestion(cars.map((car) => ({ ...car, reportCount: 1 })));
  return {
    id: `realtime_${train.lineId}_${direction}_${train.trainNo}`,
    trainId: train.trainNo,
    lineId: train.lineId,
    direction,
    cars,
    overallLevel,
    reportCount: 0,
    lastUpdated: train.observedAt,
  };
}
