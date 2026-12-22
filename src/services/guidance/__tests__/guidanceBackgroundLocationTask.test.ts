import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { AppState } from 'react-native';
import {
  GUIDANCE_BACKGROUND_LOCATION_TASK,
  handleGuidanceBackgroundLocationTask,
  removeLegacyGuidanceLocationSnapshot,
  startGuidanceBackgroundLocation,
  stopGuidanceBackgroundLocation,
} from '../guidanceBackgroundLocationTask';

jest.mock('expo-task-manager', () => ({
  isTaskDefined: jest.fn(() => false),
  defineTask: jest.fn(),
  getRegisteredTasksAsync: jest.fn(),
}));

jest.mock('@/services/guidance/guidanceSessionStore', () => {
  const actual = jest.requireActual('@/services/guidance/guidanceSessionStore');
  return {
    ...actual,
    getGuidanceSession: jest.fn(),
    isGuidanceSessionHydrated: jest.fn(() => true),
    hydrateGuidanceSession: jest.fn(async () => undefined),
    expireStaleGuidanceSession: jest.fn(() => false),
  };
});

jest.mock('expo-location', () => ({
  Accuracy: { Lowest: 1, Balanced: 3 },
  ActivityType: { OtherNavigation: 4 },
  isBackgroundLocationAvailableAsync: jest.fn(),
  getForegroundPermissionsAsync: jest.fn(),
  getBackgroundPermissionsAsync: jest.fn(),
  hasStartedLocationUpdatesAsync: jest.fn(),
  startLocationUpdatesAsync: jest.fn(),
  stopLocationUpdatesAsync: jest.fn(),
}));

const mockIsBackgroundLocationAvailableAsync =
  Location.isBackgroundLocationAvailableAsync as jest.MockedFunction<
    typeof Location.isBackgroundLocationAvailableAsync
  >;
const mockGetForegroundPermissionsAsync =
  Location.getForegroundPermissionsAsync as jest.MockedFunction<
    typeof Location.getForegroundPermissionsAsync
  >;
const mockGetBackgroundPermissionsAsync =
  Location.getBackgroundPermissionsAsync as jest.MockedFunction<
    typeof Location.getBackgroundPermissionsAsync
  >;
const mockHasStartedLocationUpdatesAsync =
  Location.hasStartedLocationUpdatesAsync as jest.MockedFunction<
    typeof Location.hasStartedLocationUpdatesAsync
  >;
const mockStartLocationUpdatesAsync =
  Location.startLocationUpdatesAsync as jest.MockedFunction<
    typeof Location.startLocationUpdatesAsync
  >;
const mockStopLocationUpdatesAsync =
  Location.stopLocationUpdatesAsync as jest.MockedFunction<
    typeof Location.stopLocationUpdatesAsync
  >;
const mockGetRegisteredTasksAsync =
  TaskManager.getRegisteredTasksAsync as jest.MockedFunction<
    typeof TaskManager.getRegisteredTasksAsync
  >;

