/**
 * TrainMarkerOverlay — animated train-number cards for the realtime
 * train-position timeline (실시간 열차 위치).
 *
 * Rendered as a zero-height FlatList ListHeaderComponent so the cards live
 * in content coordinates and scroll with the list for free. Each card keeps
 * its component identity by trainNo; when the 30s poll moves a train to a
 * new station, the card slides to the new row offset via Animated.timing
 * instead of unmounting/remounting across rows.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import {
  Animated,
  AppState,
  Easing,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type AppStateStatus,
  type LayoutChangeEvent,
} from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { WANTED_TOKENS, typeStyle } from '@/styles/modernTheme';

import { useShouldReduceMotion } from '@/contexts/AccessibilityContext';
import type { TrainPosition } from '@/models/trainPosition';
import { positionStatusToDisplay } from '@/models/trainPosition';
import { TIMELINE_ROW_HEIGHT, RAIL_ZONE_WIDTH, MARKER_ZONE_WIDTH } from '@/components/station/StationTimelineRow';
import { addAlpha } from '@/utils/colorUtils';

const MARKER_BORDER_WIDTH = 1.5;
const MARKER_PADDING_VERTICAL = 2;
/** Text scale ceiling: Text.maxFontSizeMultiplier and the card height share it so they never diverge. */
export const MARKER_MAX_TEXT_SCALE = 1.3;
/** Card-local tight line height: the card's Text styles and its height formula both use it. */
const MARKER_LINE_HEIGHT_RATIO = 1.2;
const markerLineHeight = (glyphSize: number): number => Math.round(glyphSize * MARKER_LINE_HEIGHT_RATIO);
const MARKER_TRAIN_NO_LINE_HEIGHT = markerLineHeight(WANTED_TOKENS.type.caption1.size);
const MARKER_DEST_LINE_HEIGHT = markerLineHeight(WANTED_TOKENS.type.caption2.size);
const MARKER_TEXT_LINE_HEIGHTS = MARKER_TRAIN_NO_LINE_HEIGHT + MARKER_DEST_LINE_HEIGHT;

/**
 * Card height for a device font scale: two text lines (lineHeight scales with
 * fontScale) + vertical padding + borders. Scale is clamped to
 * MARKER_MAX_TEXT_SCALE, the same cap applied to the Text nodes.
 */
export const getTrainMarkerHeight = (fontScale: number = 1): number => {
  const scale = Math.min(Math.max(fontScale, 1), MARKER_MAX_TEXT_SCALE);
  return Math.ceil(
    MARKER_TEXT_LINE_HEIGHTS * scale + 2 * MARKER_PADDING_VERTICAL + 2 * MARKER_BORDER_WIDTH
  );
};

/** Card height at fontScale 1.0. */
export const TRAIN_MARKER_HEIGHT = getTrainMarkerHeight(1);

const STACK_GAP = 2;
const SLIDE_DURATION_MS = 600;
const FADE_IN_DURATION_MS = 250;
const ARROW_SIZE = 14;
const ARROW_BADGE_SIZE = 22;
const ARROW_CARD_GAP = 3;
const ARROW_TINT_ALPHA = 0.48;
const ARROW_STROKE_WIDTH = 2.5;
const ARROW_TRAVEL = 4;
const ARROW_LOOP_MS = 900;
/** Burst length per refresh (~2.7s) — then the arrow rests static. */
const ARROW_BURST_ITERATIONS = 3;
const ARROW_STATIC_OPACITY = 0.72;
/** Settle tail after the pulses: eases the arrow into the static look. */
const ARROW_SETTLE_MS = 250;
/**
 * Phase unit = one pulse: pulse k plays over [k, k+1]; the settle tail runs
 * [ITERATIONS, REST]. The whole burst is ONE linear native timing 0→REST, so its
 * final value is the rest look and native end/stop callbacks always arrive
 * (a native Animated.loop never reports its end — RN 0.83 AnimatedImplementation.js:488).
 */
