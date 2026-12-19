/**
 * congestionDisplay — shared mapping from the congestion model to the per-car
 * bar UI (StationDetailScreen · TrainSelectionScreen share one SSOT).
 *
 * Realtime (서울교통공사) cars carry a measured `rate`; crowd reports only a level.
 */
import {
  CongestionLevel,
  getCongestionLevelName,
  type CarCongestion,
  type TrainCongestionSummary,
} from '@/models/congestion';
import { WANTED_TOKENS, type CongestionLevel as CongTone } from '@/styles/modernTheme';

/** Center-of-band percentage for each congestion level (drives the bar fill). */
export const CONGESTION_LEVEL_TO_PERCENT: Record<CongestionLevel, number> = {
  [CongestionLevel.LOW]: 20,
  [CongestionLevel.MODERATE]: 50,
  [CongestionLevel.HIGH]: 80,
  [CongestionLevel.CROWDED]: 95,
};

/** Model level → design tone (CONG_TONE key). */
export const CONGESTION_LEVEL_TO_TONE: Record<CongestionLevel, CongTone> = {
  [CongestionLevel.LOW]: 'low',
  [CongestionLevel.MODERATE]: 'mid',
  [CongestionLevel.HIGH]: 'high',
  [CongestionLevel.CROWDED]: 'vhigh',
};

/** One bar of the per-car strip. percent/tone null = 정보 없음 (unmeasured). */
export interface CarBar {
  readonly carNumber: number;
  /** Measured rate (may exceed 100) or level fallback; null when unknown. */
  readonly percent: number | null;
  readonly tone: CongTone | null;
  /** Crowd-report bars only (no measured rate): grade name shown instead of a %. */
  readonly reportedLevelName?: string;
}

/** Convert per-car congestion summaries to bar-fill percentages (order preserved). */
export const carsToPercentages = (cars: readonly CarCongestion[]): number[] =>
  cars.map((c) => CONGESTION_LEVEL_TO_PERCENT[c.congestionLevel] ?? 0);

/** rate 0 repeats on the same cars across trains → treated as unmeasured (SPEC §4-3). */
export const isUnmeasuredCar = (car: CarCongestion): boolean => car.rate === 0;

const toBar = (car: CarCongestion): CarBar => {
  if (isUnmeasuredCar(car)) return { carNumber: car.carNumber, percent: null, tone: null };
  const tone = CONGESTION_LEVEL_TO_TONE[car.congestionLevel];
  if (typeof car.rate === 'number') return { carNumber: car.carNumber, percent: car.rate, tone };
  return {
    carNumber: car.carNumber,
    percent: CONGESTION_LEVEL_TO_PERCENT[car.congestionLevel],
    tone,
    reportedLevelName: getCongestionLevelName(car.congestionLevel),
  };
};

/**
 * Cars → bars positioned by carNumber (1..max). Missing cars in between become
 * 정보 없음 bars so indices never shift. Height = measured rate, color = grade.
 */
export const toCarBars = (cars: readonly CarCongestion[]): CarBar[] => {
  const byNumber = new Map(cars.map((c) => [c.carNumber, c]));
  const maxCar = cars.reduce((max, c) => Math.max(max, c.carNumber), 0);
  return Array.from({ length: maxCar }, (_, i) => {
    const found = byNumber.get(i + 1);
    return found ? toBar(found) : { carNumber: i + 1, percent: null, tone: null };
  });
};

/** "혼잡 85%" / "여유(이용자 제보)" / "혼잡도 정보 없음" — the status part of a bar label. */
export const carBarStatusText = (bar: CarBar): string => {
  if (bar.percent === null || bar.tone === null) return '혼잡도 정보 없음';
  if (bar.reportedLevelName) return `${bar.reportedLevelName}(이용자 제보)`;
  return `${WANTED_TOKENS.congestion[bar.tone].label} ${Math.round(bar.percent)}%`;
};

/** "3호차 혼잡 85%" / "4호차 여유(이용자 제보)" / "6호차 혼잡도 정보 없음" (SPEC §6). */
export const carBarA11yLabel = (bar: CarBar): string =>
  `${bar.carNumber}호차 ${carBarStatusText(bar)}`;

/** Recommended-car label: "3호차, 추천 칸, 여유 11%, 선택하려면 두 번 탭". */
export const recommendedCarA11yLabel = (bar: CarBar): string =>
  `${bar.carNumber}호차, 추천 칸, ${carBarStatusText(bar)}, 선택하려면 두 번 탭`;

/**
 * Text under a bar: bare measured number ("12", "145") or "–" for unknown.
 * The "%" unit is shown once in the source caption so 10량 columns (~29pt) fit.
 */
/** 칸 막대 값 Text 글자 확대 상한. 10량 3자리 값이 말줄임되지 않는 최소 여유(iOS 30.4/29.66≈1.025, ArrivalCard 1.08, Android MIN 14≈1.10) 중 가장 좁은 iOS 기준 내림 → 1.02. */
export const CAR_VALUE_TEXT_SCALE_CAP = 1.02;

export const carBarValueText = (bar: CarBar): string => {
  if (bar.percent === null) return '–';
  return bar.reportedLevelName ?? String(Math.round(bar.percent));
};

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const pad2 = (n: number): string => String(n).padStart(2, '0');

export interface CongestionSourceCaption {
  readonly text: string;
  readonly accessibilityLabel: string;
}

/** Source + observation-time caption (SPEC §3). Time is fixed to KST. */
export const formatCongestionSource = (
  summary: TrainCongestionSummary
): CongestionSourceCaption => {
  if (summary.source !== 'realtime') {
    return { text: '이용자 제보 기준', accessibilityLabel: '이용자 제보 기준 혼잡도' };
  }
  const kst = new Date(summary.lastUpdated.getTime() + KST_OFFSET_MS);
  const hh = pad2(kst.getUTCHours());
  const mm = pad2(kst.getUTCMinutes());
  return {
    text: `${hh}:${mm} 기준 · 서울교통공사 실시간 · 단위 %`,
    accessibilityLabel: `${hh}시 ${mm}분 기준 서울교통공사 실시간 혼잡도`,
  };
};

/** One-line caption for a train the realtime API answered for but does not measure (SPEC §3). */
export const CONGESTION_NOT_MEASURED_TEXT = '이 열차는 혼잡도 측정 열차가 아니에요';
