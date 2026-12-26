/**
 * useNotifications Hook Tests
 * Tests for push notifications and delay alerts
 */

import { renderHook, act, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { useNotifications, useSimpleNotification } from '../useNotifications';
import { notificationService, NotificationType } from '../../services/notification/notificationService';
import { dataManager } from '../../services/data/dataManager';
import { useAuth } from '../../services/auth/AuthContext';
import { notificationStorageService } from '../../services/notification/notificationStorageService';
import { TrainDelay, ServiceDisruption, TrainStatus, DelaySeverity } from '../../models/train';
import { AppState, type AppStateStatus } from 'react-native';
import { IDLE_PAUSE_MS, __resetUserActivityForTests } from '@/services/activity/userActivity';

// Mock dependencies
jest.mock('../../services/notification/notificationService');
jest.mock('../../services/data/dataManager');
jest.mock('../../services/auth/AuthContext');
jest.mock('../../services/notification/notificationStorageService');

const mockNotificationService = notificationService as jest.Mocked<typeof notificationService>;
const mockDataManager = dataManager as jest.Mocked<typeof dataManager>;
const mockUseAuth = useAuth as jest.MockedFunction<typeof useAuth>;
const mockStorageService = notificationStorageService as jest.Mocked<typeof notificationStorageService>;

// Mock listener subscriptions
const mockReceivedListener = { remove: jest.fn() };
const mockResponseListener = { remove: jest.fn() };

const mockUser = {
  id: 'user-123',
  email: 'test@test.com',
  preferences: {
    notificationSettings: {
      delayAlerts: true,
      emergencyAlerts: true,
      arrivalAlerts: true,
      quietHoursEnabled: false,
    },
  },
};

const createMockDelay = (overrides?: Partial<TrainDelay>): TrainDelay => ({
  trainId: 'train-1',
  lineId: '2',
  delayMinutes: 10,
  reason: '열차 고장',
  affectedStations: ['강남역', '역삼역'],
  estimatedResolutionTime: null,
  severity: DelaySeverity.MODERATE,
  reportedAt: new Date(),
  ...overrides,
});

const createMockDisruption = (overrides?: Partial<ServiceDisruption>): ServiceDisruption => ({
  id: 'disruption-1',
  lineId: '2',
  lineName: '2호선',
  stationName: '강남역',
  status: TrainStatus.SUSPENDED,
  message: '운행 중단',
  severity: DelaySeverity.MAJOR,
  reportedAt: new Date(),
  affectedDirections: ['up', 'down'],
  ...overrides,
});

describe('useNotifications', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();

    // Default mocks
    mockUseAuth.mockReturnValue({
      user: mockUser,
      firebaseUser: null,
      loading: false,
      login: jest.fn(),
      logout: jest.fn(),
      signup: jest.fn(),
      resetPassword: jest.fn(),
    } as any);

    mockNotificationService.initialize.mockResolvedValue(true);
    mockNotificationService.getPushToken.mockReturnValue('expo-push-token');
    mockNotificationService.getPermissionStatus.mockReturnValue({ granted: true, ios: {}, android: {} } as any);
    mockNotificationService.sendLocalNotification.mockResolvedValue('notif-id');
    mockNotificationService.sendDelayAlert.mockResolvedValue('delay-notif-id');
    mockNotificationService.sendEmergencyAlert.mockResolvedValue('emergency-notif-id');
    mockNotificationService.scheduleCommuteReminder.mockResolvedValue('reminder-id');
    mockNotificationService.cancelNotification.mockResolvedValue(undefined);
    mockNotificationService.shouldSendNotification.mockReturnValue(true);
    mockNotificationService.addNotificationListener.mockReturnValue(mockReceivedListener as any);
    mockNotificationService.addNotificationResponseListener.mockReturnValue(mockResponseListener as any);

    mockDataManager.detectDelays.mockResolvedValue([]);
    mockDataManager.detectServiceDisruptions.mockResolvedValue([]);

    mockStorageService.saveNotification.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('monitorStationDelays concurrency (no orphan timers)', () => {
    it('keeps exactly one live interval when the same station is set up concurrently', async () => {
      // detectDelays resolves immediately but its `await` yields, opening the
      // window between the clear-guard and the timer registration. Two
      // concurrent setups for the same station must NOT leave an orphan interval.
      const { result } = renderHook(() => useNotifications({ monitoredStations: [] }));

      await waitFor(() => expect(result.current.hasPermission).toBe(true));

      const setIntervalSpy = jest.spyOn(global, 'setInterval');
      const clearIntervalSpy = jest.spyOn(global, 'clearInterval');

      await act(async () => {
        const p1 = result.current.monitorStationDelays('강남역');
        const p2 = result.current.monitorStationDelays('강남역');
        await Promise.all([p1, p2]);
      });

      // Live intervals = monitoring intervals created (60000ms) minus those cleared.
      const created = setIntervalSpy.mock.calls.filter((c) => c[1] === 60000).length;
      const cleared = clearIntervalSpy.mock.calls.length;
      const live = created - cleared;
      // Restore before afterEach's useRealTimers(): uninstalling fake timers
      // with these spies still attached deletes global set/clearInterval, and
      // React 19 then rethrows the next unmount's ReferenceError in a later act.
      setIntervalSpy.mockRestore();
      clearIntervalSpy.mockRestore();

      // Bug: 2 created, 0 cleared → 2 live (one orphan, unkillable). Fix: 2 created,
      // 1 cleared → 1 live. (A received value of 0 would mean the setup is broken,
      // not the bug — permission must be granted for monitoring to start.)
      expect(live).toBe(1);
    });
  });

  describe('monitoring effect stability (no churn on user identity change)', () => {
    it('does not re-subscribe monitoring when only the user object identity changes', async () => {
      // Stable reference so monitoredStations identity does NOT churn — isolates
      // the user-identity dep as the only changing input.
      const stations = ['강남역'];
      mockUseAuth.mockReturnValue({
        user: mockUser,
        firebaseUser: null,
        loading: false,
        login: jest.fn(),
        logout: jest.fn(),
        signup: jest.fn(),
        resetPassword: jest.fn(),
      } as any);

      const { result, rerender } = renderHook(
        (_props: { tick: number }) => useNotifications({ monitoredStations: stations }),
        { initialProps: { tick: 0 } },
      );

      await waitFor(() => expect(result.current.hasPermission).toBe(true));
      await waitFor(() => expect(mockDataManager.detectDelays).toHaveBeenCalled());

      const detectCallsBefore = mockDataManager.detectDelays.mock.calls.length;

      // AuthContext re-renders, handing down a NEW user object of identical
      // content. This must NOT tear down and re-subscribe monitoring (which
      // would fire a fresh detectDelays network call).
      mockUseAuth.mockReturnValue({
        user: { ...mockUser },
        firebaseUser: null,
        loading: false,
        login: jest.fn(),
        logout: jest.fn(),
        signup: jest.fn(),
        resetPassword: jest.fn(),
      } as any);

      await act(async () => {
        rerender({ tick: 1 });
        await Promise.resolve();
      });

      expect(mockDataManager.detectDelays.mock.calls.length).toBe(detectCallsBefore);
    });
  });

  describe('Initialization', () => {
    it('should initialize with loading true', () => {
      const { result } = renderHook(() => useNotifications());

      expect(result.current.loading).toBe(true);
    });

    it('should call notificationService.initialize on mount', async () => {
      renderHook(() => useNotifications());

      await waitFor(() => {
        expect(mockNotificationService.initialize).toHaveBeenCalled();
      });
    });

    it('should set hasPermission after initialization', async () => {
      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.hasPermission).toBe(true);
    });

    it('should set a pushToken that arrives after initialization', async () => {
      let resolveToken: (token: string) => void = () => undefined;
      mockNotificationService.getPushToken.mockReturnValue(null);
      mockNotificationService.waitForPushToken.mockReturnValueOnce(
        new Promise(resolve => {
          resolveToken = resolve;
        })
      );
      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });
      expect(result.current.loading).toBe(false);
      expect(result.current.pushToken).toBeNull();

      mockNotificationService.getPushToken.mockReturnValue('late-token');
      await act(async () => resolveToken('late-token'));

      expect(result.current.pushToken).toBe('late-token');
      expect(result.current.error).toBeNull();
    });

    it('should set pushToken after initialization', async () => {
      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.pushToken).toBe('expo-push-token');
    });

    it('should handle initialization failure', async () => {
      mockNotificationService.initialize.mockResolvedValue(false);

      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.hasPermission).toBe(false);
      expect(result.current.error).toContain('알림 서비스');
    });

    it('should handle initialization error', async () => {
      mockNotificationService.initialize.mockRejectedValue(new Error('Init failed'));

      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.error).toBeTruthy();
    });
  });

  describe('Test Notification', () => {
    it('sendTestNotification should send notification', async () => {
      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      let success = false;
      await act(async () => {
        success = await result.current.sendTestNotification();
      });

      expect(success).toBe(true);
      expect(mockNotificationService.sendLocalNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          type: NotificationType.SERVICE_UPDATE,
          title: expect.stringContaining('테스트'),
        })
      );
    });

    it('sendTestNotification should return false without permission', async () => {
      mockNotificationService.getPermissionStatus.mockReturnValue({ granted: false } as any);

      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      let success = true;
      await act(async () => {
        success = await result.current.sendTestNotification();
      });

      expect(success).toBe(false);
    });

    it('sendTestNotification should handle errors', async () => {
      mockNotificationService.sendLocalNotification.mockRejectedValue(new Error('Send failed'));

      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      let success = true;
      await act(async () => {
        success = await result.current.sendTestNotification();
      });

      expect(success).toBe(false);
    });
  });

  describe('Delay Monitoring', () => {
    it('monitorStationDelays should check for delays', async () => {
      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      await act(async () => {
        await result.current.monitorStationDelays('강남역');
      });

      expect(mockDataManager.detectDelays).toHaveBeenCalledWith('강남역');
    });

    it('monitorStationDelays should send delay alert when threshold exceeded', async () => {
      mockDataManager.detectDelays.mockResolvedValue([
        createMockDelay({ delayMinutes: 10 }),
      ]);

      const { result } = renderHook(() =>
        useNotifications({ delayThresholdMinutes: 5 })
      );

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      await act(async () => {
        await result.current.monitorStationDelays('강남역');
      });

      expect(mockNotificationService.sendDelayAlert).toHaveBeenCalled();
    });

    it('monitorStationDelays should not send alert below threshold', async () => {
      mockDataManager.detectDelays.mockResolvedValue([
        createMockDelay({ delayMinutes: 3 }),
      ]);

      const { result } = renderHook(() =>
        useNotifications({ delayThresholdMinutes: 5 })
      );

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      await act(async () => {
        await result.current.monitorStationDelays('강남역');
      });

      expect(mockNotificationService.sendDelayAlert).not.toHaveBeenCalled();
    });

    it('monitorStationDelays should detect service disruptions', async () => {
      mockDataManager.detectServiceDisruptions.mockResolvedValue([
        createMockDisruption(),
      ]);

      const { result } = renderHook(() =>
        useNotifications({ enableEmergencyAlerts: true })
      );

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      await act(async () => {
        await result.current.monitorStationDelays('강남역');
      });

      expect(mockDataManager.detectServiceDisruptions).toHaveBeenCalledWith('강남역');
      expect(mockNotificationService.sendEmergencyAlert).toHaveBeenCalled();
    });

    it('stopMonitoringStation should clear monitoring', async () => {
      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      await act(async () => {
        await result.current.monitorStationDelays('강남역');
      });

      act(() => {
        result.current.stopMonitoringStation('강남역');
      });

      // Verify timer was cleared (no more calls after stopping)
      mockDataManager.detectDelays.mockClear();

      await act(async () => {
        jest.advanceTimersByTime(120000); // 2 minutes
      });

      // Should not have called again
      expect(mockDataManager.detectDelays).not.toHaveBeenCalled();
    });
  });

  describe('Only delivered alerts count as reported', () => {
    beforeEach(() => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      (console.error as jest.Mock).mockRestore();
    });

    // Every monitorStationDelays call runs one check against the same records.
    const startChecks = async (): Promise<() => Promise<void>> => {
      const { result } = renderHook(() => useNotifications());
      await waitFor(() => expect(result.current.hasPermission).toBe(true));
      return async () => {
        await act(async () => {
          await result.current.monitorStationDelays('강남역');
        });
      };
    };

    const snapshot = (time: number, overrides?: Partial<ServiceDisruption>): ServiceDisruption =>
      createMockDisruption({
        id: `2_강남역_${overrides?.status ?? TrainStatus.SUSPENDED}_${time}`,
        reportedAt: new Date(time),
        ...overrides,
      });

    it('sends the same disruption once even though each snapshot has a new id', async () => {
      const check = await startChecks();
      for (const time of [1000, 2000, 3000]) {
        // Two trains carry the same suspension message in one snapshot.
        mockDataManager.detectServiceDisruptions.mockResolvedValue([snapshot(time), snapshot(time)]);
        await check();
      }
      expect(mockNotificationService.sendEmergencyAlert).toHaveBeenCalledTimes(1);
    });

    it('sends again when the disruption status changes or recurs after clearing', async () => {
      const check = await startChecks();
      mockDataManager.detectServiceDisruptions.mockResolvedValue([
        snapshot(1000, { status: TrainStatus.EMERGENCY }),
      ]);
      await check();
      mockDataManager.detectServiceDisruptions.mockResolvedValue([snapshot(2000)]);
      await check();
      expect(mockNotificationService.sendEmergencyAlert).toHaveBeenCalledTimes(2);
      mockDataManager.detectServiceDisruptions.mockResolvedValue([]);
      await check();
      mockDataManager.detectServiceDisruptions.mockResolvedValue([snapshot(3000)]);
      await check();
      expect(mockNotificationService.sendEmergencyAlert).toHaveBeenCalledTimes(3);
    });

    it('sends a blocked disruption once it is allowed', async () => {
      const check = await startChecks();
      mockDataManager.detectServiceDisruptions.mockResolvedValue([snapshot(1000)]);
      mockNotificationService.shouldSendNotification.mockReturnValue(false);
      await check();
      expect(mockNotificationService.sendEmergencyAlert).not.toHaveBeenCalled();
      mockNotificationService.shouldSendNotification.mockReturnValue(true);
      await check();
      await check();
      expect(mockNotificationService.sendEmergencyAlert).toHaveBeenCalledTimes(1);
    });

    it('keeps the earlier record when a worsened disruption fails to send', async () => {
      const check = await startChecks();
      const incident = snapshot(1000, { status: TrainStatus.EMERGENCY });
      mockDataManager.detectServiceDisruptions.mockResolvedValue([incident]);
      await check();
      mockDataManager.detectServiceDisruptions.mockResolvedValue([snapshot(2000)]);
      mockNotificationService.sendEmergencyAlert.mockResolvedValueOnce(null);
      await check();
      mockDataManager.detectServiceDisruptions.mockResolvedValue([incident]);
      await check();
      expect(mockNotificationService.sendEmergencyAlert).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['returns null', (): Promise<null> => Promise.resolve(null)],
      ['throws', (): Promise<null> => Promise.reject(new Error('send failed'))],
    ])('retries only the failed disruption when a send %s', async (_name, fail) => {
      const check = await startChecks();
      mockDataManager.detectServiceDisruptions.mockResolvedValue([
        snapshot(1000),
        snapshot(1000, { lineId: '4', lineName: '4호선' }),
      ]);
      mockNotificationService.sendEmergencyAlert.mockImplementationOnce(fail);
      await check();
      await check();
      await check();
      expect(mockNotificationService.sendEmergencyAlert.mock.calls.map(([, , lines]) => lines)).toEqual([
        ['2호선'],
        ['4호선'],
        ['2호선'],
      ]);
    });

    it.each([
      ['returns null', (): Promise<null> => Promise.resolve(null)],
      ['throws', (): Promise<null> => Promise.reject(new Error('send failed'))],
    ])('retries only the failed delay when a send %s, and still checks disruptions', async (_name, fail) => {
      const check = await startChecks();
      mockDataManager.detectDelays.mockResolvedValue([
        createMockDelay(),
        createMockDelay({ trainId: 'train-2', lineId: '4' }),
      ]);
      mockNotificationService.sendDelayAlert.mockImplementationOnce(fail);
      await check();
      expect(mockDataManager.detectServiceDisruptions).toHaveBeenCalledTimes(1);
      await check();
      await check();
      expect(mockNotificationService.sendDelayAlert.mock.calls.map(([, line]) => line)).toEqual(['2', '4', '2']);
    });

    it('sends a blocked delay once it is allowed, and a blocked worsening keeps the earlier record', async () => {
      const check = await startChecks();
      mockDataManager.detectDelays.mockResolvedValue([createMockDelay({ delayMinutes: 10 })]);
      mockNotificationService.shouldSendNotification.mockReturnValue(false);
      await check();
      mockNotificationService.shouldSendNotification.mockReturnValue(true);
      await check();
      expect(mockNotificationService.sendDelayAlert).toHaveBeenCalledTimes(1);

      mockNotificationService.shouldSendNotification.mockReturnValue(false);
      mockDataManager.detectDelays.mockResolvedValue([createMockDelay({ delayMinutes: 20 })]);
      await check();
      mockNotificationService.shouldSendNotification.mockReturnValue(true);
      mockDataManager.detectDelays.mockResolvedValue([createMockDelay({ delayMinutes: 10 })]);
      await check();
      expect(mockNotificationService.sendDelayAlert).toHaveBeenCalledTimes(1);
      mockDataManager.detectDelays.mockResolvedValue([createMockDelay({ delayMinutes: 20 })]);
      await check();
      expect(mockNotificationService.sendDelayAlert).toHaveBeenCalledTimes(2);
    });
  });

  describe('60s tick guard (shouldSkipBackgroundPoll)', () => {
    const originalAppState = AppState.currentState;
    const setAppState = (state: AppStateStatus): void => {
      (AppState as { currentState: AppStateStatus }).currentState = state;
    };

    const startMonitoringAndClear = async (): Promise<void> => {
      const { result } = renderHook(() => useNotifications());
      await waitFor(() => expect(result.current.hasPermission).toBe(true));
      await act(async () => {
        await result.current.monitorStationDelays('강남역');
      });
      mockDataManager.detectDelays.mockClear(); // drop the initial (non-tick) check
    };

    const tick = async (): Promise<void> => {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(60000);
      });
    };

    beforeEach(() => {
      setAppState('active');
      __resetUserActivityForTests(Date.now());
    });

    afterEach(() => {
      setAppState(originalAppState);
      __resetUserActivityForTests();
    });

    it('skips the delay check (Seoul API) when the app is in background', async () => {
      await startMonitoringAndClear();
      setAppState('background');
      await tick();
      expect(mockDataManager.detectDelays).toHaveBeenCalledTimes(0);
    });

    it('skips the delay check (Seoul API) when the user is idle', async () => {
      await startMonitoringAndClear();
      __resetUserActivityForTests(Date.now() - IDLE_PAUSE_MS - 1);
      await tick();
      expect(mockDataManager.detectDelays).toHaveBeenCalledTimes(0);
    });

    it('runs the delay check once when active with recent activity', async () => {
      await startMonitoringAndClear();
      await tick();
      expect(mockDataManager.detectDelays).toHaveBeenCalledTimes(1);
    });

    it('runs the delay check when the app is inactive (iOS transient state)', async () => {
      await startMonitoringAndClear();
      setAppState('inactive');
      await tick();
      expect(mockDataManager.detectDelays).toHaveBeenCalledTimes(1);
    });
  });

  describe('Batch Monitoring', () => {
    it('startMonitoring should monitor all configured stations', async () => {
      const { result } = renderHook(() =>
        useNotifications({
          monitoredStations: ['강남역', '역삼역'],
          enableDelayAlerts: true,
        })
      );

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      // Monitoring should have started automatically
      await waitFor(() => {
        expect(mockDataManager.detectDelays).toHaveBeenCalledWith('강남역');
        expect(mockDataManager.detectDelays).toHaveBeenCalledWith('역삼역');
      });
    });

    it('stopAllMonitoring should stop all stations', async () => {
      const { result } = renderHook(() =>
        useNotifications({
          monitoredStations: ['강남역', '역삼역'],
        })
      );

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      act(() => {
        result.current.stopAllMonitoring();
      });

      mockDataManager.detectDelays.mockClear();

      await act(async () => {
        jest.advanceTimersByTime(120000);
      });

      expect(mockDataManager.detectDelays).not.toHaveBeenCalled();
    });
  });

  describe('Emergency Alerts', () => {
    it('sendEmergencyAlert should send alert', async () => {
      const { result } = renderHook(() =>
        useNotifications({ enableEmergencyAlerts: true })
      );

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      let success = false;
      await act(async () => {
        success = await result.current.sendEmergencyAlert(
          '긴급 알림',
          '테스트 메시지',
          ['2호선']
        );
      });

      expect(success).toBe(true);
      expect(mockNotificationService.sendEmergencyAlert).toHaveBeenCalledWith(
        '긴급 알림',
        '테스트 메시지',
        ['2호선']
      );
    });

    it('sendEmergencyAlert should respect user settings', async () => {
      mockNotificationService.shouldSendNotification.mockReturnValue(false);

      const { result } = renderHook(() =>
        useNotifications({ enableEmergencyAlerts: true })
      );

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      let success = true;
      await act(async () => {
        success = await result.current.sendEmergencyAlert(
          '긴급 알림',
          '테스트 메시지',
          ['2호선']
        );
      });

      expect(success).toBe(false);
      expect(mockNotificationService.sendEmergencyAlert).not.toHaveBeenCalled();
    });

    it('sendEmergencyAlert should return false when disabled', async () => {
      const { result } = renderHook(() =>
        useNotifications({ enableEmergencyAlerts: false })
      );

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      let success = true;
      await act(async () => {
        success = await result.current.sendEmergencyAlert(
          '긴급 알림',
          '테스트 메시지',
          ['2호선']
        );
      });

      expect(success).toBe(false);
    });
  });

  describe('Commute Reminders', () => {
    it('scheduleCommuteReminder should schedule notification', async () => {
      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      const reminderTime = new Date();
      let identifier: string | null = null;

      await act(async () => {
        identifier = await result.current.scheduleCommuteReminder(
          '출근 알림',
          '곧 출발하세요!',
          reminderTime
        );
      });

      expect(identifier).toBe('reminder-id');
      expect(mockNotificationService.scheduleCommuteReminder).toHaveBeenCalledWith(
        '출근 알림',
        '곧 출발하세요!',
        reminderTime
      );
    });

    it('scheduleCommuteReminder should return null without permission', async () => {
      mockNotificationService.getPermissionStatus.mockReturnValue({ granted: false } as any);

      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      let identifier: string | null = 'should-be-null';

      await act(async () => {
        identifier = await result.current.scheduleCommuteReminder(
          '출근 알림',
          '곧 출발하세요!',
          new Date()
        );
      });

      expect(identifier).toBeNull();
    });
  });

  describe('Cancel Notification', () => {
    it('cancelNotification should cancel by identifier', async () => {
      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      let success = false;
      await act(async () => {
        success = await result.current.cancelNotification('notif-123');
      });

      expect(success).toBe(true);
      expect(mockNotificationService.cancelNotification).toHaveBeenCalledWith('notif-123');
    });

    it('cancelNotification should handle errors', async () => {
      mockNotificationService.cancelNotification.mockRejectedValue(new Error('Cancel failed'));

      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      let success = true;
      await act(async () => {
        success = await result.current.cancelNotification('notif-123');
      });

      expect(success).toBe(false);
    });
  });

  describe('Notification Listeners', () => {
    it('should register notification listeners on mount', async () => {
      renderHook(() => useNotifications());

      await waitFor(() => {
        expect(mockNotificationService.addNotificationListener).toHaveBeenCalled();
        expect(mockNotificationService.addNotificationResponseListener).toHaveBeenCalled();
      });
    });

    it('should remove listeners on unmount', async () => {
      const { unmount } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(mockNotificationService.addNotificationListener).toHaveBeenCalled();
      });

      unmount();

      expect(mockReceivedListener.remove).toHaveBeenCalled();
      expect(mockResponseListener.remove).toHaveBeenCalled();
    });

    it('should call onNotificationReceived callback', async () => {
      const onNotificationReceived = jest.fn();
      let capturedHandler: ((notification: Notifications.Notification) => void) | null = null;

      mockNotificationService.addNotificationListener.mockImplementation((handler: any) => {
        capturedHandler = handler;
        return mockReceivedListener as any;
      });

      renderHook(() => useNotifications({ onNotificationReceived }));

      await waitFor(() => {
        expect(capturedHandler).not.toBeNull();
      });

      const mockNotification = {
        date: Date.now(),
        request: {
          content: {
            title: '테스트',
            body: '테스트 알림',
            data: { type: NotificationType.DELAY_ALERT },
          },
        },
      } as unknown as Notifications.Notification;

      await act(async () => {
        capturedHandler?.(mockNotification);
      });

      expect(onNotificationReceived).toHaveBeenCalledWith(mockNotification);
    });

    it('should save notification to storage when received', async () => {
      let capturedHandler: ((notification: Notifications.Notification) => void) | null = null;

      mockNotificationService.addNotificationListener.mockImplementation((handler: any) => {
        capturedHandler = handler;
        return mockReceivedListener as any;
      });

      renderHook(() => useNotifications());

      await waitFor(() => {
        expect(capturedHandler).not.toBeNull();
      });

      const mockNotification = {
        date: Date.now(),
        request: {
          content: {
            title: '지연 알림',
            body: '강남역 5분 지연',
            data: { type: NotificationType.DELAY_ALERT },
          },
        },
      } as unknown as Notifications.Notification;

      await act(async () => {
        capturedHandler?.(mockNotification);
      });

      expect(mockStorageService.saveNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: '지연 알림',
          body: '강남역 5분 지연',
        })
      );
    });
  });

  describe('Cleanup', () => {
    it('should stop all monitoring on unmount', async () => {
      const { result, unmount } = renderHook(() =>
        useNotifications({
          monitoredStations: ['강남역'],
        })
      );

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      unmount();

      mockDataManager.detectDelays.mockClear();

      await act(async () => {
        jest.advanceTimersByTime(120000);
      });

      expect(mockDataManager.detectDelays).not.toHaveBeenCalled();
    });
  });

  describe('Monitoring State', () => {
    it('isMonitoring should reflect monitoring status', async () => {
      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      expect(result.current.isMonitoring).toBe(false);

      await act(async () => {
        await result.current.monitorStationDelays('강남역');
      });

      // Note: isMonitoring is based on ref, may not update immediately
      // This tests the basic functionality
    });

    it('monitoredStationsCount should reflect count', async () => {
      const { result } = renderHook(() => useNotifications());

      await waitFor(() => {
        expect(result.current.hasPermission).toBe(true);
      });

      expect(result.current.monitoredStationsCount).toBe(0);
    });
  });
});

