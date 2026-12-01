/**
 * useTrainPositions — server mode (realtimePositions/all, positions contract v1).
 * Fresh doc → 0 Seoul API calls; stale/missing doc → direct fallback (30s min).
 */
import { renderHook, act } from '@testing-library/react-native';
import { onSnapshot } from 'firebase/firestore';
import { useTrainPositions } from '@/hooks/useTrainPositions';

jest.mock('@/services/firebase/config', () => ({ firestore: {} }));

// Pin the collector pause window off: these tests run on the real clock and
// would flip to "no direct fallback" between KST 01:00 and 05:30.
jest.mock('@/services/arrival/serverFallbackPolicy', () => ({
  ...jest.requireActual('@/services/arrival/serverFallbackPolicy'),
  isCollectionPausedKst: jest.fn(() => false),
}));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn(() => ({ path: 'realtimePositions/all' })),
  getDoc: jest.fn(),
  onSnapshot: jest.fn(),
}));
jest.mock('@/services/api/seoulSubwayApi', () => ({
  seoulSubwayApi: {
    getRealtimePosition: jest.fn(),
    convertToTrainPosition: jest.fn((row: { trainNo: string; subwayId: string; statnNm: string; updnLine: string }) => ({
      trainNo: row.trainNo,
      subwayId: row.subwayId,
      stationId: '',
      stationName: row.statnNm,
      direction: row.updnLine === '0' ? 'up' : 'down',
      terminalName: '장암',
      status: 'arrived',
      isExpress: false,
      isLastTrain: false,
      receivedAt: null,
    })),
  },
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const mockApi = require('@/services/api/seoulSubwayApi').seoulSubwayApi;
const mockOnSnapshot = onSnapshot as jest.Mock;

const row = (subwayId: string, trainNo: string): Record<string, string> => ({
  subwayId, subwayNm: '', trainNo, statnNm: '강남구청', statnTnm: '장암',
  updnLine: '0', trainSttus: '1', directAt: '0', lstcarAt: '0', recptnDt: '2026-12-01 16:00:00',
});
const docSnap = (fetchedAt: Date, lines: Record<string, unknown>): unknown => ({
  exists: () => true,
  data: () => ({ schemaVersion: 1, fetchedAt, lines }),
});

const flush = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve();
  });
};