const ARROW_REST_PHASE = ARROW_BURST_ITERATIONS + ARROW_SETTLE_MS / ARROW_LOOP_MS;
const ARROW_BURST_MS = ARROW_LOOP_MS * ARROW_BURST_ITERATIONS + ARROW_SETTLE_MS;
/** Safety net: force REST if no end callback arrives within the burst length + slack. */
const ARROW_BURST_TIMEOUT_MS = ARROW_BURST_MS + 500;
/** Linear-time keyframes approximating the former Easing.out(quad) pulse (p=0.25 at t≈0.134, p=0.75 at t=0.5). */
const PULSE_FADE_IN_T = 0.134;
const PULSE_MID_T = 0.5;
/** Tiny step so a pulse's end (opacity 0) can jump back to its start position. */
const PULSE_WRAP_EPS = 0.001;

const pulseRange = (fn: (k: number) => readonly number[]): number[] =>
  Array.from({ length: ARROW_BURST_ITERATIONS }, (_, k) => [...fn(k)]).flat();

const ARROW_OPACITY_INPUT = [
  ...pulseRange((k) => [k, k + PULSE_FADE_IN_T, k + PULSE_MID_T, k + 1 - PULSE_WRAP_EPS]),
  ARROW_BURST_ITERATIONS,
  ARROW_REST_PHASE,
];
const ARROW_OPACITY_OUTPUT = [...pulseRange(() => [0, 1, 1, 0]), 0, ARROW_STATIC_OPACITY];
const ARROW_TRAVEL_INPUT = [
  ...pulseRange((k) => [k, k + PULSE_MID_T, k + 1 - PULSE_WRAP_EPS]),
  ARROW_BURST_ITERATIONS,
  ARROW_REST_PHASE,
];
/** Travel along the train direction: +1 = start offset, -1 = end offset. */
const ARROW_TRAVEL_SHAPE = [...pulseRange(() => [1, -0.5, -1]), -1, 0];

/** Screen travel direction: +1 = toward a higher row index (screen down), -1 = toward a lower one. */
export type TravelSign = 1 | -1;

/** A position row joined onto its timeline row index. */
export interface OverlayTrain {
  readonly train: TrainPosition;
  readonly stationIndex: number;
  readonly travelSign: TravelSign;
}

export interface TrainMarkerOverlayProps {
  trains: readonly OverlayTrain[];
  lineColor: string;
  /** False while the host screen is unfocused — stops the arrow burst. Default true. */
  active?: boolean;
  testID?: string;
}

/**
 * Content-coordinate top for a marker: between-station trains (진입/전역출발)
 * center on the boundary with the station they come from — the row above for
 * travelSign +1, the row below for -1 — at-station trains center on the dot;
 * same-slot trains stack so they never overlap — between cards grow along
 * travelSign (toward the list interior at both ends), at-station cards downward.
 */
export const computeMarkerTop = (
  stationIndex: number,
  isBetween: boolean,
  stackIndex: number,
  markerHeight: number = TRAIN_MARKER_HEIGHT,
  travelSign: TravelSign = 1
): number => {
  const boundaryIndex = travelSign === 1 ? stationIndex : stationIndex + 1;
  const base = isBetween
    ? boundaryIndex * TIMELINE_ROW_HEIGHT - markerHeight / 2
    : stationIndex * TIMELINE_ROW_HEIGHT + (TIMELINE_ROW_HEIGHT - markerHeight) / 2;
  const stackDirection = isBetween ? travelSign : 1;
  return base + stackDirection * stackIndex * (markerHeight + STACK_GAP);
};

const isBetweenStatus = (train: TrainPosition): boolean =>
  train.status === 'entering' || train.status === 'departed_prev';

/** Stopped only at 도착; 출발/진입/전역출발(and unknown=운행중) are in motion. */
const isMoving = (train: TrainPosition): boolean => train.status !== 'arrived';

