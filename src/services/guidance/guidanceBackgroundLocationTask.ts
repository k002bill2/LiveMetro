/**
 * Background location bridge for active route guidance.
 *
 * Route guidance remains time-based because subway GPS is unreliable
 * underground. The task HANDLER only stores a tiny diagnostic heartbeat snapshot
 * — but that snapshot is NOT why this task exists. The reason to register a
 * native background location task is the OS SUSPEND EXEMPTION it grants: while
 * the task is running, iOS (UIBackgroundModes: location) and Android (a
 * foreground service) keep the JS process alive even while the phone is locked.
 * Locking does not change React Navigation focus, so the guidance screen's
 * FOREGROUND JS keeps executing under the lock — the adaptive countdown clock,
 * the 30 s realtime poll, boarding-alert rescheduling, and departure detection
 * all continue. The diagnostic snapshot is incidental; process liveness under
 * lock is the point (AB1).
 *
 * 대기 구간 전용 keep-alive: 잠금 중 살아 있는 JS가 필요한 건 승강장 대기(board/
 * transfer — 출발 감지·탑승 알림 재예약)뿐이다. ride의 하차 알림은 진입 시 로컬
 * 알림으로 미리 예약되므로 세션은 대기 스텝에서만 켠다(소유: useGuidanceKeepAlive).
 * 포그라운드에서 시작하므로 「사용하는 동안」 권한으로 충분하다(「항상」 불필요).
 * Accuracy is therefore Lowest (iOS 3 km / Android LOW_POWER): no coordinate
 * is consumed, only liveness is needed, and a 100 m GPS fix heats the phone.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import {
  expireStaleGuidanceSession,
  getGuidanceSession,
  hydrateGuidanceSession,
  isActiveGuidanceSession,
  isGuidanceSessionHydrated,
} from '@/services/guidance/guidanceSessionStore';

export const GUIDANCE_BACKGROUND_LOCATION_TASK = 'livemetro-guidance-background-location';
export const GUIDANCE_BACKGROUND_LOCATION_STORAGE_KEY = '@livemetro/guidance_background_location';

interface GuidanceBackgroundLocationTaskData {
  readonly locations?: readonly Location.LocationObject[];
}

interface StoredLocationSnapshot {
  readonly recordedAt: number;
  readonly locations: readonly {
    readonly timestamp: number;
    readonly latitude: number;
    readonly longitude: number;
    readonly accuracy: number | null;
  }[];
}

const storeBackgroundLocationSnapshot = async (
  locations: readonly Location.LocationObject[]
): Promise<void> => {
  if (locations.length === 0) return;
  const snapshot: StoredLocationSnapshot = {
    recordedAt: Date.now(),
    locations: locations.map(location => ({
      timestamp: location.timestamp,
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy: location.coords.accuracy ?? null,
    })),
  };
  await AsyncStorage.setItem(
    GUIDANCE_BACKGROUND_LOCATION_STORAGE_KEY,
    JSON.stringify(snapshot)
  );
};

/**
 * Task callback. Besides the diagnostic snapshot it is the one place that runs
 * every ~60 s even with the screen off, so it enforces the session TTL at
 * runtime: the foreground service keeps the process alive, cold-boot hydration
 * never re-runs, and an un-arrived session would otherwise keep GPS + the
 * foreground service up forever. In a headless context (UI process gone) the
 * store is hydrated first; on an unresolved hydration we leave updates alone.
 */
export const handleGuidanceBackgroundLocationTask = async ({
  data,
  error,
}: {
  readonly data?: GuidanceBackgroundLocationTaskData;
  readonly error: unknown;
}): Promise<void> => {
  if (error) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn('[guidanceBackgroundLocationTask] task error:', error);
    }
    return;
  }
  const nowMs = Date.now();
  if (!isGuidanceSessionHydrated()) await hydrateGuidanceSession(nowMs);
  expireStaleGuidanceSession(nowMs);
  if (isGuidanceSessionHydrated() && !isActiveGuidanceSession(getGuidanceSession(), nowMs)) {
    await stopGuidanceBackgroundLocation();
    return;
  }
  void storeBackgroundLocationSnapshot(data?.locations ?? []).catch((storageError) => {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn('[guidanceBackgroundLocationTask] snapshot persist failed:', storageError);
    }
  });
};

