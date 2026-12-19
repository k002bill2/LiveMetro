import {
  CONGESTION_LEVEL_TO_PERCENT,
  carsToPercentages,
  toCarBars,
  carBarA11yLabel,
  carBarValueText,
  formatCongestionSource,
} from '../congestionDisplay';
import { CongestionLevel } from '@/models/congestion';
import type { CarCongestion, TrainCongestionSummary } from '@/models/congestion';
import { parseCongestionResponse } from '@/services/api/seoulMetroCongestionApi';
import { toTrainCongestionSummary } from '@/services/congestion/realtimeCongestionService';
import line7 from '@/services/api/__tests__/__fixtures__/congestion/line7.json';

const car = (carNumber: number, level: CongestionLevel, rate?: number | null): CarCongestion => ({
  carNumber,
  congestionLevel: level,
  reportCount: 5,
  lastUpdated: new Date('2026-06-02T00:00:00.000Z'),
  ...(rate !== undefined ? { rate } : {}),
});

const summaryS7388 = (): TrainCongestionSummary => {
  const trains = parseCongestionResponse(line7, '7') ?? [];
  const train = trains.find((t) => t.trainNo === '7388');
  if (!train) throw new Error('fixture S7388 missing');
  const summary = toTrainCongestionSummary(train, 'up');
  if (!summary) throw new Error('summary null');
  return summary;
};

describe('congestionDisplay', () => {
  it('maps each congestion level to its center-of-band percent', () => {
    expect(CONGESTION_LEVEL_TO_PERCENT[CongestionLevel.LOW]).toBe(20);
    expect(CONGESTION_LEVEL_TO_PERCENT[CongestionLevel.MODERATE]).toBe(50);
    expect(CONGESTION_LEVEL_TO_PERCENT[CongestionLevel.HIGH]).toBe(80);
    expect(CONGESTION_LEVEL_TO_PERCENT[CongestionLevel.CROWDED]).toBe(95);
  });

  it('returns an empty array for no cars', () => {
    expect(carsToPercentages([])).toEqual([]);
  });

  it('converts cars to percentages preserving order', () => {
    const cars = [
      car(1, CongestionLevel.CROWDED),
      car(2, CongestionLevel.LOW),
      car(3, CongestionLevel.HIGH),
    ];
    expect(carsToPercentages(cars)).toEqual([95, 20, 80]);
  });

  describe('toCarBars', () => {
    it('uses the measured rate for height and the API grade for tone (47.78% · 등급1 → 여유)', () => {
      const [bar] = toCarBars([car(1, CongestionLevel.LOW, 47.78)]);
      expect(bar).toEqual({ carNumber: 1, percent: 47.78, tone: 'low' });
    });

    it('keeps rates above 100 (label shows the measured value)', () => {
      const [bar] = toCarBars([car(1, CongestionLevel.CROWDED, 145)]);
      expect(bar).toEqual({ carNumber: 1, percent: 145, tone: 'vhigh' });
    });

    it('treats rate 0 as 정보 없음 (percent null)', () => {
      const bars = toCarBars([car(1, CongestionLevel.LOW, 10), car(2, CongestionLevel.LOW, 0)]);
      expect(bars[1]).toEqual({ carNumber: 2, percent: null, tone: null });
    });

    it('falls back to the level mapping when there is no rate (crowd source) and keeps the level name (D3)', () => {
      expect(toCarBars([car(1, CongestionLevel.HIGH)])).toEqual([
        { carNumber: 1, percent: 80, tone: 'high', reportedLevelName: '혼잡' },
      ]);
    });

    it('places bars by carNumber and fills gaps with 정보 없음', () => {
      const bars = toCarBars([car(3, CongestionLevel.LOW, 10), car(1, CongestionLevel.LOW, 20)]);
      expect(bars.map((b) => [b.carNumber, b.percent])).toEqual([
        [1, 20],
        [2, null],
        [3, 10],
      ]);
    });

    it('S7388 fixture (7호선) → 8 bars, 6·8호차 정보 없음, 4호차 여유', () => {
      const bars = toCarBars(summaryS7388().cars);
      expect(bars).toHaveLength(8);
      expect(bars[5]?.percent).toBeNull();
      expect(bars[7]?.percent).toBeNull();
      expect(bars[3]).toEqual({ carNumber: 4, percent: 47.78, tone: 'low' });
    });
  });

  describe('carBarA11yLabel', () => {
    it('formats "{n}호차 {등급} {rate}%"', () => {
      expect(carBarA11yLabel({ carNumber: 3, percent: 85.2, tone: 'high' })).toBe('3호차 혼잡 85%');
    });
    it('D3: crowd bars read "{n}호차 {등급}(이용자 제보)" without a %', () => {
      const bar = toCarBars([car(4, CongestionLevel.LOW)])[3];
      expect(bar && carBarA11yLabel(bar)).toBe('4호차 여유(이용자 제보)');
    });
    it('formats unknown cars as 정보 없음', () => {
      expect(carBarA11yLabel({ carNumber: 6, percent: null, tone: null })).toBe(
        '6호차 혼잡도 정보 없음'
      );
    });
  });

  describe('carBarValueText (D1: 단위 없는 숫자)', () => {
    it('shows the measured value as a bare integer, unit once in the caption', () => {
      expect(carBarValueText({ carNumber: 1, percent: 12.4, tone: 'low' })).toBe('12');
      expect(carBarValueText({ carNumber: 2, percent: 145, tone: 'vhigh' })).toBe('145');
    });
    it('D3: crowd (이용자 제보) bars show the grade name instead of a fake %', () => {
      const bar = toCarBars([car(4, CongestionLevel.CROWDED)])[3];
      expect(bar && carBarValueText(bar)).toBe('매우 혼잡');
    });
    it('shows "–" for unknown cars', () => {
      expect(carBarValueText({ carNumber: 6, percent: null, tone: null })).toBe('–');
    });
  });

  describe('formatCongestionSource', () => {
    it('realtime → KST HH:MM 기준 · 서울교통공사 실시간', () => {
      const s = { ...summaryS7388(), lastUpdated: new Date('2026-12-18T15:18:40.000Z') };
      expect(formatCongestionSource(s)).toEqual({
        text: '00:18 기준 · 서울교통공사 실시간 · 단위 %',
        accessibilityLabel: '00시 18분 기준 서울교통공사 실시간 혼잡도',
      });
    });
    it('crowd fallback → 이용자 제보 기준', () => {
      const s = { ...summaryS7388(), source: 'crowd' as const };
      expect(formatCongestionSource(s).text).toBe('이용자 제보 기준');
    });
  });
});
