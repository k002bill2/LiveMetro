/**
 * Realtime (data.go.kr) congestion wiring into useCongestion/useTrainCongestion:
 * 30s polling, unmount cleanup, Firestore path untouched.
 */
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { liveSnapshot } from '@/__tests__/congestionTestUtils';
import { useCongestion, useTrainCongestion } from '@/hooks/useCongestion';
import { congestionService } from '@/services/congestion/congestionService';
import { getRealtimeLineSnapshot } from '@/services/congestion/realtimeCongestionService';
import type { LineCongestionResult } from '@/services/api/seoulMetroCongestionApi';
import { CongestionLevel, RealtimeTrainCongestion, TrainCongestionSummary } from '@/models/congestion';

jest.mock('@/services/congestion/congestionService', () => ({
  congestionService: {
    getTrainCongestion: jest.fn(),
    getLineCongestion: jest.fn(),
    subscribeToTrainCongestion: jest.fn(() => jest.fn()),
    subscribeToLineCongestion: jest.fn(() => jest.fn()),
    submitReport: jest.fn(),
    hasRecentReport: jest.fn(),
  },
}));

jest.mock('@/services/congestion/realtimeCongestionService', () => ({
  ...jest.requireActual('@/services/congestion/realtimeCongestionService'),
  getRealtimeLineSnapshot: jest.fn(),
}));

jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: jest.fn(() => ({ user: null })),
}));

const mockGetRealtime = getRealtimeLineSnapshot as jest.MockedFunction<typeof getRealtimeLineSnapshot>;
const mockService = congestionService as jest.Mocked<typeof congestionService>;

const realtime: RealtimeTrainCongestion = {
  lineId: '2',
  trainNo: '2145',
  rawTrainNo: '2145',
  direction: 'up',
  nowStationName: '강남',
  nowStationCode: '0222',
  nextStationName: '역삼',
  cars: [{ carNumber: 1, rate: 45.5, level: CongestionLevel.MODERATE }],
  observedAt: new Date('2026-12-19T08:00:00+09:00'),
};

const crowdSummary: TrainCongestionSummary = {
  id: '2_up_2145',
  trainId: '2145',
  lineId: '2',
  direction: 'up',
  cars: [{ carNumber: 1, congestionLevel: CongestionLevel.LOW, reportCount: 3, lastUpdated: new Date() }],
  overallLevel: CongestionLevel.LOW,
  reportCount: 3,
  lastUpdated: new Date(),
};

