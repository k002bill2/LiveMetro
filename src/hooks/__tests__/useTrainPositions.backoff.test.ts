/**
 * useTrainPositions — direct fallback backoff (#468, CWE-770/400).
 * Server doc unusable → direct calls spaced 30s → 120s → 300s cap (±20% jitter,
 * never < 30s); a usable server snapshot resets the streak.
 */
import { renderHook, act } from '@testing-library/react-native';
import { onSnapshot } from 'firebase/firestore';
import { nextDirectDelayMs, useTrainPositions } from '@/hooks/useTrainPositions';

jest.mock('@/services/firebase/config', () => ({ firestore: {} }));
// Pin the collector pause window off (real-clock KST 01:00–05:30 would skip direct).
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
    convertToTrainPosition: jest.fn((row: { trainNo: string; subwayId: string }) => ({
      trainNo: row.trainNo,
      subwayId: row.subwayId,
      stationId: '',
      stationName: '강남구청',
      direction: 'up',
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

describe('nextDirectDelayMs', () => {
  it.each([
    [0, 0.5, 30_000],
    [1, 0.5, 120_000],
    [2, 0.5, 300_000],
    [10, 0.5, 300_000],
    [1, 0, 96_000],
    [2, 0, 240_000],
    [0, 0.999, 35_988],
    [1, 0.999, 143_952],
    [10, 0.999, 359_880],
  ])('n=%i rand=%f → %i ms', (n, rand, expected) => {
    expect(nextDirectDelayMs(n, rand)).toBe(expected);
  });

  it('never goes below the 30s Seoul API minimum (n=0, rand=0 → 24s clamped)', () => {
    expect(nextDirectDelayMs(0, 0)).toBe(30_000);
    for (let n = 0; n <= 10; n += 1) {
      for (const rand of [0, 0.25, 0.5, 0.75, 0.999]) {
        expect(nextDirectDelayMs(n, rand)).toBeGreaterThanOrEqual(30_000);
      }
    }
  });

  it('defaults the jitter source to Math.random', () => {
    const spy = jest.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(nextDirectDelayMs(1)).toBe(120_000);
    spy.mockRestore();
  });
});

describe('useTrainPositions — direct fallback backoff (#468)', () => {
  const ORIGINAL = process.env.EXPO_PUBLIC_ARRIVAL_SOURCE;
  let emit: ((snap: unknown) => void) | null;
  let randomSpy: jest.SpyInstance;
  let callTimes: number[];

  const docSnap = (fetchedAt: Date): unknown => ({
    exists: () => true,
    data: () => ({
      schemaVersion: 1,
      fetchedAt,
      lines: { '1007': [{ subwayId: '1007', trainNo: '7001', statnNm: '강남구청', updnLine: '0' }] },
    }),
  });
  const staleDoc = (): unknown => docSnap(new Date(Date.now() - 181_000));
  const tick = async (ms: number): Promise<void> => {
    await act(async () => {
      jest.advanceTimersByTime(ms);
      await Promise.resolve();
    });
  };
  const gaps = (times: number[]): number[] => times.slice(1).map((t, i) => t - (times[i] ?? 0));

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5); // jitter ×1.0
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'server';
    emit = null;
    callTimes = [];
    mockOnSnapshot.mockImplementation((_ref, onNext) => {
      emit = onNext;
      return jest.fn();
    });
    mockApi.getRealtimePosition.mockImplementation(async () => {
      callTimes.push(Date.now());
      return [];
    });
  });

  afterEach(() => {
    randomSpy.mockRestore();
    jest.useRealTimers();
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = ORIGINAL;
  });

  it('a doc stuck >180s old spaces direct calls 30s → 120s → 300s over 10 minutes', async () => {
    renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emit?.(staleDoc());
    });
    for (let elapsed = 0; elapsed < 600_000; elapsed += 30_000) {
      await tick(30_000);
    }
    expect(gaps(callTimes)).toEqual([30_000, 120_000, 300_000]);
  });

  it('a fresh server snapshot resets the backoff to 30s', async () => {
    renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emit?.(staleDoc());
    });
    for (let elapsed = 0; elapsed < 180_000; elapsed += 30_000) {
      await tick(30_000);
    }
    expect(gaps(callTimes)).toEqual([30_000, 120_000]);

    await act(async () => {
      emit?.(docSnap(new Date()));
    });
    callTimes = [];
    await act(async () => {
      emit?.(staleDoc());
    });
    // streak reset → immediate call (30s since the last one), then 30s again
    for (let elapsed = 0; elapsed < 90_000; elapsed += 30_000) {
      await tick(30_000);
    }
    expect(gaps(callTimes)).toEqual([30_000]);
  });

  it('refocus (enabled false → true) restarts the backoff at the 30s first fallback', async () => {
    const { rerender } = renderHook(({ enabled }: { enabled: boolean }) => useTrainPositions('7', { enabled }), {
      initialProps: { enabled: true },
    });
    await act(async () => {
      emit?.(staleDoc());
    });
    for (let elapsed = 0; elapsed < 180_000; elapsed += 30_000) {
      await tick(30_000);
    }
    expect(gaps(callTimes)).toEqual([30_000, 120_000]); // 3rd call at 150s, next wait 300s

    rerender({ enabled: false });
    rerender({ enabled: true });
    callTimes = [];
    await act(async () => {
      emit?.(staleDoc());
    });
    await tick(30_000);
    expect(callTimes.length).toBeGreaterThanOrEqual(1);
  });

  it('jitter stretches the backoff but each gap stays a 30s-tick multiple ≥ the delay', async () => {
    randomSpy.mockReturnValue(0.999); // ×1.1996 → 35.99s, 143.95s, 359.88s → next 30s tick
    renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emit?.(staleDoc());
    });
    for (let elapsed = 0; elapsed < 600_000; elapsed += 30_000) {
      await tick(30_000);
    }
    expect(gaps(callTimes)).toEqual([60_000, 150_000, 360_000]);
  });
});
