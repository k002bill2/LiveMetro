/**
 * ArrivalService — idle auto-pause (no user touch for IDLE_PAUSE_MS).
 */

import { AppState, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ArrivalService } from '@/services/arrival/arrivalService';
import {
  IDLE_PAUSE_MS,
  recordUserActivity,
  startUserActivityTracking,
  __resetUserActivityForTests,
} from '@/services/activity/userActivity';

// Mock dependencies
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
  getAllKeys: jest.fn(),
  multiRemove: jest.fn(),
}));

jest.mock('@/services/api/seoulSubwayApi', () => ({
  seoulSubwayApi: {
    getRealtimeArrival: jest.fn(),
    convertToAppTrain: jest.fn((data) => ({
      lineId: data.subwayId || '2',
      stationId: data.statnId,
      stationName: data.statnNm,
      direction: data.updnLine === '상행' ? 'up' : 'down',
      arrivalMessage: data.arvlMsg2 || '2분 후 도착',
      arrivalTime: 120,
      trainNumber: data.btrainNo || '1234',
      destinationStation: data.bstatnNm || '신도림',
      lastUpdated: new Date(),
    })),
  },
}));

const mockAsyncStorage = AsyncStorage as jest.Mocked<typeof AsyncStorage>;
const mockSeoulSubwayApi =
  require('@/services/api/seoulSubwayApi').seoulSubwayApi;

describe('ArrivalService idle auto-pause', () => {
  let service: ArrivalService;
  const calls = (): number => mockSeoulSubwayApi.getRealtimeArrival.mock.calls.length;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    __resetUserActivityForTests(Date.now());
    mockSeoulSubwayApi.getRealtimeArrival.mockResolvedValue([]);
    mockAsyncStorage.getItem.mockResolvedValue(null);
    mockAsyncStorage.setItem.mockResolvedValue(undefined);
    service = new ArrivalService({ minPollingInterval: 30000, cacheTTL: 60000 });
  });

  afterEach(() => {
    service.destroy();
    jest.useRealTimers();
  });

  it('makes no network calls while the user is idle, and fetches once immediately on touch', async () => {
    service.subscribe('강남', jest.fn(), 30000);
    await jest.advanceTimersByTimeAsync(IDLE_PAUSE_MS);
    const atIdle = calls();

    await jest.advanceTimersByTimeAsync(10 * 60_000);
    expect(calls()).toBe(atIdle);

    recordUserActivity();
    await jest.advanceTimersByTimeAsync(0);
    expect(calls()).toBe(atIdle + 1);

    await jest.advanceTimersByTimeAsync(30000);
    expect(calls()).toBe(atIdle + 2);
  });

  it('keeps polling during idle for keepPollingInBackground subscriptions', async () => {
    service.subscribe('강남', jest.fn(), 30000, { keepPollingInBackground: true });
    await jest.advanceTimersByTimeAsync(IDLE_PAUSE_MS);
    const atIdle = calls();

    await jest.advanceTimersByTimeAsync(5 * 60_000);
    expect(calls()).toBeGreaterThan(atIdle);
  });

  describe('foreground return after idle', () => {
    let handlers: ((next: AppStateStatus) => void)[];
    let addSpy: jest.SpyInstance;
    let stopTracking: () => void;
    const emit = (next: AppStateStatus): void => handlers.forEach((h) => h(next));

    beforeEach(() => {
      handlers = [];
      addSpy = jest
        .spyOn(AppState, 'addEventListener')
        .mockImplementation(((_type: string, handler: (next: AppStateStatus) => void) => {
          handlers.push(handler);
          return { remove: jest.fn() };
        }) as unknown as typeof AppState.addEventListener);
      (AppState as unknown as { currentState: string }).currentState = 'active';
      // App.tsx starts tracking at mount, before any screen subscribes.
      stopTracking = startUserActivityTracking();
    });

    afterEach(() => {
      stopTracking();
      addSpy.mockRestore();
    });

    it('keeps polling on interval ticks after background → active even if the last touch was 15 min ago', async () => {
      service.subscribe('강남', jest.fn(), 30000);
      await jest.advanceTimersByTimeAsync(15 * 60_000);
      emit('background');
      emit('active');
      await jest.advanceTimersByTimeAsync(0);
      const afterResume = calls();

      await jest.advanceTimersByTimeAsync(30000);
      expect(calls()).toBeGreaterThanOrEqual(afterResume + 1);
    });

    it('fetches the station only once right after the foreground return (no wake duplicate)', async () => {
      service.subscribe('강남', jest.fn(), 30000);
      await jest.advanceTimersByTimeAsync(15 * 60_000);
      const beforeResume = calls();
      emit('background');
      emit('active');
      await jest.advanceTimersByTimeAsync(0);
      expect(calls()).toBe(beforeResume + 1);
    });

    it('fetches only once when the service AppState handler runs before the tracker', async () => {
      // Reverse listener order: service resumes first, then the tracker records
      // activity. A wake notification here would add a second fetch.
      stopTracking();
      handlers = [];
      service.subscribe('강남', jest.fn(), 30000);
      stopTracking = startUserActivityTracking();
      await jest.advanceTimersByTimeAsync(15 * 60_000);
      const beforeResume = calls();
      emit('background');
      emit('active');
      await jest.advanceTimersByTimeAsync(0);
      expect(calls()).toBe(beforeResume + 1);
    });
  });
});
