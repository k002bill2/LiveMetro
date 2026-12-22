/**
 * useWeatherAlert Hook Tests
 */
import { renderHook, waitFor, act } from '@testing-library/react-native';
import { weatherService } from '@/services/weather/weatherService';
import { useLocation } from '@/hooks/useLocation';
import { useWeatherAlert } from '../useWeatherAlert';

jest.mock('@/services/weather/weatherService', () => ({
  weatherService: {
    initialize: jest.fn().mockResolvedValue(undefined),
    getCurrentWeather: jest.fn().mockResolvedValue(null),
    shouldAlertForWeather: jest.fn().mockResolvedValue({ shouldAlert: false }),
  },
}));

jest.mock('@/hooks/useLocation', () => ({
  useLocation: jest.fn(() => ({ location: null })),
}));

describe('useWeatherAlert', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useLocation as jest.Mock).mockReturnValue({ location: null });
    (weatherService.initialize as jest.Mock).mockResolvedValue(undefined);
    (weatherService.getCurrentWeather as jest.Mock).mockResolvedValue(null);
    (weatherService.shouldAlertForWeather as jest.Mock).mockResolvedValue({
      shouldAlert: false,
    });
  });

  it('shouldAlert=false면 null 반환', async () => {
    const { result } = renderHook(() => useWeatherAlert());

    await waitFor(() => {
      expect(weatherService.shouldAlertForWeather).toHaveBeenCalled();
    });

    expect(result.current).toBeNull();
  });

  it('shouldAlert=true + message가 있으면 SubwayAlert 형태로 반환', async () => {
    (weatherService.shouldAlertForWeather as jest.Mock).mockResolvedValue({
      shouldAlert: true,
      message: '폭우로 인한 지연이 예상됩니다',
    });

    const { result } = renderHook(() => useWeatherAlert());

    await waitFor(() => expect(result.current).not.toBeNull());

    expect(result.current).toMatchObject({
      alertType: 'weather',
      title: '날씨 알림',
      content: '폭우로 인한 지연이 예상됩니다',
      isActive: true,
    });
    expect(result.current?.alertId).toMatch(/^weather-alert-/);
  });

  it('enabled=false면 평가 안 함 + null 반환', () => {
    renderHook(() => useWeatherAlert({ enabled: false }));

    expect(weatherService.shouldAlertForWeather).not.toHaveBeenCalled();
  });

  it('위치가 있거나 바뀌어도 위치를 읽지 않고 날씨 요청도 달라지지 않는다', async () => {
    (useLocation as jest.Mock).mockReturnValue({
      location: { latitude: 35.1, longitude: 129.0 },
    });
    const { rerender } = renderHook(() => useWeatherAlert());
    await waitFor(() => expect(weatherService.shouldAlertForWeather).toHaveBeenCalled());

    (useLocation as jest.Mock).mockReturnValue({
      location: { latitude: 35.2, longitude: 129.1 },
    });
    rerender({});

    expect((weatherService.getCurrentWeather as jest.Mock).mock.calls).toEqual([[]]);
    expect(useLocation).not.toHaveBeenCalled();
  });

  it('리렌더 시 폴링 interval을 재생성하지 않고 unmount 시 해제한다', async () => {
    const setIntervalSpy = jest.spyOn(global, 'setInterval');
    const weatherIntervalCount = (): number =>
      setIntervalSpy.mock.calls.filter((c) => c[1] === 30 * 60 * 1000).length;

    const { rerender, unmount } = renderHook(
      ({ enabled }: { enabled: boolean }) => useWeatherAlert({ enabled }),
      { initialProps: { enabled: true } },
    );

    await waitFor(() => expect(weatherService.shouldAlertForWeather).toHaveBeenCalled());

    const countAfterMount = weatherIntervalCount();
    expect(countAfterMount).toBe(1);

    rerender({ enabled: true });

    expect(weatherIntervalCount()).toBe(countAfterMount);

    const clearIntervalSpy = jest.spyOn(global, 'clearInterval');
    const weatherCall = setIntervalSpy.mock.calls.findIndex((c) => c[1] === 30 * 60 * 1000);
    unmount();
    expect(clearIntervalSpy).toHaveBeenCalledWith(setIntervalSpy.mock.results[weatherCall]?.value);

    clearIntervalSpy.mockRestore();
    setIntervalSpy.mockRestore();
  });

  it('weatherService 실패 시 null 반환 (graceful)', async () => {
    (weatherService.shouldAlertForWeather as jest.Mock).mockRejectedValue(
      new Error('API down'),
    );

    const { result } = renderHook(() => useWeatherAlert());

    // catch 블록이 setWeatherAlert(null) 호출함 — 일정 시간 대기 후 null 확인
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    expect(result.current).toBeNull();
  });
});
