/**
 * TrainMarkerOverlay test suite — placement math, card rendering,
 * marker identity across position updates, and accessibility hiding.
 */
import React from 'react';
import { Animated, AppState, StyleSheet, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { act, render } from '@testing-library/react-native';
import {
  TrainMarkerOverlay,
  computeMarkerTop,
  TRAIN_MARKER_HEIGHT,
  getTrainMarkerHeight,
  MARKER_MAX_TEXT_SCALE,
  type OverlayTrain,
  type TravelSign,
} from '../TrainMarkerOverlay';
import { TIMELINE_ROW_HEIGHT } from '../StationTimelineRow';
import { WANTED_TOKENS } from '@/styles/modernTheme';
import type { TrainPosition } from '@/models/trainPosition';
import { useShouldReduceMotion } from '@/contexts/AccessibilityContext';

const mockFontScale = { value: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: mockFontScale.value }),
}));
jest.mock('@/services/theme/themeContext', () => ({
  useTheme: jest.fn(() => ({ isDark: false })),
}));
jest.mock('@/contexts/AccessibilityContext', () => ({
  useShouldReduceMotion: jest.fn(),
}));

const mockReduceMotion = useShouldReduceMotion as jest.Mock;

type Instance = ReturnType<ReturnType<typeof render>['getByTestId']>;

const flattenViewStyle = (style: StyleProp<ViewStyle>): ViewStyle =>
  StyleSheet.flatten(style) ?? {};

// Animated.timing ticks via setTimeout in the jest env; fake timers keep the
// frames from firing outside act() after each test finishes.
jest.useFakeTimers();

const buildPosition = (overrides: Partial<TrainPosition> = {}): TrainPosition => ({
  trainNo: '2438',
  subwayId: '1002',
  stationId: '0201',
  stationName: '시청',
  direction: 'up',
  terminalName: '성수',
  status: 'arrived',
  isExpress: false,
  isLastTrain: false,
  receivedAt: 1700000000000,
  ...overrides,
});

// Default travelSign mirrors the legacy fallback: up = screen up (-1), down = screen down (+1).
const overlayTrain = (
  stationIndex: number,
  overrides: Partial<TrainPosition> = {},
  travelSign?: TravelSign
): OverlayTrain => {
  const train = buildPosition(overrides);
  return { train, stationIndex, travelSign: travelSign ?? (train.direction === 'up' ? -1 : 1) };
};

describe('computeMarkerTop', () => {
  it('centers an at-station marker vertically in its row', () => {
    expect(computeMarkerTop(2, false, 0)).toBe(
      2 * TIMELINE_ROW_HEIGHT + (TIMELINE_ROW_HEIGHT - TRAIN_MARKER_HEIGHT) / 2
    );
  });

  it('centers a between marker on the boundary with the previous station', () => {
    expect(computeMarkerTop(3, true, 0)).toBe(3 * TIMELINE_ROW_HEIGHT - TRAIN_MARKER_HEIGHT / 2);
  });

  it('stacks same-slot markers downward so they do not overlap', () => {
    const first = computeMarkerTop(1, false, 0);
    const second = computeMarkerTop(1, false, 1);
    expect(second).toBeGreaterThan(first + TRAIN_MARKER_HEIGHT - 1);
  });
});

