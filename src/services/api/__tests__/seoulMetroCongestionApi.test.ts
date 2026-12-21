/**
 * seoulMetroCongestionApi — 서울교통공사 실시간 혼잡도 (data.go.kr B553766/congestion)
 * Network is always mocked: no real API call in tests.
 */
import { appTrainId } from '@/__tests__/congestionTestUtils';
import { matchTrainCongestion } from '@/services/congestion/realtimeCongestionService';
import {
  fetchLineCongestion,
  parseCongestionResponse,
  levelFromRate,
  normalizeTrainNo,
  normalizeServiceKey,
  isCongestionApiLine,
  __resetCongestionApiStateForTests,
  getCongestionDailyCallStats,
} from '@/services/api/seoulMetroCongestionApi';
import { CongestionLevel } from '@/models/congestion';
import { REALTIME_CONGESTION_POLL_MS } from '@/hooks/useRealtimeTrainCongestion';
import line2Fixture from './__fixtures__/congestion/line2.json';
import line4Fixture from './__fixtures__/congestion/line4.json';
import line5Fixture from './__fixtures__/congestion/line5.json';
import line7Fixture from './__fixtures__/congestion/line7.json';

const FAKE_KEY = 'FAKE+KEY/with==specials';
const ENV_NAME = 'EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY';

type FetchMock = jest.Mock<Promise<unknown>, [string, { signal?: AbortSignal }?]>;

const okResponse = (body: unknown): unknown => ({
  ok: true,
  status: 200,
  text: async (): Promise<string> => (typeof body === 'string' ? body : JSON.stringify(body)),
});

const errorResponse = (status: number, body: unknown): unknown => ({
  ok: false,
  status,
  text: async (): Promise<string> => JSON.stringify(body),
});

const singleItemPayload = (): unknown => {
  const copy = JSON.parse(JSON.stringify(line7Fixture));
  copy.response.body.items.item = copy.response.body.items.item[0];
  copy.response.body.totalCount = 1;
  return copy;
};

let fetchMock: FetchMock;
let warnSpy: jest.SpyInstance;
let errorSpy: jest.SpyInstance;
let otherLogSpies: jest.SpyInstance[] = [];

const allLogText = (): string =>
  [...warnSpy.mock.calls, ...errorSpy.mock.calls, ...otherLogSpies.flatMap((spy) => spy.mock.calls)]
    .map((args: unknown[]) => args.map((a) => (a instanceof Error ? a.message : String(a))).join(' '))
    .join('\n');

beforeEach(() => {
  __resetCongestionApiStateForTests();
  process.env[ENV_NAME] = FAKE_KEY;
  fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  otherLogSpies = (['log', 'info', 'debug'] as const).map((method) =>
    jest.spyOn(console, method).mockImplementation(() => undefined)
  );
});

afterEach(() => {
  delete process.env[ENV_NAME];
  warnSpy.mockRestore();
  errorSpy.mockRestore();
  otherLogSpies.forEach((spy) => spy.mockRestore());
  jest.useRealTimers();
});

describe('levelFromRate', () => {
  it.each([
    [0, CongestionLevel.LOW],
    [80, CongestionLevel.LOW],
    [80.01, CongestionLevel.MODERATE],
    [130, CongestionLevel.MODERATE],
    [130.01, CongestionLevel.HIGH],
    [149.99, CongestionLevel.HIGH],
    [150, CongestionLevel.CROWDED],
    [200, CongestionLevel.CROWDED],
  ])('rate %p → %p', (rate, level) => {
    expect(levelFromRate(rate)).toBe(level);
  });
});

