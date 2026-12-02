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
 * FOREGROUND JS keeps executing under the lock — the 1 Hz countdown tick, the
 * 30 s realtime poll, boarding-alert rescheduling, and departure detection all
 * continue. This is the mechanism by which the permission banner's promise
 * ("화면이 꺼져도 안내와 알림이 이어져요") is actually fulfilled. The diagnostic
 * snapshot is incidental; process liveness under lock is the point (AB1).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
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

const hasPermissionForBackgroundUpdates = async (): Promise<boolean> => {
  const foreground = await Location.getForegroundPermissionsAsync();
  if (foreground.status !== 'granted') return false;

  const background = await Location.getBackgroundPermissionsAsync();
  return background.status === 'granted';
};

export const startGuidanceBackgroundLocation = async (): Promise<boolean> => {
  if (Platform.OS === 'web') return false;

  try {
    const available = await Location.isBackgroundLocationAvailableAsync();
    if (!available) return false;

    const hasPermission = await hasPermissionForBackgroundUpdates();
    if (!hasPermission) return false;

    const alreadyStarted = await Location.hasStartedLocationUpdatesAsync(
      GUIDANCE_BACKGROUND_LOCATION_TASK
    );
    if (alreadyStarted) return true;

    await Location.startLocationUpdatesAsync(GUIDANCE_BACKGROUND_LOCATION_TASK, {
      accuracy: Location.Accuracy.Balanced,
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

export const stopGuidanceBackgroundLocation = async (): Promise<void> => {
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
