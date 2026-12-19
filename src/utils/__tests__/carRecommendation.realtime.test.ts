import { recommendCar } from '../carRecommendation';
import { CongestionLevel } from '@/models/congestion';
import type { CarCongestion } from '@/models/congestion';
import { parseCongestionResponse } from '@/services/api/seoulMetroCongestionApi';
import { toTrainCongestionSummary } from '@/services/congestion/realtimeCongestionService';
import line7 from '@/services/api/__tests__/__fixtures__/congestion/line7.json';

const rt = (carNumber: number, level: CongestionLevel, rate: number): CarCongestion => ({
  carNumber,
  congestionLevel: level,
  reportCount: 0,
  lastUpdated: new Date('2026-12-19T00:00:00.000Z'),
  rate,
});

describe('recommendCar — realtime source (SPEC §4-2·§4-3)', () => {
  it('realtime summary from the S7388 fixture → recommends car 3 (0% cars excluded)', () => {
    const trains = parseCongestionResponse(line7, '7') ?? [];
    const train = trains.find((t) => t.trainNo === '7388');
    const summary = train ? toTrainCongestionSummary(train, 'up') : null;
    expect(summary?.source).toBe('realtime');
    const best = recommendCar(summary?.cars ?? [], { realtime: true });
    expect(best?.carNumber).toBe(3);
  });

  it('exempts realtime cars from the reliability gate (reportCount 0)', () => {
    expect(recommendCar([rt(1, CongestionLevel.LOW, 30)], { realtime: true })?.carNumber).toBe(1);
  });

  it('keeps the gate for crowd data (default)', () => {
    expect(recommendCar([rt(1, CongestionLevel.LOW, 30)])).toBeNull();
  });

  it('never recommends a 0% (unmeasured) car', () => {
    const cars = [rt(1, CongestionLevel.LOW, 0), rt(2, CongestionLevel.LOW, 25)];
    expect(recommendCar(cars, { realtime: true })?.carNumber).toBe(2);
  });

  it('returns null when every car is 0%', () => {
    expect(recommendCar([rt(1, CongestionLevel.LOW, 0)], { realtime: true })).toBeNull();
  });

  it('within the same grade prefers the lower measured rate', () => {
    const cars = [rt(1, CongestionLevel.LOW, 40), rt(2, CongestionLevel.LOW, 12)];
    expect(recommendCar(cars, { realtime: true })?.carNumber).toBe(2);
  });
});