describe('parseCongestionResponse level from rate', () => {
  const payload = (cars: Record<string, unknown>): unknown => {
    const copy = JSON.parse(JSON.stringify(line7Fixture));
    const item = copy.response.body.items.item[0];
    for (let n = 1; n <= 10; n += 1) {
      delete item['congRateScar' + n];
      delete item['congGradScar' + n];
    }
    Object.assign(item, cars);
    copy.response.body.items.item = item;
    return copy;
  };

  it('classifies by rate even when grade "1" carries 141%', () => {
    const cars = parseCongestionResponse(payload({ congRateScar1: 141, congGradScar1: '1' }), '7')?.[0]?.cars;
    expect(cars?.[0]).toEqual({ carNumber: 1, rate: 141, level: CongestionLevel.HIGH, rawGrade: '1' });
  });

  it('classifies when grade is missing', () => {
    const cars = parseCongestionResponse(payload({ congRateScar1: 160 }), '7')?.[0]?.cars;
    expect(cars?.[0]?.level).toBe(CongestionLevel.CROWDED);
    expect(cars?.[0]?.rawGrade).toBeNull();
  });

  it('keeps level null when rate is null', () => {
    const cars = parseCongestionResponse(payload({ congRateScar1: 50, congRateScar2: null, congGradScar2: '2', congRateScar3: 60 }), '7')?.[0]?.cars;
    expect(cars?.[1]?.level).toBeNull();
  });
});

describe('normalizeTrainNo / isCongestionApiLine', () => {
  it('keeps only the digit part of the train number', () => {
    expect(normalizeTrainNo('S7392')).toBe('7392');
    expect(normalizeTrainNo('2456')).toBe('2456');
    expect(normalizeTrainNo(' 0456 ')).toBe('456');
    expect(normalizeTrainNo('')).toBe('');
  });

  it('accepts only lines 2·4·5·7', () => {
    expect(['2', '4', '5', '7'].every(isCongestionApiLine)).toBe(true);
    expect(['1', '3', '6', '8', '9', '1002', ''].some(isCongestionApiLine)).toBe(false);
  });
});

describe('parseCongestionResponse', () => {
  it('parses an item array (line 2) with inOutSe direction and 10 cars', () => {
    const trains = parseCongestionResponse(line2Fixture, '2');
    expect(trains).toHaveLength(3);
    const first = trains?.[0];
    expect(first?.lineId).toBe('2');
    expect(first?.trainNo).toBe('2456');
    expect(first?.rawTrainNo).toBe('2456');
    expect(first?.direction).toBe('down'); // inOutSe "1" = 외선
    expect(first?.nowStationName).toBe('뚝섬');
    expect(first?.nowStationCode).toBe('0210');
    expect(first?.nextStationName).toBe('한양대');
    expect(first?.cars).toHaveLength(10);
    expect(first?.cars[2]).toEqual({ carNumber: 3, rate: 5.23, level: CongestionLevel.LOW, rawGrade: expect.anything() });
    expect(first?.observedAt.toISOString()).toBe('2026-12-18T16:07:10.000Z');
  });

  it('maps upbdnbCd for non-line-2 lines ("0" up, "1" down)', () => {
    const trains = parseCongestionResponse(line4Fixture, '4');
    expect(trains?.map((t) => t.direction)).toEqual(['up', 'down', 'down']);
    expect(trains?.[1]?.trainNo).toBe('3219');
  });

  it('parses a single object item and trims 8-car trains to 8 cars', () => {
    const trains = parseCongestionResponse(singleItemPayload(), '7');
    expect(trains).toHaveLength(1);
    expect(trains?.[0]?.trainNo).toBe('7392');
    expect(trains?.[0]?.rawTrainNo).toBe('S7392');
    expect(trains?.[0]?.cars).toHaveLength(8);
  });

  it('parses line 5 (S-prefixed, 8 cars, up)', () => {
    const trains = parseCongestionResponse(line5Fixture, '5');
    expect(trains?.map((t) => t.trainNo)).toEqual(['5688', '5723']);
    expect(trains?.every((t) => t.cars.length === 8)).toBe(true);
    expect(trains?.[0]?.direction).toBe('up');
  });

  it('returns [] for empty items', () => {
    const empty = { response: { header: { resultCode: '00' }, body: { items: '', totalCount: 0 } } };
    expect(parseCongestionResponse(empty, '2')).toEqual([]);
    const emptyObj = { response: { header: { resultCode: '00' }, body: { items: { item: [] }, totalCount: 0 } } };
    expect(parseCongestionResponse(emptyObj, '2')).toEqual([]);
  });

  it('returns null for a non-"00" resultCode or an OpenAPI error envelope', () => {
    expect(parseCongestionResponse({ response: { header: { resultCode: '30' } } }, '2')).toBeNull();
    expect(
      parseCongestionResponse(
        { OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'SERVICE ERROR', returnReasonCode: '30' } } },
        '2'
      )
    ).toBeNull();
    expect(parseCongestionResponse('not-an-object', '2')).toBeNull();
  });

  it('drops trains whose cars are all null', () => {
    const copy = JSON.parse(JSON.stringify(line2Fixture));
    const item = copy.response.body.items.item[0];
    for (let i = 1; i <= 10; i += 1) {
      item[`congRateScar${i}`] = null;
      item[`congGradScar${i}`] = null;
    }
    const trains = parseCongestionResponse(copy, '2');
    expect(trains?.map((t) => t.trainNo)).toEqual(['2499', '2509']);
  });
});