describe('useTrainPositions (server mode)', () => {
  const ORIGINAL = process.env.EXPO_PUBLIC_ARRIVAL_SOURCE;
  let emit: ((snap: unknown) => void) | null;
  let emitError: ((error: Error) => void) | null;
  let warnSpy: jest.SpyInstance;
  const unsubscribe = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'server';
    emit = null;
    emitError = null;
    mockOnSnapshot.mockImplementation((_ref, onNext, onError) => {
      emit = onNext;
      emitError = onError;
      return unsubscribe;
    });
    mockApi.getRealtimePosition.mockResolvedValue([]);
  });

  afterEach(() => {
    warnSpy.mockRestore();
    jest.useRealTimers();
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = ORIGINAL;
  });

  it('fresh doc → only this line\'s subwayId rows, lastUpdated = fetchedAt, 0 API calls', async () => {
    const fetchedAt = new Date(Date.now() - 60_000);
    const { result } = renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emit?.(docSnap(fetchedAt, { '1007': [row('1007', '7001'), row('1007', '7003')], '1002': [row('1002', '2001')] }));
    });

    expect(result.current.positions.map((p) => p.trainNo)).toEqual(['7001', '7003']);
    expect(result.current.lastUpdated).toEqual(fetchedAt);
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);

    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    await flush();
    expect(mockApi.getRealtimePosition).not.toHaveBeenCalled();
  });

  it('merges every subwayId of a multi-id line (경의선 1061 + 1063)', async () => {
    const { result } = renderHook(() => useTrainPositions('경의선'));
    await act(async () => {
      emit?.(docSnap(new Date(), { '1061': [row('1061', 'K1')], '1063': [row('1063', 'K2')] }));
    });
    expect(result.current.positions.map((p) => p.trainNo).sort()).toEqual(['K1', 'K2']);
  });

  it('fresh doc without this line → empty, no error, no direct fallback', async () => {
    const { result } = renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emit?.(docSnap(new Date(), {}));
    });
    expect(result.current.positions).toEqual([]);
    expect(result.current.error).toBeNull();
    expect(mockApi.getRealtimePosition).not.toHaveBeenCalled();
  });

  it('stale doc (>180s) → direct fallback with the Seoul line name', async () => {
    mockApi.getRealtimePosition.mockResolvedValue([{ trainNo: 'D1', subwayId: '1007', statnNm: '논현', updnLine: '1' }]);
    const { result } = renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emit?.(docSnap(new Date(Date.now() - 181_000), { '1007': [row('1007', '7001')] }));
    });
    await flush();
    expect(mockApi.getRealtimePosition).toHaveBeenCalledWith('7호선');
    expect(result.current.positions.map((p) => p.trainNo)).toEqual(['D1']);
  });

  it('missing doc → direct fallback, then 30s minimum between direct calls', async () => {
    // #468: the first backoff gap is 30s × jitter [0.8, 1.2) (floored at 30s);
    // pin jitter ×1.0 so the gap is exactly the 30s minimum asserted here.
    const randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5);
    renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emit?.({ exists: () => false, data: () => undefined });
    });
    await flush();
    expect(mockApi.getRealtimePosition).toHaveBeenCalledTimes(1);

    // a second unusable snapshot 5s later must not call again (<30s)
    await act(async () => {
      jest.advanceTimersByTime(5_000);
      emit?.({ exists: () => false, data: () => undefined });
    });
    await flush();
    expect(mockApi.getRealtimePosition).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(25_000);
    });
    await flush();
    expect(mockApi.getRealtimePosition).toHaveBeenCalledTimes(2);
    randomSpy.mockRestore();
  });

  it('a doc that ages out while open → the next 30s tick falls back to direct', async () => {
    renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emit?.(docSnap(new Date(Date.now() - 170_000), { '1007': [row('1007', '7001')] }));
    });
    expect(mockApi.getRealtimePosition).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    await flush();
    expect(mockApi.getRealtimePosition).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes the Firestore listener on unmount', async () => {
    const { unmount } = renderHook(() => useTrainPositions('7'));
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('reattaches on the next tick after a listen error and returns to server data', async () => {
    const { result } = renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emitError?.(new Error('permission-denied'));
      jest.advanceTimersByTime(29_999);
    });
    expect(mockApi.getRealtimePosition).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(mockOnSnapshot).toHaveBeenCalledTimes(2);

    const fetchedAt = new Date();
    await act(async () => {
      emit?.(docSnap(fetchedAt, { '1007': [row('1007', '7009')] }));
    });
    expect(result.current.positions.map((p) => p.trainNo)).toEqual(['7009']);

    mockApi.getRealtimePosition.mockClear();
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(mockApi.getRealtimePosition).not.toHaveBeenCalled();
  });

  it('repeated listen errors retry at most once per 30s tick', async () => {
    renderHook(() => useTrainPositions('7', { refetchInterval: 1_000 }));
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await act(async () => {
        emitError?.(new Error('permission-denied'));
        jest.advanceTimersByTime(29_999);
      });
      expect(mockOnSnapshot).toHaveBeenCalledTimes(attempt);
      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      expect(mockOnSnapshot).toHaveBeenCalledTimes(attempt + 1);
    }
  });

  it('releases synchronously failed listeners and retries only on ticks', async () => {
    mockOnSnapshot.mockImplementation((_ref, _onNext, onError) => {
      onError(new Error('permission-denied'));
      return unsubscribe;
    });
    const { unmount } = renderHook(() => useTrainPositions('7'));
    await flush();
    expect(unsubscribe).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    expect(mockOnSnapshot).toHaveBeenCalledTimes(2);
    expect(unsubscribe).toHaveBeenCalledTimes(2);

    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(2);
  });

  it('does not reattach or fetch after unmount with a failed listener', async () => {
    const { unmount } = renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emitError?.(new Error('permission-denied'));
    });
    unmount();
    mockApi.getRealtimePosition.mockClear();
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(mockOnSnapshot).toHaveBeenCalledTimes(1);
    expect(mockApi.getRealtimePosition).not.toHaveBeenCalled();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('releases the replacement listener on unmount', async () => {
    const replacementUnsubscribe = jest.fn();
    const { unmount } = renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emitError?.(new Error('permission-denied'));
    });
    mockOnSnapshot.mockReturnValueOnce(replacementUnsubscribe);
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(replacementUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it('direct kill switch never subscribes to Firestore', async () => {
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'direct';
    renderHook(() => useTrainPositions('7'));
    await flush();
    expect(mockOnSnapshot).not.toHaveBeenCalled();
    expect(mockApi.getRealtimePosition).toHaveBeenCalledWith('7호선');
  });

  it('every key at the daily cap → quota message instead of the generic error (11/30 bug)', async () => {
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'direct';
    const quotaError = Object.assign(new Error('Seoul API Error (Code: ERROR-337)'), { dailyQuotaExhausted: true });
    mockApi.getRealtimePosition.mockRejectedValue(quotaError);
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = renderHook(() => useTrainPositions('7'));
    await flush();
    expect(result.current.error).toBe('오늘 실시간 조회 한도를 모두 사용했습니다 (자정에 초기화)');
    spy.mockRestore();
  });
});
