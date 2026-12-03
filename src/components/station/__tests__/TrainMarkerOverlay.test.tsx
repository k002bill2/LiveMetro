/**
 * TrainMarkerOverlay test suite — placement math, card rendering,
 * marker identity across position updates, and accessibility hiding.
 */
import React from 'react';
import { Animated, AppState, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { act, render } from '@testing-library/react-native';
import {
  TrainMarkerOverlay,
  computeMarkerTop,
  TRAIN_MARKER_HEIGHT,
  type OverlayTrain,
} from '../TrainMarkerOverlay';
import { TIMELINE_ROW_HEIGHT } from '../StationTimelineRow';
import type { TrainPosition } from '@/models/trainPosition';
import { useShouldReduceMotion } from '@/contexts/AccessibilityContext';

jest.mock('@/services/theme/themeContext', () => ({
  useTheme: jest.fn(() => ({ isDark: false })),
}));
jest.mock('@/contexts/AccessibilityContext', () => ({
  useShouldReduceMotion: jest.fn(),
}));

const mockReduceMotion = useShouldReduceMotion as jest.Mock;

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

const overlayTrain = (
  stationIndex: number,
  overrides: Partial<TrainPosition> = {}
): OverlayTrain => ({ train: buildPosition(overrides), stationIndex });

describe('computeMarkerTop', () => {
  it('centers an at-station marker vertically in its row', () => {
    expect(computeMarkerTop(2, false, 0)).toBe(
      2 * TIMELINE_ROW_HEIGHT + (TIMELINE_ROW_HEIGHT - TRAIN_MARKER_HEIGHT) / 2
    );
  });

  it('places a between marker at the top of its row (toward the previous station)', () => {
    expect(computeMarkerTop(3, true, 0)).toBe(3 * TIMELINE_ROW_HEIGHT);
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

  it('animates the moving arrow with a loop when motion is allowed', () => {
    mockReduceMotion.mockReturnValue(false);
    const loopSpy = jest.spyOn(Animated, 'loop');
    const { getByTestId } = render(
      <TrainMarkerOverlay
        trains={[overlayTrain(2, { trainNo: '7002', status: 'entering' })]}
        lineColor="#00A84D"
        testID="overlay"
      />
    );
    expect(loopSpy).toHaveBeenCalled();
    expect(
      getByTestId('overlay-marker-7002-moving', { includeHiddenElements: true })
    ).toBeTruthy();
    loopSpy.mockRestore();
  });

  it('renders a static visible chevron with no loop when reduce-motion is enabled', () => {
    mockReduceMotion.mockReturnValue(true);
    const loopSpy = jest.spyOn(Animated, 'loop');
    const { getByTestId } = render(
      <TrainMarkerOverlay
        trains={[overlayTrain(2, { trainNo: '7002', status: 'entering' })]}
        lineColor="#00A84D"
        testID="overlay"
      />
    );
    // No drifting loop is started…
    expect(loopSpy).not.toHaveBeenCalled();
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
    loopSpy.mockRestore();
  });
});

describe('TrainMarkerOverlay arrow burst (battery)', () => {
  interface LoopHandle {
    start: jest.Mock;
    stop: jest.Mock;
    reset: jest.Mock;
    finish: () => void;
  }

  // The burst is sequence([loop(pulse, 3), settle]). `spy` counts Animated.loop
  // calls (one per burst); `handles` are the controllable outer burst handles.
  const installLoopMock = (): { spy: jest.SpyInstance; handles: LoopHandle[] } => {
    const handles: LoopHandle[] = [];
    const inert = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
    const spy = jest
      .spyOn(Animated, 'loop')
      .mockImplementation(() => inert as unknown as Animated.CompositeAnimation);
    jest.spyOn(Animated, 'sequence').mockImplementation(() => {
      let onEnd: Animated.EndCallback | undefined;
      const handle: LoopHandle = {
        start: jest.fn((cb?: Animated.EndCallback) => {
          onEnd = cb;
        }),
        stop: jest.fn(() => onEnd?.({ finished: false })),
        reset: jest.fn(),
        finish: () => onEnd?.({ finished: true }),
      };
      handles.push(handle);
      return handle as unknown as Animated.CompositeAnimation;
    });
    return { spy, handles };
  };

  const finished = new WeakSet<LoopHandle>();
  const finishAll = (handles: LoopHandle[]): void => {
    act(() => {
      handles.forEach((h) => {
        finished.add(h);
        h.finish();
      });
    });
  };
  const runningCount = (handles: LoopHandle[]): number =>
    handles.filter(
      (h) => h.start.mock.calls.length > 0 && h.stop.mock.calls.length === 0 && !finished.has(h)
    ).length;

  const movingTrains = (offset = 0): OverlayTrain[] => [
    overlayTrain(1 + offset, { trainNo: '7001', status: 'departed' }),
    overlayTrain(2 + offset, { trainNo: '7002', status: 'entering' }),
    overlayTrain(3 + offset, { trainNo: '7003', status: 'departed_prev', direction: 'down' }),
  ];

  const arrowOpacity = (
    getByTestId: (id: string, o: { includeHiddenElements: boolean }) => { props: { style: unknown } },
    trainNo: string
  ): unknown =>
    flattenViewStyle(
      getByTestId(`overlay-marker-${trainNo}-moving`, { includeHiddenElements: true }).props
        .style as StyleProp<ViewStyle>
    ).opacity;

  beforeEach(() => {
    mockReduceMotion.mockReturnValue(false);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('runs one shared 3-iteration loop per overlay regardless of train count', () => {
    const { spy, handles } = installLoopMock();
    render(<TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[1]).toEqual({ iterations: 3 });
    expect(runningCount(handles)).toBe(1);
  });

  it('leaves zero running loops after the burst and keeps static arrows visible', () => {
    const { handles } = installLoopMock();
    const { getByTestId } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    finishAll(handles);
    expect(runningCount(handles)).toBe(0);
    ['7001', '7002', '7003'].forEach((no) => {
      expect(arrowOpacity(getByTestId, no)).toBe(0.72);
    });
  });

  it('starts a new burst when train positions change, not on identical content', () => {
    const { spy, handles } = installLoopMock();
    const { rerender } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    finishAll(handles);
    rerender(<TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />);
    expect(spy).toHaveBeenCalledTimes(1);
    rerender(<TrainMarkerOverlay trains={movingTrains(1)} lineColor="#00A84D" testID="overlay" />);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(runningCount(handles)).toBe(1);
  });

  it('stops immediately when the screen loses focus and replays on refocus', () => {
    const { spy, handles } = installLoopMock();
    const { rerender, getByTestId } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" active testID="overlay" />
    );
    expect(runningCount(handles)).toBe(1);
    rerender(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" active={false} testID="overlay" />
    );
    expect(runningCount(handles)).toBe(0);
    expect(arrowOpacity(getByTestId, '7001')).toBe(0.72);
    rerender(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" active testID="overlay" />
    );
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('stops immediately when the app goes to background and replays on return', () => {
    let onChange: ((s: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      onChange = handler as (s: string) => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    const { spy, handles } = installLoopMock();
    render(<TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />);
    expect(runningCount(handles)).toBe(1);
    act(() => onChange?.('background'));
    expect(runningCount(handles)).toBe(0);
    act(() => onChange?.('active'));
    expect(spy).toHaveBeenCalledTimes(2);
    expect(runningCount(handles)).toBe(1);
  });

  it('does not restart the burst when only the response order of trains changes', () => {
    const { spy, handles } = installLoopMock();
    const sameStation = [
      overlayTrain(2, { trainNo: '7001', status: 'departed' }),
      overlayTrain(2, { trainNo: '7002', status: 'departed' }),
    ];
    const { rerender } = render(
      <TrainMarkerOverlay trains={sameStation} lineColor="#00A84D" testID="overlay" />
    );
    finishAll(handles);
    rerender(
      <TrainMarkerOverlay trains={[...sameStation].reverse()} lineColor="#00A84D" testID="overlay" />
    );
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('stops the burst and removes the AppState listener on unmount', () => {
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation(
      () => ({ remove }) as unknown as ReturnType<typeof AppState.addEventListener>
    );
    const { handles } = installLoopMock();
    const { unmount } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    expect(runningCount(handles)).toBe(1);
    unmount();
    expect(handles[0]?.stop).toHaveBeenCalled();
    expect(remove).toHaveBeenCalled();
  });

  it('settles the shared phase to 2 where the arrow rests at 0.72 even without an end callback', () => {
    const timingSpy = jest.spyOn(Animated, 'timing');
    const { handles } = installLoopMock();
    const { getByTestId } = render(
      <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
    );
    // The burst ends with a settle step that drives the phase to 2…
    const settle = timingSpy.mock.calls.find(([, config]) => config.toValue === 2);
    expect(settle).toBeDefined();
    expect(settle?.[1].useNativeDriver).toBe(true);
    // …and the end callback never arrives (native driver drop): bursting stays
    // true, so the animated arrow must itself rest at the static look.
    expect(runningCount(handles)).toBe(1);
    const phase = settle?.[0] as Animated.Value;
    act(() => phase.setValue(2));
    ['7001', '7002', '7003'].forEach((no) => {
      const style = flattenViewStyle(
        getByTestId(`overlay-marker-${no}-moving`, { includeHiddenElements: true }).props
          .style as StyleProp<ViewStyle>
      );
      expect(style.opacity).toBeCloseTo(0.72);
      expect(style.transform).toEqual([{ translateY: 0 }]);
    });
  });

  it('does not start a loop when no train is moving', () => {
    const { spy } = installLoopMock();
    render(
      <TrainMarkerOverlay trains={[overlayTrain(1, { status: 'arrived' })]} lineColor="#00A84D" />
    );
    expect(spy).not.toHaveBeenCalled();
  });

  describe('rest-phase guarantee (arrow stays visible after the burst)', () => {
    const REST = 2;
    const phaseOf = (timingSpy: jest.SpyInstance): Animated.Value => {
      const call = timingSpy.mock.calls.find(
        ([, config]) => (config as Animated.TimingAnimationConfig).toValue === REST
      );
      expect(call).toBeDefined();
      return call?.[0] as Animated.Value;
    };
    const phaseValue = (phase: Animated.Value): number =>
      (phase as unknown as { __getValue: () => number }).__getValue();
    const arrowStyle = (
      getByTestId: (id: string, o: { includeHiddenElements: boolean }) => { props: { style: unknown } },
      trainNo: string
    ): ViewStyle =>
      flattenViewStyle(
        getByTestId(`overlay-marker-${trainNo}-moving`, { includeHiddenElements: true }).props
          .style as StyleProp<ViewStyle>
      );

    it('rests the phase at REST (opacity 0.72, translate 0) when the burst completes', () => {
      const timingSpy = jest.spyOn(Animated, 'timing');
      const { handles } = installLoopMock();
      const { getByTestId, rerender } = render(
        <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
      );
      const phase = phaseOf(timingSpy);
      finishAll(handles);
      expect(phaseValue(phase)).toBe(REST);
      rerender(<TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />);
      ['7001', '7002', '7003'].forEach((no) => {
        const style = arrowStyle(getByTestId, no);
        expect(style.opacity).toBeCloseTo(0.72);
        expect(style.transform).toEqual([{ translateY: 0 }]);
      });
    });

    it('rests the phase at REST when the burst is stopped (finished:false)', () => {
      const timingSpy = jest.spyOn(Animated, 'timing');
      const { handles } = installLoopMock();
      render(<TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />);
      const phase = phaseOf(timingSpy);
      act(() => handles[0]?.stop());
      expect(phaseValue(phase)).toBe(REST);
    });

    it('forces REST via a timeout when the end callback never arrives', () => {
      const timingSpy = jest.spyOn(Animated, 'timing');
      const { handles } = installLoopMock();
      render(<TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />);
      const phase = phaseOf(timingSpy);
      expect(phaseValue(phase)).not.toBe(REST);
      act(() => {
        jest.advanceTimersByTime(3 * 900 + 250 + 500);
      });
      expect(phaseValue(phase)).toBe(REST);
      expect(handles[0]?.stop).toHaveBeenCalled();
      expect(runningCount(handles)).toBe(0);
    });

    it('rests the phase at REST on blur, background and reduce-motion', () => {
      let onChange: ((s: string) => void) | undefined;
      jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
        onChange = handler as (s: string) => void;
        return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
      });
      const timingSpy = jest.spyOn(Animated, 'timing');
      installLoopMock();
      const el = (active: boolean): React.ReactElement => (
        <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" active={active} testID="overlay" />
      );
      const { rerender } = render(el(true));
      const phase = phaseOf(timingSpy);

      rerender(el(false)); // blur
      expect(phaseValue(phase)).toBe(REST);

      rerender(el(true)); // refocus → new burst
      expect(phaseValue(phase)).not.toBe(REST);
      act(() => onChange?.('background'));
      expect(phaseValue(phase)).toBe(REST);

      act(() => onChange?.('active'));
      expect(phaseValue(phase)).not.toBe(REST);
      mockReduceMotion.mockReturnValue(true);
      rerender(el(true));
      expect(phaseValue(phase)).toBe(REST);
    });

    it('re-asserts REST after a late native write-back of the stopped mid-burst value', () => {
      const timingSpy = jest.spyOn(Animated, 'timing');
      installLoopMock();
      const el = (active: boolean): React.ReactElement => (
        <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" active={active} testID="overlay" />
      );
      const { rerender } = render(el(true));
      const phase = phaseOf(timingSpy);
      // Native stop is async: capture the stopAnimation callbacks instead of
      // resolving them synchronously like the JS driver does.
      type StopCallback = ((value: number) => void) | null | undefined;
      const pending: StopCallback[] = [];
      jest.spyOn(phase, 'stopAnimation').mockImplementation((cb) => {
        pending.push(cb);
      });
      rerender(el(false)); // blur → stop
      // RN Animation.js: end callback first, then the native value is written
      // back into the JS node (__onAnimatedValueUpdateReceived).
      act(() =>
        (phase as unknown as { __onAnimatedValueUpdateReceived: (v: number) => void })
          .__onAnimatedValueUpdateReceived(0.4)
      );
      expect(phaseValue(phase)).toBe(0.4);
      act(() => pending.forEach((cb) => cb?.(0.4)));
      expect(phaseValue(phase)).toBe(REST);
    });

    it('keeps one phase-driven arrow view (no static branch swap) during and after the burst', () => {
      const timingSpy = jest.spyOn(Animated, 'timing');
      const { handles } = installLoopMock();
      const { getByTestId, rerender } = render(
        <TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />
      );
      const phase = phaseOf(timingSpy);
      expect(getByTestId('overlay-marker-7001-moving', { includeHiddenElements: true })).toBeTruthy();
      finishAll(handles);
      rerender(<TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />);
      expect(arrowStyle(getByTestId, '7001').opacity).toBeCloseTo(0.72);
      // Still bound to the shared phase after the burst: moving the phase moves
      // the arrow (a constant-opacity static branch would stay at 0.72).
      act(() => phase.setValue(0.5));
      rerender(<TrainMarkerOverlay trains={movingTrains()} lineColor="#00A84D" testID="overlay" />);
      expect(arrowStyle(getByTestId, '7001').opacity).toBeCloseTo(1);
    });
  });
});
