/**
 * useCommuteDelayAlerts delivery tests — only alerts that were actually sent
 * may be recorded as alerted.
 *
 * Runs the real gate (notificationService), payload builder and dedup; only the
 * delay source, auth and expo-notifications are mocked.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, act } from '@testing-library/react-native';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { officialDelayService, type DelayStatus, type OfficialDelay } from '@services/delay/officialDelayService';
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
jest.mock('@services/delay/officialDelayService', () => ({
  officialDelayService: { getActiveDelays: jest.fn() },
}));
jest.mock('@services/auth/AuthContext', () => ({ useAuth: jest.fn() }));

const mockGetActive = officialDelayService.getActiveDelays as jest.Mock;
const mockSchedule = Notifications.scheduleNotificationAsync as jest.Mock;
const mockUseAuth = useAuth as jest.Mock;

const POLL_MS = 90_000;
const QUIET = new Date('2024-01-15T06:58:00'); // Monday, inside 22:00-07:00
const DAYTIME = new Date('2024-01-15T12:00:00');

const delay = (lineId: string, status: DelayStatus = 'delayed'): OfficialDelay => ({
  lineId,
  lineName: `${lineId}호선`,
  status,
  updatedAt: new Date(0),
  source: 'seoul_metro',
});

const useSettings = (overrides: Record<string, unknown> = {}): void => {
  mockUseAuth.mockReturnValue({
    user: {
      preferences: {
        notificationSettings: {
          enabled: true,
          quietHours: { enabled: true, startTime: '22:00', endTime: '07:00' },
          weekdaysOnly: false,
          alertTypes: { delays: true, suspensions: true, serviceUpdates: true },
          ...overrides,
        },
      },
    },
  });
};

const poll = async (): Promise<void> => {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(POLL_MS);
  });
};

const start = async (lineIds: readonly string[]): Promise<void> => {
  renderHook(() => useCommuteDelayAlerts(lineIds));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
};

const sentTitles = (): string[] =>
  mockSchedule.mock.calls.map(([request]) => request.content.title);

describe('useCommuteDelayAlerts delivery', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    jest.useFakeTimers();
    jest.setSystemTime(DAYTIME);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (AppState as unknown as { currentState: string }).currentState = 'active';
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never);
    mockSchedule.mockReset();
    mockSchedule.mockResolvedValue('id');
    useSettings();
    await notificationService.initialize();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('alerts once after quiet hours end when the delay is still ongoing', async () => {
    jest.setSystemTime(QUIET);
    mockGetActive.mockResolvedValue([delay('2')]);
    await start(['2']);
    await poll(); // 06:59:30
    expect(mockSchedule).not.toHaveBeenCalled();

    await poll(); // 07:01:00
    expect(sentTitles()).toEqual(['🚇 2호선 지연']);

    await poll();
    expect(mockSchedule).toHaveBeenCalledTimes(1);
  });

  it('sends a suspension during quiet hours', async () => {
    jest.setSystemTime(QUIET);
    mockGetActive.mockResolvedValue([delay('2', 'suspended')]);
    await start(['2']);
    expect(sentTitles()).toEqual(['🚇 2호선 운행 중단']);
  });

  it('gates a suspension by the suspensions setting, not the delays setting', async () => {
    useSettings({ alertTypes: { delays: true, suspensions: false, serviceUpdates: true } });
    mockGetActive.mockResolvedValue([delay('2', 'suspended'), delay('4')]);
    await start(['2', '4']);
    expect(sentTitles()).toEqual(['🚇 4호선 지연']);
  });

  it('alerts a blocked escalation to suspended once it is allowed', async () => {
    useSettings({ alertTypes: { delays: true, suspensions: false, serviceUpdates: true } });
    mockGetActive.mockResolvedValue([delay('2')]);
    const { rerender } = renderHook(() => useCommuteDelayAlerts(['2']));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    mockGetActive.mockResolvedValue([delay('2', 'suspended')]);
    await poll();
    expect(sentTitles()).toEqual(['🚇 2호선 지연']);

    useSettings();
    rerender({});
    await poll();
    await poll();
    expect(sentTitles()).toEqual(['🚇 2호선 지연', '🚇 2호선 운행 중단']);
  });

  it('does not repeat the delay alert when a blocked suspension eases back to a delay', async () => {
    useSettings({ alertTypes: { delays: true, suspensions: false, serviceUpdates: true } });
    mockGetActive.mockResolvedValue([delay('2')]);
    await start(['2']);
    mockGetActive.mockResolvedValue([delay('2', 'suspended')]);
    await poll();
    mockGetActive.mockResolvedValue([delay('2')]);
    await poll();
    expect(sentTitles()).toEqual(['🚇 2호선 지연']);
  });

  it('retries a failed escalation on the next poll', async () => {
    mockGetActive.mockResolvedValue([delay('2')]);
    await start(['2']);
    mockGetActive.mockResolvedValue([delay('2', 'suspended')]);
    mockSchedule.mockRejectedValueOnce(new Error('OS error'));
    await poll();
    await poll();
    await poll();
    expect(sentTitles()).toEqual([
      '🚇 2호선 지연',
      '🚇 2호선 운행 중단', // failed
      '🚇 2호선 운행 중단',
    ]);
  });

  it('retries only the line whose send returned null', async () => {
    mockGetActive.mockResolvedValue([delay('2'), delay('4')]);
    mockSchedule.mockResolvedValueOnce(null);
    await start(['2', '4']);
    expect(sentTitles()).toEqual(['🚇 2호선 지연', '🚇 4호선 지연']);
    await poll();
    await poll();
    expect(sentTitles().slice(2)).toEqual(['🚇 2호선 지연']);
  });

  it('keeps alerting and recording other lines when one send throws', async () => {
    const send = jest
      .spyOn(notificationService, 'sendLocalNotification')
      .mockRejectedValueOnce(new Error('send threw'))
      .mockResolvedValue('id');
    mockGetActive.mockResolvedValue([delay('2'), delay('4')]);
    await start(['2', '4']);
    await poll();
    await poll();
    expect(send.mock.calls.map(([payload]) => payload.data?.lineId)).toEqual(['2', '4', '2']);
  });
});