describe('guidanceBackgroundLocationTask', () => {
  beforeEach(() => {
    mockIsBackgroundLocationAvailableAsync.mockReset();
    mockGetForegroundPermissionsAsync.mockReset();
    mockGetBackgroundPermissionsAsync.mockReset();
    mockHasStartedLocationUpdatesAsync.mockReset();
    mockStartLocationUpdatesAsync.mockReset();
    mockStopLocationUpdatesAsync.mockReset();
    mockGetRegisteredTasksAsync.mockReset();
    mockIsBackgroundLocationAvailableAsync.mockResolvedValue(true);
    mockGetForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' } as Awaited<
      ReturnType<typeof Location.getForegroundPermissionsAsync>
    >);
    mockGetBackgroundPermissionsAsync.mockResolvedValue({ status: 'granted' } as Awaited<
      ReturnType<typeof Location.getBackgroundPermissionsAsync>
    >);
    mockHasStartedLocationUpdatesAsync.mockResolvedValue(false);
    mockStartLocationUpdatesAsync.mockResolvedValue(undefined);
    mockStopLocationUpdatesAsync.mockResolvedValue(undefined);
  });

  it('starts native background location updates when permissions are granted', async () => {
    const started = await startGuidanceBackgroundLocation();

    expect(started).toBe(true);
    expect(mockStartLocationUpdatesAsync).toHaveBeenCalledWith(
      GUIDANCE_BACKGROUND_LOCATION_TASK,
      expect.objectContaining({
        accuracy: 1,
        activityType: 4,
        foregroundService: expect.objectContaining({
          notificationTitle: 'LiveMetro 길안내 실행 중',
          killServiceOnDestroy: false,
        }),
      })
    );
  });

  describe('already-running session with stale options (battery: accuracy Lowest)', () => {
    const registered = (accuracy: number): Awaited<
      ReturnType<typeof TaskManager.getRegisteredTasksAsync>
    > => [
      { taskName: 'other-task', taskType: 'location', options: { accuracy: 3 } },
      { taskName: GUIDANCE_BACKGROUND_LOCATION_TASK, taskType: 'location', options: { accuracy } },
    ];

    // RN's jest preset mocks AppState.currentState as a function, so it is
    // redefined with a plain value per test and the original restored after.
    const originalCurrentState = Object.getOwnPropertyDescriptor(AppState, 'currentState');
    const setAppState = (value: string): void => {
      Object.defineProperty(AppState, 'currentState', { value, configurable: true, writable: true });
    };

    beforeEach(() => {
      mockHasStartedLocationUpdatesAsync.mockResolvedValue(true);
      setAppState('active');
    });
    afterEach(() => {
      if (originalCurrentState) {
        Object.defineProperty(AppState, 'currentState', originalCurrentState);
      }
    });

    it('does not restart a stale session while the app is backgrounded', async () => {
      // Android 12+ forbids starting a foreground service from the background:
      // stop would succeed and start would throw, killing the lock-survival session.
      setAppState('background');
      mockGetRegisteredTasksAsync.mockResolvedValue(registered(3));

      const started = await startGuidanceBackgroundLocation();

      expect(started).toBe(true);
      expect(mockStopLocationUpdatesAsync).not.toHaveBeenCalled();
      expect(mockStartLocationUpdatesAsync).not.toHaveBeenCalled();
    });

    it('restarts a session registered with Balanced accuracy using Lowest', async () => {
      mockGetRegisteredTasksAsync.mockResolvedValue(registered(3));

      const started = await startGuidanceBackgroundLocation();

      expect(started).toBe(true);
      expect(mockStopLocationUpdatesAsync).toHaveBeenCalledWith(
        GUIDANCE_BACKGROUND_LOCATION_TASK
      );
      expect(mockStartLocationUpdatesAsync).toHaveBeenCalledWith(
        GUIDANCE_BACKGROUND_LOCATION_TASK,
        expect.objectContaining({ accuracy: 1 })
      );
      expect(mockStopLocationUpdatesAsync.mock.invocationCallOrder[0]).toBeLessThan(
        mockStartLocationUpdatesAsync.mock.invocationCallOrder[0] ?? 0
      );
    });

    it('keeps a session already registered with Lowest accuracy untouched', async () => {
      mockGetRegisteredTasksAsync.mockResolvedValue(registered(1));

      const started = await startGuidanceBackgroundLocation();

      expect(started).toBe(true);
      expect(mockStopLocationUpdatesAsync).not.toHaveBeenCalled();
      expect(mockStartLocationUpdatesAsync).not.toHaveBeenCalled();
    });

    it('keeps the running session when registered options cannot be read', async () => {
      mockGetRegisteredTasksAsync.mockRejectedValue(new Error('native unavailable'));

      const started = await startGuidanceBackgroundLocation();

      expect(started).toBe(true);
      expect(mockStopLocationUpdatesAsync).not.toHaveBeenCalled();
      expect(mockStartLocationUpdatesAsync).not.toHaveBeenCalled();
    });
  });

  it('starts with foreground ("while using") permission even when background is denied', async () => {
    mockGetBackgroundPermissionsAsync.mockResolvedValue({ status: 'denied' } as Awaited<
      ReturnType<typeof Location.getBackgroundPermissionsAsync>
    >);

    const started = await startGuidanceBackgroundLocation();

    expect(started).toBe(true);
    expect(mockStartLocationUpdatesAsync).toHaveBeenCalledTimes(1);
  });

  it('does not start when foreground permission is denied', async () => {
    mockGetForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' } as Awaited<
      ReturnType<typeof Location.getForegroundPermissionsAsync>
    >);

    const started = await startGuidanceBackgroundLocation();

    expect(started).toBe(false);
    expect(mockStartLocationUpdatesAsync).not.toHaveBeenCalled();
  });

  it('stops native background location updates when they are running', async () => {
    mockHasStartedLocationUpdatesAsync.mockResolvedValue(true);

    await stopGuidanceBackgroundLocation();

    expect(mockStopLocationUpdatesAsync).toHaveBeenCalledWith(
      GUIDANCE_BACKGROUND_LOCATION_TASK
    );
  });

  describe('task callback TTL guard (battery: zombie guidance)', () => {
    const store = jest.requireMock('@/services/guidance/guidanceSessionStore') as {
      getGuidanceSession: jest.Mock;
      isGuidanceSessionHydrated: jest.Mock;
      hydrateGuidanceSession: jest.Mock;
      expireStaleGuidanceSession: jest.Mock;
      GUIDANCE_SESSION_TTL_MS: number;
    };
    const NOW = 1_800_000_000_000;
    const session = (startedAt: number): unknown => ({ startedAt, route: {} });

    beforeEach(() => {
      jest.spyOn(Date, 'now').mockReturnValue(NOW);
      store.isGuidanceSessionHydrated.mockReturnValue(true);
      store.hydrateGuidanceSession.mockClear();
      store.expireStaleGuidanceSession.mockClear();
      mockHasStartedLocationUpdatesAsync.mockResolvedValue(true);
    });
    afterEach(() => {
      (Date.now as jest.Mock).mockRestore();
    });

    it('stops location updates when the session is past the 3h TTL', async () => {
      store.getGuidanceSession.mockReturnValue(
        session(NOW - store.GUIDANCE_SESSION_TTL_MS - 1)
      );

      await handleGuidanceBackgroundLocationTask({ data: { locations: [] }, error: null });

      expect(store.expireStaleGuidanceSession).toHaveBeenCalledWith(NOW);
      expect(mockStopLocationUpdatesAsync).toHaveBeenCalledWith(
        GUIDANCE_BACKGROUND_LOCATION_TASK
      );
    });

    it('keeps location updates running for a session under the TTL', async () => {
      store.getGuidanceSession.mockReturnValue(
        session(NOW - store.GUIDANCE_SESSION_TTL_MS + 60_000)
      );

      await handleGuidanceBackgroundLocationTask({ data: { locations: [] }, error: null });

      expect(mockStopLocationUpdatesAsync).not.toHaveBeenCalled();
    });

    it('hydrates first in a headless context, then stops when nothing is active', async () => {
      store.isGuidanceSessionHydrated
        .mockReturnValueOnce(false)
        .mockReturnValue(true);
      store.getGuidanceSession.mockReturnValue(null);

      await handleGuidanceBackgroundLocationTask({ data: { locations: [] }, error: null });

      expect(store.hydrateGuidanceSession).toHaveBeenCalledWith(NOW);
      expect(mockStopLocationUpdatesAsync).toHaveBeenCalled();
    });

    it('does not stop when hydration has not resolved (unknown state)', async () => {
      store.isGuidanceSessionHydrated.mockReturnValue(false);
      store.getGuidanceSession.mockReturnValue(null);

      await handleGuidanceBackgroundLocationTask({ data: { locations: [] }, error: null });

      expect(mockStopLocationUpdatesAsync).not.toHaveBeenCalled();
    });
  });

  describe('좌표 비저장', () => {
    const store = jest.requireMock('@/services/guidance/guidanceSessionStore') as {
      getGuidanceSession: jest.Mock;
      isGuidanceSessionHydrated: jest.Mock;
    };
    const LEGACY_KEY = '@livemetro/guidance_background_location';

    it('활성 세션 중 위치 콜백이 와도 좌표를 기기에 저장하지 않고 세션도 유지한다', async () => {
      store.isGuidanceSessionHydrated.mockReturnValue(true);
      store.getGuidanceSession.mockReturnValue({ startedAt: Date.now(), route: {} });
      const setItem = jest.spyOn(AsyncStorage, 'setItem');

      await handleGuidanceBackgroundLocationTask({
        data: {
          locations: [{ timestamp: 1, coords: { latitude: 37.5, longitude: 127, accuracy: 10 } }],
        },
        error: null,
      });

      expect(setItem).not.toHaveBeenCalled();
      expect(mockStopLocationUpdatesAsync).not.toHaveBeenCalled();
    });

    it('이전 버전이 남긴 좌표 키를 지운다', async () => {
      const removeItem = jest.spyOn(AsyncStorage, 'removeItem');

      await removeLegacyGuidanceLocationSnapshot();

      expect(removeItem).toHaveBeenCalledWith(LEGACY_KEY);
    });

    it('지우기에 실패해도 throw하지 않는다', async () => {
      jest.spyOn(AsyncStorage, 'removeItem').mockRejectedValueOnce(new Error('disk'));

      await expect(removeLegacyGuidanceLocationSnapshot()).resolves.toBeUndefined();
    });
  });

  describe('start·stop 직렬화', () => {
    const deferred = (): { promise: Promise<void>; resolve: () => void } => {
      let resolve: () => void = () => undefined;
      const promise = new Promise<void>((r) => {
        resolve = r;
      });
      return { promise, resolve };
    };
    const settle = async (): Promise<void> => {
      for (let n = 0; n < 20; n += 1) await Promise.resolve();
    };

    it('stop의 네이티브 호출이 pending인 동안 start를 요청해도 stop 뒤에 평가돼 최종 ON (R11)', async () => {
      let started = true;
      const gate = deferred();
      mockHasStartedLocationUpdatesAsync.mockImplementation(async () => started);
      mockStopLocationUpdatesAsync.mockImplementation(async () => {
        await gate.promise;
        started = false;
      });
      mockStartLocationUpdatesAsync.mockImplementation(async () => {
        started = true;
      });

      const stopPromise = stopGuidanceBackgroundLocation();
      await settle();
      const startPromise = startGuidanceBackgroundLocation();
      await settle();
      gate.resolve();
      await stopPromise;

      await expect(startPromise).resolves.toBe(true);
      expect(mockStartLocationUpdatesAsync).toHaveBeenCalledTimes(1);
      expect(started).toBe(true);
    });

    it('체인 안의 작업 하나가 throw해도 다음 작업이 실행된다', async () => {
      mockIsBackgroundLocationAvailableAsync.mockRejectedValueOnce(new Error('boom'));
      await expect(startGuidanceBackgroundLocation()).resolves.toBe(false);
      mockHasStartedLocationUpdatesAsync.mockResolvedValue(true);
      await stopGuidanceBackgroundLocation();
      expect(mockStopLocationUpdatesAsync).toHaveBeenCalledTimes(1);
    });
  });
});
