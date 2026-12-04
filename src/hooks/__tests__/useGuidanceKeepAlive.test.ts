/**
 * useGuidanceKeepAlive / useWaitKeepAliveCap — 길안내 위치 세션(keep-alive)을
 * 승강장 대기 구간 + 앱 active 시작 + 대기 상한으로 한정한다.
 * 네이티브 세션 모듈만 mock하고 판단 로직은 실제 훅으로 검증한다.
 */
import { act, renderHook } from '@testing-library/react-native';
import {
  useGuidanceKeepAlive,
  useWaitKeepAliveCap,
  STOP_BARRIER_TIMEOUT_MS,
  WAIT_KEEPALIVE_CAP_MS,
} from '@/hooks/useGuidanceKeepAlive';
import {
  startGuidanceBackgroundLocation,
  stopGuidanceBackgroundLocation,
} from '@/services/guidance/guidanceBackgroundLocationTask';

jest.mock('@/services/guidance/guidanceBackgroundLocationTask', () => ({
  startGuidanceBackgroundLocation: jest.fn(() => Promise.resolve(true)),
  stopGuidanceBackgroundLocation: jest.fn(() => Promise.resolve()),
}));

const mockStart = startGuidanceBackgroundLocation as jest.Mock;
const mockStop = stopGuidanceBackgroundLocation as jest.Mock;

interface Props {
  eligible: boolean;
  waitKey: string | null;
  isAppActive: boolean;
  barrier?: Promise<unknown> | null;
}

// 화면 조합과 같은 순서: 상한 → keep-alive(상한 도달 시 비적격).
const useComposed = (p: Props): boolean => {
  const capReached = useWaitKeepAliveCap({ waitKey: p.waitKey, isAppActive: p.isAppActive });
  useGuidanceKeepAlive({
    shouldKeepAlive: p.eligible && !capReached,
    isAppActive: p.isAppActive,
    getStopBarrier: () => p.barrier ?? null,
  });
  return capReached;
};

const waiting: Props = { eligible: true, waitKey: '1:0', isAppActive: true };