describe('fetchLineCongestion', () => {
  it('does not call the network and returns null when the key is missing (warns once)', async () => {
    delete process.env[ENV_NAME];
    await expect(fetchLineCongestion('2')).resolves.toBeNull();
    await expect(fetchLineCongestion('4')).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('calls getLine{n} with an URL-encoded serviceKey, JSON and numOfRows=1000', async () => {
    fetchMock.mockResolvedValue(okResponse(line2Fixture));
    const result = await fetchLineCongestion('2');
    expect(result?.source).toBe('live');
    expect(result?.trains).toHaveLength(3);
    const url = fetchMock.mock.calls[0]?.[0] ?? '';
    expect(url.startsWith('https://apis.data.go.kr/B553766/congestion/getLine2?')).toBe(true);
    expect(url).toContain(`serviceKey=${encodeURIComponent(FAKE_KEY)}`);
    expect(url).toContain('dataType=JSON');
    expect(url).toContain('numOfRows=1000');
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeDefined();
  });

  it('serves repeat requests within 30s from cache (1 network call), refetches after', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-19T08:00:00+09:00'));
    fetchMock.mockResolvedValue(okResponse(line2Fixture));
    await fetchLineCongestion('2');
    jest.setSystemTime(new Date('2026-12-19T08:00:29+09:00'));
    await fetchLineCongestion('2');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    jest.setSystemTime(new Date('2026-12-19T08:00:31+09:00'));
    await fetchLineCongestion('2');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shares one in-flight request between concurrent callers of the same line', async () => {
    fetchMock.mockResolvedValue(okResponse(line4Fixture));
    const [a, b] = await Promise.all([fetchLineCongestion('4'), fetchLineCongestion('4')]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });

  it('aborts after 10s and falls back to the last successful data', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-19T08:00:00+09:00'));
    fetchMock.mockResolvedValueOnce(okResponse(line2Fixture));
    const first = await fetchLineCongestion('2');
    expect(first?.trains).toHaveLength(3);

    jest.setSystemTime(new Date('2026-12-19T08:01:00+09:00'));
    fetchMock.mockImplementationOnce(
      (_url: string, init?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
        })
    );
    const pending = fetchLineCongestion('2');
    jest.advanceTimersByTime(10_000);
    await expect(pending).resolves.toEqual({ trains: first?.trains, source: 'fallback' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('P3-1: 30s polling with 500ms latency issues a new request every 30s (300s → 10±1 fetches)', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-19T08:00:00+09:00'));
    fetchMock.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(okResponse(line2Fixture)), 500))
    );
    const poll = (): void => {
      void fetchLineCongestion('2');
    };
    poll();
    const intervalId = setInterval(poll, 30_000);
    for (let elapsed = 0; elapsed < 300_000; elapsed += 500) {
      await jest.advanceTimersByTimeAsync(500);
    }
    clearInterval(intervalId);
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(9);
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(11);
  });

  it('P3-1b: poll interval with timer jitter (0–30ms) still issues a new request on all 11 polls', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-19T08:00:00+09:00'));
    fetchMock.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(okResponse(line2Fixture)), 500))
    );
    const jitter = [0, 20, 10, 25, 5, 30, 0, 15, 10, 20, 5];
    for (let k = 0; k < jitter.length; k += 1) {
      const target = REALTIME_CONGESTION_POLL_MS * k + (jitter[k] ?? 0);
      await jest.advanceTimersByTimeAsync(target - (Date.now() - new Date('2026-12-19T08:00:00+09:00').getTime()));
      void fetchLineCongestion('2');
    }
    await jest.advanceTimersByTimeAsync(500);
    expect(fetchMock).toHaveBeenCalledTimes(11);
  });

  it('P3-1: still serves from cache when re-requested less than 30s after the request started', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-19T08:00:00+09:00'));
    fetchMock.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(okResponse(line2Fixture)), 500))
    );
    const first = fetchLineCongestion('2');
    await jest.advanceTimersByTimeAsync(500);
    await first;
    await jest.advanceTimersByTimeAsync(29_000);
    await fetchLineCongestion('2');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('P3-2: the last-success fallback expires 5 minutes after the snapshot was received', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-19T08:00:00+09:00'));
    fetchMock.mockResolvedValueOnce(okResponse(line2Fixture));
    const first = await fetchLineCongestion('2');
    expect(first?.trains).toHaveLength(3);

    fetchMock.mockResolvedValue(errorResponse(500, { response: { header: { resultCode: '99' } } }));
    jest.setSystemTime(new Date('2026-12-19T08:04:59+09:00'));
    await expect(fetchLineCongestion('2')).resolves.toEqual({ trains: first?.trains, source: 'fallback' });
    jest.setSystemTime(new Date('2026-12-19T08:05:01+09:00'));
    await expect(fetchLineCongestion('2')).resolves.toBeNull();
  });

  it('QA P2: an error poll within 5 min of a success is a fallback, so an absent train is unavailable', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-19T08:00:00+09:00'));
    fetchMock.mockResolvedValueOnce(okResponse(line2Fixture));
    const first = await fetchLineCongestion('2');
    expect(first?.source).toBe('live');
    fetchMock.mockResolvedValueOnce(errorResponse(500, {}));
    jest.setSystemTime(new Date('2026-12-19T08:00:31+09:00'));
    const second = await fetchLineCongestion('2');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(second?.source).toBe('fallback');
    expect(matchTrainCongestion(second, appTrainId('9999', '1002000222'), 'up', Date.now())).toEqual({
      status: 'unavailable',
    });
  });

  it('P3-6: logs only the reason code and a fixed category, never the server errMsg', async () => {
    const echo = (code: string): unknown =>
      errorResponse(401, {
        OpenAPI_ServiceResponse: {
          cmmMsgHeader: { errMsg: `SERVICE ERROR key=${FAKE_KEY} enc=${encodeURIComponent(FAKE_KEY)}`, returnReasonCode: code },
        },
      });
    fetchMock.mockResolvedValueOnce(echo('30'));
    await expect(fetchLineCongestion('7')).resolves.toBeNull();
    __resetCongestionApiStateForTests();
    fetchMock.mockResolvedValueOnce(echo(`30 ${FAKE_KEY}`));
    await expect(fetchLineCongestion('4')).resolves.toBeNull();
    __resetCongestionApiStateForTests();
    fetchMock.mockResolvedValueOnce(
      okResponse(`<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>${FAKE_KEY}</errMsg><returnReasonCode>${FAKE_KEY}</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>`)
    );
    await expect(fetchLineCongestion('2')).resolves.toBeNull();

    const logs = allLogText();
    expect(logs).toContain('reason=30 SERVICE_KEY_IS_NOT_REGISTERED_ERROR');
    expect(logs).not.toContain('SERVICE ERROR');
    expect(logs).not.toContain(FAKE_KEY);
    expect(logs).not.toContain(encodeURIComponent(FAKE_KEY));
    expect(logs).not.toContain('FAKE');
  });

  it('returns null on failure with no cache, and never logs the key', async () => {
    fetchMock.mockImplementationOnce(async (url: string) => {
      throw new Error(`network down for ${url}`);
    });
    await expect(fetchLineCongestion('5')).resolves.toBeNull();

    __resetCongestionApiStateForTests();
    fetchMock.mockResolvedValueOnce(
      errorResponse(401, {
        OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'SERVICE ERROR', returnReasonCode: '30' } },
      })
    );
    await expect(fetchLineCongestion('7')).resolves.toBeNull();

    __resetCongestionApiStateForTests();
    fetchMock.mockResolvedValueOnce(
      okResponse('<OpenAPI_ServiceResponse><cmmMsgHeader><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>')
    );
    await expect(fetchLineCongestion('2')).resolves.toBeNull();

    const logs = allLogText();
    expect(logs.length).toBeGreaterThan(0);
    expect(logs).not.toContain(FAKE_KEY);
    expect(logs).not.toContain(encodeURIComponent(FAKE_KEY));
    expect(logs).not.toContain('serviceKey');
  });
});

