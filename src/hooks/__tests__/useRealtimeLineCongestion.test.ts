/**
 * useRealtimeLineCongestion — one line snapshot per poll, matched to every
 * requested train (산곡 재현: 7114 없음 / 7077 있음 / 7081 없음).
 */
import { AppState, type AppStateStatus } from 'react-native';
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { fallbackSnapshot, liveSnapshot } from '@/__tests__/congestionTestUtils';
import { useRealtimeLineCongestion } from '@/hooks/useRealtimeLineCongestion';
import { fetchLineCongestion } from '@/services/api/seoulMetroCongestionApi';
import { CongestionLevel, RealtimeTrainCongestion } from '@/models/congestion';

jest.mock('@/services/api/seoulMetroCongestionApi', () => ({
  ...jest.requireActual('@/services/api/seoulMetroCongestionApi'),
  fetchLineCongestion: jest.fn(),
}));

const mockFetchLine = fetchLineCongestion as jest.MockedFunction<typeof fetchLineCongestion>;
const NOW = new Date('2026-12-19T10:49:00+09:00');

const measured7077: RealtimeTrainCongestion = {
  lineId: '7',
  trainNo: '7077',
  rawTrainNo: '7077',
  direction: 'up',
  nowStationName: '부평구청',
  nowStationCode: '2761',
  nextStationName: '산곡',
  cars: [
    { carNumber: 1, rate: 34, level: CongestionLevel.LOW },
    { carNumber: 2, rate: 58, level: CongestionLevel.MODERATE },
  ],
  observedAt: new Date('2026-12-19T10:48:30+09:00'),
};

const TRAINS = ['7114', '7077', '7081'] as const;

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
  mockFetchLine.mockReset();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useRealtimeLineCongestion', () => {
  it('산곡: one line call matches every card — 7077 measured, 7114·7081 notMeasured', async () => {
    mockFetchLine.mockResolvedValue(liveSnapshot([measured7077]));
    const { result } = renderHook(() => useRealtimeLineCongestion('1007', TRAINS, 'up'));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockFetchLine).toHaveBeenCalledTimes(1);
    expect(mockFetchLine).toHaveBeenCalledWith('7');
    expect(result.current.matches.get('7114')).toEqual({ status: 'notMeasured' });
    expect(result.current.matches.get('7077')?.status).toBe('measured');
    expect(result.current.matches.get('7081')).toEqual({ status: 'notMeasured' });
  });

  it('API error (null snapshot) → every train unavailable, never notMeasured', async () => {
    mockFetchLine.mockResolvedValue(null);
    const { result } = renderHook(() => useRealtimeLineCongestion('7', TRAINS, 'up'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(TRAINS.map((t) => result.current.matches.get(t)?.status)).toEqual([
      'unavailable',
      'unavailable',
      'unavailable',
    ]);
  });

  it('while loading, no train has a match', () => {
    mockFetchLine.mockImplementation(() => new Promise(() => undefined));
    const { result } = renderHook(() => useRealtimeLineCongestion('7', TRAINS, 'up'));
    expect(result.current.loading).toBe(true);
    expect(result.current.matches.size).toBe(0);
  });

  it('polls the line every 31s (not per train) and stops after unmount', async () => {
    mockFetchLine.mockResolvedValue(liveSnapshot([measured7077]));
    const { unmount } = renderHook(() => useRealtimeLineCongestion('7', TRAINS, 'up'));
    await waitFor(() => expect(mockFetchLine).toHaveBeenCalledTimes(1));
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    expect(mockFetchLine).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });
    expect(mockFetchLine).toHaveBeenCalledTimes(2);
    unmount();
    await act(async () => {
      jest.advanceTimersByTime(120_000);
    });
    expect(mockFetchLine).toHaveBeenCalledTimes(2);
  });

  it('a new train list on the same line re-matches without another call', async () => {
    mockFetchLine.mockResolvedValue(liveSnapshot([measured7077]));
    const { result, rerender } = renderHook(
      ({ trains }: { trains: readonly string[] }) => useRealtimeLineCongestion('7', trains, 'up'),
      { initialProps: { trains: ['7114'] as readonly string[] } }
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    rerender({ trains: ['7114', '7077'] });
    expect(result.current.matches.get('7077')?.status).toBe('measured');
    expect(mockFetchLine).toHaveBeenCalledTimes(1);
  });

  it('5-minute freshness re-checks every poll even when a fallback snapshot is reused', async () => {
    mockFetchLine.mockResolvedValue(fallbackSnapshot([measured7077]));
    const { result } = renderHook(() => useRealtimeLineCongestion('7', TRAINS, 'up'));
    await waitFor(() => expect(result.current.matches.get('7077')?.status).toBe('measured'));
    await act(async () => {
      jest.advanceTimersByTime(31_000 * 10);
    });
    expect(result.current.matches.get('7077')).toEqual({ status: 'unavailable' });
  });

  it('unsupported line or disabled → no network call, not loading', async () => {
    const line3 = renderHook(() => useRealtimeLineCongestion('3', TRAINS, 'up'));
    const off = renderHook(() => useRealtimeLineCongestion('7', TRAINS, 'up', false));
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(mockFetchLine).not.toHaveBeenCalled();
    expect(line3.result.current.loading).toBe(false);
    expect(off.result.current.loading).toBe(false);
    expect(off.result.current.matches.size).toBe(0);
  });
});

