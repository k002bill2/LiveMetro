/**
 * realtimeCongestionService — matches arrival-API train numbers to the
 * 서울교통공사 realtime congestion snapshot.
 */
import { appTrainId, fallbackSnapshot, liveSnapshot } from '@/__tests__/congestionTestUtils';
import {
  getRealtimeLineSnapshot,
  isRealtimeCongestionLine,
  matchTrainCongestion,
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

describe('getRealtimeLineSnapshot', () => {
  it('returns null for unsupported lines without any network call', async () => {
    await expect(getRealtimeLineSnapshot('1003')).resolves.toBeNull();
    await expect(getRealtimeLineSnapshot('인천2')).resolves.toBeNull();
    expect(mockFetchLine).not.toHaveBeenCalled();
  });

  it('fetches the normalized line once and passes the snapshot through', async () => {
    const snapshot = liveSnapshot([train()]);
    mockFetchLine.mockResolvedValue(snapshot);
    await expect(getRealtimeLineSnapshot('1002')).resolves.toBe(snapshot);
    expect(mockFetchLine).toHaveBeenCalledTimes(1);
    expect(mockFetchLine).toHaveBeenCalledWith('2');
  });
});

describe('matchTrainCongestion', () => {
  it('matches the arrival btrainNo by digit part → measured summary', () => {
    const match = matchTrainCongestion(liveSnapshot([train({ trainNo: '2146' }), train()]), '2145', 'down');
    expect(match.status).toBe('measured');
    expect(match.status === 'measured' ? match.summary.trainId : null).toBe('2145');
  });

  it('matches S-prefixed line 5/7 trains against a plain arrival number', () => {
    const snapshot = [train({ lineId: '5', trainNo: '5164', rawTrainNo: 'S5164' })];
    expect(matchTrainCongestion(liveSnapshot(snapshot), '5164', 'up').status).toBe('measured');
    expect(matchTrainCongestion(liveSnapshot(snapshot), 'S5164', 'up').status).toBe('measured');
  });

  it('notMeasured when the response is fine but the train is not in it (산곡 7114)', () => {
    expect(matchTrainCongestion(liveSnapshot([train()]), '9999', 'up')).toEqual({ status: 'notMeasured' });
    expect(matchTrainCongestion(liveSnapshot([]), '2145', 'up')).toEqual({ status: 'notMeasured' });
  });

  it('unavailable (never notMeasured) on error/no key, empty train number, stale or ungraded data', () => {
    expect(matchTrainCongestion(null, '2145', 'up')).toEqual({ status: 'unavailable' });
    expect(matchTrainCongestion(liveSnapshot([train()]), '', 'up')).toEqual({ status: 'unavailable' });
    const stale = train({ observedAt: new Date('2026-12-19T07:55:29+09:00') });
    expect(matchTrainCongestion(liveSnapshot([stale]), '2145', 'up')).toEqual({ status: 'unavailable' });
    const ungraded = train({ cars: [{ carNumber: 1, rate: 180, level: null }] });
    expect(matchTrainCongestion(liveSnapshot([ungraded]), '2145', 'up')).toEqual({ status: 'unavailable' });
  });

  it('fallback snapshot: absent train is unavailable (not notMeasured), present train stays measured', () => {
    const snapshot = fallbackSnapshot([train()]);
    expect(matchTrainCongestion(snapshot, appTrainId('9999', '1002000222'), 'down')).toEqual({ status: 'unavailable' });
    expect(matchTrainCongestion(snapshot, appTrainId('2145', '1002000222'), 'down').status).toBe('measured');
    const stale = fallbackSnapshot([train({ observedAt: new Date('2026-12-19T07:55:29+09:00') })]);
    expect(matchTrainCongestion(stale, '2145', 'down')).toEqual({ status: 'unavailable' });
  });

  it('P3-2: a train observed exactly 5 minutes before is still measured', () => {
    const edge = train({ observedAt: new Date('2026-12-19T07:55:30+09:00') });
    expect(matchTrainCongestion(liveSnapshot([edge]), '2145', 'up').status).toBe('measured');
  });

  it('matches the app Train.id form "train_{btrainNo}_{statnId}" by its btrainNo only', () => {
    expect(matchTrainCongestion(liveSnapshot([train()]), appTrainId('2145', '1002000222'), 'down').status).toBe('measured');
    expect(matchTrainCongestion(liveSnapshot([train()]), appTrainId('9999', '1002000222'), 'down')).toEqual({ status: 'notMeasured' });
  });

  it('P3-3: a train without API direction (성수지선) matches and takes the fallback direction', () => {
    const match = matchTrainCongestion(liveSnapshot([train({ trainNo: '2494', rawTrainNo: '2494', direction: null })]), '2494', 'down');
    expect(match.status === 'measured' ? match.summary.direction : null).toBe('down');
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
