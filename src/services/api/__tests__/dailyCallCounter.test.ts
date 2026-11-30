import AsyncStorage from '@react-native-async-storage/async-storage';
import { DailyCallCounter, DAILY_CALL_STORAGE_KEY } from '@/services/api/dailyCallCounter';

// 2026-11-30 23:59:00 KST == 2026-11-30T14:59:00Z
const BEFORE_KST_MIDNIGHT = Date.UTC(2026, 10, 30, 14, 59, 0);
const AFTER_KST_MIDNIGHT = Date.UTC(2026, 10, 30, 15, 0, 1);

describe('DailyCallCounter', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    await AsyncStorage.clear();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('counts per endpoint and total for the KST date', () => {
    const now = BEFORE_KST_MIDNIGHT;
    const counter = new DailyCallCounter({ now: () => now });
    counter.record('realtimeStationArrival');
    counter.record('realtimeStationArrival');
    counter.record('realtimePosition');
    expect(counter.getStats()).toEqual({
      date: '2026-11-30',
      total: 3,
      byEndpoint: { realtimeStationArrival: 2, realtimePosition: 1 },
    });
    counter.dispose();
  });

  it('resets at KST midnight', () => {
    let now = BEFORE_KST_MIDNIGHT;
    const counter = new DailyCallCounter({ now: () => now });
    counter.record('realtimeStationArrival');
    now = AFTER_KST_MIDNIGHT;
    expect(counter.getStats()).toEqual({ date: '2026-12-01', total: 0, byEndpoint: {} });
    counter.record('realtimePosition');
    expect(counter.getStats()).toEqual({
      date: '2026-12-01',
      total: 1,
      byEndpoint: { realtimePosition: 1 },
    });
    counter.dispose();
  });

  it('debounces AsyncStorage writes into one write', async () => {
    const setItem = jest.spyOn(AsyncStorage, 'setItem');
    setItem.mockClear();
    const counter = new DailyCallCounter({ now: () => BEFORE_KST_MIDNIGHT, persistDebounceMs: 5000 });
    for (let i = 0; i < 50; i++) counter.record('realtimeStationArrival');
    expect(setItem).not.toHaveBeenCalled();
    jest.advanceTimersByTime(5000);
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(setItem.mock.calls[0]?.[0]).toBe(DAILY_CALL_STORAGE_KEY);
    expect(JSON.parse(String(setItem.mock.calls[0]?.[1]))).toMatchObject({ date: '2026-11-30', total: 50 });
    counter.dispose();
  });

  it('hydrates same-day counts from storage and ignores other days', async () => {
    await AsyncStorage.setItem(
      DAILY_CALL_STORAGE_KEY,
      JSON.stringify({ date: '2026-11-30', total: 7, byEndpoint: { realtimeStationArrival: 7 } })
    );
    const counter = new DailyCallCounter({ now: () => BEFORE_KST_MIDNIGHT });
    await counter.hydrate();
    counter.record('realtimeStationArrival');
    expect(counter.getStats().total).toBe(8);
    counter.dispose();

    const nextDay = new DailyCallCounter({ now: () => AFTER_KST_MIDNIGHT });
    await nextDay.hydrate();
    expect(nextDay.getStats().total).toBe(0);
    nextDay.dispose();
  });

  it('warns once per threshold (500/800/950) in dev', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const counter = new DailyCallCounter({ now: () => BEFORE_KST_MIDNIGHT });
    for (let i = 0; i < 1000; i++) counter.record('realtimeStationArrival');
    const thresholdWarns = warn.mock.calls.filter((c) => String(c[0]).includes('[DailyCallCounter]'));
    expect(thresholdWarns).toHaveLength(3);
    warn.mockRestore();
    counter.dispose();
  });
});
