/**
 * useTrainPositions — server listener lifecycle (battery, 12-02).
 * background → release the realtimePositions/all listener (900KB doc pushes),
 * active → reattach once; 'inactive' keeps it; idle tick releases it and the
 * first touch reattaches (same rules as arrivalService pauseStation/detach).
 */
import { renderHook, act } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { onSnapshot } from 'firebase/firestore';
import { useTrainPositions } from '@/hooks/useTrainPositions';
import {
  IDLE_PAUSE_MS,
  recordUserActivity,
  __resetUserActivityForTests,
} from '@/services/activity/userActivity';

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

describe('useTrainPositions server listener lifecycle', () => {
  const ORIGINAL = process.env.EXPO_PUBLIC_ARRIVAL_SOURCE;
  let emit: ((snap: unknown) => void) | null;
  let appStateHandler: ((next: AppStateStatus) => void) | null;
  let addListenerSpy: jest.SpyInstance;
  const unsubscribe = jest.fn();

  const freshDoc = (): unknown => docSnap(new Date(), { '1007': [row('1007', '7001')] });
  const toState = (next: AppStateStatus): void => {
    act(() => {
      appStateHandler?.(next);
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    __resetUserActivityForTests(Date.now());
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'server';
    emit = null;
    mockOnSnapshot.mockImplementation((_ref, onNext) => {
      emit = onNext;
      return unsubscribe;
    });
    mockApi.getRealtimePosition.mockResolvedValue([]);
    appStateHandler = null;
    addListenerSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation(((_type: string, handler: (next: AppStateStatus) => void) => {
        appStateHandler = handler;
        return { remove: jest.fn() };
      }) as unknown as typeof AppState.addEventListener);
  });

  afterEach(() => {
    addListenerSpy.mockRestore();
    jest.useRealTimers();
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = ORIGINAL;
  });

  it('(a) background releases the listener', async () => {
    renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emit?.(freshDoc());
    });
    expect(unsubscribe).not.toHaveBeenCalled();
    toState('background');
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('(b) active resume reattaches exactly once, no direct call while the listener refills', async () => {
    renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emit?.(freshDoc());
    });
    toState('background');
    await act(async () => {
      jest.advanceTimersByTime(120_000);
    });
    expect(mockOnSnapshot).toHaveBeenCalledTimes(1);

    toState('active');
    await flush();
    expect(mockOnSnapshot).toHaveBeenCalledTimes(2);
    expect(mockApi.getRealtimePosition).not.toHaveBeenCalled();

    // a following tick must not stack a second listener
    await act(async () => {
      emit?.(freshDoc());
      jest.advanceTimersByTime(30_000);
    });
    expect(mockOnSnapshot).toHaveBeenCalledTimes(2);
    expect(mockApi.getRealtimePosition).not.toHaveBeenCalled();
  });

  it('(c) inactive keeps the listener', async () => {
    renderHook(() => useTrainPositions('7'));
    toState('inactive');
    toState('active');
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(mockOnSnapshot).toHaveBeenCalledTimes(1);
  });

  it('(d) unmount after a background release does not release twice', async () => {
    const { unmount } = renderHook(() => useTrainPositions('7'));
    toState('background');
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('(d) unmount releases once after background → active', async () => {
    const { unmount } = renderHook(() => useTrainPositions('7'));
    toState('background');
    toState('active');
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(2);
    expect(mockOnSnapshot).toHaveBeenCalledTimes(2);
  });

  it('idle tick releases the listener; the first touch reattaches it', async () => {
    renderHook(() => useTrainPositions('7'));
    await act(async () => {
      emit?.(freshDoc());
    });
    await act(async () => {
      jest.advanceTimersByTime(IDLE_PAUSE_MS + 30_000);
    });
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    const attached = mockOnSnapshot.mock.calls.length;
    // The doc aged out (>180s) before idle, so pre-idle ticks fell back to direct.
    const directBefore = mockApi.getRealtimePosition.mock.calls.length;

    await act(async () => {
      jest.advanceTimersByTime(10 * 60_000);
    });
    expect(mockOnSnapshot).toHaveBeenCalledTimes(attached);
    expect(mockApi.getRealtimePosition).toHaveBeenCalledTimes(directBefore);

    act(() => {
      recordUserActivity();
    });
    await flush();
    expect(mockOnSnapshot).toHaveBeenCalledTimes(attached + 1);
    expect(mockApi.getRealtimePosition).toHaveBeenCalledTimes(directBefore);
  });
});
