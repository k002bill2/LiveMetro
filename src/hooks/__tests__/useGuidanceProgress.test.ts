/**
 * useGuidanceProgress — 1Hz tick + anchor-rebase progress tracking.
 * Modern fake timers drive both Date.now and the interval.
 */
import { renderHook, act } from '@testing-library/react-native';
import { useGuidanceProgress } from '../useGuidanceProgress';
import { routeToGuidanceSteps } from '@/services/guidance/guidanceSteps';
import { createRoute, type RouteSegment } from '@/models/route';

jest.mock('@/utils/subwayMapData', () => ({
  LINE_STATIONS: {
    '2': [['s1', 's2', 's3']],
    '7': [['s3', 't2', 't3']],
  },
  STATIONS: {
    s1: { name: 'A' },
    s2: { name: 'B' },
    s3: { name: 'C' },
    t2: { name: 'D' },
    t3: { name: 'E' },
  },
}));

const hop = (
  fromId: string,
  fromName: string,
  toId: string,
  toName: string,
  lineId: string,
  minutes: number
): RouteSegment => ({
  fromStationId: fromId,
  fromStationName: fromName,
  toStationId: toId,
  toStationName: toName,
  lineId,
  lineName: `${lineId}호선`,
  estimatedMinutes: minutes,
  isTransfer: false,
});

const transferSeg = (
  stationId: string,
  stationName: string,
  toLineId: string,
  minutes: number
): RouteSegment => ({
  fromStationId: stationId,
  fromStationName: stationName,
  toStationId: stationId,
  toStationName: stationName,
  lineId: toLineId,
  lineName: `${toLineId}호선`,
  estimatedMinutes: minutes,
  isTransfer: true,
});

// [board, ride(5m: B 2m + C 3m), alight] on line 2
const steps = routeToGuidanceSteps(
  createRoute([hop('s1', 'A', 's2', 'B', '2', 2), hop('s2', 'B', 's3', 'C', '2', 3)])
);

// [board, ride(10m: B 4m + C 6m), alight] — long enough that 5min elapsed lands
// mid-ride (proves a past anchor took effect without reaching alight).
const longRideSteps = routeToGuidanceSteps(
  createRoute([hop('s1', 'A', 's2', 'B', '2', 4), hop('s2', 'B', 's3', 'C', '2', 6)])
);

// [board, ride(5m), transfer(4m), ride(4m), alight] — line 2 → transfer at C → line 7
const transferSteps = routeToGuidanceSteps(
  createRoute([
    hop('s1', 'A', 's2', 'B', '2', 2),
    hop('s2', 'B', 's3', 'C', '2', 3),
    transferSeg('s3', 'C', '7', 4),
    hop('s3', 'C', 't2', 'D', '7', 2),
    hop('t2', 'D', 't3', 'E', '7', 2),
  ])
);

const T0 = 1_700_000_000_000;

