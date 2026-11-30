/**
 * useDelayDetection — idle auto-pause + background stop.
 */
import { renderHook, act } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { useDelayDetection } from '@/hooks/useDelayDetection';
import { arrivalService } from '@/services/arrival/arrivalService';
import {
  IDLE_PAUSE_MS,
  recordUserActivity,
  __resetUserActivityForTests,
} from '@/services/activity/userActivity';

jest.mock('@/services/arrival/arrivalService', () => ({
  arrivalService: {
    getArrivals: jest.fn(),
  },
}));

const mockGetArrivals = arrivalService.getArrivals as jest.Mock;
const LINES = ['2'];

async function flushAll(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('useDelayDetection idle/background', () => {
  let appStateHandler: ((next: AppStateStatus) => void) | null;
  let addListenerSpy: jest.SpyInstance;
  const calls = (): number => mockGetArrivals.mock.calls.length;
  const advance = async (ms: number): Promise<void> => {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    __resetUserActivityForTests(Date.now());
    mockGetArrivals.mockResolvedValue({
      stationName: '강남',
      stationId: '강남',
      arrivals: [],
      lastUpdated: new Date(),
      source: 'api',
    });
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
    renderHook(() => useDelayDetection({ lineIds: LINES, pollingInterval: 60000 }));
    await flushAll();
    await advance(IDLE_PAUSE_MS);
    const atIdle = calls();

    await advance(10 * 60_000);
    expect(calls()).toBe(atIdle);

    act(() => {
      recordUserActivity();
    });
    await flushAll();
    expect(calls()).toBe(atIdle + 1);
  });

  it('makes no calls in background and resumes on active', async () => {
    renderHook(() => useDelayDetection({ lineIds: LINES, pollingInterval: 60000 }));
    await flushAll();
    const before = calls();

    act(() => {
      appStateHandler?.('background');
    });
    await advance(5 * 60_000);
    expect(calls()).toBe(before);

    act(() => {
      appStateHandler?.('active');
    });
    await flushAll();
    expect(calls()).toBe(before + 1);
    await advance(60_000);
    expect(calls()).toBe(before + 2);
  });
});