describe('serviceKey 정규화 (Encoding/Decoding 키 모두 1회 인코딩)', () => {
  const DECODED = 'ab+cd/ef==';
  const ENCODED_ONCE = 'ab%2Bcd%2Fef%3D%3D';
  const requestedKeyParam = async (injected: string): Promise<string> => {
    process.env[ENV_NAME] = injected;
    fetchMock.mockResolvedValueOnce(okResponse(singleItemPayload()));
    await fetchLineCongestion('7');
    const url = String(fetchMock.mock.calls[0]?.[0]);
    return (url.split('serviceKey=')[1] ?? '').split('&')[0] ?? '';
  };

  it('Encoding 형태 키(%2B %2F %3D) → %25 없이 정확히 1회 인코딩', async () => {
    const param = await requestedKeyParam(ENCODED_ONCE);
    expect(param).not.toContain('%25');
    expect(param).toBe(ENCODED_ONCE);
  });

  it('Decoding 형태 키(+ / =) → 같은 1회 인코딩 값', async () => {
    expect(await requestedKeyParam(DECODED)).toBe(ENCODED_ONCE);
  });

  it('decode 실패 시퀀스(%E0%A4%A) → throw 없이 원문 기반 요청', async () => {
    const bad = 'bad%E0%A4%A';
    expect(normalizeServiceKey(bad)).toBe(bad);
    const param = await requestedKeyParam(bad);
    expect(param).toBe(encodeURIComponent(bad));
  });

  it('요청 중 어떤 console 레벨에도 키가 찍히지 않는다', async () => {
    await requestedKeyParam(ENCODED_ONCE);
    const logs = allLogText();
    expect(logs).not.toContain(ENCODED_ONCE);
    expect(logs).not.toContain(DECODED);
  });
});

