/**
 * Location Hook
 * Custom hook for managing location services and user positioning
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState, AppStateStatus, Alert, Platform } from 'react-native';
import * as Location from 'expo-location';
import {
  locationService,
  LocationCoordinates,
  LocationTrackingMode,
} from '../services/location/locationService';

interface UseLocationState {
  location: LocationCoordinates | null;
  loading: boolean;
  error: string | null;
  hasPermission: boolean;
  hasBackgroundPermission: boolean;
  isTracking: boolean;
  trackingMode: LocationTrackingMode;
  accuracy: number | null;
}

interface UseLocationOptions {
  enableHighAccuracy?: boolean;
  trackingMode?: LocationTrackingMode;
  timeout?: number;
  maximumAge?: number;
  distanceFilter?: number;
  enableBackgroundLocation?: boolean;
  showPermissionExplanation?: boolean;
  onLocationUpdate?: ((location: LocationCoordinates) => void) | undefined;
  onError?: ((error: string) => void) | undefined;
}

export type LocationPermissionResult = 'granted' | 'declined' | 'denied';

interface LocationPermissionRequest {
  /** True only for a direct user action; automatic callers never re-prompt. */
  userInitiated: boolean;
  showExplanation?: boolean;
}

interface PermissionOutcome {
  result: LocationPermissionResult;
  /** Answered from an earlier refusal without prompting. */
  suppressed: boolean;
}

// Shared by every caller in the app: at most one request is in flight.
let pendingPermissionRequest: Promise<PermissionOutcome> | null = null;
let lastRefusal: Exclude<LocationPermissionResult, 'granted'> | null = null;

export const resetLocationPermissionState = (): void => {
  pendingPermissionRequest = null;
  lastRefusal = null;
};