describe('TrainMarkerOverlay', () => {
  beforeEach(() => {
    mockReduceMotion.mockReturnValue(false);
  });

  it('renders one card per train with train number and destination/status', () => {
    const { getByText, getByTestId } = render(
      <TrainMarkerOverlay
        trains={[overlayTrain(1), overlayTrain(4, { trainNo: '2440', status: 'departed' })]}
        lineColor="#00A84D"
        testID="overlay"
      />
    );
    expect(getByTestId('overlay-marker-2438', { includeHiddenElements: true })).toBeTruthy();
    expect(getByTestId('overlay-marker-2440', { includeHiddenElements: true })).toBeTruthy();
    expect(getByText('2438', { includeHiddenElements: true })).toBeTruthy();
    expect(getByText('성수행 도착', { includeHiddenElements: true })).toBeTruthy();
    expect(getByText('성수행 출발', { includeHiddenElements: true })).toBeTruthy();
  });

  it('renders 급행/막차 flags in the train number label', () => {
    const { getByText } = render(
      <TrainMarkerOverlay
        trains={[overlayTrain(0, { isExpress: true, isLastTrain: true })]}
        lineColor="#00A84D"
      />
    );
    expect(getByText('2438 급행·막차', { includeHiddenElements: true })).toBeTruthy();
  });

  it('keeps a single marker per trainNo when the train moves to another station', () => {
    const { rerender, getAllByTestId } = render(
      <TrainMarkerOverlay trains={[overlayTrain(1)]} lineColor="#00A84D" testID="overlay" />
    );
    rerender(
      <TrainMarkerOverlay trains={[overlayTrain(2)]} lineColor="#00A84D" testID="overlay" />
    );
    expect(getAllByTestId('overlay-marker-2438', { includeHiddenElements: true })).toHaveLength(1);
  });

  it('hides markers from the accessibility tree (station rows announce trains)', () => {
    const { getByTestId } = render(
      <TrainMarkerOverlay trains={[overlayTrain(1)]} lineColor="#00A84D" testID="overlay" />
    );
    const overlay = getByTestId('overlay', { includeHiddenElements: true });
    expect(overlay.props.accessibilityElementsHidden).toBe(true);
    expect(overlay.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('shows a moving arrow for in-motion trains (출발/진입/전역출발)', () => {
    const { getByTestId } = render(
      <TrainMarkerOverlay
        trains={[
          overlayTrain(1, { trainNo: '7001', status: 'departed' }),
          overlayTrain(2, { trainNo: '7002', status: 'entering' }),
          overlayTrain(3, { trainNo: '7003', status: 'departed_prev' }),
        ]}
        lineColor="#00A84D"
        testID="overlay"
      />
    );
    expect(getByTestId('overlay-marker-7001-moving', { includeHiddenElements: true })).toBeTruthy();
    expect(getByTestId('overlay-marker-7002-moving', { includeHiddenElements: true })).toBeTruthy();
    expect(getByTestId('overlay-marker-7003-moving', { includeHiddenElements: true })).toBeTruthy();
  });

  it('places an upward moving arrow above the train-number card', () => {
    const { getByTestId } = render(
      <TrainMarkerOverlay
        trains={[overlayTrain(1, { trainNo: '7005', status: 'departed', direction: 'up' })]}
        lineColor="#00A84D"
        testID="overlay"
      />
    );
    const marker = getByTestId('overlay-marker-7005', { includeHiddenElements: true });
    act(() => {
      marker.props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 142, height: TRAIN_MARKER_HEIGHT } },
      });
    });
    const arrow = getByTestId('overlay-marker-7005-moving', { includeHiddenElements: true });
    const style = flattenViewStyle(arrow.props.style as StyleProp<ViewStyle>);

    expect(typeof style.top).toBe('number');
    expect(style.top as number).toBeLessThan(0);
    expect(style.bottom).toBeUndefined();
    expect(style.left).toBe(60);
    expect(style.marginLeft).toBeUndefined();
    expect(style.borderColor).toBe('rgba(0, 168, 77, 0.48)');
  });

  it('places a downward moving arrow below the train-number card', () => {
    const { getByTestId } = render(
      <TrainMarkerOverlay
        trains={[overlayTrain(1, { trainNo: '7006', status: 'departed', direction: 'down' })]}
        lineColor="#00A84D"
        testID="overlay"
      />
    );
    const marker = getByTestId('overlay-marker-7006', { includeHiddenElements: true });
    act(() => {
      marker.props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 142, height: TRAIN_MARKER_HEIGHT } },
      });
    });
    const arrow = getByTestId('overlay-marker-7006-moving', { includeHiddenElements: true });
    const style = flattenViewStyle(arrow.props.style as StyleProp<ViewStyle>);

    expect(style.top).toBeUndefined();
    expect(typeof style.bottom).toBe('number');
    expect(style.bottom as number).toBeLessThan(0);
    expect(style.left).toBe(60);
    expect(style.marginLeft).toBeUndefined();
    expect(style.borderColor).toBe('rgba(0, 168, 77, 0.48)');
  });

  it('hides the moving arrow for trains stopped at a station (도착)', () => {
    const { queryByTestId } = render(
      <TrainMarkerOverlay
        trains={[overlayTrain(1, { trainNo: '7004', status: 'arrived' })]}
        lineColor="#00A84D"
        testID="overlay"
      />
    );
    expect(
      queryByTestId('overlay-marker-7004-moving', { includeHiddenElements: true })
    ).toBeNull();
  });

  it('renders nothing visible when there are no trains (no crash)', () => {
    const { getByTestId } = render(
      <TrainMarkerOverlay trains={[]} lineColor="#00A84D" testID="overlay" />
    );
    expect(getByTestId('overlay', { includeHiddenElements: true }).props.children).toEqual([]);
  });

  it('animates the moving arrow with a native burst when motion is allowed', () => {
    mockReduceMotion.mockReturnValue(false);
    const timingSpy = jest.spyOn(Animated, 'timing');
    const { getByTestId } = render(
      <TrainMarkerOverlay
        trains={[overlayTrain(2, { trainNo: '7002', status: 'entering' })]}
        lineColor="#00A84D"
        testID="overlay"
      />
    );
    expect(
      timingSpy.mock.calls.some(([, c]) => (c.duration ?? 0) >= 900 && c.useNativeDriver)
    ).toBe(true);
    expect(
      getByTestId('overlay-marker-7002-moving', { includeHiddenElements: true })
    ).toBeTruthy();
    timingSpy.mockRestore();
  });

  it('renders a static visible chevron with no burst when reduce-motion is enabled', () => {
    mockReduceMotion.mockReturnValue(true);
    const timingSpy = jest.spyOn(Animated, 'timing');
    const { getByTestId } = render(
      <TrainMarkerOverlay
        trains={[overlayTrain(2, { trainNo: '7002', status: 'entering' })]}
        lineColor="#00A84D"
        testID="overlay"
      />
    );
    // No drifting burst is started…
    expect(timingSpy.mock.calls.some(([, c]) => (c.duration ?? 0) >= 900)).toBe(false);
    // …but the direction cue is preserved: the chevron still renders with the
    // shared phase resting at REST (opacity 0.72). Device check: force reduce-motion
    // with `adb shell settings put global transition_animation_scale 0` (restore: 1).
    const arrow = getByTestId('overlay-marker-7002-moving', {
      includeHiddenElements: true,
    });
    // RN flattens the style array into one merged object; the phase-driven
    // interpolation resolves to the rest opacity.
    const style = flattenViewStyle(arrow.props.style as StyleProp<ViewStyle>);
    expect(style.opacity).toBe(0.72);
    timingSpy.mockRestore();
  });
});

