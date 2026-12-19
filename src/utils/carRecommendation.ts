/**
 * Car recommendation — picks the least-congested train car worth recommending.
 *
 * 디자인 핸드오프의 "추천 N번 칸 / N번 칸이 가장 여유로워요"를 구동한다.
 * 크라우드소싱 혼잡도는 제보 수가 적으면 신뢰할 수 없으므로, 신뢰도 게이트
 * (reportCount >= MIN_REPORTS_FOR_RELIABILITY)를 통과한 칸만 후보로 삼는다.
 * 실시간(서울교통공사 실측) 출처는 제보가 아니라 측정값이므로 게이트를 면제한다.
 * 혼잡률 0% 칸은 미측정으로 보고 후보에서 제외한다(SPEC §4-3).
 * 신뢰할 데이터가 없으면 `null`을 반환해 UI가 추천을 숨기도록 한다.
 */
import {
  CongestionLevel,
  MIN_REPORTS_FOR_RELIABILITY,
  type CarCongestion,
} from '@/models/congestion';
import { isUnmeasuredCar } from '@/utils/congestionDisplay';

/**
 * Lower rank = more comfortable. Drives "가장 여유로운 칸" selection.
 * 모델 enum은 문자열이라 직접 비교가 불가능하므로 명시적 순위 맵을 둔다.
 */
const LEVEL_RANK: Record<CongestionLevel, number> = {
  [CongestionLevel.LOW]: 0,
  [CongestionLevel.MODERATE]: 1,
  [CongestionLevel.HIGH]: 2,
  [CongestionLevel.CROWDED]: 3,
};

export interface RecommendCarOptions {
  /** Measured (서울교통공사) data — skips the crowd reliability gate. */
  readonly realtime?: boolean;
}

const isBetter = (car: CarCongestion, best: CarCongestion): boolean => {
  const rankDelta = LEVEL_RANK[car.congestionLevel] - LEVEL_RANK[best.congestionLevel];
  if (rankDelta !== 0) return rankDelta < 0;
  if (typeof car.rate === 'number' && typeof best.rate === 'number' && car.rate !== best.rate) {
    return car.rate < best.rate;
  }
  return car.carNumber < best.carNumber;
};

/**
 * Recommend the least-congested trustworthy car.
 *
 * @param cars per-car congestion summary
 * @param options realtime=true exempts measured cars from the report-count gate
 * @returns the recommended car, or `null` when no car has reliable data
 */
export const recommendCar = (
  cars: readonly CarCongestion[],
  options: RecommendCarOptions = {}
): CarCongestion | null => {
  let best: CarCongestion | null = null;

  for (const car of cars) {
    if (isUnmeasuredCar(car)) continue;
    if (!options.realtime && car.reportCount < MIN_REPORTS_FOR_RELIABILITY) continue;
    if (best === null || isBetter(car, best)) best = car;
  }

  return best;
};
