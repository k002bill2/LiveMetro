/**
 * 공지 응답 → 판정 → 지연 서비스 → 훅 → 로컬 알림까지 실제 코드로 연결한다.
 * fetch, 로그인, expo-notifications 만 mock 한다.
 */
import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import notices from '@services/api/__tests__/__fixtures__/officialNotices.json';
import { notificationService } from '@services/notification/notificationService';
import { useAuth } from '@services/auth/AuthContext';
import { useCommuteDelayAlerts } from '../useCommuteDelayAlerts';

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'granted' })),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(() => Promise.resolve({ data: 'token' })),
  setNotificationChannelAsync: jest.fn(() => Promise.resolve(null)),
  scheduleNotificationAsync: jest.fn(),
  AndroidImportance: { MAX: 5, HIGH: 4, DEFAULT: 3 },
  AndroidNotificationPriority: { HIGH: 'high', DEFAULT: 'default', LOW: 'low' },
}));
jest.mock('@services/auth/AuthContext', () => ({ useAuth: jest.fn() }));

type Notice = (typeof notices)[number];
const POLL_MS = 90_000;
const originalKey = process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;
const mockSchedule = Notifications.scheduleNotificationAsync as jest.Mock;
const mockFetch = jest.fn();

const noticeAt = (occurredAt: string): Notice => {
  const found = notices.find((n) => n.noftOcrnDt === occurredAt);
  if (!found) throw new Error(`fixture 없음: ${occurredAt}`);
  return found;
};
const publish = (...items: Notice[]): void => {
  mockFetch.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      response: { header: { resultCode: '00' }, body: { items: { item: items } } },
    }),
  });
};
const setNow = (local: string): void => {
  jest.setSystemTime(new Date(`${local}+09:00`));
};
const flush = async (ms: number): Promise<void> => {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
};
const sent = (): { title: string; body: string }[] =>
  mockSchedule.mock.calls.map(([{ content }]) => ({ title: content.title, body: content.body }));

describe('공식 공지 → 알림', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockSchedule.mockResolvedValue('id');
    mockFetch.mockReset();
    global.fetch = mockFetch;
    process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY = 'test-key';
    (AppState as unknown as { currentState: string }).currentState = 'active';
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never);
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        preferences: {
          notificationSettings: {
            enabled: true,
            quietHours: { enabled: true, startTime: '14:00', endTime: '23:00' },
            weekdaysOnly: false,
            alertTypes: { delays: true, suspensions: true, serviceUpdates: true },
          },
        },
      },
    });
    await notificationService.initialize();
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    if (originalKey === undefined) delete process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;
    else process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY = originalKey;
  });

  // 지연 서비스는 싱글턴 캐시를 쓰므로 테스트는 시간 순서대로 둔다.
  it('지연에서 중단으로 바뀌면 중단 알림이 나간다', async () => {
    setNow('2017-01-13T10:00:00');
    const delayed = { ...noticeAt('2017-01-13T18:14:46'), noftOcrnDt: '2017-01-13T09:59:00' };
    publish(delayed);
    renderHook(() => useCommuteDelayAlerts(['4']));
    await flush(1000);
    publish(
      {
        ...delayed,
        noftTtl: '4호선 운행중단',
        noftCn: '4호선 상, 하선 운행이 중단되었습니다.',
        noftOcrnDt: '2017-01-13T10:01:00',
      },
      delayed
    );
    await flush(POLL_MS);
    expect(sent().map((n) => n.title)).toEqual(['🚇 4호선 지연', '🚇 4호선 운행 중단']);
  });

  it('중단은 방해 금지 중에도 한 번만 알리고, 종료 뒤 새 중단이면 다시 알린다', async () => {
    setNow('2022-12-22T16:19:00');
    const stopped = noticeAt('2022-12-22T16:18:09');
    publish(stopped);
    renderHook(() => useCommuteDelayAlerts(['7']));
    await flush(1000);
    expect(sent()).toEqual([
      {
        title: '🚇 7호선 운행 중단',
        body: '7호선 일부 또는 전체 구간의 운행이 중단되었습니다. 사유: 7호선 차랑고장으로 열차운행 중단',
      },
    ]);
    await flush(POLL_MS);
    expect(sent()).toHaveLength(1);

    const ended = { ...noticeAt('2022-12-22T17:31:16'), noftOcrnDt: '2022-12-22T16:21:00' };
    publish(ended, stopped);
    await flush(POLL_MS);
    expect(sent()).toHaveLength(1);

    publish({ ...stopped, noftOcrnDt: '2022-12-22T16:23:00' }, ended, stopped);
    await flush(POLL_MS);
    expect(sent().map((n) => n.title)).toEqual(['🚇 7호선 운행 중단', '🚇 7호선 운행 중단']);
  });

  it('조회가 한 번 실패해도 이어지는 중단을 다시 알리지 않는다', async () => {
    setNow('2026-12-10T08:54:00');
    publish(noticeAt('2026-12-10T08:53:24'));
    renderHook(() => useCommuteDelayAlerts(['5']));
    await flush(1000);
    mockFetch.mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });
    await flush(POLL_MS);
    publish(noticeAt('2026-12-10T08:53:24'));
    await flush(POLL_MS);
    expect(sent()).toHaveLength(1);
  });
});
