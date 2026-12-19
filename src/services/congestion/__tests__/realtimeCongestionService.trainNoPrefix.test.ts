/**
 * Train-number prefix mismatch (2026-12-19 13:16 같은 분 실측 축약본): congestion
 * API line 2 numbers always start with 2, arrival/position numbers with 2·3·8
 * (main) or 1·5 (branches); line 4 congestion 6xxx = arrival 4xxx.
 */
import { appTrainId, liveSnapshot } from '@/__tests__/congestionTestUtils';
import { matchTrainCongestion } from '@/services/congestion/realtimeCongestionService';
import {
  congestionMatchKey,
  parseCongestionResponse,
} from '@/services/api/seoulMetroCongestionApi';
import { CongestionLevel, RealtimeTrainCongestion } from '@/models/congestion';
import fixture from '@/services/api/__tests__/__fixtures__/congestion/trainno-prefix-1316.json';
import line5Fixture from '@/services/api/__tests__/__fixtures__/congestion/line5.json';
import line7Fixture from '@/services/api/__tests__/__fixtures__/congestion/line7.json';

const NOW = new Date('2026-12-19T13:16:30+09:00').getTime();
/** line 4 fixture 4069 was observed 13:10:03 — within the 5-minute window at 13:14:30. */
const NOW4 = new Date('2026-12-19T13:14:30+09:00').getTime();

const parse = (payload: unknown, line: '2' | '4' | '5' | '7'): RealtimeTrainCongestion[] => {
  const trains = parseCongestionResponse(payload, line);
  if (!trains) throw new Error('fixture must parse');
  return trains;
};

const line2 = liveSnapshot(parse(fixture.congestionLine2, '2'));
const line4 = liveSnapshot(parse(fixture.congestionLine4, '4'));

const arrivalId = (btrainNo: string): string => {
  const row = fixture.arrivalLine2Seolleung.find((r) => r.btrainNo === btrainNo);
  if (!row) throw new Error(`no arrival row ${btrainNo}`);
  return appTrainId(row.btrainNo, row.statnId);
};

const summaryOf = (match: ReturnType<typeof matchTrainCongestion>) =>
  match.status === 'measured' ? match.summary : null;

describe('congestionMatchKey', () => {
  it('line 2: last 3 digits so 2·3·8·1·5 prefixes meet the congestion 2xxx number', () => {
    expect(['2171', '3171', '8171', 'S2171'].map((n) => congestionMatchKey('2', n))).toEqual(['171', '171', '171', '171']);
    expect(congestionMatchKey('2', '1583')).toBe(congestionMatchKey('2', '2583'));
  });

  it('line 4: leading 6 maps to 4, other numbers unchanged', () => {
    expect(congestionMatchKey('4', '6572')).toBe('4572');
    expect(congestionMatchKey('4', '4572')).toBe('4572');
    expect(congestionMatchKey('4', '4069')).toBe('4069');
  });

  it('lines 5·7: digit part only (exact matching kept)', () => {
    expect(congestionMatchKey('5', 'S5164')).toBe('5164');
    expect(congestionMatchKey('7', '7392')).toBe('7392');
    expect(congestionMatchKey('5', '6164')).toBe('6164');
  });
});

describe('matchTrainCongestion — line 2 prefix mismatch (fixture)', () => {
  it('선릉 외선 3171 (arrival) matches congestion 2171 with its measured rates', () => {
    const summary = summaryOf(matchTrainCongestion(line2, arrivalId('3171'), 'down', NOW));
    expect(summary?.trainId).toBe('2171');
    expect(summary?.direction).toBe('down');
    expect(summary?.cars.map((c) => c.rate)).toEqual([130.2, 150.39, 138.36, 145.6, 160.58, 171.78, 163.38, 142.63, 122.8, 105.8]);
  });

  it('3173·3198 (3xxx) and exact 2200 on the same 선릉 board are all measured', () => {
    expect(summaryOf(matchTrainCongestion(line2, arrivalId('3173'), 'down', NOW))?.trainId).toBe('2173');
    expect(summaryOf(matchTrainCongestion(line2, arrivalId('3198'), 'up', NOW))?.trainId).toBe('2198');
    expect(summaryOf(matchTrainCongestion(line2, arrivalId('2200'), 'up', NOW))?.trainId).toBe('2200');
  });

  it('8178 (아현 내선) and branch 1583 (신설동) match 2178 / 2583', () => {
    expect(summaryOf(matchTrainCongestion(line2, appTrainId('8178', '1002000242'), 'up', NOW))?.trainId).toBe('2178');
    expect(summaryOf(matchTrainCongestion(line2, appTrainId('1583', '1002002501'), 'down', NOW))?.trainId).toBe('2583');
  });

  it('a train absent from the congestion API stays notMeasured (2155, position 2182)', () => {
    expect(matchTrainCongestion(line2, appTrainId('2155', '1002000220'), 'down', NOW)).toEqual({ status: 'notMeasured' });
    expect(matchTrainCongestion(line2, appTrainId('2182', '1002000220'), 'down', NOW)).toEqual({ status: 'notMeasured' });
  });
});