const flush = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('useGuidanceKeepAlive', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('대기 스텝 + active → start 1회, stop 없음', () => {
    renderHook((p: Props) => useComposed(p), { initialProps: waiting });
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockStop).not.toHaveBeenCalled();
  });

  it('background에서 대기 스텝 진입 → start 0회, 이후 active 전이 → start', () => {
    const { rerender } = renderHook((p: Props) => useComposed(p), {
      initialProps: { ...waiting, isAppActive: false },
    });
    expect(mockStart).not.toHaveBeenCalled();
    rerender({ ...waiting, isAppActive: true });
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  it('비적격(포커스 해제·isAtEnd·ride)으로 바뀌면 stop', () => {
    const { rerender } = renderHook((p: Props) => useComposed(p), { initialProps: waiting });
    rerender({ ...waiting, eligible: false, waitKey: null });
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('언마운트 시 stop', () => {
    const { unmount } = renderHook((p: Props) => useComposed(p), { initialProps: waiting });
    unmount();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('ride 전이: 하차 알림 예약 promise가 settle된 뒤에야 stop', async () => {
    let resolveSchedule: (v: string) => void = () => undefined;
    const schedule = new Promise<string>((r) => {
      resolveSchedule = r;
    });
    const { rerender } = renderHook((p: Props) => useComposed(p), { initialProps: waiting });
    rerender({ eligible: false, waitKey: null, isAppActive: true, barrier: schedule });
    await flush();
    expect(mockStop).not.toHaveBeenCalled();
    resolveSchedule('alight-1');
    await flush();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('예약 promise가 reject돼도 stop한다', async () => {
    const failing = Promise.reject(new Error('schedule failed'));
    const { rerender } = renderHook((p: Props) => useComposed(p), { initialProps: waiting });
    rerender({ eligible: false, waitKey: null, isAppActive: true, barrier: failing });
    await flush();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  describe('대기 상한 (WAIT_KEEPALIVE_CAP_MS)', () => {
    it('상한은 20분', () => {
      expect(WAIT_KEEPALIVE_CAP_MS).toBe(20 * 60_000);
    });

    it('같은 대기 스텝에서 background 20분 경과 → stop + capReached(true)', () => {
      const { result, rerender } = renderHook((p: Props) => useComposed(p), {
        initialProps: waiting,
      });
      rerender({ ...waiting, isAppActive: false }); // 잠금
      act(() => {
        jest.advanceTimersByTime(WAIT_KEEPALIVE_CAP_MS - 1_000);
      });
      expect(mockStop).not.toHaveBeenCalled();
      expect(result.current).toBe(false);
      act(() => {
        jest.advanceTimersByTime(1_001);
      });
      expect(result.current).toBe(true);
      expect(mockStop).toHaveBeenCalledTimes(1);
    });

    it('active 복귀 → 상한 리셋 후 재평가해 start', () => {
      const { result, rerender } = renderHook((p: Props) => useComposed(p), {
        initialProps: waiting,
      });
      rerender({ ...waiting, isAppActive: false });
      act(() => {
        jest.advanceTimersByTime(WAIT_KEEPALIVE_CAP_MS + 1);
      });
      expect(result.current).toBe(true);
      mockStart.mockClear();
      rerender({ ...waiting, isAppActive: true });
      expect(result.current).toBe(false);
      expect(mockStart).toHaveBeenCalledTimes(1);
    });

    it('대기 스텝이 바뀌면(waitKey) 상한 타이머가 새로 시작한다', () => {
      const { result, rerender } = renderHook((p: Props) => useComposed(p), {
        initialProps: { ...waiting, isAppActive: false },
      });
      act(() => {
        jest.advanceTimersByTime(WAIT_KEEPALIVE_CAP_MS - 60_000);
      });
      rerender({ ...waiting, waitKey: '1:2', isAppActive: false });
      act(() => {
        jest.advanceTimersByTime(120_000);
      });
      expect(result.current).toBe(false);
    });

    it('foreground에서 보고 있는 동안에는 상한이 걸리지 않는다', () => {
      const { result } = renderHook((p: Props) => useComposed(p), { initialProps: waiting });
      act(() => {
        jest.advanceTimersByTime(WAIT_KEEPALIVE_CAP_MS * 2);
      });
      expect(result.current).toBe(false);
      expect(mockStop).not.toHaveBeenCalled();
    });
  });

  describe('정지 barrier 상한 (STOP_BARRIER_TIMEOUT_MS)', () => {
    const never = (): Promise<unknown> => new Promise<unknown>(() => undefined);

    it('상한은 10초', () => {
      expect(STOP_BARRIER_TIMEOUT_MS).toBe(10_000);
    });

    it('영원히 pending인 barrier → 10초 뒤 stop 1회', async () => {
      const { rerender } = renderHook((p: Props) => useComposed(p), { initialProps: waiting });
      rerender({ eligible: false, waitKey: null, isAppActive: true, barrier: never() });
      await flush();
      act(() => {
        jest.advanceTimersByTime(STOP_BARRIER_TIMEOUT_MS - 1);
      });
      expect(mockStop).not.toHaveBeenCalled();
      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      expect(mockStop).toHaveBeenCalledTimes(1);
    });

    it('언마운트 경로도 10초 뒤 stop 1회', async () => {
      const { rerender, unmount } = renderHook((p: Props) => useComposed(p), {
        initialProps: waiting,
      });
      rerender({ ...waiting, barrier: never() });
      unmount();
      await flush();
      expect(mockStop).not.toHaveBeenCalled();
      await act(async () => {
        jest.advanceTimersByTime(STOP_BARRIER_TIMEOUT_MS);
      });
      expect(mockStop).toHaveBeenCalledTimes(1);
    });

    it('barrier가 3초에 resolve → 그때 stop 1회, 10초가 지나도 추가 stop 없음', async () => {
      let resolveSchedule: (v: string) => void = () => undefined;
      const schedule = new Promise<string>((r) => {
        resolveSchedule = r;
      });
      const { rerender } = renderHook((p: Props) => useComposed(p), { initialProps: waiting });
      rerender({ eligible: false, waitKey: null, isAppActive: true, barrier: schedule });
      await act(async () => {
        jest.advanceTimersByTime(3_000);
      });
      expect(mockStop).not.toHaveBeenCalled();
      resolveSchedule('alight-1');
      await flush();
      expect(mockStop).toHaveBeenCalledTimes(1);
      await act(async () => {
        jest.advanceTimersByTime(STOP_BARRIER_TIMEOUT_MS * 2);
      });
      expect(mockStop).toHaveBeenCalledTimes(1);
    });

    it('타임아웃 전에 다시 적격이 되면 stop 0회', async () => {
      const { rerender } = renderHook((p: Props) => useComposed(p), { initialProps: waiting });
      rerender({ eligible: false, waitKey: null, isAppActive: true, barrier: never() });
      await flush();
      rerender(waiting);
      await act(async () => {
        jest.advanceTimersByTime(STOP_BARRIER_TIMEOUT_MS * 2);
      });
      expect(mockStop).not.toHaveBeenCalled();
    });
  });
});
