/**
 * realtimeCongestionService — matches arrival-API train numbers to the
 * 서울교통공사 realtime congestion snapshot.
 */
import {
  getRealtimeTrainCongestion,
  isRealtimeCongestionLine,
  toTrainCongestionSummary,
} from '@/services/congestion/realtimeCongestionService';
import { fetchLineCongestion } from '@/services/api/seoulMetroCongestionApi';
import { CongestionLevel, RealtimeTrainCongestion } from '@/models/congestion';

jest.mock('@/services/api/seoulMetroCongestionApi', () => ({
  ...jest.requireActual('@/services/api/seoulMetroCongestionApi'),
  fetchLineCongestion: jest.fn(),
}));

const mockFetchLine = fetchLineCongestion as jest.MockedFunction<typeof fetchLineCongestion>;

const train = (overrides: Partial<RealtimeTrainCongestion> = {}): RealtimeTrainCongestion => ({
  lineId: '2',
  trainNo: '2145',
  rawTrainNo: '2145',
  direction: 'down',
  nowStationName: '강남',
  nowStationCode: '0222',
  nextStationName: '역삼',
  cars: [
    { carNumber: 1, rate: 20, level: CongestionLevel.LOW },
    { carNumber: 2, rate: 120, level: CongestionLevel.HIGH },
    { carNumber: 3, rate: null, level: null },
    { carNumber: 4, rate: 200, level: CongestionLevel.CROWDED },
  ],
  observedAt: new Date('2026-12-19T08:00:00+09:00'),
  ...overrides,
});

const NOW = new Date('2026-12-19T08:00:30+09:00');

beforeEach(() => {
  mockFetchLine.mockReset();
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('isRealtimeCongestionLine', () => {
  it('accepts lines 2·4·5·7 in any app/subwayId form', () => {
    expect(['2', '1002', '2호선', '4', '1004', '5', '1005', '7', '1007'].every(isRealtimeCongestionLine)).toBe(true);
    expect(['1', '1001', '3', '9', '인천2', 'gtx-a', ''].some(isRealtimeCongestionLine)).toBe(false);
  });
});

describe('getRealtimeTrainCongestion', () => {
  it('returns null for unsupported lines without any network call', async () => {
    await expect(getRealtimeTrainCongestion('1003', '3123')).resolves.toBeNull();
    await expect(getRealtimeTrainCongestion('인천2', '2145')).resolves.toBeNull();
    expect(mockFetchLine).not.toHaveBeenCalled();
  });

  it('matches the arrival btrainNo (subwayId lineId) by digit part', async () => {
    mockFetchLine.mockResolvedValue([train({ trainNo: '2146' }), train()]);
    const result = await getRealtimeTrainCongestion('1002', '2145');
    expect(mockFetchLine).toHaveBeenCalledWith('2');
    expect(result?.trainNo).toBe('2145');
  });

  it('matches S-prefixed line 5/7 trains against a plain arrival number', async () => {
    mockFetchLine.mockResolvedValue([train({ lineId: '5', trainNo: '5164', rawTrainNo: 'S5164' })]);
    await expect(getRealtimeTrainCongestion('1005', '5164')).resolves.toMatchObject({ rawTrainNo: 'S5164' });
    await expect(getRealtimeTrainCongestion('5', 'S5164')).resolves.toMatchObject({ rawTrainNo: 'S5164' });
  });

  it('P3-2: excludes trains observed more than 5 minutes before the lookup', async () => {
    const at = (iso: string): Date => new Date(iso);
    mockFetchLine.mockResolvedValue([train({ observedAt: at('2026-12-19T07:55:30+09:00') })]);
    await expect(getRealtimeTrainCongestion('2', '2145')).resolves.toMatchObject({ trainNo: '2145' });
    mockFetchLine.mockResolvedValue([train({ observedAt: at('2026-12-19T07:55:29+09:00') })]);
    await expect(getRealtimeTrainCongestion('2', '2145')).resolves.toBeNull();
  });

  it('P3-3: a train without API direction (성수지선 inOutSe null) still matches by train number', async () => {
    mockFetchLine.mockResolvedValue([train({ trainNo: '2494', rawTrainNo: '2494', direction: null })]);
    await expect(getRealtimeTrainCongestion('1002', '2494')).resolves.toMatchObject({
      trainNo: '2494',
      direction: null,
    });
  });

  it('returns null when the train is absent, the train number is empty or data is unavailable', async () => {
    mockFetchLine.mockResolvedValue([train()]);
    await expect(getRealtimeTrainCongestion('2', '9999')).resolves.toBeNull();
    await expect(getRealtimeTrainCongestion('2', '')).resolves.toBeNull();
    mockFetchLine.mockResolvedValue(null);
    await expect(getRealtimeTrainCongestion('2', '2145')).resolves.toBeNull();
  });
});

describe('toTrainCongestionSummary', () => {
  it('maps graded cars with rate, skips ungraded cars, derives the overall level', () => {
    const summary = toTrainCongestionSummary(train(), 'up');
    if (!summary) throw new Error('expected a summary');
    expect(summary.trainId).toBe('2145');
    expect(summary.lineId).toBe('2');
    expect(summary.direction).toBe('down');
    expect(summary.cars.map((c) => [c.carNumber, c.congestionLevel, c.rate])).toEqual([
      [1, CongestionLevel.LOW, 20],
      [2, CongestionLevel.HIGH, 120],
      [4, CongestionLevel.CROWDED, 200],
    ]);
    expect(summary.overallLevel).toBe(CongestionLevel.HIGH);
    expect(summary.lastUpdated.toISOString()).toBe('2026-12-18T23:00:00.000Z');
    expect(summary.reportCount).toBe(0);
  });

  it('falls back to the requested direction when the API has none', () => {
    expect(toTrainCongestionSummary(train({ direction: null }), 'up')?.direction).toBe('up');
    expect(toTrainCongestionSummary(train({ direction: null }))?.direction).toBe('up');
    expect(toTrainCongestionSummary(train({ direction: null }), 'down')?.direction).toBe('down');
  });

  it('P3-5: returns null when no car has a grade (rates only) instead of a LOW summary', () => {
    const ungraded = train({
      cars: [
        { carNumber: 1, rate: 150, level: null },
        { carNumber: 2, rate: 180, level: null },
      ],
    });
    expect(toTrainCongestionSummary(ungraded, 'up')).toBeNull();
  });
});

describe('toTrainCongestionSummary — D4 rate 0 (미측정) excluded from the overall level', () => {
  it('ignores rate-0 cars when grading the whole train', () => {
    const summary = toTrainCongestionSummary(
      train({
        cars: [
          { carNumber: 1, rate: 150, level: CongestionLevel.CROWDED },
          { carNumber: 2, rate: 0, level: CongestionLevel.LOW },
          { carNumber: 3, rate: 0, level: CongestionLevel.LOW },
          { carNumber: 4, rate: 0, level: CongestionLevel.LOW },
        ],
      }),
      'up'
    );
    expect(summary?.overallLevel).toBe(CongestionLevel.CROWDED);
    expect(summary?.cars).toHaveLength(4);
  });

  it('returns null when every car is unmeasured (rate 0)', () => {
    const summary = toTrainCongestionSummary(
      train({
        cars: [
          { carNumber: 1, rate: 0, level: CongestionLevel.LOW },
          { carNumber: 2, rate: 0, level: CongestionLevel.LOW },
        ],
      }),
      'up'
    );
    expect(summary).toBeNull();
  });
});