describe('daily call counter (observability only)', () => {
  const count = (): number => getCongestionDailyCallStats().total;

  it('counts only requests that hit the network — cache hits and shared in-flight are not counted', async () => {
    fetchMock.mockResolvedValue(okResponse(singleItemPayload()));
    const before = count();
    await Promise.all([fetchLineCongestion('7'), fetchLineCongestion('7')]);
    await fetchLineCongestion('7');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(count() - before).toBe(1);
    expect(getCongestionDailyCallStats().byEndpoint.getLine7).toBeGreaterThanOrEqual(1);
  });

  it('does not count when the key is missing (no network)', async () => {
    delete process.env[ENV_NAME];
    const before = count();
    await fetchLineCongestion('7');
    expect(count() - before).toBe(0);
  });

  it('counts a failed network request too', async () => {
    fetchMock.mockRejectedValue(new Error('down'));
    const before = count();
    await fetchLineCongestion('5');
    expect(count() - before).toBe(1);
  });

  it('does not touch the Seoul realtime counter storage key', async () => {
    const { DAILY_CALL_STORAGE_KEY } = jest.requireActual('@/services/api/dailyCallCounter');
    expect(DAILY_CALL_STORAGE_KEY).toBe('@livemetro/seoulApiDailyCalls');
    const { CONGESTION_DAILY_CALL_STORAGE_KEY } = jest.requireActual('@/services/api/seoulMetroCongestionApi');
    expect(CONGESTION_DAILY_CALL_STORAGE_KEY).toBe('@livemetro/congestionApiDailyCalls');
  });
});

describe('P3: fetch rejecting with a key-bearing URL never leaks the key to console.warn', () => {
  it('error message/name/stack/cause containing the URL → no key in any warn arg', async () => {
    fetchMock.mockImplementationOnce(async (url: string) => {
      const err = new TypeError(`Network request failed for ${url}`);
      err.name = `TypeError ${url}`;
      throw err;
    });
    await expect(fetchLineCongestion('7')).resolves.toBeNull();
    const warnArgs = JSON.stringify(warnSpy.mock.calls);
    expect(warnSpy).toHaveBeenCalled();
    expect(warnArgs).not.toContain(FAKE_KEY);
    expect(warnArgs).not.toContain(encodeURIComponent(FAKE_KEY));
    expect(warnArgs).not.toContain('serviceKey');
    expect(warnArgs).not.toContain('FAKE');
  });
});