describe('matchTrainCongestion — key collisions', () => {
  const [base] = line2.trains;
  if (!base) throw new Error('fixture must have trains');
  const twin = (trainNo: string, direction: 'up' | 'down' | null): RealtimeTrainCongestion => ({
    ...base,
    trainNo,
    rawTrainNo: trainNo,
    direction,
  });

  it('narrows several key matches by direction', () => {
    const snapshot = liveSnapshot([twin('2171', 'down'), twin('3171', 'up')]);
    expect(summaryOf(matchTrainCongestion(snapshot, appTrainId('3171'), 'down', NOW))?.trainId).toBe('2171');
    expect(summaryOf(matchTrainCongestion(snapshot, appTrainId('3171'), 'up', NOW))?.trainId).toBe('3171');
  });

  it('unavailable (not notMeasured) when direction cannot pick exactly one', () => {
    const sameDirection = liveSnapshot([twin('2171', 'down'), twin('3171', 'down')]);
    expect(matchTrainCongestion(sameDirection, appTrainId('3171'), 'down', NOW)).toEqual({ status: 'unavailable' });
    const noDirection = liveSnapshot([twin('2171', null), twin('3171', null)]);
    expect(matchTrainCongestion(noDirection, appTrainId('3171'), 'down', NOW)).toEqual({ status: 'unavailable' });
    expect(matchTrainCongestion(sameDirection, appTrainId('3171'), undefined, NOW)).toEqual({ status: 'unavailable' });
  });
});

describe('matchTrainCongestion — line 4 6xxx ↔ 4xxx (fixture)', () => {
  it('arrival 4572 (동작 상행) matches congestion 6572 (동작→이촌 상행)', () => {
    const summary = summaryOf(matchTrainCongestion(line4, appTrainId('4572', '1004000432'), 'up', NOW4));
    expect(summary?.trainId).toBe('6572');
    expect(summary?.cars.every((c) => c.congestionLevel !== null)).toBe(true);
  });

  it('exact 4069 still matches; 4999 stays notMeasured', () => {
    expect(summaryOf(matchTrainCongestion(line4, appTrainId('4069', '1004000433'), 'down', NOW4))?.trainId).toBe('4069');
    expect(matchTrainCongestion(line4, appTrainId('4999', '1004000433'), 'down', NOW4)).toEqual({ status: 'notMeasured' });
  });
});

describe('matchTrainCongestion — lines 5·7 regression (exact matching)', () => {
  it('every fixture train matches itself and a foreign number does not', () => {
    for (const [payload, line] of [[line5Fixture, '5'], [line7Fixture, '7']] as const) {
      const trains = parse(payload, line);
      const snapshot = liveSnapshot(trains);
      const now = Math.max(...trains.map((t) => t.observedAt.getTime()));
      const measuredOrUnavailable = trains.map((t) => matchTrainCongestion(snapshot, appTrainId(t.rawTrainNo), t.direction ?? 'up', now).status);
      expect(measuredOrUnavailable).not.toContain('notMeasured');
      expect(matchTrainCongestion(snapshot, appTrainId('9999'), 'up', now)).toEqual({ status: 'notMeasured' });
    }
  });

  it('a line 5 number differing only in the first digit does not match', () => {
    const [first] = parse(line5Fixture, '5');
    if (!first) throw new Error('line5 fixture empty');
    const other = `9${first.trainNo.slice(1)}`;
    const snapshot = liveSnapshot([first]);
    expect(matchTrainCongestion(snapshot, other, 'up', first.observedAt.getTime())).toEqual({ status: 'notMeasured' });
  });
});

it('levels are untouched: 150.39% car stays CROWDED', () => {
  const summary = summaryOf(matchTrainCongestion(line2, arrivalId('3171'), 'down', NOW));
  expect(summary?.cars.find((c) => c.rate === 150.39)?.congestionLevel).toBe(CongestionLevel.CROWDED);
});