/**
 * Chevron above/below the card — "이동 중" cue. All arrows of one overlay
 * share a single `phase` value that plays a short burst only when positions
 * refresh. The view is always bound to `phase` (no static-branch swap): at
 * rest the phase sits at ARROW_REST_PHASE (opacity 0.72, translate 0), so the
 * cue stays visible with zero frames. Swapping the animated style for a
 * constant one detached the native-driven props node and its default-value
 * restore could leave the chevron transparent on device (#492 regression).
 */
const MovingArrow: React.FC<{
  travelSign: TravelSign;
  lineColor: string;
  backgroundColor: string;
  cardWidth: number | null;
  phase: Animated.Value;
  testID?: string;
}> = ({ travelSign, lineColor, backgroundColor, cardWidth, phase, testID }) => {
  const Chevron = travelSign === -1 ? ChevronUp : ChevronDown;
  const arrowPlacementStyle = travelSign === -1 ? styles.movingArrowUp : styles.movingArrowDown;
  const arrowCenterStyle =
    cardWidth === null
      ? styles.movingArrowCenterFallback
      : { left: Math.max(0, (cardWidth - ARROW_BADGE_SIZE) / 2) };
  const arrowTintColor = addAlpha(lineColor, ARROW_TINT_ALPHA);
  const arrowBaseStyle = [
    styles.movingArrow,
    arrowPlacementStyle,
    arrowCenterStyle,
    { backgroundColor, borderColor: arrowTintColor },
  ];

  // The arrow drifts along the train's screen travel direction.
  // The settle tail ends at the rest look (translate 0, opacity 0.72); the hook
  // pins the phase to ARROW_REST_PHASE whenever no burst runs.
  const translateY = phase.interpolate({
    inputRange: ARROW_TRAVEL_INPUT,
    outputRange: ARROW_TRAVEL_SHAPE.map((shape) => -shape * travelSign * ARROW_TRAVEL),
  });
  const opacity = phase.interpolate({
    inputRange: ARROW_OPACITY_INPUT,
    outputRange: ARROW_OPACITY_OUTPUT,
  });

  return (
    <Animated.View
      style={[...arrowBaseStyle, { opacity, transform: [{ translateY }] }]}
      testID={testID}
    >
      <Chevron size={ARROW_SIZE} color={arrowTintColor} strokeWidth={ARROW_STROKE_WIDTH} />
    </Animated.View>
  );
};

const trainMarkerLabel = (train: TrainPosition): string => {
  const flags = [train.isExpress ? '급행' : null, train.isLastTrain ? '막차' : null]
    .filter(Boolean)
    .join('·');
  return flags ? `${train.trainNo} ${flags}` : train.trainNo;
};

interface TrainMarkerCardProps {
  train: TrainPosition;
  travelSign: TravelSign;
  targetTop: number;
  height: number;
  lineColor: string;
  arrowPhase: Animated.Value;
  testID?: string;
}

