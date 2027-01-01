/**
 * usePublicData Hook Tests
 */

import { act, renderHook, waitFor } from '@testing-library/react-native';
import { publicDataApi } from '@/services/api';
import {
  usePublicDataForStation,
  useExitInfo,
  useSubwayAlerts,
} from '../usePublicData';

jest.mock('@/services/api', () => ({
  publicDataApi: {
    getExitInfoGrouped: jest.fn(),
    getActiveAlerts: jest.fn(),
    getAlertsByLine: jest.fn(),
  },
}));

describe('usePublicDataForStation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (publicDataApi.getExitInfoGrouped as jest.Mock).mockResolvedValue([{ exit: '1' }]);
    (publicDataApi.getActiveAlerts as jest.Mock).mockResolvedValue([]);
  });

  it('should fetch all data on mount', async () => {
    const { result } = renderHook(() => usePublicDataForStation('강남'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(publicDataApi.getExitInfoGrouped).toHaveBeenCalledWith('강남');
    expect(publicDataApi.getActiveAlerts).toHaveBeenCalled();
    expect(result.current.exitInfo).toEqual([{ exit: '1' }]);
  });

  it('화면을 켜 둔 채 만료된 공지는 다시 조회하지 않고 사라진다', async () => {
    jest.useFakeTimers();
    try {
      const alert = { alertId: 'a', expiresAt: new Date(Date.now() + 60_000) };
      (publicDataApi.getAlertsByLine as jest.Mock).mockResolvedValue([alert]);
      const { result } = renderHook(() => usePublicDataForStation('강남', { lineName: '2호선' }));
      await act(async () => {
        await jest.advanceTimersByTimeAsync(59_000);
      });
      expect(result.current.alerts).toEqual([alert]);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1_000);
      });
      expect(result.current.alerts).toEqual([]);
      expect(publicDataApi.getAlertsByLine).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('should not fetch when disabled', async () => {
    const { result } = renderHook(() =>
      usePublicDataForStation('강남', { enabled: false })
    );

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(publicDataApi.getExitInfoGrouped).not.toHaveBeenCalled();
  });

  it('should not fetch with empty station name', async () => {
    const { result } = renderHook(() => usePublicDataForStation(''));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(publicDataApi.getExitInfoGrouped).not.toHaveBeenCalled();
  });

  it('should fetch alerts by line when lineName provided', async () => {
    (publicDataApi.getAlertsByLine as jest.Mock).mockResolvedValue([{ id: 'alert-1' }]);

    const { result } = renderHook(() =>
      usePublicDataForStation('강남', { lineName: '2호선' })
    );

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(publicDataApi.getAlertsByLine).toHaveBeenCalledWith('2호선');
    expect(result.current.alerts).toEqual([{ id: 'alert-1' }]);
  });

  it('should handle partial failures gracefully', async () => {
    (publicDataApi.getExitInfoGrouped as jest.Mock).mockResolvedValue([{ exit: '2' }]);
    (publicDataApi.getActiveAlerts as jest.Mock).mockRejectedValue(new Error('fail'));

    const { result } = renderHook(() => usePublicDataForStation('강남'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.exitInfo).toEqual([{ exit: '2' }]);
    expect(result.current.alerts).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it('should provide refetch function', async () => {
    const { result } = renderHook(() => usePublicDataForStation('강남'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.refetch).toBeDefined();
    expect(typeof result.current.refetch).toBe('function');
  });

  describe('lineName switching', () => {
    type Deferred<T> = {
      promise: Promise<T>;
      resolve: (value: T) => void;
    };
    const createDeferred = <T,>(): Deferred<T> => {
      let resolve: (value: T) => void = () => undefined;
      const promise = new Promise<T>((res) => {
        resolve = res;
      });
      return { promise, resolve };
    };

    it('late response of previous lineName does not overwrite latest', async () => {
      const deferredA = createDeferred<{ id: string }[]>();
      const deferredB = createDeferred<{ id: string }[]>();
      (publicDataApi.getAlertsByLine as jest.Mock).mockImplementation((line: string) =>
        line === '2호선' ? deferredA.promise : deferredB.promise
      );

      const { result, rerender } = renderHook(
        ({ line }: { line: string }) => usePublicDataForStation('선릉', { lineName: line }),
        { initialProps: { line: '2호선' } }
      );
      rerender({ line: '수인분당선' });

      await act(async () => {
        deferredB.resolve([{ id: 'alert-B' }]);
      });
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.alerts).toEqual([{ id: 'alert-B' }]);

      await act(async () => {
        deferredA.resolve([{ id: 'alert-A' }]);
      });

      expect(result.current.alerts).toEqual([{ id: 'alert-B' }]);
      expect(result.current.loading).toBe(false);
    });

    it('lineName change clears alerts immediately', async () => {
      const deferredB = createDeferred<{ id: string }[]>();
      (publicDataApi.getAlertsByLine as jest.Mock).mockImplementation((line: string) =>
        line === '2호선' ? Promise.resolve([{ id: 'alert-A' }]) : deferredB.promise
      );

      const { result, rerender } = renderHook(
        ({ line }: { line: string }) => usePublicDataForStation('선릉', { lineName: line }),
        { initialProps: { line: '2호선' } }
      );
      await waitFor(() => expect(result.current.alerts).toEqual([{ id: 'alert-A' }]));

      rerender({ line: '수인분당선' });

      await waitFor(() => expect(result.current.loading).toBe(true));
      expect(result.current.alerts).toEqual([]);
      expect(result.current.exitInfo).toEqual([{ exit: '1' }]);

      await act(async () => {
        deferredB.resolve([{ id: 'alert-B' }]);
      });
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.alerts).toEqual([{ id: 'alert-B' }]);
    });

    it('does not re-call the exit API when only lineName changes', async () => {
      (publicDataApi.getAlertsByLine as jest.Mock).mockImplementation((line: string) =>
        Promise.resolve([{ id: `alert-${line}` }])
      );

      const { result, rerender } = renderHook(
        ({ line }: { line: string }) => usePublicDataForStation('선릉', { lineName: line }),
        { initialProps: { line: '2호선' } }
      );
      await waitFor(() => expect(result.current.loading).toBe(false));

      rerender({ line: '수인분당선' });
      await waitFor(() =>
        expect(result.current.alerts).toEqual([{ id: 'alert-수인분당선' }])
      );

      expect(publicDataApi.getExitInfoGrouped).toHaveBeenCalledTimes(1);
      expect(result.current.exitInfo).toEqual([{ exit: '1' }]);
      expect(result.current.loading).toBe(false);
    });

    it('re-fetches exits when the previous station fetch never completed', async () => {
      const deferredExit = createDeferred<{ exit: string }[]>();
      (publicDataApi.getExitInfoGrouped as jest.Mock)
        .mockImplementationOnce(() => deferredExit.promise)
        .mockResolvedValue([{ exit: '2' }]);
      (publicDataApi.getAlertsByLine as jest.Mock).mockResolvedValue([]);

      const { result, rerender } = renderHook(
        ({ line }: { line: string }) => usePublicDataForStation('선릉', { lineName: line }),
        { initialProps: { line: '2호선' } }
      );
      rerender({ line: '수인분당선' });

      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(publicDataApi.getExitInfoGrouped).toHaveBeenCalledTimes(2);
      expect(result.current.exitInfo).toEqual([{ exit: '2' }]);

      await act(async () => {
        deferredExit.resolve([{ exit: '1' }]);
      });
      expect(result.current.exitInfo).toEqual([{ exit: '2' }]);
    });

    it('re-fetches exits after a failed station fetch when lineName changes', async () => {
      (publicDataApi.getExitInfoGrouped as jest.Mock)
        .mockRejectedValueOnce(new Error('fail'))
        .mockResolvedValue([{ exit: '3' }]);
      (publicDataApi.getAlertsByLine as jest.Mock).mockResolvedValue([]);

      const { result, rerender } = renderHook(
        ({ line }: { line: string }) => usePublicDataForStation('선릉', { lineName: line }),
        { initialProps: { line: '2호선' } }
      );
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.exitInfo).toEqual([]);

      rerender({ line: '수인분당선' });
      await waitFor(() => expect(result.current.exitInfo).toEqual([{ exit: '3' }]));

      expect(publicDataApi.getExitInfoGrouped).toHaveBeenCalledTimes(2);
    });

    it('treats an empty exit list as success (no endless re-fetch)', async () => {
      (publicDataApi.getExitInfoGrouped as jest.Mock).mockResolvedValue([]);
      (publicDataApi.getAlertsByLine as jest.Mock).mockResolvedValue([]);

      const { result, rerender } = renderHook(
        ({ line }: { line: string }) => usePublicDataForStation('선릉', { lineName: line }),
        { initialProps: { line: '2호선' } }
      );
      await waitFor(() => expect(result.current.loading).toBe(false));

      rerender({ line: '수인분당선' });
      await waitFor(() => expect(publicDataApi.getAlertsByLine).toHaveBeenCalledTimes(2));

      expect(publicDataApi.getExitInfoGrouped).toHaveBeenCalledTimes(1);
    });
  });
});

describe('useExitInfo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (publicDataApi.getExitInfoGrouped as jest.Mock).mockResolvedValue([{ exit: '1' }]);
  });

  it('should fetch exit info', async () => {
    const { result } = renderHook(() => useExitInfo('강남'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.exitInfo).toEqual([{ exit: '1' }]);
  });

  it('should not fetch when disabled', async () => {
    const { result } = renderHook(() => useExitInfo('강남', false));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(publicDataApi.getExitInfoGrouped).not.toHaveBeenCalled();
  });

  it('should handle error', async () => {
    (publicDataApi.getExitInfoGrouped as jest.Mock).mockRejectedValue(new Error('fail'));

    const { result } = renderHook(() => useExitInfo('강남'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBeTruthy();
  });
});

describe('useSubwayAlerts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (publicDataApi.getActiveAlerts as jest.Mock).mockResolvedValue([{ id: 'a1' }]);
    (publicDataApi.getAlertsByLine as jest.Mock).mockResolvedValue([{ id: 'a2' }]);
  });

  it('should fetch all active alerts', async () => {
    const { result } = renderHook(() => useSubwayAlerts());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(publicDataApi.getActiveAlerts).toHaveBeenCalled();
    expect(result.current.alerts).toEqual([{ id: 'a1' }]);
  });

  it('should fetch alerts by line', async () => {
    const { result } = renderHook(() => useSubwayAlerts('2호선'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(publicDataApi.getAlertsByLine).toHaveBeenCalledWith('2호선');
    expect(result.current.alerts).toEqual([{ id: 'a2' }]);
  });

  it('should not fetch when disabled', async () => {
    const { result } = renderHook(() => useSubwayAlerts(undefined, false));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(publicDataApi.getActiveAlerts).not.toHaveBeenCalled();
  });

  it('should handle error', async () => {
    (publicDataApi.getActiveAlerts as jest.Mock).mockRejectedValue(new Error('fail'));

    const { result } = renderHook(() => useSubwayAlerts());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBeTruthy();
  });
});
