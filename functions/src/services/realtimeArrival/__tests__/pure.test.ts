import { bucketOf } from '../bucket';
import { planFetchOffsetsSec, kstDateKey } from '../schedule';
import { MAX_ROWS, parseAllResponse } from '../parse';
import { ROW_FIELDS, groupRowsByBucket } from '../group';
import { CONSUMER_ROW_FIELDS } from './consumerRowFields';
import { normalizeStationKey } from '../stationKey';
import { tryConsumeBudget, blockBudgetForDay, createMemoryBudgetStore } from '../budget';

/** Build a Date for a KST wall-clock time (KST = UTC+9, no DST). */
const kst = (y: number, mo: number, d: number, h: number, mi: number): Date =>
  new Date(Date.UTC(y, mo - 1, d, h - 9, mi));

describe('bucketOf (contract v1 test vectors)', () => {
  it.each([
    ['강남', 'b08'],
    ['서울', 'b25'],
    ['잠실', 'b01'],
    ['홍대입구', 'b01'],
    ['시청', 'b02'],
    ['신도림', 'b39'],
    ['김포공항', 'b27'],
  ])('%s → %s', (name, bucket) => {
    expect(bucketOf(name)).toBe(bucket);
  });
});

describe('normalizeStationKey (contract v1.1 test vectors)', () => {
  it.each([
    ['천호(풍납토성)', '천호', 'b25'],
    ['군자(능동)', '군자', 'b45'],
    ['서울역', '서울', 'b25'],
    ['서울', '서울', 'b25'],
    [' 시청 ', '시청', 'b02'],
    ['강남역', '강남', 'b08'],
    ['역삼', '역삼', 'b12'],
    ['총신대입구(이수)', '총신대입구', 'b33'],
    ['오목교(목동운동장앞)', '오목교', 'b26'],
  ])('%s → %s (%s)', (input, key, bucket) => {
    expect(normalizeStationKey(input)).toBe(key);
    expect(bucketOf(normalizeStationKey(input))).toBe(bucket);
  });
});

describe('planFetchOffsetsSec (KST)', () => {
  it('peak morning 07:00 and 08:59 → [0, 30]', () => {
    expect(planFetchOffsetsSec(kst(2026, 11, 30, 7, 0))).toEqual([0, 30]);
    expect(planFetchOffsetsSec(kst(2026, 11, 30, 8, 59))).toEqual([0, 30]);
  });
  it('peak evening 18:00–19:59 → [0, 30]', () => {
    expect(planFetchOffsetsSec(kst(2026, 11, 30, 18, 0))).toEqual([0, 30]);
    expect(planFetchOffsetsSec(kst(2026, 11, 30, 19, 59))).toEqual([0, 30]);
  });
  it('off-peak even minute → [0], odd minute → []', () => {
    expect(planFetchOffsetsSec(kst(2026, 11, 30, 9, 0))).toEqual([0]);
    expect(planFetchOffsetsSec(kst(2026, 11, 30, 9, 1))).toEqual([]);
    expect(planFetchOffsetsSec(kst(2026, 11, 30, 5, 30))).toEqual([0]);
    expect(planFetchOffsetsSec(kst(2026, 11, 30, 20, 0))).toEqual([0]);
    expect(planFetchOffsetsSec(kst(2026, 11, 30, 0, 58))).toEqual([0]);
  });
  it('night [01:00, 05:30) → []', () => {
    expect(planFetchOffsetsSec(kst(2026, 11, 30, 1, 0))).toEqual([]);
    expect(planFetchOffsetsSec(kst(2026, 11, 30, 3, 0))).toEqual([]);
    expect(planFetchOffsetsSec(kst(2026, 11, 30, 5, 28))).toEqual([]);
  });
  it('one full KST day sums to exactly 945 calls', () => {
    const start = kst(2026, 11, 30, 0, 0).getTime();
    let total = 0;
    for (let m = 0; m < 1440; m++) {
      total += planFetchOffsetsSec(new Date(start + m * 60_000)).length;
    }
    expect(total).toBe(945);
  });
  it('kstDateKey uses the KST calendar day', () => {
    expect(kstDateKey(kst(2026, 12, 1, 0, 5))).toBe('20261201');
    expect(kstDateKey(kst(2026, 11, 30, 23, 59))).toBe('20261130');
  });
});

