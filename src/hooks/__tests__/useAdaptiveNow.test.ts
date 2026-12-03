import { renderHook, act } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { useAdaptiveNow, computeCoarseDelayMs } from '@/hooks/useAdaptiveNow';

const T0 = 1_700_000_000_000; // T0 % 60000 = 20000

type ChangeHandler = (s: string) => void;
let handlers: ChangeHandler[] = [];

const setAppState = (s: string): void => {
  act(() => {
    Object.defineProperty(AppState, 'currentState', { value: s, configurable: true });
    handlers.forEach((h) => h(s));
  });
};

describe('useAdaptiveNow', () => {
  let timeoutSpy: jest.SpyInstance;
  let intervalSpy: jest.SpyInstance;
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
    handlers = [];
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, h: ChangeHandler) => {
      handlers.push(h);
      return { remove: () => { handlers = handlers.filter((x) => x !== h); } };
    }) as never);
    timeoutSpy = jest.spyOn(global, 'setTimeout');
    intervalSpy = jest.spyOn(global, 'setInterval');
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('비임박 상태에서는 예약 타이머가 모두 1000ms 초과이고 1Hz 반복이 없다', () => {
    const target = T0 + 10 * 60_000;
    const { result } = renderHook(() => useAdaptiveNow({ enabled: true, countdownTargetsMs: [target] }));
    for (let i = 0; i < 300; i++) act(() => { jest.advanceTimersByTime(1_000); });
    expect(intervalSpy).not.toHaveBeenCalled();
    const delays = timeoutSpy.mock.calls.map((c) => c[1] as number);
    expect(delays.length).toBeGreaterThan(0);
    delays.forEach((d) => expect(d).toBeGreaterThan(1000));
    expect(result.current).toBeGreaterThan(T0 + 4 * 60_000);
  });

  it('임박 구간(60초 이내)에서는 초 단위로 갱신된다', () => {
    const target = T0 + 90_000;
    const { result } = renderHook(() => useAdaptiveNow({ enabled: true, countdownTargetsMs: [target] }));
    for (let i = 0; i < 32; i++) act(() => { jest.advanceTimersByTime(1_000); }); // enter window at +30s
    const before = result.current;
    act(() => { jest.advanceTimersByTime(1_000); });
    expect(result.current - before).toBe(1_000);
    expect(intervalSpy).toHaveBeenCalledWith(expect.any(Function), 1000);
  });

  it('seconds window 안에서는 1Hz로 갱신된다', () => {
    const { result } = renderHook(() =>
      useAdaptiveNow({ enabled: true, secondsWindows: [{ fromMs: T0, toMs: T0 + 120_000 }] })
    );
    const before = result.current;
    act(() => { jest.advanceTimersByTime(1_000); });
    expect(result.current - before).toBe(1_000);
  });

  it('background에서는 표시 타이머가 0이고 active 복귀 시 즉시 갱신된다', () => {
    const { result } = renderHook(() =>
      useAdaptiveNow({ enabled: true, secondsWindows: [{ fromMs: T0, toMs: T0 + 3_600_000 }] })
    );
    setAppState('background');
    expect(jest.getTimerCount()).toBe(0);
    const frozen = result.current;
    act(() => { jest.advanceTimersByTime(10 * 60_000); });
    expect(result.current).toBe(frozen);
    setAppState('active');
    expect(result.current).toBe(T0 + 10 * 60_000);
  });

  it('enabled=false면 타이머가 없다', () => {
    renderHook(() => useAdaptiveNow({ enabled: false, countdownTargetsMs: [T0 + 30_000] }));
    expect(jest.getTimerCount()).toBe(0);
  });

  it('computeCoarseDelayMs는 (1s, 60s]로 clamp한다', () => {
    expect(computeCoarseDelayMs(T0, [], [])).toBe(40_000);
    expect(computeCoarseDelayMs(T0, [T0 + 60_500], [])).toBe(1_001);
    expect(computeCoarseDelayMs(T0, [T0 + 125_000], [])).toBe(5_001);
    expect(computeCoarseDelayMs(T0, [], [T0 + 7_000])).toBe(7_000);
  });
});