const TrainMarkerCard: React.FC<TrainMarkerCardProps> = ({
  train,
  travelSign,
  targetTop,
  height,
  lineColor,
  arrowPhase,
  testID,
}) => {
  const semantic = useSemanticTokens();
  const [cardWidth, setCardWidth] = useState<number | null>(null);

  // Start at the current target so the first render does not slide in from 0.
  const translateY = useRef(new Animated.Value(targetTop)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const fadeIn = Animated.timing(opacity, {
      toValue: 1,
      duration: FADE_IN_DURATION_MS,
      useNativeDriver: true,
    });
    fadeIn.start();
    return () => fadeIn.stop();
  }, [opacity]);

  useEffect(() => {
    const slide = Animated.timing(translateY, {
      toValue: targetTop,
      duration: SLIDE_DURATION_MS,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    });
    slide.start();
    return () => slide.stop();
  }, [targetTop, translateY]);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    setCardWidth((currentWidth) => (currentWidth === nextWidth ? currentWidth : nextWidth));
  }, []);

  return (
    <Animated.View
      style={[
        styles.marker,
        {
          backgroundColor: semantic.bgBase,
          borderColor: lineColor,
          height,
          opacity,
          transform: [{ translateY }],
        },
      ]}
      onLayout={handleLayout}
      testID={testID}
    >
      {isMoving(train) ? (
        <MovingArrow
          travelSign={travelSign}
          lineColor={lineColor}
          backgroundColor={semantic.bgBase}
          cardWidth={cardWidth}
          phase={arrowPhase}
          testID={testID ? `${testID}-moving` : undefined}
        />
      ) : null}
      <Text
        style={[styles.markerTrainNo, { color: semantic.labelStrong }]}
        numberOfLines={1}
        maxFontSizeMultiplier={MARKER_MAX_TEXT_SCALE}
      >
        {trainMarkerLabel(train)}
      </Text>
      <Text
        style={[styles.markerDest, { color: semantic.labelAlt }]}
        numberOfLines={1}
        maxFontSizeMultiplier={MARKER_MAX_TEXT_SCALE}
      >
        {train.terminalName}행 {positionStatusToDisplay(train.status)}
      </Text>
    </Animated.View>
  );
};

/** Content key of the moving trains — changes only when positions refresh. */
const movingSignature = (trains: readonly OverlayTrain[]): string =>
  trains
    .filter(({ train }) => isMoving(train))
    .map(({ train, stationIndex, travelSign }) => `${train.trainNo}:${stationIndex}:${train.status}:${travelSign}`)
    .sort() // API response order within a station is not a position change
    .join('|');

const useAppIsActive = (): boolean => {
  // Only an explicit background/inactive state pauses; 'unknown' (early iOS
  // launch) counts as foreground — the overlay mounts on a visible screen.
  const [isActive, setIsActive] = useState(
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive'
  );
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next: AppStateStatus) => {
      setIsActive(next === 'active');
    });
    return () => subscription.remove();
  }, []);
  return isActive;
};

/**
 * Stop any native/JS animation on the phase and pin it to the visible rest look.
 * RN (Animation.js) writes the native end value back into the JS node *after*
 * our end callback, so a stopped mid-burst value could overwrite the sync
 * setValue; the stopAnimation callback (native getValue, answered after the
 * stop) re-asserts REST.
 */
const restArrowPhase = (phase: Animated.Value, isCurrent: () => boolean): void => {
  // Only the effect generation that asked may re-assert: a late callback from a
  // previous effect must not cut the next burst, nor touch a detached node.
  phase.stopAnimation(() => {
    if (isCurrent()) phase.setValue(ARROW_REST_PHASE);
  });
  phase.setValue(ARROW_REST_PHASE);
};

/**
 * One shared arrow phase per overlay. Plays a short burst (ARROW_BURST_ITERATIONS)
 * on mount, on position refresh, and when focus / foreground returns; stops at
 * once when the screen blurs or the app leaves the foreground. Every exit path
 * (completion, stop, cleanup, timeout, blur, background, reduce-motion) rests
 * the phase at ARROW_REST_PHASE so the arrow stays visible.
 */