describe('useGuidanceProgress', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('starts holding on the board step and stays there as time passes', () => {
    const { result } = renderHook(() =>
      useGuidanceProgress(steps, { startedAt: T0, enabled: true })
    );
    expect(result.current.currentIndex).toBe(0);
    expect(result.current.isHolding).toBe(true);

    act(() => {
      jest.advanceTimersByTime(120_000); // 2 minutes on the platform
    });
    expect(result.current.currentIndex).toBe(0);
    expect(result.current.isHolding).toBe(true);
  });

  it('goNext rebases onto the ride and time then auto-advances to alight', () => {
    const { result } = renderHook(() =>
      useGuidanceProgress(steps, { startedAt: T0, enabled: true })
    );
    act(() => {
      result.current.goNext(); // 탑승했어요 → ride
    });
    expect(result.current.currentIndex).toBe(1);
    expect(result.current.isHolding).toBe(false);

    act(() => {
      jest.advanceTimersByTime(5 * 60_000 + 1_000); // ride is 5 minutes
    });
    expect(result.current.currentIndex).toBe(2);
    expect(result.current.isAtEnd).toBe(true);
  });

  it('holds on a transfer step until goNext (does not auto-advance through it)', () => {
    const { result } = renderHook(() =>
      useGuidanceProgress(transferSteps, { startedAt: T0, enabled: true })
    );
    act(() => {
      result.current.goNext(); // 탑승했어요 → ride
    });
    expect(result.current.currentIndex).toBe(1);

    // Advance well past the 5min ride AND the 4min transfer walk.
    act(() => {
      jest.advanceTimersByTime(10 * 60_000);
    });
    // Parked (holds) on the transfer (index 2), never carried into the line-7 ride.
    expect(result.current.currentIndex).toBe(2);
    expect(result.current.isHolding).toBe(true);

    // Only a manual / soft confirm advances past it.
    act(() => {
      result.current.goNext();
    });
    expect(result.current.currentIndex).toBe(3);
    expect(result.current.isHolding).toBe(false);
  });

  it('counts down remainingSeconds inside the active ride', () => {
    const { result } = renderHook(() =>
      useGuidanceProgress(steps, { startedAt: T0, enabled: true })
    );
    act(() => {
      result.current.goNext();
    });
    expect(result.current.remainingSeconds).toBe(5 * 60);

    // Adaptive display clock (guidance-power): outside the 60s imminent window the
    // clock wakes at minute-resolution change points only (here the wall-clock
    // minute at +40s and +100s; T0 % 60s = 20s), never per second.
    for (let i = 0; i < 100; i++) {
      act(() => {
        jest.advanceTimersByTime(1_000);
      });
    }
    expect(result.current.remainingSeconds).toBe(5 * 60 - 100);
    // etaMs is minute-quantized for the HH:MM header.
    expect(result.current.etaMs).toBe(Math.floor((T0 + 5 * 60_000) / 60_000) * 60_000);
  });

  it('goPrev clamps at the first step', () => {
    const { result } = renderHook(() =>
      useGuidanceProgress(steps, { startedAt: T0, enabled: true })
    );
    act(() => {
      result.current.goPrev();
    });
    expect(result.current.currentIndex).toBe(0);

    act(() => {
      result.current.goNext();
    });
    act(() => {
      result.current.goPrev();
    });
    expect(result.current.currentIndex).toBe(0);
  });

  it('goNext clamps at the terminal step', () => {
    const { result } = renderHook(() =>
      useGuidanceProgress(steps, { startedAt: T0, enabled: true })
    );
    act(() => {
      result.current.goNext();
    });
    act(() => {
      result.current.goNext();
    });
    act(() => {
      result.current.goNext(); // beyond the end — must clamp
    });
    expect(result.current.currentIndex).toBe(2);
    expect(result.current.isAtEnd).toBe(true);
  });

  it('does not create a timer when disabled', () => {
    renderHook(() => useGuidanceProgress(steps, { startedAt: T0, enabled: false }));
    expect(jest.getTimerCount()).toBe(0);
  });

  it('clears the interval on unmount', () => {
    const { unmount } = renderHook(() =>
      useGuidanceProgress(steps, { startedAt: T0, enabled: true })
    );
    expect(jest.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('advances ride → alight at the step boundary even while backgrounded (locked)', () => {
    const { AppState } = jest.requireActual('react-native') as typeof import('react-native');
    const handlers: ((s: string) => void)[] = [];
    const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, h: (s: string) => void) => {
      handlers.push(h);
      return { remove: () => undefined };
    }) as never);
    const { result } = renderHook(() =>
      useGuidanceProgress(steps, { startedAt: T0, enabled: true })
    );
    act(() => {
      result.current.goNext();
    });
    act(() => {
      handlers.forEach((h) => h('background'));
    });
    act(() => {
      jest.advanceTimersByTime(5 * 60_000 + 1_000);
    });
    expect(result.current.currentIndex).toBe(2);
    expect(result.current.isAtEnd).toBe(true);
    spy.mockRestore();
  });

  it('schedules no ≤1000ms timer while riding outside the imminent window', () => {
    const tSpy = jest.spyOn(global, 'setTimeout');
    const iSpy = jest.spyOn(global, 'setInterval');
    const { result } = renderHook(() =>
      useGuidanceProgress(longRideSteps, { startedAt: T0, enabled: true })
    );
    act(() => {
      result.current.goNext();
    });
    for (let i = 0; i < 120; i++) {
      act(() => {
        jest.advanceTimersByTime(1_000);
      });
    }
    const intervals = iSpy.mock.calls.length;
    // React/test-renderer internals schedule 0ms timeouts; only real delays count.
    const delays = tSpy.mock.calls.map((c) => c[1] as number | undefined).filter((d): d is number => typeof d === 'number' && d > 0);
    tSpy.mockRestore();
    iSpy.mockRestore();
    expect(intervals).toBe(0);
    delays.forEach((d) => expect(d).toBeGreaterThan(1000));
  });

  it('시간 경과로 도착 단계에 들어가면 표시 시계 깨움을 더 예약하지 않는다 (FIX1 P3-4)', () => {
    const { result } = renderHook(() =>
      useGuidanceProgress(steps, { startedAt: T0, enabled: true })
    );
    act(() => {
      result.current.goNext();
    });
    act(() => {
      jest.advanceTimersByTime(5 * 60_000 + 1_000);
    });
    expect(result.current.isAtEnd).toBe(true);
    const tSpy = jest.spyOn(global, 'setTimeout');
    const iSpy = jest.spyOn(global, 'setInterval');
    act(() => {
      jest.advanceTimersByTime(3 * 60_000);
    });
    const delays = tSpy.mock.calls.map((c) => c[1] as number | undefined).filter((d): d is number => typeof d === 'number' && d > 0);
    const intervals = iSpy.mock.calls.length;
    tSpy.mockRestore();
    iSpy.mockRestore();
    expect(delays).toEqual([]);
    expect(intervals).toBe(0);
  });

  it('포커스를 잃은 동안 시간 경과로 도착하면 재포커스 후 표시 시계 깨움을 예약하지 않는다 (FIX2 P3-R2)', () => {
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => useGuidanceProgress(steps, { startedAt: T0, enabled }),
      { initialProps: { enabled: true } }
    );
    act(() => {
      result.current.goNext(); // 탑승했어요 → ride
    });
    rerender({ enabled: false });
    act(() => {
      jest.advanceTimersByTime(6 * 60_000);
    });
    rerender({ enabled: true });
    expect(result.current.isAtEnd).toBe(true);
    const tSpy = jest.spyOn(global, 'setTimeout');
    const iSpy = jest.spyOn(global, 'setInterval');
    act(() => {
      jest.advanceTimersByTime(3 * 60_000);
    });
    const delays = tSpy.mock.calls.map((c) => c[1] as number | undefined).filter((d): d is number => typeof d === 'number' && d > 0);
    const intervals = iSpy.mock.calls.length;
    tSpy.mockRestore();
    iSpy.mockRestore();
    expect(delays).toEqual([]);
    expect(intervals).toBe(0);
  });

  it('anchor 변경 직후 렌더에서도 nowMs가 anchor.atMs 아래로 내려가지 않는다 (FIX2 M4 — P3-2 하한)', () => {
    const seen: number[] = [];
    const { result } = renderHook(() => {
      const r = useGuidanceProgress(steps, { startedAt: T0, enabled: true });
      seen.push(r.nowMs);
      return r;
    });
    // 타이머 없이 벽시계만 전진 — 표시 시계·syncMs는 T0에 머문다(잠금·분 경계 사이).
    const atMs = T0 + 60_000;
    jest.setSystemTime(atMs);
    const from = seen.length;
    act(() => {
      result.current.goNextAt(atMs);
    });
    const after = seen.slice(from);
    expect(after.length).toBeGreaterThan(0);
    after.forEach((n) => expect(n).toBeGreaterThanOrEqual(atMs));
  });

  it('returns a safe snapshot for empty steps', () => {
    const { result } = renderHook(() =>
      useGuidanceProgress([], { startedAt: T0, enabled: true })
    );
    expect(result.current.currentIndex).toBe(0);
    expect(result.current.remainingSeconds).toBe(0);
    expect(result.current.isAtEnd).toBe(false);
  });

  describe('goNextAt / rebaseAt (past-anchor rebase)', () => {
    it('goNextAt(now - 5min) advances into the ride and reflects 5min elapsed', () => {
      const { result } = renderHook(() =>
        useGuidanceProgress(longRideSteps, { startedAt: T0, enabled: true })
      );
      act(() => {
        result.current.goNextAt(T0 - 5 * 60_000); // boarded 5min ago
      });
      expect(result.current.currentIndex).toBe(1); // still in the 10min ride, not alight
      expect(result.current.isHolding).toBe(false);
      expect(Math.round(result.current.elapsedInStepSec)).toBe(300);
    });

    it('goNextAt(now - 30min) does not punch through a transfer hold', () => {
      const { result } = renderHook(() =>
        useGuidanceProgress(transferSteps, { startedAt: T0, enabled: true })
      );
      act(() => {
        result.current.goNextAt(T0 - 30 * 60_000); // far past the 5min ride
      });
      // Carried through the ride but PARKED on the transfer (index 2).
      expect(result.current.currentIndex).toBe(2);
      expect(result.current.isHolding).toBe(true);
    });

    it('goNextAt(now + 10min) clamps a future anchor to now (no jump)', () => {
      const { result } = renderHook(() =>
        useGuidanceProgress(longRideSteps, { startedAt: T0, enabled: true })
      );
      act(() => {
        result.current.goNextAt(T0 + 10 * 60_000);
      });
      expect(result.current.currentIndex).toBe(1);
      expect(result.current.elapsedInStepSec).toBeLessThan(5);
    });

    it('rebaseAt(now - 3min) keeps the current index and sets elapsed to ~180s', () => {
      const { result } = renderHook(() =>
        useGuidanceProgress(longRideSteps, { startedAt: T0, enabled: true })
      );
      act(() => {
        result.current.goNext(); // board → ride
      });
      expect(result.current.currentIndex).toBe(1);
      act(() => {
        result.current.rebaseAt(T0 - 3 * 60_000, 1);
      });
      expect(result.current.currentIndex).toBe(1); // index unchanged
      expect(Math.round(result.current.elapsedInStepSec)).toBe(180);
    });

    // TOCTOU regression: the screen captures stepIndex from a 1Hz-derived render
    // (up to 1s stale). If the ride estimate expires inside that window, a live
    // recompute inside rebaseAt would anchor onto the NEXT step (the transfer
    // hold) instead of the ride the user actually corrected.
    // Pre-fix values here were currentIndex 2 (holding) and remainingSeconds 360.
    it('rebaseAt anchors on the caller-captured ride index even after the estimate rolled into the transfer hold', () => {
      const { result } = renderHook(() =>
        useGuidanceProgress(transferSteps, { startedAt: T0, enabled: true })
      );
      act(() => {
        result.current.goNext(); // board → ride (index 1, 5min)
      });
      const rideIndex = result.current.currentIndex;
      expect(rideIndex).toBe(1);

      // Estimate just rolled past the 5min ride → live index is the transfer hold.
      act(() => {
        jest.advanceTimersByTime(5 * 60_000 + 1_000);
      });
      expect(result.current.currentIndex).toBe(2);

      // User corrects with "my train is at B" (120s into the ride) while the
      // rendered index still said ride (index 1).
      act(() => {
        result.current.rebaseAt(Date.now() - 120_000, rideIndex);
      });
      expect(result.current.currentIndex).toBe(1);
      expect(result.current.isHolding).toBe(false);
      // ride remainder 180 + transfer 240 + ride2 240 + alight 0
      expect(result.current.remainingSeconds).toBe(660);
    });

    it('rebaseAt clamps an out-of-range step index into [0, lastIndex]', () => {
      const { result } = renderHook(() =>
        useGuidanceProgress(steps, { startedAt: T0, enabled: true })
      );
      act(() => {
        result.current.rebaseAt(T0, 99); // beyond the end → alight (index 2)
      });
      expect(result.current.currentIndex).toBe(2);
      expect(result.current.isAtEnd).toBe(true);

      act(() => {
        result.current.rebaseAt(T0, -1); // below the start → board (index 0)
      });
      expect(result.current.currentIndex).toBe(0);
      expect(result.current.isHolding).toBe(true);
    });
  });

  describe('initialAnchor / onAnchorChange (persistence bridge)', () => {
    it('resumes mid-ride from a restored past anchor instead of the first hold', () => {
      const { result } = renderHook(() =>
        useGuidanceProgress(longRideSteps, {
          startedAt: T0,
          enabled: true,
          initialAnchor: { index: 1, atMs: T0 - 5 * 60_000 }, // boarded 5min ago
        })
      );
      // Restored onto the ride (index 1) with 5min already elapsed — NOT rewound
      // to the board hold (index 0).
      expect(result.current.currentIndex).toBe(1);
      expect(result.current.isHolding).toBe(false);
      expect(Math.round(result.current.elapsedInStepSec)).toBe(300);
    });

    it('starts at the first step when no initialAnchor is given (no regression)', () => {
      const { result } = renderHook(() =>
        useGuidanceProgress(steps, { startedAt: T0, enabled: true })
      );
      expect(result.current.currentIndex).toBe(0);
      expect(result.current.isHolding).toBe(true);
    });

    it('notifies onAnchorChange once on mount with the initial (default) anchor', () => {
      const onAnchorChange = jest.fn();
      renderHook(() =>
        useGuidanceProgress(steps, { startedAt: T0, enabled: true, onAnchorChange })
      );
      expect(onAnchorChange).toHaveBeenCalledTimes(1);
      expect(onAnchorChange).toHaveBeenLastCalledWith({ index: 0, atMs: T0 });
    });

    it('notifies onAnchorChange on mount with the restored anchor', () => {
      const onAnchorChange = jest.fn();
      const restored = { index: 1, atMs: T0 - 60_000 };
      renderHook(() =>
        useGuidanceProgress(steps, {
          startedAt: T0,
          enabled: true,
          initialAnchor: restored,
          onAnchorChange,
        })
      );
      expect(onAnchorChange).toHaveBeenLastCalledWith(restored);
    });

    it('notifies onAnchorChange after goNext with the advanced anchor', () => {
      const onAnchorChange = jest.fn();
      const { result } = renderHook(() =>
        useGuidanceProgress(steps, { startedAt: T0, enabled: true, onAnchorChange })
      );
      act(() => {
        result.current.goNext(); // board → ride, anchored at now (T0)
      });
      expect(onAnchorChange).toHaveBeenLastCalledWith({ index: 1, atMs: T0 });
    });

    it('notifies onAnchorChange after goNextAt with the past anchor time', () => {
      const onAnchorChange = jest.fn();
      const { result } = renderHook(() =>
        useGuidanceProgress(longRideSteps, {
          startedAt: T0,
          enabled: true,
          onAnchorChange,
        })
      );
      act(() => {
        result.current.goNextAt(T0 - 5 * 60_000); // boarded 5min ago
      });
      expect(onAnchorChange).toHaveBeenLastCalledWith({ index: 1, atMs: T0 - 5 * 60_000 });
    });

    it('notifies onAnchorChange after rebaseAt keeping the index but moving the time', () => {
      const onAnchorChange = jest.fn();
      const { result } = renderHook(() =>
        useGuidanceProgress(longRideSteps, {
          startedAt: T0,
          enabled: true,
          onAnchorChange,
        })
      );
      act(() => {
        result.current.goNext(); // board → ride (index 1)
      });
      act(() => {
        result.current.rebaseAt(T0 - 3 * 60_000, 1);
      });
      expect(onAnchorChange).toHaveBeenLastCalledWith({ index: 1, atMs: T0 - 3 * 60_000 });
    });

    it('notifies onAnchorChange after goPrev with the stepped-back anchor', () => {
      const onAnchorChange = jest.fn();
      const { result } = renderHook(() =>
        useGuidanceProgress(steps, { startedAt: T0, enabled: true, onAnchorChange })
      );
      act(() => {
        result.current.goNext(); // → ride (index 1)
      });
      act(() => {
        result.current.goPrev(); // → back to board (index 0), anchored at now
      });
      expect(onAnchorChange).toHaveBeenLastCalledWith({ index: 0, atMs: T0 });
    });
  });
});