describe('useSimpleNotification', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNotificationService.initialize.mockResolvedValue(true);
    mockNotificationService.sendLocalNotification.mockResolvedValue('notif-id');
  });

  describe('Send Notification', () => {
    it('sendNotification should initialize and send', async () => {
      const { result } = renderHook(() => useSimpleNotification());

      let success = false;
      await act(async () => {
        success = await result.current.sendNotification('제목', '본문');
      });

      expect(success).toBe(true);
      expect(mockNotificationService.initialize).toHaveBeenCalled();
      expect(mockNotificationService.sendLocalNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: '제목',
          body: '본문',
        })
      );
    });

    it('sendNotification should set loading during send', async () => {
      let resolveInit: (value: boolean) => void;
      const initPromise = new Promise<boolean>((resolve) => {
        resolveInit = resolve;
      });
      mockNotificationService.initialize.mockReturnValue(initPromise);

      const { result } = renderHook(() => useSimpleNotification());

      act(() => {
        result.current.sendNotification('제목', '본문');
      });

      expect(result.current.loading).toBe(true);

      await act(async () => {
        resolveInit!(true);
      });

      expect(result.current.loading).toBe(false);
    });

    it('sendNotification should return false on permission denied', async () => {
      mockNotificationService.initialize.mockResolvedValue(false);

      const { result } = renderHook(() => useSimpleNotification());

      let success = true;
      await act(async () => {
        success = await result.current.sendNotification('제목', '본문');
      });

      expect(success).toBe(false);
    });

    it('sendNotification should return false on error', async () => {
      mockNotificationService.sendLocalNotification.mockRejectedValue(new Error('Send failed'));

      const { result } = renderHook(() => useSimpleNotification());

      let success = true;
      await act(async () => {
        success = await result.current.sendNotification('제목', '본문');
      });

      expect(success).toBe(false);
    });
  });
});