const useArrowBurst = (trains: readonly OverlayTrain[], active: boolean): Animated.Value => {
  const shouldReduceMotion = useShouldReduceMotion();
  const appIsActive = useAppIsActive();
  // Start at rest: never an initial transparent (phase 0) frame.
  const phase = useRef(new Animated.Value(ARROW_REST_PHASE)).current;
  const signature = useMemo(() => movingSignature(trains), [trains]);
  const canAnimate = active && appIsActive && !shouldReduceMotion && signature !== '';
  // Effect generation; bumped by every effect run and by unmount.
  const generation = useRef(0);

  useEffect(() => {
    const unmountGeneration = generation;
    return () => {
      unmountGeneration.current += 1;
    };
  }, []);

  useEffect(() => {
    const myGeneration = ++generation.current;
    const isCurrent = (): boolean => generation.current === myGeneration;
    if (!canAnimate) {
      restArrowPhase(phase, isCurrent);
      return undefined;
    }
    phase.setValue(0);
    const burst = Animated.timing(phase, {
      toValue: ARROW_REST_PHASE,
      duration: ARROW_BURST_MS,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    let settled = false;
    const settle = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(safety);
      restArrowPhase(phase, isCurrent);
    };
    // Native end callbacks can be dropped; never leave the phase mid-burst.
    const safety = setTimeout(() => {
      burst.stop();
      settle();
    }, ARROW_BURST_TIMEOUT_MS);
    burst.start(() => settle());
    return () => {
      burst.stop();
      settle();
    };
  }, [canAnimate, signature, phase]);

  return phase;
};

const TrainMarkerOverlayImpl: React.FC<TrainMarkerOverlayProps> = ({
  trains,
  lineColor,
  active = true,
  testID,
}) => {
  const arrowPhase = useArrowBurst(trains, active);
  const { fontScale } = useWindowDimensions();
  const markerHeight = getTrainMarkerHeight(fontScale);
  const placed = useMemo(() => {
    const stackCount = new Map<string, number>();
    return trains.map(({ train, stationIndex, travelSign }) => {
      const between = isBetweenStatus(train);
      // Between slots are keyed by boundary: index i (+1) and i-1 (-1) share one.
      const slotKey = between
        ? `b:${travelSign === 1 ? stationIndex : stationIndex + 1}`
        : `a:${stationIndex}`;
      const stackIndex = stackCount.get(slotKey) ?? 0;
      stackCount.set(slotKey, stackIndex + 1);
      return {
        train,
        travelSign,
        targetTop: computeMarkerTop(stationIndex, between, stackIndex, markerHeight, travelSign),
      };
    });
  }, [trains, markerHeight]);

  return (
    <View
      style={styles.overlay}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
    >
      {placed.map(({ train, travelSign, targetTop }) => (
        <TrainMarkerCard
          key={train.trainNo}
          train={train}
          travelSign={travelSign}
          targetTop={targetTop}
          height={markerHeight}
          lineColor={lineColor}
          arrowPhase={arrowPhase}
          testID={testID ? `${testID}-marker-${train.trainNo}` : undefined}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    height: 0,
    overflow: 'visible',
    zIndex: 10,
  },
  marker: {
    position: 'absolute',
    top: 0,
    left: RAIL_ZONE_WIDTH + WANTED_TOKENS.spacing.s1,
    maxWidth: MARKER_ZONE_WIDTH,
    justifyContent: 'center',
    borderWidth: MARKER_BORDER_WIDTH,
    borderRadius: WANTED_TOKENS.radius.r4,
    paddingHorizontal: WANTED_TOKENS.spacing.s2,
    paddingVertical: MARKER_PADDING_VERTICAL,
    overflow: 'visible',
  },
  movingArrow: {
    position: 'absolute',
    width: ARROW_BADGE_SIZE,
    height: ARROW_BADGE_SIZE,
    borderWidth: 1.5,
    borderRadius: ARROW_BADGE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.14,
    shadowRadius: 2,
    elevation: 2,
  },
  movingArrowUp: {
    top: -(ARROW_BADGE_SIZE + ARROW_CARD_GAP),
  },
  movingArrowDown: {
    bottom: -(ARROW_BADGE_SIZE + ARROW_CARD_GAP),
  },
  movingArrowCenterFallback: {
    left: '50%',
    marginLeft: -(ARROW_BADGE_SIZE / 2),
  },
  markerTrainNo: {
    ...typeStyle('caption1', '700'),
    lineHeight: MARKER_TRAIN_NO_LINE_HEIGHT,
  },
  markerDest: {
    ...typeStyle('caption2', '500'),
    lineHeight: MARKER_DEST_LINE_HEIGHT,
  },
});

export const TrainMarkerOverlay = memo(TrainMarkerOverlayImpl);
TrainMarkerOverlay.displayName = 'TrainMarkerOverlay';