describe('parseAllResponse', () => {
  it('INFO-000 → ok with rows', () => {
    const rows = [{ statnNm: '강남', subwayId: '1002' }];
    const res = parseAllResponse({
      errorMessage: { status: 200, code: 'INFO-000', message: '정상 처리되었습니다.', total: 1 },
      realtimeArrivalList: rows,
    });
    expect(res).toEqual({ ok: true, rows });
  });
  it('top-level ERROR-337 → ok:false with code', () => {
    const res = parseAllResponse({
      status: 500,
      code: 'ERROR-337',
      message: '데이터요청은 일일 호출건수 최대 1000건을 넘을 수 없습니다. ',
      total: 0,
    });
    expect(res).toEqual({ ok: false, code: 'ERROR-337', message: expect.stringContaining('1000') });
  });
  it('errorMessage with non INFO-000 code → ok:false', () => {
    const res = parseAllResponse({ errorMessage: { code: 'ERROR-500', message: '서버 오류' } });
    expect(res).toEqual({ ok: false, code: 'ERROR-500', message: '서버 오류' });
  });
  it('errorMessage INFO-200 (no data, e.g. end of service) → ok with empty rows', () => {
    const res = parseAllResponse({
      errorMessage: { status: 200, code: 'INFO-200', message: '해당하는 데이터가 없습니다.', total: 0 },
    });
    expect(res).toEqual({ ok: true, rows: [] });
  });
  it('top-level INFO-200 → ok with empty rows', () => {
    const res = parseAllResponse({ status: 200, code: 'INFO-200', message: '해당하는 데이터가 없습니다.', total: 0 });
    expect(res).toEqual({ ok: true, rows: [] });
  });
  it('row count at MAX_ROWS → ok; one over → ok:false TOO_LARGE (#467)', () => {
    const body = (n: number): unknown => ({
      errorMessage: { status: 200, code: 'INFO-000', message: 'ok' },
      realtimeArrivalList: Array.from({ length: n }, () => ({ statnNm: '강남' })),
    });
    expect(parseAllResponse(body(MAX_ROWS)).ok).toBe(true);
    expect(parseAllResponse(body(MAX_ROWS + 1))).toEqual({ ok: false, code: 'TOO_LARGE', message: expect.any(String) });
  });
  it.each([null, 'x', 42, {}, { errorMessage: { code: 'INFO-000' } }, { realtimeArrivalList: [] }])(
    'unexpected shape %p → ok:false MALFORMED',
    (input) => {
      const res = parseAllResponse(input);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe('MALFORMED');
    },
  );
});

describe('bucket row allow-list (#467)', () => {
  it('ROW_FIELDS ⊇ every field a consumer reads', () => {
    expect(CONSUMER_ROW_FIELDS.filter((f) => !ROW_FIELDS.has(f))).toEqual([]);
  });
  it('drops fields outside the allow-list (paging keys and unknown upstream keys)', () => {
    const out = groupRowsByBucket([{ statnNm: '강남', subwayId: '1002', rowNum: 1, junk: 'x', __proto__x: 'y' }]);
    expect(out.get('b08')).toEqual({ 강남: [{ statnNm: '강남', subwayId: '1002' }] });
  });
  it('keeps only string values of allowed fields; drops number/boolean/null/array/object values but keeps the row', () => {
    const out = groupRowsByBucket([{
      statnNm: '강남', barvlDt: '60', arvlMsg2: '전역 출발', subwayId: 1002, btrainSttus: true,
      lstcarAt: null, arvlMsg3: [0, 0], recptnDt: { at: 'x' },
    }]);
    expect(out.get('b08')).toEqual({ 강남: [{ statnNm: '강남', barvlDt: '60', arvlMsg2: '전역 출발' }] });
  });
});

