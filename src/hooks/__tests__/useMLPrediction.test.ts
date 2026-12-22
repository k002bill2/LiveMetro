/**
 * useMLPrediction Hook Tests
 */

import { renderHook, act, waitFor } from '@testing-library/react-native';
import { useAuth } from '@/services/auth/AuthContext';
import { modelService, trainingService } from '@/services/ml';
import { commuteLogService } from '@/services/pattern/commuteLogService';
import { weatherService } from '@/services/weather/weatherService';
import { useLocation } from '@/hooks/useLocation';
import { isPredictionReliable } from '@/models/ml';
import { useMLPrediction } from '../useMLPrediction';

jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('@/services/ml', () => ({
  modelService: {
    initialize: jest.fn(),
    getMetadata: jest.fn(),
    predict: jest.fn(),
    clearCache: jest.fn(),
  },
  trainingService: {
    onProgress: jest.fn().mockReturnValue(jest.fn()),
  },
}));

jest.mock('@/services/pattern/commuteLogService', () => ({
  commuteLogService: {
    getRecentLogsForAnalysis: jest.fn(),
  },
}));

jest.mock('@/services/weather/weatherService', () => ({
  weatherService: {
    initialize: jest.fn().mockResolvedValue(undefined),
    getCurrentWeather: jest.fn().mockResolvedValue(null),
  },
}));

jest.mock('@/hooks/useLocation', () => ({
  useLocation: jest.fn(() => ({ location: null })),
}));

jest.mock('@/models/ml', () => ({
  MIN_LOGS_FOR_ML_TRAINING: 10,
  isPredictionReliable: jest.fn(),
}));

jest.mock('@/models/pattern', () => ({
  getDayOfWeek: jest.fn().mockReturnValue('monday'),
}));

const mockUser = { id: 'user-1' };

