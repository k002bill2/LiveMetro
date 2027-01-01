/**
 * usePublicDataForStation — 출구 정보와 공지가 각자 조회가 끝나는 대로 나타나는지.
 * 재시도 대기까지 재려고 publicDataApi 는 실제 것을 쓰고 fetch 만 가짜로 둔다.
 */
import { act, renderHook } from '@testing-library/react-native';
import notices from '@/services/api/__tests__/__fixtures__/officialNotices.json';
import { publicDataApi } from '@/services/api/publicDataApi';
import type { ExitInfo } from '@/models/publicData';
import { usePublicDataForStation } from '../usePublicData';

jest.mock('@/services/api', () => jest.requireActual('@/services/api/publicDataApi'));

const NOTICE_URL = 'https://apis.data.go.kr/B553766/ntce/getNtceList';
const EXITS: ExitInfo[] = [{ exitNumber: '1', landmarks: [] }];
const LINE_5_ALERT = [{ lineName: '5호선', serviceStatus: 'suspended' }];

const mockFetch = jest.fn();
const originalFetch = global.fetch;
const originalKey = process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;

const failure = { ok: false, status: 400, statusText: 'Bad Request' };
const noticeResponse = {
  ok: true,
  status: 200,
  json: async () => ({
    response: {
      header: { resultCode: '00', resultMsg: 'x' },
      body: {
        items: { item: notices.filter((n) => n.noftOcrnDt === '2026-12-10T08:53:24') },
      },
    },
  }),
};
const advance = (ms: number): Promise<void> =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const renderForLine = (line: string) =>
  renderHook(
    ({ lineName }: { lineName: string }) => usePublicDataForStation('왕십리', { lineName }),
    { initialProps: { lineName: line } }
  );

describe('usePublicDataForStation 로딩 시점', () => {
  // 싱글턴의 호출 간격 제한이 이어지므로 테스트마다 시계를 앞으로 보낸다.
  let clock = new Date('2026-12-10T08:55:00+09:00').getTime();
  let exitSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    clock += 2 * 60_000;
    jest.setSystemTime(clock);
    process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY = 'test-notice-key';
    mockFetch.mockReset();
    mockFetch.mockImplementation(async (url: string) =>
      url.startsWith(NOTICE_URL) ? noticeResponse : failure
    );
    global.fetch = mockFetch;
    exitSpy = jest.spyOn(publicDataApi, 'getExitInfoGrouped').mockResolvedValue(EXITS);
  });

  afterEach(() => {
    exitSpy.mockRestore();
    jest.useRealTimers();
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;
    else process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY = originalKey;
  });

  it('공지 외의 공공데이터를 부르지 않고, 재시도 대기 없이 출구와 공지를 보여준다', async () => {
    const { result } = renderForLine('5호선');
    await advance(0);

    expect(result.current.exitInfo).toEqual(EXITS);
    expect(result.current.alerts).toMatchObject(LINE_5_ALERT);
    expect(result.current.loading).toBe(false);
    expect(mockFetch.mock.calls.map(([url]) => String(url).split('?')[0])).toEqual([NOTICE_URL]);
  });

  it('출구를 이미 받은 역에서 노선만 바꾸면 출구를 다시 조회하지 않는다', async () => {
    const { result, rerender } = renderForLine('2호선');
    await advance(20_000);
    rerender({ lineName: '5호선' });
    await advance(20_000);

    expect(result.current.alerts).toMatchObject(LINE_5_ALERT);
    expect(result.current.exitInfo).toEqual(EXITS);
    expect(exitSpy).toHaveBeenCalledTimes(1);
  });

  it('공지가 재시도 중이어도 출구는 바로 나오고, 그때 노선을 바꿔도 다시 조회하지 않는다', async () => {
    mockFetch.mockImplementation(async () => failure);
    const { result, rerender } = renderForLine('2호선');
    await advance(0);

    expect(result.current.exitInfo).toEqual(EXITS);
    expect(result.current.loading).toBe(true);

    rerender({ lineName: '5호선' });
    await advance(20_000);
    expect(result.current.loading).toBe(false);
    expect(result.current.exitInfo).toEqual(EXITS);
    expect(exitSpy).toHaveBeenCalledTimes(1);
  });

  it('출구 조회가 끝나지 않아도 공지는 바로 나온다', async () => {
    exitSpy.mockReturnValue(new Promise(() => undefined));
    const { result } = renderForLine('5호선');
    await advance(0);

    expect(result.current.alerts).toMatchObject(LINE_5_ALERT);
    expect(result.current.loading).toBe(true);
  });
});