describe('TrainMarkerOverlay arrow burst (device semantics)', () => {
  /** Full burst: 3 pulses × 900ms + 250ms settle. Safety timeout = burst + 500ms. */
  const BURST_MS = 3 * 900 + 250;
  const TIMEOUT_MS = BURST_MS + 500;

  interface Run {
    value: Animated.Value;
    toValue: number;
    duration: number;
    /** value at the moment start() was called */
    from: number;
    stopped: boolean;
    done: boolean;
  }

  /**
   * Native-driver semantics at the Animated.timing level (no composite mocks):
   * - timing.start(cb): after `duration` the value lands on toValue, cb({finished:true})
   * - timing.stop(): the value is left mid-way, cb({finished:false})
   * - Animated.loop (native branch, RN 0.83 AnimatedImplementation.js:488): runs the
   *   inner animation but never reports its end to the caller.
   * `dropEnd` additionally drops every end callback (lost native end event).
   * `dropAll` models a fully lost native run: neither the JS value landing nor the
   * end callback ever arrives (the value stays wherever it was).
   */
  const installDeviceAnimated = (
    opts: { dropEnd?: boolean; dropAll?: boolean } = {}
  ): { runs: Run[] } => {
    const runs: Run[] = [];
    jest.spyOn(Animated, 'timing').mockImplementation((value, config) => {
      const v = value as Animated.Value;
      const run: Run = {
        value: v,
        toValue: config.toValue as number,
        duration: config.duration ?? 0,
        from: 0,
        stopped: false,
        done: false,
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      let onEnd: Animated.EndCallback | undefined;
      const end = (finished: boolean): void => {
        if (!opts.dropEnd) onEnd?.({ finished });
      };
      return {
        start: (cb?: Animated.EndCallback) => {
          onEnd = cb;
          run.from = valueOf(v);
          runs.push(run);
          timer = setTimeout(() => {
            if (opts.dropAll) return;
            run.done = true;
            v.setValue(run.toValue);
            end(true);
          }, run.duration);
        },
        stop: () => {
          if (run.done || run.stopped || timer === undefined) return;
          run.stopped = true;
          clearTimeout(timer);
          v.setValue(run.toValue / 2);
          end(false);
        },
        reset: jest.fn(),
      } as unknown as Animated.CompositeAnimation;
    });
    jest.spyOn(Animated, 'loop').mockImplementation(
      (anim) =>
        ({
          start: () => anim.start(),
          stop: () => anim.stop(),
          reset: jest.fn(),
        }) as unknown as Animated.CompositeAnimation
    );
    return { runs };
  };

  /** Arrow-phase runs (card fade 250ms / slide 600ms are shorter). */
  const arrowRuns = (runs: Run[]): Run[] => runs.filter((r) => r.duration >= 900);
  const running = (runs: Run[]): number =>
    arrowRuns(runs).filter((r) => !r.done && !r.stopped).length;

  const movingTrains = (offset = 0): OverlayTrain[] => [
    overlayTrain(1 + offset, { trainNo: '7001', status: 'departed' }),
    overlayTrain(2 + offset, { trainNo: '7002', status: 'entering' }),
    overlayTrain(3 + offset, { trainNo: '7003', status: 'departed_prev', direction: 'down' }),
  ];

  type GetByTestId = (
    id: string,
    o: { includeHiddenElements: boolean }
  ) => { props: { style: unknown } };
  const arrowStyle = (getByTestId: GetByTestId, trainNo: string): ViewStyle =>
    flattenViewStyle(
      getByTestId(`overlay-marker-${trainNo}-moving`, { includeHiddenElements: true }).props
        .style as StyleProp<ViewStyle>
    );
  const expectAllRest = (getByTestId: GetByTestId): void => {
    ['7001', '7002', '7003'].forEach((no) => {
      const style = arrowStyle(getByTestId, no);
      expect(style.opacity).toBeCloseTo(0.72);
      expect(style.transform).toEqual([{ translateY: 0 }]);
    });
  };
  const advance = (ms: number): void => {
    act(() => {
      jest.advanceTimersByTime(ms);
    });
  };
  const valueOf = (v: Animated.Value): number =>
    (v as unknown as { __getValue: () => number }).__getValue();

  /** Holds stopAnimation callbacks like the async native getValue does. */
  const holdStopCallbacks = (): { pending: (() => void)[]; phases: Animated.Value[] } => {
    const pending: (() => void)[] = [];
    const phases: Animated.Value[] = [];
    jest
      .spyOn(Animated.Value.prototype, 'stopAnimation')
      .mockImplementation(function (this: Animated.Value, cb) {
        phases.push(this);
        const value = valueOf(this);
        pending.push(() => cb?.(value));
      });
    return { pending, phases };
  };

  beforeEach(() => {
    mockReduceMotion.mockReturnValue(false);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('D2: the first committed frame shows the arrow at rest before any effect writes the phase', () => {
    // Freeze every phase write: what renders is the initial phase value.
    jest.spyOn(Animated.Value.prototype, 'setValue').mockImplementation(() => undefined);
    jest.spyOn(Animated.Value.prototype, 'stopAnimation').mockImplementation(() => undefined);
    const inert = (): Animated.CompositeAnimation =>
      ({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() }) as unknown as Animated.CompositeAnimation;
    jest.spyOn(Animated, 'timing').mockImplementation(inert);
    jest.spyOn(Animated, 'loop').mockImplementation(inert);
    jest.spyOn(Animated, 'sequence').mockImplementation(inert);
    const { getByTestId } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    expectAllRest(getByTestId);
  });

  it('runs one shared native burst per overlay regardless of train count', () => {
    const { runs } = installDeviceAnimated();
    render(<TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />);
    expect(running(runs)).toBe(1);
  });

  it('D0: the arrow is visible at rest right after the burst ends — no transparent gap before the safety timeout', () => {
    const { runs } = installDeviceAnimated();
    const { getByTestId } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    advance(BURST_MS + 10);
    expect(running(runs)).toBe(0);
    expectAllRest(getByTestId);
    advance(TIMEOUT_MS - BURST_MS - 20); // still before the safety timeout
    expectAllRest(getByTestId);
    advance(10_000);
    expectAllRest(getByTestId);
  });

  it('D0: mid-burst the arrow pulses (not transparent between pulses at full burst end)', () => {
    installDeviceAnimated();
    const { getByTestId } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    // During the burst the phase is native-driven; JS sees its start value.
    advance(BURST_MS / 2);
    expect(getByTestId('overlay-marker-7001-moving', { includeHiddenElements: true })).toBeTruthy();
    advance(BURST_MS);
    expectAllRest(getByTestId);
  });

  it('starts a new burst when train positions change, not on identical content or order', () => {
    const { runs } = installDeviceAnimated();
    const { rerender } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    advance(BURST_MS + 10);
    const started = arrowRuns(runs).length;
    rerender(<TrainMarkerOverlay trains={[...movingTrains()].reverse()} lineColor="#00A84D" testID="overlay" />);
    expect(arrowRuns(runs).length).toBe(started);
    rerender(<TrainMarkerOverlay trains={movingTrains(1)} lineColor="#00A84D" testID="overlay" />);
    expect(arrowRuns(runs).length).toBeGreaterThan(started);
    expect(running(runs)).toBe(1);
  });

  it('stops on blur and replays on refocus; the arrow rests visible meanwhile', () => {
    const { runs } = installDeviceAnimated();
    const el = (active: boolean): React.ReactElement => (
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" active={active} testID="overlay" />
    );
    const { rerender, getByTestId } = render(el(true));
    expect(running(runs)).toBe(1);
    rerender(el(false));
    expect(running(runs)).toBe(0);
    expectAllRest(getByTestId);
    rerender(el(true));
    expect(running(runs)).toBe(1);
    advance(BURST_MS + 10);
    expectAllRest(getByTestId);
  });

  it('stops on background and replays on return', () => {
    let onChange: ((s: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      onChange = handler as (s: string) => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    const { runs } = installDeviceAnimated();
    const { getByTestId } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    expect(running(runs)).toBe(1);
    act(() => onChange?.('background'));
    expect(running(runs)).toBe(0);
    expectAllRest(getByTestId);
    act(() => onChange?.('active'));
    expect(running(runs)).toBe(1);
  });

  it('rests on reduce-motion and starts no burst', () => {
    mockReduceMotion.mockReturnValue(true);
    const { runs } = installDeviceAnimated();
    const { getByTestId } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    expect(arrowRuns(runs)).toHaveLength(0);
    expectAllRest(getByTestId);
  });

  it('does not start a burst when no train is moving', () => {
    const { runs } = installDeviceAnimated();
    render(<TrainMarkerOverlay trains={[overlayTrain(1, { status: 'arrived' })]} lineColor="#00A84D" />);
    expect(arrowRuns(runs)).toHaveLength(0);
  });

  it('forces REST via the safety timeout when every native end callback is dropped', () => {
    // Native event lost entirely: no value landing, no callback. Only the JS timeout can recover.
    const { runs } = installDeviceAnimated({ dropAll: true });
    const { getByTestId, rerender } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    expect(running(runs)).toBe(1);
    // Pin the phase at a fully transparent mid-burst point (pulse boundary).
    act(() => arrowRuns(runs)[0]?.value.setValue(1));
    const el = (): React.ReactElement => (
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    advance(TIMEOUT_MS - 10);
    rerender(el());
    expect(arrowStyle(getByTestId, '7001').opacity).toBeLessThan(0.05);
    advance(20);
    rerender(el());
    expectAllRest(getByTestId);
  });

  it('D-QA2-1b: the burst actually plays — one run from phase 0 to REST over the full burst duration', () => {
    const { runs } = installDeviceAnimated();
    render(<TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />);
    const arrow = arrowRuns(runs);
    expect(arrow).toHaveLength(1);
    expect(arrow[0]?.from).toBe(0);
    expect(arrow[0]?.toValue).toBeCloseTo(3 + 250 / 900, 5);
    expect(arrow[0]?.duration).toBe(BURST_MS);
  });

  it('D-QA2-1a: phase sweep — transparent only at pulse boundaries; each pulse is visible; settle ends visible', () => {
    const REST = 3 + 250 / 900;
    const { runs } = installDeviceAnimated();
    const el = (): React.ReactElement => (
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    const { getByTestId, rerender } = render(el());
    const phase = arrowRuns(runs)[0]?.value as Animated.Value;
    const opacityAt = (p: number): number => {
      act(() => phase.setValue(p));
      rerender(el());
      return arrowStyle(getByTestId, '7001').opacity as number;
    };
    const nearInteger = (p: number): boolean => Math.abs(p - Math.round(p)) <= 0.04;
    for (let i = 0; i <= Math.round(REST * 100); i++) {
      const p = i / 100;
      const o = opacityAt(p);
      if (o < 0.05) {
        // allowed: around integer pulse boundaries and the final 0.05 before settle starts
        expect(nearInteger(p) || (p >= 2.95 && p <= 3.03)).toBe(true);
      }
      for (const k of [0, 1, 2]) {
        // plateau [k+0.134, k+0.5] is fully opaque; the linear fade-out starts at k+0.5
        if (p >= k + 0.2 && p <= k + 0.5) expect(o).toBeGreaterThanOrEqual(0.9);
        // never fully dark between the fade-in and the pulse end
        if (p >= k + 0.2 && p <= k + 0.8) expect(o).toBeGreaterThan(0.3);
      }
      // settle ramps 0 → 0.72 linearly over [3, REST]; 0.72 × 0.93 ≈ 0.67 at REST − 0.02
      if (p >= REST - 0.02) expect(o).toBeGreaterThan(0.6);
    }
  });

  it.each([1, -1] as const)('A: arrow translate drifts along travelSign %s during a pulse (+1 ↓, -1 ↑)', (sign) => {
    const { runs } = installDeviceAnimated();
    const el = (): React.ReactElement => (
      <TrainMarkerOverlay
        trains={[overlayTrain(2, { trainNo: '7001', status: 'departed' }, sign)]}
        lineColor="#00A84D"
        testID="overlay"
      />
    );
    const { getByTestId, rerender } = render(el());
    const phase = arrowRuns(runs)[0]?.value as Animated.Value;
    const translateAt = (p: number): number => {
      act(() => phase.setValue(p));
      rerender(el());
      const style = arrowStyle(getByTestId, '7001');
      return (style.transform as { translateY: number }[])[0]!.translateY;
    };
    const start = translateAt(0);
    const mid = translateAt(0.5);
    // screen y grows downward: +1 → translateY increases over the pulse, -1 → decreases
    expect(Math.sign(mid - start)).toBe(sign);
    expect(Math.sign(translateAt(0.25) - start)).toBe(sign);
  });

  it('D1: a stale stopAnimation callback from a mid-burst signature change does not cut the new burst', () => {
    const { runs } = installDeviceAnimated();
    const { pending } = holdStopCallbacks();
    const { rerender, getByTestId } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    advance(1000);
    rerender(<TrainMarkerOverlay trains={movingTrains(1)} lineColor="#00A84D" testID="overlay" />);
    const burst2 = arrowRuns(runs)[arrowRuns(runs).length - 1] as Run;
    expect(burst2.stopped).toBe(false);
    const before = valueOf(burst2.value);
    act(() => pending.splice(0).forEach((fn) => fn())); // native getValue answers a frame later
    expect(valueOf(burst2.value)).toBe(before);
    advance(BURST_MS + 10);
    expect(burst2.done).toBe(true);
    expectAllRest(getByTestId);
  });

  it('D3: after a signature change with dropped end events, the previous safety timeout does not cut the new burst', () => {
    const { runs } = installDeviceAnimated({ dropEnd: true });
    const { rerender } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    advance(1000);
    rerender(<TrainMarkerOverlay trains={movingTrains(1)} lineColor="#00A84D" testID="overlay" />);
    const burst2 = arrowRuns(runs)[arrowRuns(runs).length - 1] as Run;
    const mid = valueOf(burst2.value);
    // Past the first burst's timeout (t=3450) but inside burst #2 (ends t=3950).
    advance(TIMEOUT_MS - 1000 + 100);
    expect(burst2.done).toBe(false);
    expect(valueOf(burst2.value)).toBe(mid);
  });

  it('D4: blur rests the phase even when the stop write-back lands after the cleanup', () => {
    installDeviceAnimated({ dropEnd: true });
    const { pending, phases } = holdStopCallbacks();
    const el = (active: boolean): React.ReactElement => (
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" active={active} testID="overlay" />
    );
    const { rerender, getByTestId } = render(el(true));
    rerender(el(false)); // blur → stop
    const phase = phases[0] as Animated.Value;
    // RN Animation.js: end callback first, then the native value is written back.
    act(() =>
      (phase as unknown as { __onAnimatedValueUpdateReceived: (v: number) => void })
        .__onAnimatedValueUpdateReceived(0.4)
    );
    act(() => pending.splice(0).forEach((fn) => fn()));
    rerender(el(false)); // re-read the committed style from the current phase value
    expectAllRest(getByTestId);
  });

  it('D5: stopAnimation callbacks arriving after unmount do not touch the phase', () => {
    installDeviceAnimated();
    const { pending, phases } = holdStopCallbacks();
    const setSpy = jest.spyOn(Animated.Value.prototype, 'setValue');
    const { unmount } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    unmount();
    expect(pending.length).toBeGreaterThan(0);
    const phase = phases[0] as Animated.Value;
    const callsBefore = setSpy.mock.contexts.filter((c) => c === phase).length;
    act(() => pending.splice(0).forEach((fn) => fn()));
    expect(setSpy.mock.contexts.filter((c) => c === phase).length).toBe(callsBefore);
  });

  it('removes the AppState listener and stops the burst on unmount', () => {
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation(
      () => ({ remove }) as unknown as ReturnType<typeof AppState.addEventListener>
    );
    const { runs } = installDeviceAnimated();
    const { unmount } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    unmount();
    expect(running(runs)).toBe(0);
    expect(remove).toHaveBeenCalled();
  });
});

describe('marker card height fits two text lines (overflow regression)', () => {
  const { type } = WANTED_TOKENS;
  const lines = type.caption1.size * 1.2 + type.caption2.size * 1.2;
  const chrome = 2 * 1.5;

  afterEach(() => {
    mockFontScale.value = 1;
  });

  const renderCard = (trains: OverlayTrain[], fontScale: number) => {
    mockFontScale.value = fontScale;
    const view = render(<TrainMarkerOverlay trains={trains} lineColor="#00A84D" testID="o" />);
    return (trainNo: string) => {
      const node = view.getByTestId(`o-marker-${trainNo}`, { includeHiddenElements: true });
      const style = flattenViewStyle(node.props.style) as ViewStyle & {
        transform?: { translateY?: number }[];
      };
      const texts: Instance[] = node.findAll((n: Instance) => n.type === Text, { deep: true });
      const top = style.transform?.find((t) => t.translateY !== undefined)?.translateY as number;
      return { style, texts, top, height: Number(style.height) };
    };
  };

  it.each([1, 1.15, 1.3])('height >= lineHeights*fontScale + border at fontScale %s', (scale) => {
    expect(getTrainMarkerHeight(scale)).toBeGreaterThanOrEqual(lines * scale + chrome);
  });

  it.each([1, 1.15, 1.3, 1.5, 2])(
    'rendered card holds its rendered text lines with visible padding at fontScale %s',
    (fs) => {
      const card = renderCard([overlayTrain(0)], fs)('2438');
      expect(card.texts).toHaveLength(2);
      // RN scales lineHeight by min(fontScale, maxFontSizeMultiplier); no cap = full fontScale.
      const effective = Math.max(
        ...card.texts.map((t) => {
          const cap = t.props.maxFontSizeMultiplier as number | undefined;
          return cap !== undefined && cap >= 1 ? Math.min(fs, cap) : fs;
        })
      );
      const lineSum = card.texts.reduce(
        (sum, t) => sum + Number((StyleSheet.flatten(t.props.style) as TextStyle).lineHeight),
        0
      );
      const pad = Number(card.style.paddingVertical ?? 0);
      const border = Number(card.style.borderWidth ?? 0);
      expect(pad).toBeGreaterThan(0);
      expect(card.height - 2 * pad - 2 * border).toBeGreaterThanOrEqual(lineSum * effective);
    }
  );

  it.each([
    ['entering', 1],
    ['departed_prev', 1],
    ['entering', 1.3],
    ['departed_prev', 1.3],
  ] as const)(
    'between card (%s) overlaps the arrived card at the same station by <= 21pt (fs %s)',
    (status, fs) => {
      const get = renderCard(
        [overlayTrain(3, { trainNo: 'AR1' }), overlayTrain(3, { trainNo: 'BT2', status })],
        fs
      );
      const ar = get('AR1');
      const bt = get('BT2');
      const overlap =
        Math.min(ar.top + ar.height, bt.top + bt.height) - Math.max(ar.top, bt.top);
      expect(overlap).toBeLessThanOrEqual(21);
    }
  );

  it('caps the scale at MARKER_MAX_TEXT_SCALE', () => {
    expect(getTrainMarkerHeight(2)).toBe(getTrainMarkerHeight(MARKER_MAX_TEXT_SCALE));
  });

  it('stacked cards stay non-overlapping and an at-station card fits its row at 1.3', () => {
    const h = getTrainMarkerHeight(1.3);
    expect(computeMarkerTop(0, true, 1, h) - computeMarkerTop(0, true, 0, h)).toBeGreaterThan(h);
    expect(computeMarkerTop(0, false, 0, h)).toBeGreaterThanOrEqual(0);
  });

  it.each([1, 1.15, 1.3, 2])(
    'rendered card height equals ceil(rendered lineHeights*clamp(fs) + 2*padding + 2*border) at fontScale %s',
    (fs) => {
      const card = renderCard([overlayTrain(0)], fs)('2438');
      const lineSum = card.texts.reduce(
        (sum, t) => sum + Number((StyleSheet.flatten(t.props.style) as TextStyle).lineHeight),
        0
      );
      const scale = Math.min(Math.max(fs, 1), MARKER_MAX_TEXT_SCALE);
      const pad = Number(card.style.paddingVertical ?? 0);
      const border = Number(card.style.borderWidth ?? 0);
      expect(card.height).toBe(Math.ceil(lineSum * scale + 2 * pad + 2 * border));
    }
  );

  it('rendered card height follows device fontScale', () => {
    const h1 = renderCard([overlayTrain(0)], 1)('2438').height;
    const h13 = renderCard([overlayTrain(0)], 1.3)('2438').height;
    expect(h1).toBe(getTrainMarkerHeight(1));
    expect(h13).toBe(getTrainMarkerHeight(1.3));
    expect(h13).toBeGreaterThan(h1);
  });
});

describe('travelSign (진행 방향)', () => {
  beforeEach(() => {
    mockFontScale.value = 1;
    mockReduceMotion.mockReturnValue(false);
  });

  const renderOne = (entry: OverlayTrain) => {
    const view = render(<TrainMarkerOverlay trains={[entry]} lineColor="#00A84D" testID="t" />);
    const no = entry.train.trainNo;
    const card = flattenViewStyle(view.getByTestId(`t-marker-${no}`, { includeHiddenElements: true }).props.style) as ViewStyle & {
      transform?: { translateY?: number }[];
    };
    const moving = view.queryByTestId(`t-marker-${no}-moving`, { includeHiddenElements: true });
    return {
      top: card.transform?.find((t) => t.translateY !== undefined)?.translateY as number,
      height: Number(card.height),
      arrow: moving ? flattenViewStyle(moving.props.style as StyleProp<ViewStyle>) : null,
    };
  };

  it('travelSign +1 puts the arrow below the card even for direction up (2호선 내선)', () => {
    const { arrow } = renderOne(overlayTrain(7, { trainNo: '2436', status: 'departed', direction: 'up' }, 1));
    expect(arrow?.top).toBeUndefined();
    expect(arrow?.bottom as number).toBeLessThan(0);
  });

  it('travelSign -1 puts the arrow above the card even for direction down (2호선 외선)', () => {
    const { arrow } = renderOne(overlayTrain(7, { trainNo: '2437', status: 'departed', direction: 'down' }, -1));
    expect(arrow?.bottom).toBeUndefined();
    expect(arrow?.top as number).toBeLessThan(0);
  });

  it('computeMarkerTop: between card centers on the lower boundary for -1, upper for +1', () => {
    const h = TRAIN_MARKER_HEIGHT;
    expect(computeMarkerTop(3, true, 0, h, 1)).toBe(3 * TIMELINE_ROW_HEIGHT - h / 2);
    expect(computeMarkerTop(3, true, 0, h, -1)).toBe(4 * TIMELINE_ROW_HEIGHT - h / 2);
    // at-station placement ignores travelSign
    expect(computeMarkerTop(3, false, 0, h, -1)).toBe(computeMarkerTop(3, false, 0, h, 1));
  });

  it.each(['entering', 'departed_prev'] as const)('rendered %s card follows travelSign', (status) => {
    const down = renderOne(overlayTrain(3, { trainNo: 'D1', status }, 1));
    const up = renderOne(overlayTrain(3, { trainNo: 'U1', status }, -1));
    expect(down.top + down.height / 2).toBe(3 * TIMELINE_ROW_HEIGHT);
    expect(up.top + up.height / 2).toBe(4 * TIMELINE_ROW_HEIGHT);
  });

  it.each([
    ['entering', 1],
    ['departed_prev', 1.3],
  ] as const)('travel -1 %s card overlaps the arrived card at the same station by <= 21pt (fs %s)', (status, fs) => {
    mockFontScale.value = fs;
    const view = render(
      <TrainMarkerOverlay
        trains={[overlayTrain(3, { trainNo: 'AR1' }, -1), overlayTrain(3, { trainNo: 'BT2', status }, -1)]}
        lineColor="#00A84D"
        testID="o"
      />
    );
    const box = (no: string) => {
      const s = flattenViewStyle(view.getByTestId(`o-marker-${no}`, { includeHiddenElements: true }).props.style) as ViewStyle & {
        transform?: { translateY?: number }[];
      };
      const top = s.transform?.find((t) => t.translateY !== undefined)?.translateY as number;
      return { top, bottom: top + Number(s.height) };
    };
    const ar = box('AR1');
    const bt = box('BT2');
    expect(Math.min(ar.bottom, bt.bottom) - Math.max(ar.top, bt.top)).toBeLessThanOrEqual(21);
  });
});