describe('useMLPrediction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({ user: mockUser });
    (modelService.initialize as jest.Mock).mockResolvedValue(true);
    (modelService.getMetadata as jest.Mock).mockReturnValue({ version: '1.0' });
    (modelService.predict as jest.Mock).mockResolvedValue({ confidence: 0.8 });
    (commuteLogService.getRecentLogsForAnalysis as jest.Mock).mockResolvedValue([
      { id: '1' }, { id: '2' }, { id: '3' },
    ]);
    (trainingService.onProgress as jest.Mock).mockReturnValue(jest.fn());
  });

  it('should initialize model on mount', async () => {
    const { result } = renderHook(() => useMLPrediction());

    await waitFor(() => expect(result.current.isModelReady).toBe(true));

    expect(modelService.initialize).toHaveBeenCalled();
    expect(result.current.modelMetadata).toEqual({ version: '1.0' });
    expect(result.current.isTensorFlowReady).toBe(false);
  });

  it('should handle initialization error', async () => {
    (modelService.initialize as jest.Mock).mockRejectedValue(new Error('Init failed'));

    const { result } = renderHook(() => useMLPrediction());

    await waitFor(() => expect(result.current.error).toBe('Init failed'));
  });

  it('should load user logs', async () => {
    const { result } = renderHook(() => useMLPrediction());

    await waitFor(() => expect(result.current.logCount).toBe(3));

    expect(commuteLogService.getRecentLogsForAnalysis).toHaveBeenCalledWith('user-1');
  });

  it('should clear logs without user', async () => {
    (useAuth as jest.Mock).mockReturnValue({ user: null });

    const { result } = renderHook(() => useMLPrediction());

    await waitFor(() => expect(result.current.logCount).toBe(0));
  });

  it('should subscribe to training progress', () => {
    renderHook(() => useMLPrediction());

    expect(trainingService.onProgress).toHaveBeenCalled();
  });

  describe('refreshPrediction', () => {
    it('should refresh prediction', async () => {
      const mockPrediction = { confidence: 0.85, predictedDuration: 30 };
      (modelService.predict as jest.Mock).mockResolvedValue(mockPrediction);

      const { result } = renderHook(() => useMLPrediction());

      await waitFor(() => expect(result.current.isModelReady).toBe(true));

      await act(async () => {
        await result.current.refreshPrediction();
      });

      await waitFor(() => {
        expect(result.current.prediction).toEqual(mockPrediction);
      });
    });

    it('should require login', async () => {
      (useAuth as jest.Mock).mockReturnValue({ user: null });

      const { result } = renderHook(() => useMLPrediction());

      await act(async () => {
        await result.current.refreshPrediction();
      });

      expect(result.current.error).toBeTruthy();
    });

    it('should require model ready', async () => {
      (modelService.initialize as jest.Mock).mockResolvedValue(false);

      const { result } = renderHook(() => useMLPrediction());

      await waitFor(() => expect(result.current.isModelReady).toBe(false));

      await act(async () => {
        await result.current.refreshPrediction();
      });

      expect(result.current.error).toBeTruthy();
    });

    it('should handle predict error', async () => {
      (modelService.predict as jest.Mock).mockRejectedValue(new Error('Predict failed'));

      const { result } = renderHook(() => useMLPrediction());

      await waitFor(() => expect(result.current.isModelReady).toBe(true));

      await act(async () => {
        await result.current.refreshPrediction();
      });

      expect(result.current.error).toBe('Predict failed');
    });

    it('자동 weather 주입: weatherService.getCurrentWeather 호출 후 currentWeather를 modelService.predict에 전달', async () => {
      // weatherService가 'rain' 조건 반환
      (weatherService.getCurrentWeather as jest.Mock).mockResolvedValue({
        condition: 'rain',
        temperature: 18,
        humidity: 80,
        precipitation: 5,
        description: '비',
        icon: 'cloud-rain',
        timestamp: new Date(),
        location: '서울',
      });

      const { result } = renderHook(() => useMLPrediction());

      await waitFor(() => expect(result.current.isModelReady).toBe(true));
      // weather fetch는 mount 시 비동기로 진행됨 — getCurrentWeather가 호출될 때까지 대기
      await waitFor(() => expect(weatherService.getCurrentWeather).toHaveBeenCalled());

      await act(async () => {
        await result.current.refreshPrediction();
      });

      // modelService.predict가 weather='rain'으로 호출됐는지 확인
      expect(modelService.predict).toHaveBeenCalledWith(
        expect.any(Array),
        'monday',
        expect.objectContaining({ weather: 'rain' }),
      );
    });

    it('위치가 있거나 바뀌어도 위치를 읽지 않고 날씨를 한 번만 요청한다', async () => {
      (useLocation as jest.Mock).mockReturnValue({
        location: { latitude: 35.1, longitude: 129.0 },
      });
      const { result, rerender } = renderHook(() => useMLPrediction());
      await waitFor(() => expect(result.current.isModelReady).toBe(true));
      await waitFor(() => expect(weatherService.getCurrentWeather).toHaveBeenCalled());

      (useLocation as jest.Mock).mockReturnValue({
        location: { latitude: 35.2, longitude: 129.1 },
      });
      rerender({});
      await act(async () => undefined);

      expect((weatherService.getCurrentWeather as jest.Mock).mock.calls).toEqual([[]]);
      expect(useLocation).not.toHaveBeenCalled();
    });

    it('호출자가 명시한 options.weather가 자동 주입보다 우선 (override)', async () => {
      (weatherService.getCurrentWeather as jest.Mock).mockResolvedValue({
        condition: 'rain',
        temperature: 18,
        humidity: 80,
        precipitation: 5,
        description: '비',
        icon: 'cloud-rain',
        timestamp: new Date(),
        location: '서울',
      });

      const { result } = renderHook(() => useMLPrediction());
      await waitFor(() => expect(result.current.isModelReady).toBe(true));
      await waitFor(() => expect(weatherService.getCurrentWeather).toHaveBeenCalled());

      await act(async () => {
        // 명시적으로 'snow' override
        await result.current.refreshPrediction(undefined, { weather: 'snow' });
      });

      expect(modelService.predict).toHaveBeenCalledWith(
        expect.any(Array),
        'monday',
        expect.objectContaining({ weather: 'snow' }),
      );
    });

    it('weather fetch 실패 시 weather 미주입 (graceful degrade)', async () => {
      (weatherService.getCurrentWeather as jest.Mock).mockResolvedValue(null);

      const { result } = renderHook(() => useMLPrediction());
      await waitFor(() => expect(result.current.isModelReady).toBe(true));

      await act(async () => {
        await result.current.refreshPrediction();
      });

      // modelService.predict의 3번째 인자(options)에 weather 키가 없어야 함.
      // (modelService 내부에서 'clear' 기본값으로 fallback)
      const lastCall = (modelService.predict as jest.Mock).mock.calls.at(-1);
      const opts = lastCall?.[2] ?? {};
      expect(opts.weather).toBeUndefined();
    });
  });

  // Route context: the hero pipeline registers its 출근 OD so the fallback
  // model averages only that leg's logs (mixed-leg averages invert — the
  // 13:15→13:05 / "1430분" screenshot bug). Route-less callers keep the old
  // options shape untouched.
  describe('route context', () => {
    it('passes the registered OD to modelService.predict on auto-refresh', async () => {
      const { result } = renderHook(() =>
        useMLPrediction({ originStationName: '산곡', destinationStationName: '선릉' }),
      );

      await waitFor(() => expect(result.current.prediction).toBeTruthy());

      expect(modelService.predict).toHaveBeenCalledWith(
        expect.any(Array),
        'monday',
        expect.objectContaining({
          originStationName: '산곡',
          destinationStationName: '선릉',
        }),
      );
    });

    it('re-predicts with the OD once the route resolves (route-less → routed rerender)', async () => {
      const { result, rerender } = renderHook(
        ({ route }: { route?: { originStationName: string; destinationStationName: string } }) =>
          useMLPrediction(route),
        { initialProps: { route: undefined } },
      );

      await waitFor(() => expect(result.current.prediction).toBeTruthy());
      const callsBefore = (modelService.predict as jest.Mock).mock.calls.length;

      rerender({ route: { originStationName: '산곡', destinationStationName: '선릉' } });

      await waitFor(() => {
        const lastCall = (modelService.predict as jest.Mock).mock.calls.at(-1);
        expect(lastCall?.[2]).toEqual(
          expect.objectContaining({ originStationName: '산곡', destinationStationName: '선릉' }),
        );
      });
      expect((modelService.predict as jest.Mock).mock.calls.length).toBeGreaterThan(callsBefore);
    });

    it('keeps route-less callers on the old options shape (no OD keys)', async () => {
      const { result } = renderHook(() => useMLPrediction());

      await waitFor(() => expect(result.current.prediction).toBeTruthy());

      const opts = (modelService.predict as jest.Mock).mock.calls.at(-1)?.[2] ?? {};
      expect(opts.originStationName).toBeUndefined();
      expect(opts.destinationStationName).toBeUndefined();
    });

    // Race regression: when the route context resolves while the initial
    // route-less request is still in flight, the hook must (1) still issue the
    // OD-scoped request and (2) ignore the stale route-less response even if
    // it arrives LAST — otherwise the mixed-population prediction overwrites
    // the OD-scoped one in state.
    it('does not let a late route-less response overwrite the newer OD-scoped prediction', async () => {
      const resolvers: ((value: unknown) => void)[] = [];
      const capturedOptions: Record<string, unknown>[] = [];
      (modelService.predict as jest.Mock).mockImplementation(
        (_logs: unknown, _day: unknown, opts?: Record<string, unknown>) =>
          new Promise((resolve) => {
            capturedOptions.push(opts ?? {});
            resolvers.push(resolve);
          }),
      );

      const { result, rerender } = renderHook(
        ({ route }: { route?: { originStationName: string; destinationStationName: string } }) =>
          useMLPrediction(route),
        { initialProps: { route: undefined } },
      );

      // Auto-refresh fires the route-less request first; keep it pending.
      await waitFor(() => expect(resolvers.length).toBe(1));

      // Route resolves while request #1 is still in flight.
      rerender({ route: { originStationName: '산곡', destinationStationName: '선릉' } });
      await waitFor(() => expect(resolvers.length).toBe(2));
      expect(capturedOptions[1]).toEqual(
        expect.objectContaining({ originStationName: '산곡', destinationStationName: '선릉' }),
      );

      const routedResult = {
        confidence: 0.8,
        originStationName: '산곡',
        destinationStationName: '선릉',
      };
      const routelessResult = { confidence: 0.4 };

      // Responses arrive INVERTED: the newer OD-scoped one first…
      await act(async () => {
        resolvers[1]!(routedResult);
      });
      await waitFor(() => expect(result.current.prediction).toEqual(routedResult));

      // …then the stale route-less one — it must NOT overwrite the state.
      await act(async () => {
        resolvers[0]!(routelessResult);
      });
      expect(result.current.prediction).toEqual(routedResult);
      expect(result.current.loading).toBe(false);
    });

    it('ignores a half-specified route (destination missing)', async () => {
      const { result } = renderHook(() =>
        useMLPrediction({ originStationName: '산곡', destinationStationName: undefined }),
      );

      await waitFor(() => expect(result.current.prediction).toBeTruthy());

      const opts = (modelService.predict as jest.Mock).mock.calls.at(-1)?.[2] ?? {};
      expect(opts.originStationName).toBeUndefined();
    });
  });

  describe('trainModel', () => {
    it('should return error without user', async () => {
      (useAuth as jest.Mock).mockReturnValue({ user: null });

      const { result } = renderHook(() => useMLPrediction());

      let trainingResult: { success?: boolean };
      await act(async () => {
        trainingResult = await result.current.trainModel();
      });

      expect(trainingResult!.success).toBe(false);
    });

    it('should return error with insufficient data', async () => {
      (commuteLogService.getRecentLogsForAnalysis as jest.Mock).mockResolvedValue([{ id: '1' }]);

      const { result } = renderHook(() => useMLPrediction());

      await waitFor(() => expect(result.current.logCount).toBe(1));

      let trainingResult: { success?: boolean; error?: string };
      await act(async () => {
        trainingResult = await result.current.trainModel();
      });

      expect(trainingResult!.success).toBe(false);
      expect(trainingResult!.error).toContain('데이터가 부족');
    });

    it('should return disabled message with sufficient data', async () => {
      const mockLogs = Array.from({ length: 15 }, (_, i) => ({ id: `log-${i}` }));
      (commuteLogService.getRecentLogsForAnalysis as jest.Mock).mockResolvedValue(mockLogs);

      const { result } = renderHook(() => useMLPrediction());

      await waitFor(() => expect(result.current.logCount).toBe(15));

      let trainingResult: { success?: boolean; error?: string };
      await act(async () => {
        trainingResult = await result.current.trainModel();
      });

      expect(trainingResult!.success).toBe(false);
      expect(trainingResult!.error).toContain('비활성화');
    });
  });

  describe('getWeekPredictions', () => {
    it('should return predictions for 7 days', async () => {
      const { result } = renderHook(() => useMLPrediction());

      await waitFor(() => expect(result.current.isModelReady).toBe(true));

      let predictions: unknown[];
      await act(async () => {
        predictions = await result.current.getWeekPredictions();
      });

      expect(predictions!).toHaveLength(7);
    });

    it('should handle individual day errors', async () => {
      // First call may happen from auto-prediction, so set up enough mocks
      (modelService.predict as jest.Mock).mockResolvedValue({ confidence: 0.7 });

      const { result } = renderHook(() => useMLPrediction());

      await waitFor(() => expect(result.current.isModelReady).toBe(true));

      // Now set up for the week predictions call
      (modelService.predict as jest.Mock).mockReset();
      let callCount = 0;
      (modelService.predict as jest.Mock).mockImplementation(() => {
        callCount++;
        if (callCount === 2) {
          return Promise.reject(new Error('fail'));
        }
        return Promise.resolve({ confidence: 0.7 });
      });

      let predictions: unknown[];
      await act(async () => {
        predictions = await result.current.getWeekPredictions();
      });

      expect(predictions!).toHaveLength(7);
      expect(predictions![1]).toBeNull(); // 2nd call failed
    });
  });

  describe('clearCache', () => {
    it('should clear cache and prediction', async () => {
      const { result } = renderHook(() => useMLPrediction());

      await waitFor(() => expect(result.current.isModelReady).toBe(true));

      act(() => {
        result.current.clearCache();
      });

      expect(modelService.clearCache).toHaveBeenCalled();
      expect(result.current.prediction).toBeNull();
    });
  });

  describe('checkReliability', () => {
    it('should return false without prediction', () => {
      const { result } = renderHook(() => useMLPrediction());

      expect(result.current.checkReliability()).toBe(false);
    });

    it('should delegate to isPredictionReliable', async () => {
      (isPredictionReliable as jest.Mock).mockReturnValue(true);

      const { result } = renderHook(() => useMLPrediction());

      await waitFor(() => expect(result.current.isModelReady).toBe(true));

      // Trigger auto-prediction
      await waitFor(() => expect(result.current.prediction).toBeTruthy());

      const reliable = result.current.checkReliability(0.7);
      expect(reliable).toBe(true);
    });
  });

  describe('hasEnoughData', () => {
    it('should return false with few logs', async () => {
      (commuteLogService.getRecentLogsForAnalysis as jest.Mock).mockResolvedValue([{ id: '1' }]);

      const { result } = renderHook(() => useMLPrediction());

      await waitFor(() => expect(result.current.logCount).toBe(1));

      expect(result.current.hasEnoughData).toBe(false);
    });

    it('should return true with enough logs', async () => {
      const mockLogs = Array.from({ length: 15 }, (_, i) => ({ id: `${i}` }));
      (commuteLogService.getRecentLogsForAnalysis as jest.Mock).mockResolvedValue(mockLogs);

      const { result } = renderHook(() => useMLPrediction());

      await waitFor(() => expect(result.current.logCount).toBe(15));

      expect(result.current.hasEnoughData).toBe(true);
    });
  });
});
