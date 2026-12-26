/**
 * publicDataApi 지하철 공지(ntce) — 요청 주소·키·응답 봉투 처리.
 */
import notices from './__fixtures__/officialNotices.json';
import { publicDataApi } from '../publicDataApi';

const mockFetch = jest.fn();
const KEY = 'test-notice-key';
const originalKey = process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;

const rowsAt = (...times: string[]): (typeof notices)[number][] =>
  notices.filter((n) => times.includes(n.noftOcrnDt) && n.lineNmLst !== '');
const respond = (item: unknown, resultCode = '00'): void => {
  mockFetch.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      response: { header: { resultCode, resultMsg: 'x' }, body: { items: { item } } },
    }),
  });
};
/** 재시도 대기를 건너뛰고 결과(값 또는 오류)를 받는다. */
const settle = async <T>(run: () => Promise<T>): Promise<T | Error> => {
  const result = run().catch((e: Error) => e);
  await jest.advanceTimersByTimeAsync(20_000);
  return result;
};

describe('publicDataApi 공지', () => {
  // 싱글턴의 호출 간격 제한이 이어지므로 테스트마다 시계를 앞으로 보낸다.
  let clock = new Date('2026-12-10T08:55:00+09:00').getTime();

  beforeEach(() => {
    jest.useFakeTimers();
    clock += 2 * 60_000;
    jest.setSystemTime(clock);
    mockFetch.mockReset();
    global.fetch = mockFetch;
    process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY = KEY;
  });
  afterEach(() => {
    jest.useRealTimers();
    if (originalKey === undefined) delete process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;
    else process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY = originalKey;
  });

  it('getNtceList 를 dataType=JSON 과 data.go.kr 키로 한 번 부른다', async () => {
    respond(rowsAt('2026-12-10T08:53:24'));
    const alerts = await settle(() => publicDataApi.getActiveAlerts());
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const url = new URL(String(mockFetch.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe('https://apis.data.go.kr/B553766/ntce/getNtceList');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      serviceKey: KEY,
      numOfRows: '50',
      pageNo: '1',
      dataType: 'JSON',
    });
    expect(alerts).toMatchObject([{ lineName: '5호선', serviceStatus: 'suspended' }]);
  });

  it('item 이 객체 하나여도 읽는다', async () => {
    respond(rowsAt('2026-12-10T08:53:24')[0]);
    expect(await settle(() => publicDataApi.getAlerts())).toHaveLength(1);
  });

  it.each([[[]], [undefined], [null], ['']])('빈 item(%p)은 공지 없음이다', async (item) => {
    respond(item);
    expect(await settle(() => publicDataApi.getAlerts())).toEqual([]);
  });

  it('items 자체가 빈 문자열이어도 공지 없음이다', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ response: { header: { resultCode: '00' }, body: { items: '' } } }),
    });
    expect(await settle(() => publicDataApi.getAlerts())).toEqual([]);
  });

  it('HTTP 200 에 담긴 오류 코드는 실패다', async () => {
    respond([], '22');
    expect(await settle(() => publicDataApi.getAlerts())).toBeInstanceOf(Error);
  });

  it('HTTP 200 에 담긴 OpenAPI_ServiceResponse 봉투도 실패다', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        OpenAPI_ServiceResponse: { cmmMsgHeader: { returnReasonCode: '30' } },
      }),
    });
    expect(await settle(() => publicDataApi.getAlerts())).toBeInstanceOf(Error);
  });

  it('403 은 실패다', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
    expect(await settle(() => publicDataApi.getAlerts())).toBeInstanceOf(Error);
  });

  it('네트워크 오류 메시지에 키나 주소를 남기지 않는다', async () => {
    mockFetch.mockRejectedValue(new TypeError(`failed https://apis.data.go.kr/?serviceKey=${KEY}`));
    const error = await settle(() => publicDataApi.getAlerts());
    expect(String(error)).not.toContain(KEY);
    expect(String(error)).not.toContain('https://');
    expect(error).toBeInstanceOf(Error);
  });

  it.each([[undefined], [''], ['  ']])('키가 %p 이면 부르지 않고 실패한다', async (key) => {
    if (key === undefined) delete process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;
    else process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY = key;
    expect(await settle(() => publicDataApi.getAlerts())).toBeInstanceOf(Error);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('노선 조회는 이름이 정확히 같은 노선의 현재 공지만 준다', async () => {
    const [row] = rowsAt('2026-12-10T08:53:24');
    const incheon = { ...row, noftTtl: '인천1호선 운행 중단', lineNmLst: '인천1호선' };
    respond([row, incheon, ...rowsAt('2017-01-13T18:14:46')]);
    expect(await settle(() => publicDataApi.getAlertsByLine('5호선'))).toHaveLength(1);
    expect(await settle(() => publicDataApi.getAlertsByLine('1호선'))).toEqual([]);
    expect(await settle(() => publicDataApi.getAlertsByLine('4호선'))).toEqual([]);
  });

  it('앱 노선명이 공지 노선명과 달라도 같은 노선이면 찾는다 (경의선 = 경의중앙선)', async () => {
    const [row] = rowsAt('2026-12-10T08:53:24');
    respond({ ...row, noftTtl: '경의중앙선 운행 중단', lineNmLst: '경의중앙선' });
    expect(await settle(() => publicDataApi.getAlertsByLine('경의선'))).toHaveLength(1);
  });
});