beforeEach(() => {
  jest.useFakeTimers();
  // Matching enforces the 5-minute freshness window against the observation time.
  jest.setSystemTime(new Date('2026-12-19T08:00:30+09:00'));
  mockGetRealtime.mockReset();
  mockService.subscribeToLineCongestion.mockImplementation(() => jest.fn());
  mockService.subscribeToTrainCongestion.mockImplementation(() => jest.fn());
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useCongestion — realtime API source', () => {
  it('provides the API summary (with rate) as trainCongestion for supported lines', async () => {
    mockGetRealtime.mockResolvedValue(liveSnapshot([realtime]));
    const { result } = renderHook(() => useCongestion({ lineId: '1002', trainId: '2145', direction: 'up' }));
    await waitFor(() => expect(result.current.trainCongestion?.cars[0]?.rate).toBe(45.5));
    expect(mockGetRealtime).toHaveBeenCalledWith('1002');
    expect(result.current.trainCongestion?.overallLevel).toBe(CongestionLevel.MODERATE);
  });

  it('polls every 31s and stops after unmount', async () => {
    mockGetRealtime.mockResolvedValue(liveSnapshot([realtime]));
    const clearSpy = jest.spyOn(global, 'clearInterval');
    const { unmount } = renderHook(() => useCongestion({ lineId: '2', trainId: '2145', direction: 'up' }));
    await waitFor(() => expect(mockGetRealtime).toHaveBeenCalledTimes(1));
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    expect(mockGetRealtime).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });
    expect(mockGetRealtime).toHaveBeenCalledTimes(2);
    unmount();
    expect(clearSpy).toHaveBeenCalled();
    clearSpy.mockRestore();
    await act(async () => {
      jest.advanceTimersByTime(120_000);
    });
    expect(mockGetRealtime).toHaveBeenCalledTimes(2);
  });

  it('does not poll for unsupported lines and keeps the Firestore summary', async () => {
    mockService.subscribeToLineCongestion.mockImplementation((_lineId, cb) => {
      cb([{ ...crowdSummary, lineId: '3' }]);
      return jest.fn();
    });
    const { result } = renderHook(() => useCongestion({ lineId: '3', trainId: '2145', direction: 'up' }));
    await waitFor(() => expect(result.current.trainCongestion?.reportCount).toBe(3));
    expect(mockGetRealtime).not.toHaveBeenCalled();
  });

  it('falls back to the Firestore summary when the API has no match', async () => {
    mockGetRealtime.mockResolvedValue(liveSnapshot([]));
    mockService.subscribeToLineCongestion.mockImplementation((_lineId, cb) => {
      cb([crowdSummary]);
      return jest.fn();
    });
    const { result } = renderHook(() => useCongestion({ lineId: '2', trainId: '2145', direction: 'up' }));
    await waitFor(() => expect(mockGetRealtime).toHaveBeenCalled());
    expect(result.current.trainCongestion?.reportCount).toBe(3);
  });

  it('P3-5: falls back to the Firestore summary when the matched train has no graded car', async () => {
    mockGetRealtime.mockResolvedValue(
      liveSnapshot([
        {
          ...realtime,
          cars: [{ carNumber: 1, rate: 180, level: null }],
        },
      ])
    );
    mockService.subscribeToLineCongestion.mockImplementation((_lineId, cb) => {
      cb([crowdSummary]);
      return jest.fn();
    });
    const { result } = renderHook(() => useCongestion({ lineId: '2', trainId: '2145', direction: 'up' }));
    await waitFor(() => expect(mockGetRealtime).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.trainCongestion?.reportCount).toBe(3);
    expect(result.current.trainCongestion?.overallLevel).toBe(CongestionLevel.LOW);
    expect(result.current.trainCongestion?.cars[0]?.reportCount).toBe(3);
  });

  it('D2: realtimeLoading stays true until the first API response, even if Firestore answers first', async () => {
    let resolveApi: (v: LineCongestionResult | null) => void = () => undefined;
    mockGetRealtime.mockImplementation(
      () => new Promise((resolve) => { resolveApi = resolve; })
    );
    mockService.subscribeToLineCongestion.mockImplementation((_lineId, cb) => {
      cb([]);
      return jest.fn();
    });
    const { result } = renderHook(() => useCongestion({ lineId: '2', trainId: '2145', direction: 'up' }));
    expect(result.current.loading).toBe(false);
    expect(result.current.realtimeLoading).toBe(true);
    await act(async () => {
      resolveApi(null);
    });
    expect(result.current.realtimeLoading).toBe(false);
    expect(result.current.trainCongestion).toBeNull();
  });

  it('D2: realtimeLoading resolves from the API alone when Firestore never calls back (offline)', async () => {
    mockGetRealtime.mockResolvedValue(liveSnapshot([realtime]));
    const { result } = renderHook(() => useCongestion({ lineId: '2', trainId: '2145', direction: 'up' }));
    await waitFor(() => expect(result.current.realtimeLoading).toBe(false));
    expect(result.current.loading).toBe(true);
    expect(result.current.trainCongestion?.cars[0]?.rate).toBe(45.5);
  });

  it('D2: realtimeLoading is false when there is nothing to poll (autoSubscribe off / unsupported line)', () => {
    const off = renderHook(() =>
      useCongestion({ lineId: '2', trainId: '2145', direction: 'up', autoSubscribe: false })
    );
    expect(off.result.current.realtimeLoading).toBe(false);
    const line3 = renderHook(() => useCongestion({ lineId: '3', trainId: '2145', direction: 'up' }));
    expect(line3.result.current.realtimeLoading).toBe(false);
  });

  it('D2: switching trains never exposes the previous train summary or a settled state', async () => {
    mockGetRealtime.mockResolvedValueOnce(liveSnapshot([realtime])).mockImplementation(() => new Promise(() => undefined));
    const seen: { trainId: string; loading: boolean; rate: number | null | undefined }[] = [];
    const { result, rerender } = renderHook(
      ({ trainId }: { trainId: string }) => {
        const r = useCongestion({ lineId: '2', trainId, direction: 'up' });
        seen.push({ trainId, loading: r.realtimeLoading, rate: r.trainCongestion?.cars[0]?.rate });
        return r;
      },
      { initialProps: { trainId: '2145' } }
    );
    await waitFor(() => expect(result.current.realtimeLoading).toBe(false));
    rerender({ trainId: '2999' });
    const after = seen.filter((s) => s.trainId === '2999');
    expect(after.length).toBeGreaterThan(0);
    // Same line snapshot is re-matched for the new train: never the previous train's bars.
    expect(after.every((s) => s.rate === undefined)).toBe(true);
    expect(result.current.realtimeStatus).toBe('notMeasured');
    expect(mockGetRealtime).toHaveBeenCalledTimes(1);
  });

  it('realtimeStatus separates notMeasured (answered, absent) from unavailable (error)', async () => {
    mockGetRealtime.mockResolvedValue(liveSnapshot([]));
    const absent = renderHook(() => useCongestion({ lineId: '2', trainId: '2145', direction: 'up' }));
    await waitFor(() => expect(absent.result.current.realtimeStatus).toBe('notMeasured'));
    absent.unmount();
    mockGetRealtime.mockResolvedValue(null);
    const failed = renderHook(() => useCongestion({ lineId: '2', trainId: '2145', direction: 'up' }));
    await waitFor(() => expect(failed.result.current.realtimeLoading).toBe(false));
    expect(failed.result.current.realtimeStatus).toBe('unavailable');
  });

  it('includeRealtime: false keeps the Firestore subscription but never polls the API', async () => {
    renderHook(() => useCongestion({ lineId: '2', trainId: '2145', direction: 'up', includeRealtime: false }));
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(mockGetRealtime).not.toHaveBeenCalled();
    expect(mockService.subscribeToLineCongestion).toHaveBeenCalled();
  });

  it('does not poll when autoSubscribe is false', async () => {
    renderHook(() => useCongestion({ lineId: '2', trainId: '2145', direction: 'up', autoSubscribe: false }));
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(mockGetRealtime).not.toHaveBeenCalled();
  });
});

describe('useTrainCongestion — realtime API source', () => {
  it('prefers the API summary and cleans up its timer on unmount', async () => {
    mockGetRealtime.mockResolvedValue(liveSnapshot([realtime]));
    const clearSpy = jest.spyOn(global, 'clearInterval');
    const { result, unmount } = renderHook(() => useTrainCongestion('2', 'up', '2145'));
    await waitFor(() => expect(result.current.congestion?.cars[0]?.rate).toBe(45.5));
    unmount();
    expect(clearSpy).toHaveBeenCalled();
    clearSpy.mockRestore();
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(mockGetRealtime).toHaveBeenCalledTimes(1);
  });
});
