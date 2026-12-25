/**
 * useLocation 권한 안내 문구.
 * 위치 권한 화면(LocationPermissionScreen)과 같은 내용이어야 하고,
 * 앱에 없는 기능이나 필요 없는 권한을 이유로 들지 않아야 한다.
 */
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Alert, Platform } from 'react-native';
import * as Location from 'expo-location';
import { useLocation } from '@/hooks/useLocation';

jest.mock('@/services/location/locationService', () => ({
  locationService: {
    initialize: jest.fn(() => Promise.resolve(true)),
    hasBackgroundLocationPermission: jest.fn(() => false),
    requestBackgroundPermission: jest.fn(() => Promise.resolve(false)),
    stopLocationTracking: jest.fn(),
  },
}));

jest.mock('expo-location', () => ({
  Accuracy: { BestForNavigation: 6 },
  getForegroundPermissionsAsync: jest.fn(),
}));

describe('useLocation 권한 안내 문구', () => {
  const originalOS = Platform.OS;
  const originalVersion = Object.getOwnPropertyDescriptor(Platform, 'Version');
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    // 마지막 버튼(계속·설정으로 이동)을 누른 것으로 처리한다.
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.[buttons.length - 1]?.onPress?.();
    });
  });

  afterEach(() => {
    alertSpy.mockRestore();
    Platform.OS = originalOS;
    if (originalVersion) Object.defineProperty(Platform, 'Version', originalVersion);
  });

  it('권한을 요청하기 전에 위치 권한 화면과 같은 용도를 안내한다', async () => {
    (Location.getForegroundPermissionsAsync as jest.Mock).mockResolvedValue({ status: 'undetermined' });

    const { result } = renderHook(() => useLocation());
    await waitFor(() => {
      expect(result.current.hasPermission).toBe(true);
    });

    expect(alertSpy).toHaveBeenCalledWith(
      '위치 권한이 필요합니다',
      '주변 역 찾기와 길안내를 위해 위치 정보가 필요합니다.\n\n• 현재 위치 기반 가까운 역 표시\n• 경로를 찾을 때 가까운 역 자동 입력\n• 승강장에서 기다리는 동안 길안내 유지',
      expect.any(Array),
      expect.any(Object),
    );
  });

  it('Android 안내 창은 「항상 허용」이 필요하지 않다고 알린다', async () => {
    Platform.OS = 'android';
    Object.defineProperty(Platform, 'Version', { configurable: true, get: () => 34 });
    (Location.getForegroundPermissionsAsync as jest.Mock).mockResolvedValue({ status: 'granted' });

    const { result } = renderHook(() => useLocation());
    await waitFor(() => {
      expect(result.current.hasPermission).toBe(true);
    });
    await act(async () => {
      await result.current.requestBackgroundPermission();
    });

    const [title, message] = alertSpy.mock.calls[0];
    expect(title).toBe('항상 허용은 필요하지 않습니다');
    expect(message).toContain('길안내는 "앱 사용 중" 권한만으로 이용할 수 있습니다.');
    expect(message).not.toMatch(/알림을 받으려면/);
  });
});