describe('groupRowsByBucket', () => {
  it('strips paging meta keys, trims statnNm and groups by bucket', () => {
    const rows = [
      { beginRow: null, endRow: null, curPage: null, pageRow: null, totalCount: 3, rowNum: 1, selectedCount: 3,
        statnNm: ' 강남 ', subwayId: '1002', barvlDt: '0' },
      { totalCount: 3, rowNum: 2, selectedCount: 3, statnNm: '강남', subwayId: '1002', barvlDt: '120' },
      { totalCount: 3, rowNum: 3, selectedCount: 3, statnNm: '잠실', subwayId: '1008' },
    ];
    const map = groupRowsByBucket(rows);
    expect(map.get('b08')).toEqual({
      강남: [
        { statnNm: ' 강남 ', subwayId: '1002', barvlDt: '0' },
        { statnNm: '강남', subwayId: '1002', barvlDt: '120' },
      ],
    });
    expect(map.get('b01')).toEqual({ 잠실: [{ statnNm: '잠실', subwayId: '1008' }] });
    expect(map.size).toBe(2);
  });
  it('merges 천호(풍납토성) and 천호 rows under one normalized key, keeping order', () => {
    const map = groupRowsByBucket([
      { statnNm: '천호(풍납토성)', subwayId: '1008', barvlDt: '60' },
      { statnNm: '천호', subwayId: '1005', barvlDt: '120' },
    ]);
    expect(map.get('b25')).toEqual({
      천호: [
        { statnNm: '천호(풍납토성)', subwayId: '1008', barvlDt: '60' },
        { statnNm: '천호', subwayId: '1005', barvlDt: '120' },
      ],
    });
    expect(map.size).toBe(1);
  });
  it('skips rows without a usable statnNm', () => {
    const map = groupRowsByBucket([{ subwayId: '1' }, { statnNm: '   ' }, null, 'x']);
    expect(map.size).toBe(0);
  });
  it('inherited Object property names as statnNm do not throw or leak (F-1)', () => {
    const inherited = ['constructor', '__proto__', 'toString', 'hasOwnProperty'];
    const rows = [
      ...inherited.map((statnNm) => ({ statnNm, subwayId: '1002' })),
      { statnNm: '강남', subwayId: '1002', barvlDt: '60' },
    ];
    const map = groupRowsByBucket(rows);
    expect(map.get('b08')).toEqual(expect.objectContaining({ 강남: [{ statnNm: '강남', subwayId: '1002', barvlDt: '60' }] }));
    const own = new Map<string, unknown>();
    map.forEach((stations) => Object.keys(stations).forEach((k) => own.set(k, stations[k])));
    expect([...own.keys()].sort()).toEqual(['constructor', 'hasOwnProperty', 'toString', '강남'].sort());
    for (const name of ['constructor', 'toString', 'hasOwnProperty']) {
      expect(own.get(name)).toEqual([{ statnNm: name, subwayId: '1002' }]);
    }
  });
  it('drops keys over 1,500 UTF-8 bytes, keeps the boundary and normal stations (R-1)', () => {
    const ascii1500 = 'a'.repeat(1500);
    const ascii1501 = 'a'.repeat(1501);
    const hangul500 = '가'.repeat(500);
    const hangul501 = '가'.repeat(501);
    const map = groupRowsByBucket([
      { statnNm: ascii1500, subwayId: '1' },
      { statnNm: ascii1501, subwayId: '1' },
      { statnNm: hangul500, subwayId: '1' },
      { statnNm: hangul501, subwayId: '1' },
      { statnNm: '강남', subwayId: '1002' },
    ]);
    const keys: string[] = [];
    map.forEach((stations) => keys.push(...Object.keys(stations)));
    expect(keys.sort()).toEqual([ascii1500, hangul500, '강남'].sort());
    expect(map.get('b08')).toEqual(expect.objectContaining({ 강남: [{ statnNm: '강남', subwayId: '1002' }] }));
  });
  it('skips Firestore-reserved __name__ style keys', () => {
    const map = groupRowsByBucket([{ statnNm: '__name__', subwayId: '1' }, { statnNm: '__x__', subwayId: '1' }]);
    expect(map.size).toBe(0);
  });
});

describe('budget guard', () => {
  it('increments calls and refuses at the limit', async () => {
    const store = createMemoryBudgetStore();
    expect(await tryConsumeBudget(store, '20261130', 2)).toBe(true);
    expect(await tryConsumeBudget(store, '20261130', 2)).toBe(true);
    expect(await tryConsumeBudget(store, '20261130', 2)).toBe(false);
    expect(store.peek('20261130')).toBe(2);
  });
  it('default limit is 950', async () => {
    const store = createMemoryBudgetStore({ '20261130': 949 });
    expect(await tryConsumeBudget(store, '20261130')).toBe(true);
    expect(await tryConsumeBudget(store, '20261130')).toBe(false);
  });
  it('separate KST days have separate budgets', async () => {
    const store = createMemoryBudgetStore({ '20261130': 950 });
    expect(await tryConsumeBudget(store, '20261201')).toBe(true);
  });
  it('blockBudgetForDay raises calls to 1000 so later calls are refused', async () => {
    const store = createMemoryBudgetStore({ '20261130': 10 });
    await blockBudgetForDay(store, '20261130');
    expect(store.peek('20261130')).toBe(1000);
    expect(await tryConsumeBudget(store, '20261130')).toBe(false);
  });
});
