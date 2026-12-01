/**
 * useTrainPositions — server-mode collection pause window (KST [01:00, 05:30)):
 * stale/missing server doc → empty positions, no direct realtimePosition call.
 */
import { renderHook, act } from '@testing-library/react-native';
import { onSnapshot } from 'firebase/firestore';
import { useTrainPositions } from '@/hooks/useTrainPositions';

jest.mock('@/services/firebase/config', () => ({ firestore: {} }));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn(() => ({ path: 'realtimePositions/all' })),
  getDoc: jest.fn(),
  onSnapshot: jest.fn(),
}));
jest.mock('@/services/api/seoulSubwayApi', () => ({
  seoulSubwayApi: {
    getRealtimePosition: jest.fn(),
    convertToTrainPosition: jest.fn((row: { trainNo: string }) => ({ trainNo: row.trainNo })),
  },
}));
jest.mock('@/services/activity/userActivity', () => ({
  isUserIdle: jest.fn(() => false),
  subscribeUserActivity: jest.fn(() => jest.fn()),
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const mockApi = require('@/services/api/seoulSubwayApi').seoulSubwayApi;
const mockOnSnapshot = onSnapshot as jest.Mock;

const kst = (h: number, m: number): number => Date.UTC(2026, 11, 2, h - 9, m);
const staleDoc = (): unknown => ({
  exists: () => true,
  data: () => ({ schemaVersion: 1, fetchedAt: new Date(Date.now() - 10 * 60_000), lines: {} }),
});

describe('useTrainPositions server-mode pause window', () => {
  const ORIGINAL = process.env.EXPO_PUBLIC_ARRIVAL_SOURCE;
  let emit: ((snap: unknown) => void) | null;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'server';
    emit = null;
    mockOnSnapshot.mockImplementation((_ref, onNext) => {
      emit = onNext;
      return jest.fn();
    });
    mockApi.getRealtimePosition.mockResolvedValue([{ trainNo: '7001' }]);
  });

  afterEach(() => {
    jest.useRealTimers();
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = ORIGINAL;
  });

  it('KST 02:00 + stale/missing doc → 0 getRealtimePosition calls, empty positions, no error', async () => {
    jest.setSystemTime(kst(2, 0));
    const { result } = renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emit?.(staleDoc());
    });
    await act(async () => {
      emit?.({ exists: () => false, data: () => undefined });
    });
    await act(async () => {
      jest.advanceTimersByTime(120_000);
    });
    await act(async () => {
      result.current.refetch();
    });
    expect(mockApi.getRealtimePosition).not.toHaveBeenCalled();
    expect(result.current.positions).toEqual([]);
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it('KST 12:00 + stale doc → direct fallback kept', async () => {
    jest.setSystemTime(kst(12, 0));
    renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emit?.(staleDoc());
    });
    expect(mockApi.getRealtimePosition).toHaveBeenCalledTimes(1);
  });

  it('direct mode + KST 02:00 → direct call as before', async () => {
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'direct';
    jest.setSystemTime(kst(2, 0));
    renderHook(() => useTrainPositions('7'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockApi.getRealtimePosition).toHaveBeenCalledTimes(1);
  });
});
