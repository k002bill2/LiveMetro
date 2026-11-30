/**
 * useTrainPositions — idle auto-pause + background stop.
 */
import { renderHook, act } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { useTrainPositions } from '@/hooks/useTrainPositions';
import {
  IDLE_PAUSE_MS,
  recordUserActivity,
  __resetUserActivityForTests,
} from '@/services/activity/userActivity';

jest.mock('@/services/api/seoulSubwayApi', () => ({
  seoulSubwayApi: {
    getRealtimePosition: jest.fn(),
    convertToTrainPosition: jest.fn((row: { trainNo: string; updnLine: string }) => ({
      trainNo: row.trainNo,
      subwayId: '1002',
      stationId: '0205',
      stationName: '동대문역사문화공원',
      direction: row.updnLine === '0' ? 'up' : 'down',
      terminalName: '성수',
      status: 'arrived',
      isExpress: false,
      isLastTrain: false,
      receivedAt: 1700000000000,
    })),
  },
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const mockApi = require('@/services/api/seoulSubwayApi').seoulSubwayApi;

const positionRow = (trainNo: string) => ({
  trainNo,
  updnLine: '1',
});

/** Flush pending microtasks under fake timers. */
const flush = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve();
  });
};

describe('useTrainPositions idle/background', () => {
  let appStateHandler: ((next: AppStateStatus) => void) | null;
  let addListenerSpy: jest.SpyInstance;
  const calls = (): number => mockApi.getRealtimePosition.mock.calls.length;
  const advance = async (ms: number): Promise<void> => {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    __resetUserActivityForTests(Date.now());
    mockApi.getRealtimePosition.mockResolvedValue([positionRow('2445')]);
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
  });

  it('stops fetching after IDLE_PAUSE_MS without touch, fetches once immediately on touch', async () => {
    renderHook(() => useTrainPositions('2'));
    await flush();
    await advance(IDLE_PAUSE_MS);
    const atIdle = calls();

    await advance(10 * 60_000);
    expect(calls()).toBe(atIdle);

    act(() => {
      recordUserActivity();
    });
    await flush();
    expect(calls()).toBe(atIdle + 1);
  });

  it('makes no calls in background and resumes on active', async () => {
    renderHook(() => useTrainPositions('2'));
    await flush();
    const before = calls();

    act(() => {
      appStateHandler?.('background');
    });
    await advance(120_000);
    expect(calls()).toBe(before);

    act(() => {
      appStateHandler?.('active');
    });
    await flush();
    expect(calls()).toBe(before + 1);
    await advance(30_000);
    expect(calls()).toBe(before + 2);
  });

  it('ignores inactive (keeps polling)', async () => {
    renderHook(() => useTrainPositions('2'));
    await flush();
    const before = calls();
    act(() => {
      appStateHandler?.('inactive');
    });
    await advance(30_000);
    expect(calls()).toBe(before + 1);
  });
});
