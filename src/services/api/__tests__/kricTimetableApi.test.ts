/**
 * kricTimetableApi Tests — KRIC 역사별 운행시각표(stationTimetable) provider.
 * 실제 네트워크 호출 금지: global.fetch mock.
 */
import {
  buildKricTimetableUrl,
  findKricStationCode,
  getKricStationTimetable,
  isKricApiKeyConfigured,
  normalizeKricTime,
  toKricDayCd,
} from '@/services/api/kricTimetableApi';
import { getKricTimetableLine } from '@/utils/timetableCoverage';

const SUIN = getKricTimetableLine('수인분당선')!;
const ORIGINAL_ENV_VALUE = process.env.EXPO_PUBLIC_KRIC_API_KEY;
// 테스트용 더미 값 (실제 자격 증명 아님)
const DUMMY = ['dummy', 'value'].join('-');

const setEnvKey = (v: string | undefined): void => {
  process.env.EXPO_PUBLIC_KRIC_API_KEY = v;
};

const mockFetchJson = (body: unknown, ok = true, status = 200): jest.Mock => {
  const fn = jest.fn().mockResolvedValue({
    ok,
    status,
    json: jest.fn().mockResolvedValue(body),
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
};

// 선릉 K215 기준: K209(청량리) 종착 = 상행, K272(인천) 종착 = 하행
const ROWS = [
  { trnNo: 'K1001', arvTm: '053000', dptTm: '053030', orgStinCd: 'K272', tmnStinCd: 'K209' },
  { trnNo: 'K1002', arvTm: '05:40:00', dptTm: '05:40:30', orgStinCd: 'K209', tmnStinCd: 'K272' },
  { trnNo: 'K1003', arvTm: null, dptTm: '24:30', orgStinCd: 'K209', tmnStinCd: 'K233' },
  { trnNo: 'K1004', arvTm: '0612', dptTm: '0613', orgStinCd: 'K272', tmnStinCd: 'BAD' },
];

describe('kricTimetableApi', () => {
  let warnSpy: jest.SpyInstance;
  beforeEach(() => {
    setEnvKey(DUMMY);
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    setEnvKey(ORIGINAL_ENV_VALUE);
    warnSpy.mockRestore();
  });

  describe('normalizeKricTime', () => {
    it.each([
      ['053000', '05:30:00'],
      ['05:30:00', '05:30:00'],
      ['05:30', '05:30:00'],
      ['0530', '05:30:00'],
      ['9:05', '09:05:00'],
      ['24:30', '00:30:00'],
      ['250500', '01:05:00'],
      [53000, '05:30:00'],
      ['53000', '05:30:00'],
      [930, '09:30:00'],
      [235959, '23:59:59'],
    ])('%p → %s', (raw, expected) => {
      expect(normalizeKricTime(raw)).toBe(expected);
    });

    it.each([[''], [null], [undefined], ['abc'], ['99:99'], ['12:61:00'], ['28:00'], ['1234567']])('invalid %p → null', (raw) => {
      expect(normalizeKricTime(raw)).toBeNull();
    });
  });

  it('maps app weekTag to KRIC dayCd (8=평일, 7=토, 9=휴일)', () => {
    expect(toKricDayCd('1')).toBe('8');
    expect(toKricDayCd('2')).toBe('7');
    expect(toKricDayCd('3')).toBe('9');
  });

  it('builds the stationTimetable URL with all parameters', () => {
    const url = new URL(buildKricTimetableUrl(DUMMY, SUIN, 'K215', '8'));
    expect(url.origin + url.pathname).toBe(
      'https://openapi.kric.go.kr/openapi/convenientInfo/stationTimetable'
    );
    expect(url.searchParams.get('serviceKey')).toBe(DUMMY);
    expect(url.searchParams.get('format')).toBe('json');
    expect(url.searchParams.get('railOprIsttCd')).toBe('KR');
    expect(url.searchParams.get('lnCd')).toBe('K1');
    expect(url.searchParams.get('stinCd')).toBe('K215');
    expect(url.searchParams.get('dayCd')).toBe('8');
  });

  it('finds fr_code for 수인분당선 stations (선릉 → K215), unknown → null', () => {
    expect(findKricStationCode('선릉', SUIN)).toBe('K215');
    expect(findKricStationCode('선릉역', SUIN)).toBe('K215');
    expect(findKricStationCode('없는역', SUIN)).toBeNull();
  });

  it('reports env presence (blank = absent)', () => {
    expect(isKricApiKeyConfigured()).toBe(true);
    setEnvKey('  ');
    expect(isKricApiKeyConfigured()).toBe(false);
  });

  it('does not call fetch when the env value is empty', async () => {
    setEnvKey('');
    const fetchMock = mockFetchJson({ body: ROWS });
    await expect(getKricStationTimetable('K215', SUIN, '8', '1')).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['body array', { header: {}, body: ROWS }],
    ['body.items.item', { response: { body: { items: { item: ROWS } } } }],
    ['items array', { items: ROWS }],
    ['top-level array', ROWS],
  ])('parses response shape: %s', async (_label, body) => {
    mockFetchJson(body);
    const up = await getKricStationTimetable('K215', SUIN, '8', '1');
    expect(up.map((r) => r.trainNo)).toEqual(['K1001']);
  });

  it('classifies direction, normalizes time, resolves names, drops uncomparable codes', async () => {
    mockFetchJson({ body: ROWS });
    const down = await getKricStationTimetable('K215', SUIN, '8', '2');
    expect(down).toEqual([
      {
        trainNo: 'K1002',
        arrivalTime: '05:40:00',
        departureTime: '05:40:30',
        originStationName: '청량리',
        destinationName: '인천',
        direction: '2',
      },
      {
        trainNo: 'K1003',
        arrivalTime: '00:30:00', // arvTm 없음 → dptTm, 24:30 → 00:30
        departureTime: '00:30:00',
        originStationName: '청량리',
        destinationName: expect.any(String),
        direction: '2',
      },
    ]);
    // 'BAD' 종착 코드 1건 → warn 1회
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('unknown terminal fr_code → empty destinationName (not the raw code)', async () => {
    mockFetchJson({ body: [{ trnNo: 'X', arvTm: '060000', dptTm: '060000', orgStinCd: 'K999', tmnStinCd: 'K998' }] });
    const down = await getKricStationTimetable('K215', SUIN, '8', '2');
    expect(down[0]?.destinationName).toBe('');
    expect(down[0]?.originStationName).toBe('');
  });

  it('returns [] on HTTP error', async () => {
    mockFetchJson({}, false, 500);
    await expect(getKricStationTimetable('K215', SUIN, '8', '1')).resolves.toEqual([]);
  });

  it('returns [] on network rejection / abort', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('aborted')) as unknown as typeof fetch;
    await expect(getKricStationTimetable('K215', SUIN, '8', '1')).resolves.toEqual([]);
  });

  it('returns [] on unparseable body', async () => {
    mockFetchJson({ resultCode: 'ERR', message: 'invalid' });
    await expect(getKricStationTimetable('K215', SUIN, '8', '1')).resolves.toEqual([]);
  });

  it('passes an AbortSignal (10s timeout)', async () => {
    const fetchMock = mockFetchJson({ body: ROWS });
    await getKricStationTimetable('K215', SUIN, '8', '1');
    expect(fetchMock.mock.calls[0][1]?.signal).toBeDefined();
  });
});