const showPermissionExplanationAlert = (): Promise<boolean> => {
  return new Promise((resolve) => {
    Alert.alert(
      '위치 권한이 필요합니다',
      '주변 역 찾기와 길안내를 위해 위치 정보가 필요합니다.\n\n• 현재 위치 기반 가까운 역 표시\n• 경로를 찾을 때 가까운 역 자동 입력\n• 승강장에서 기다리는 동안 길안내 유지',
      [
        { text: '허용 안함', onPress: () => resolve(false), style: 'cancel' },
        { text: '계속', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
};

const runPermissionRequest = async ({
  userInitiated,
  showExplanation = true,
}: LocationPermissionRequest): Promise<PermissionOutcome> => {
  const { status } = await Location.getForegroundPermissionsAsync();

  if (status === 'granted') {
    // locationService 내부 상태도 동기화 (hasPermission 플래그 설정)
    await locationService.initialize();
    lastRefusal = null;
    return { result: 'granted', suppressed: false };
  }

  if (!userInitiated && lastRefusal) {
    return { result: lastRefusal, suppressed: true };
  }

  if (showExplanation && !(await showPermissionExplanationAlert())) {
    lastRefusal = 'declined';
    return { result: 'declined', suppressed: false };
  }

  if (await locationService.initialize()) {
    lastRefusal = null;
    return { result: 'granted', suppressed: false };
  }

  // initialize() also returns false on errors — only remember a real refusal.
  const { status: after } = await Location.getForegroundPermissionsAsync();
  if (after === 'denied') {
    lastRefusal = 'denied';
  }
  return { result: 'denied', suppressed: false };
};

/**
 * Single entry point for requesting foreground location permission
 * (app explanation first, then the system prompt).
 */
export const ensureLocationPermission = async (
  request: LocationPermissionRequest
): Promise<LocationPermissionResult> => {
  if (!pendingPermissionRequest) {
    pendingPermissionRequest = runPermissionRequest(request).finally(() => {
      pendingPermissionRequest = null;
    });
  }
  const outcome = await pendingPermissionRequest;
  // A user action that joined a silent automatic request must still prompt.
  if (request.userInitiated && outcome.suppressed) {
    return ensureLocationPermission(request);
  }
  return outcome.result;
};

/**
 * Hook for managing user location with permission handling and error management
 */
export const useLocation = (options: UseLocationOptions = {}) => {
  const {
    enableHighAccuracy = false,
    trackingMode = 'normal',
    distanceFilter = 50, // 증가: 10 → 50 (도시 환경에서 충분)
    showPermissionExplanation = true,
    onLocationUpdate,
    onError
  } = options;

  const [state, setState] = useState<UseLocationState>({
    location: null,
    loading: false,
    error: null,
    hasPermission: false,
    hasBackgroundPermission: false,
    isTracking: false,
    trackingMode: 'normal',
    accuracy: null,
  });

  const appStateRef = useRef(AppState.currentState);
  const trackingRef = useRef(false);

  const updateState = useCallback((updates: Partial<UseLocationState>) => {
    setState(prevState => ({ ...prevState, ...updates }));
  }, []);

  const handleLocationUpdate = useCallback((location: LocationCoordinates) => {
    updateState({
      location,
      loading: false,
      error: null,
      accuracy: location.accuracy ?? null,
    });

    if (onLocationUpdate) {
      onLocationUpdate(location);
    }
  }, [updateState, onLocationUpdate]);

  const handleError = useCallback((error: string) => {
    if (__DEV__) {
      console.error('Location error:', error);
    }
    updateState({
      error,
      loading: false,
    });

    if (onError) {
      onError(error);
    }
  }, [updateState, onError]);

  /**
   * Show Android 11+ background permission guide.
   * Resolves false when the user cancels or dismisses it.
   */
  const showBackgroundPermissionGuide = useCallback((): Promise<boolean> => {
    return new Promise((resolve) => {
      if (Platform.OS === 'android' && Platform.Version >= 30) {
        Alert.alert(
          '항상 허용은 필요하지 않습니다',
          '길안내는 "앱 사용 중" 권한만으로 이용할 수 있습니다.\n\n그래도 "항상 허용"으로 바꾸려면:\n1. "권한" 메뉴 선택\n2. "위치" 선택\n3. "항상 허용" 선택',
          [
            { text: '취소', style: 'cancel', onPress: () => resolve(false) },
            { text: '설정으로 이동', onPress: () => resolve(true) },
          ],
          { cancelable: true, onDismiss: () => resolve(false) }
        );
      } else {
        resolve(true);
      }
    });
  }, []);

  /**
   * Initialize location service and request permissions.
   * `userInitiated` re-prompts even after the user refused earlier.
   */
  const initializeLocation = useCallback(async (userInitiated = false) => {
    try {
      updateState({ loading: true, error: null });

      const result = await ensureLocationPermission({
        userInitiated,
        showExplanation: showPermissionExplanation,
      });

      if (result === 'granted') {
        updateState({
          hasPermission: true,
          hasBackgroundPermission: locationService.hasBackgroundLocationPermission(),
          loading: false,
        });
        return true;
      }

      if (result === 'declined') {
        updateState({ loading: false });
        return false;
      }

      handleError('위치 권한이 필요합니다. 설정에서 권한을 허용해주세요.');
      return false;
    } catch (error) {
      handleError(error instanceof Error ? error.message : '위치 서비스 초기화에 실패했습니다.');
      return false;
    }
  }, [updateState, handleError, showPermissionExplanation]);

  /**
   * Request background location permission with proper UI guidance
   */
  const requestBackgroundPermission = useCallback(async (): Promise<boolean> => {
    try {
      if (!state.hasPermission) {
        const initialized = await initializeLocation(true);
        if (!initialized) return false;
      }

      // Show guide for Android 11+
      if (!(await showBackgroundPermissionGuide())) return false;

      const hasBackgroundPermission = await locationService.requestBackgroundPermission();

      updateState({ hasBackgroundPermission });

      if (!hasBackgroundPermission) {
        if (__DEV__) {
          console.warn('Background permission not granted');
        }
      }

      return hasBackgroundPermission;
    } catch (error) {
      handleError(error instanceof Error ? error.message : '백그라운드 권한 요청에 실패했습니다.');
      return false;
    }
  }, [state.hasPermission, initializeLocation, showBackgroundPermissionGuide, updateState, handleError]);

  /**
   * Get current location once
   */
  const getCurrentLocation = useCallback(async (options?: { userInitiated?: boolean }) => {
    if (!state.hasPermission) {
      const initialized = await initializeLocation(options?.userInitiated === true);
      if (!initialized) return null;
    }

    try {
      updateState({ loading: true, error: null });
      
      const location = await locationService.getCurrentLocation(enableHighAccuracy);
      
      if (location) {
        handleLocationUpdate(location);
        return location;
      } else {
        handleError('현재 위치를 가져올 수 없습니다.');
        return null;
      }
    } catch (error) {
      handleError(error instanceof Error ? error.message : '위치 정보를 가져올 수 없습니다.');
      return null;
    }
  }, [state.hasPermission, initializeLocation, enableHighAccuracy, updateState, handleLocationUpdate, handleError]);

  /**
   * Start continuous location tracking with optional mode
   */
  const startTracking = useCallback(async (mode?: LocationTrackingMode) => {
    if (trackingRef.current) {
      if (__DEV__) {
        console.warn('Location tracking already active');
      }
      return true;
    }

    if (!state.hasPermission) {
      const initialized = await initializeLocation();
      if (!initialized) return false;
    }

    try {
      const effectiveMode = mode || trackingMode;
      const success = await locationService.startLocationTracking(
        handleLocationUpdate,
        {
          mode: effectiveMode,
          accuracy: enableHighAccuracy ?
            Location.Accuracy.BestForNavigation :
            undefined, // Let mode config handle it
          distanceInterval: distanceFilter,
        }
      );

      if (success) {
        trackingRef.current = true;
        updateState({ isTracking: true, trackingMode: effectiveMode });
        return true;
      } else {
        handleError('위치 추적을 시작할 수 없습니다.');
        return false;
      }
    } catch (error) {
      handleError(error instanceof Error ? error.message : '위치 추적 시작에 실패했습니다.');
      return false;
    }
  }, [state.hasPermission, initializeLocation, handleLocationUpdate, enableHighAccuracy, trackingMode, distanceFilter, updateState, handleError]);

  /**
   * Start battery-efficient tracking mode
   */
  const startBatteryEfficientTracking = useCallback(async () => {
    return startTracking('batteryEfficient');
  }, [startTracking]);

  /**
   * Start high-accuracy tracking mode (for station arrival detection)
   */
  const startHighAccuracyTracking = useCallback(async () => {
    return startTracking('highAccuracy');
  }, [startTracking]);

  /**
   * Stop location tracking
   */
  const stopTracking = useCallback(() => {
    if (!trackingRef.current) {
      if (__DEV__) {
        console.warn('Location tracking is not active');
      }
      return;
    }

    locationService.stopLocationTracking();
    trackingRef.current = false;
    updateState({ isTracking: false });
  }, [updateState]);

  /**
   * Handle app state changes for battery optimization
   */
  const handleAppStateChange = useCallback((nextAppState: AppStateStatus) => {

    if (appStateRef.current.match(/inactive|background/) && nextAppState === 'active') {
      // App has come to foreground - resume tracking if it was active
      if (trackingRef.current && !state.isTracking) {
        startTracking();
      }
    } else if (appStateRef.current === 'active' && nextAppState.match(/inactive|background/)) {
      // App is going to background - optionally stop tracking for battery saving
      if (state.isTracking && !options.enableBackgroundLocation) {
        stopTracking();
      }
    }

    appStateRef.current = nextAppState;
  }, [state.isTracking, startTracking, stopTracking, options.enableBackgroundLocation]);

  /**
   * Check if location services are available
   */
  const checkLocationServices = useCallback(async () => {
    try {
      const isEnabled = await locationService.isLocationServicesEnabled();
      if (!isEnabled) {
        handleError('위치 서비스가 비활성화되어 있습니다. 설정에서 위치 서비스를 활성화해주세요.');
      }
      return isEnabled;
    } catch {
      handleError('위치 서비스 상태를 확인할 수 없습니다.');
      return false;
    }
  }, [handleError]);

  // Initialize on mount
  useEffect(() => {
    initializeLocation();
  }, [initializeLocation]);

  // App state listener
  useEffect(() => {
    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription?.remove();
  }, [handleAppStateChange]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (trackingRef.current) {
        locationService.stopLocationTracking();
      }
    };
  }, []);

  return {
    ...state,
    getCurrentLocation,
    startTracking,
    startBatteryEfficientTracking,
    startHighAccuracyTracking,
    stopTracking,
    checkLocationServices,
    initializeLocation,
    requestBackgroundPermission,
  };
};

/**
 * Simplified hook for one-time location access
 */
export const useCurrentLocation = () => {
  const [location, setLocation] = useState<LocationCoordinates | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const getLocation = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const hasPermission = await locationService.initialize();
      if (!hasPermission) {
        throw new Error('위치 권한이 필요합니다.');
      }

      const currentLocation = await locationService.getCurrentLocation();
      setLocation(currentLocation);
      return currentLocation;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '위치를 가져올 수 없습니다.';
      setError(errorMessage);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    location,
    loading,
    error,
    getLocation,
  };
};