describe('useRealtimeLineCongestion — AppState gate (quota guard)', () => {
  let handlers: ((s: AppStateStatus) => void)[];
  const setAppState = (next: AppStateStatus): void => {
    Object.defineProperty(AppState, 'currentState', { value: next, configurable: true });
    act(() => {
      handlers.forEach((h) => h(next));
    });
  };

  beforeEach(() => {
    handlers = [];
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _type: string,
      handler: (s: AppStateStatus) => void
    ) => {
      handlers.push(handler);
      return { remove: () => undefined };
    }) as unknown as typeof AppState.addEventListener);
    mockFetchLine.mockResolvedValue(liveSnapshot([measured7077]));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  });

  it('background → no polling; back to active → one immediate fetch then periodic polling', async () => {
    renderHook(() => useRealtimeLineCongestion('7', TRAINS, 'up'));
    await waitFor(() => expect(mockFetchLine).toHaveBeenCalledTimes(1));

    setAppState('background');
    await act(async () => {
      jest.advanceTimersByTime(31_000 * 5);
    });
    expect(mockFetchLine).toHaveBeenCalledTimes(1);

    setAppState('active');
    await waitFor(() => expect(mockFetchLine).toHaveBeenCalledTimes(2));
    await act(async () => {
      jest.advanceTimersByTime(31_000);
    });
    expect(mockFetchLine).toHaveBeenCalledTimes(3);
  });

  it('starts in background → zero fetches', async () => {
    Object.defineProperty(AppState, 'currentState', { value: 'background', configurable: true });
    renderHook(() => useRealtimeLineCongestion('7', TRAINS, 'up'));
    await act(async () => {
      jest.advanceTimersByTime(31_000 * 3);
    });
    expect(mockFetchLine).not.toHaveBeenCalled();
  });

  it('enabled=false (unfocused) → zero fetches; enabled again → immediate fetch', async () => {
    const { rerender } = renderHook(
      ({ on }: { on: boolean }) => useRealtimeLineCongestion('7', TRAINS, 'up', on),
      { initialProps: { on: false } }
    );
    await act(async () => {
      jest.advanceTimersByTime(31_000 * 3);
    });
    expect(mockFetchLine).not.toHaveBeenCalled();
    rerender({ on: true });
    await waitFor(() => expect(mockFetchLine).toHaveBeenCalledTimes(1));
  });
});