if (!TaskManager.isTaskDefined(GUIDANCE_BACKGROUND_LOCATION_TASK)) {
  TaskManager.defineTask<GuidanceBackgroundLocationTaskData>(
    GUIDANCE_BACKGROUND_LOCATION_TASK,
    handleGuidanceBackgroundLocationTask
  );
}

const GUIDANCE_BACKGROUND_LOCATION_ACCURACY = Location.Accuracy.Lowest;

/**
 * expo-task-manager persists a running task's options and restores them on
 * launch, so a session started by an older build keeps its old accuracy.
 * Returns true only when the registered options are known to differ; an
 * unreadable registry keeps the running session (never fail toward stopping).
 */
const hasStaleRegisteredOptions = async (): Promise<boolean> => {
  try {
    const tasks = await TaskManager.getRegisteredTasksAsync();
    const task = tasks.find(t => t.taskName === GUIDANCE_BACKGROUND_LOCATION_TASK);
    const accuracy: unknown = task?.options?.accuracy;
    return typeof accuracy === 'number' && accuracy !== GUIDANCE_BACKGROUND_LOCATION_ACCURACY;
  } catch {
    return false;
  }
};

/**
 * Foreground ("while using") permission is enough: the session is only ever
 * started while the app is active, and natively iOS (allowsBackgroundLocation
 * Updates + UIBackgroundModes location) and Android (location-type foreground
 * service started in the foreground) keep a foreground-started session running
 * behind the lock without "Always".
 */
const hasForegroundPermission = async (): Promise<boolean> => {
  const foreground = await Location.getForegroundPermissionsAsync();
  return foreground.status === 'granted';
};

/**
 * start·stop을 하나의 promise 체인으로 직렬화한다 — stop의 네이티브 호출이 진행 중일 때
 * start가 hasStarted=true를 읽고 그대로 반환한 뒤 stop이 끝나 최종 OFF가 되는 경합 방지.
 * 한 작업이 reject해도 체인은 이어진다.
 */
let nativeOpChain: Promise<unknown> = Promise.resolve();
const serialize = <T>(op: () => Promise<T>): Promise<T> => {
  const run = nativeOpChain.then(op);
  nativeOpChain = run.catch(() => undefined);
  return run;
};

const startUnserialized = async (): Promise<boolean> => {
  if (Platform.OS === 'web') return false;

  try {
    const available = await Location.isBackgroundLocationAvailableAsync();
    if (!available) return false;

    const hasPermission = await hasForegroundPermission();
    if (!hasPermission) return false;

    const alreadyStarted = await Location.hasStartedLocationUpdatesAsync(
      GUIDANCE_BACKGROUND_LOCATION_TASK
    );
    if (alreadyStarted) {
      // Restart only in the foreground: Android 12+ rejects a foreground-service
      // start from the background, so stop→start there would end the session.
      if (AppState.currentState !== 'active') return true;
      if (!(await hasStaleRegisteredOptions())) return true;
      await Location.stopLocationUpdatesAsync(GUIDANCE_BACKGROUND_LOCATION_TASK);
    }

    await Location.startLocationUpdatesAsync(GUIDANCE_BACKGROUND_LOCATION_TASK, {
      accuracy: GUIDANCE_BACKGROUND_LOCATION_ACCURACY,
      activityType: Location.ActivityType.OtherNavigation,
      timeInterval: 60_000,
      distanceInterval: 200,
      deferredUpdatesInterval: 60_000,
      deferredUpdatesDistance: 200,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'LiveMetro 길안내 실행 중',
        notificationBody: '출퇴근 경로 진행 상태를 유지하고 있어요.',
        notificationColor: '#0066FF',
        killServiceOnDestroy: false,
      },
    });
    return true;
  } catch (error) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn('[guidanceBackgroundLocationTask] start failed:', error);
    }
    return false;
  }
};

const stopUnserialized = async (): Promise<void> => {
  if (Platform.OS === 'web') return;

  try {
    const started = await Location.hasStartedLocationUpdatesAsync(
      GUIDANCE_BACKGROUND_LOCATION_TASK
    );
    if (started) {
      await Location.stopLocationUpdatesAsync(GUIDANCE_BACKGROUND_LOCATION_TASK);
    }
  } catch (error) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn('[guidanceBackgroundLocationTask] stop failed:', error);
    }
  }
};

export const startGuidanceBackgroundLocation = (): Promise<boolean> =>
  serialize(startUnserialized);

export const stopGuidanceBackgroundLocation = (): Promise<void> =>
  serialize(stopUnserialized);
