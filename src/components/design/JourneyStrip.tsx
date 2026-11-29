/**
 * JourneyStrip — compact horizontal visualisation of a multi-leg subway
 * journey, matching the design handoff's RoutesScreen visual journey strip
 * (main.jsx RoutesScreen lines 82–109).
 *
 * Composition (left → right):
 *   [train leg] → [transfer arrow] → [train leg] [walk pill] [train leg]
 *
 * - Train legs render as 28pt line-coloured pill bars with the line label
 *   and per-leg minutes centred inside ("2 ・ 18분", artboard 17). Width scales with the leg's relative weight so a
 *   user can read journey balance at a glance without inspecting numbers.
 * - Walk legs render as a bare footprints glyph + minutes (no background).
 * - Transfer markers render as a small chevron-style arrow between legs.
 *
 * Purely presentational. Caller maps domain Route data into the
 * `JourneyStripLeg[]` shape via a thin adapter — see
 * `AlternativeRouteCard` for the canonical mapping from `RouteSegment[]`.
 */
import React, { memo, useCallback, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { LayoutChangeEvent, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { ArrowRight, Footprints } from 'lucide-react-native';

import { WANTED_TOKENS, typeStyle } from '@/styles/modernTheme';
import { getContrastingColor, getSubwayLineColor } from '@/utils/colorUtils';
import { truncateMinutes } from '@/utils/dateUtils';
import { getLineShortLabel, type LineId } from './LineBadge';

/** Discriminated union for the strip's leg shapes. */
export type JourneyStripLeg =
  | {
      readonly type: 'train';
      readonly lineId: LineId | string;
      /** Minutes the train spends on this leg. Drives the visible label. */
      readonly minutes: number;
      /**
       * Optional weight that biases this leg's rendered width. Defaults to
       * `minutes`. Caller can pass station count for closer parity with
       * the design handoff's visual.
       */
      readonly weight?: number;
      /**
       * Optional short label shown inside the leg (e.g. "2", "신분당").
       * Falls back to `lineId` for digit lines, or first char otherwise.
       */
      readonly label?: string;
    }
  | { readonly type: 'walk'; readonly minutes: number }
  | { readonly type: 'transfer' };

interface JourneyStripProps {
  /** Ordered legs from origin to destination. */
  legs: readonly JourneyStripLeg[];
  style?: ViewStyle;
  testID?: string;
}

/**
 * Map a numeric weight to a flex factor that keeps very short legs
 * readable (min 36px) and lets longer legs grow proportionally.
 */
const weightToFlex = (weight: number): number => Math.max(1, weight);

const DOT_SIZE = 3;

const labelFor = (leg: Extract<JourneyStripLeg, { type: 'train' }>): string => {
  if (leg.label) return leg.label;
  // Prefer the registered short Korean label (LineBadge SoT) so graph slugs
  // like 'airport'/'gyeongui'/'bundang' render as '공항'/'경의'/'분당'
  // instead of the first ASCII character.
  const short = getLineShortLabel(leg.lineId);
  if (short) return short;
  return /^\d+$/.test(leg.lineId) ? leg.lineId : leg.lineId.charAt(0);
};

/** Rough caption2/700 glyph widths — Hangul ≈ 1em, Latin/digits ≈ 0.6em. */
const estimateTextWidth = (text: string): number => {
  // Read lazily (not at module load) so partial theme mocks in screen tests
  // that import the design barrel keep working.
  const size = WANTED_TOKENS.type.caption2.size;
  return [...text].reduce(
    (w, ch) => w + (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(ch) ? size : size * 0.6),
    0,
  );
};

/**
 * Width the full "label · N분" row needs: horizontal padding + label +
 * dot (with margins) + minutes + the two row gaps.
 */
const fullLabelWidth = (label: string, minutesText: string): number =>
  WANTED_TOKENS.spacing.s2 * 2 +
  estimateTextWidth(label) +
  WANTED_TOKENS.spacing.s1 * 2 +
  DOT_SIZE + 4 +
  estimateTextWidth(minutesText);

interface TrainLegPillProps {
  leg: Extract<JourneyStripLeg, { type: 'train' }>;
  testID: string;
}

/**
 * A single line-coloured leg. Measures its own laid-out width; when the
 * pill is too narrow for "label · N분" it falls back to the minutes only
 * (D2 — short legs used to clip to "• •").
 */
const TrainLegPill: React.FC<TrainLegPillProps> = ({ leg, testID }) => {
  const semantic = useSemanticTokens();
  const [width, setWidth] = useState<number | null>(null);
  const onLayout = useCallback((e: LayoutChangeEvent): void => {
    setWidth(e.nativeEvent.layout.width);
  }, []);

  const lineColor = getSubwayLineColor(leg.lineId);
  // White on bright line colours (경의·수인분당·3호선 …) falls under 3:1, so
  // switch to the theme-invariant dark label there. The pill background is a
  // fixed line colour in both themes, hence the light palette's labelStrong.
  const textColor =
    getContrastingColor(lineColor) === 'black'
      ? WANTED_TOKENS.light.labelStrong
      : semantic.labelOnColor;
  const flex = weightToFlex(leg.weight ?? leg.minutes);
  const label = labelFor(leg);
  const minutesText = `${truncateMinutes(leg.minutes)}분`;
  const compact = width !== null && width < fullLabelWidth(label, minutesText);

  return (
    <View
      testID={testID}
      onLayout={onLayout}
      style={[
        styles.trainLeg,
        { backgroundColor: lineColor, flex, minWidth: 36 },
      ]}
    >
      {!compact && (
        <>
          <Text numberOfLines={1} style={[styles.trainText, { color: textColor }]}>
            {label}
          </Text>
          <View style={[styles.trainDot, { backgroundColor: textColor }]} />
        </>
      )}
      <Text numberOfLines={1} style={[styles.trainText, { color: textColor }]}>
        {minutesText}
      </Text>
    </View>
  );
};

const JourneyStripImpl: React.FC<JourneyStripProps> = ({
  legs,
  style,
  testID,
}) => {
  const semantic = useSemanticTokens();

  return (
    <View
      testID={testID ?? 'journey-strip'}
      accessibilityRole="text"
      accessibilityLabel={`경로 strip — ${legs.length}구간`}
      style={[styles.row, style]}
    >
      {legs.map((leg, i) => {
        if (leg.type === 'transfer') {
          return (
            <ArrowRight
              key={`transfer-${i}`}
              size={14}
              color={semantic.labelAlt}
              strokeWidth={2}
            />
          );
        }
        if (leg.type === 'walk') {
          return (
            <View key={`walk-${i}`} style={styles.walk}>
              <Footprints size={14} color={semantic.labelAlt} />
              <Text style={[styles.walkText, { color: semantic.labelAlt }]}>
                {truncateMinutes(leg.minutes)}
              </Text>
            </View>
          );
        }
        return (
          <TrainLegPill
            key={`train-${i}-${leg.lineId}`}
            leg={leg}
            testID={`journey-strip-leg-${i}`}
          />
        );
      })}
    </View>
  );
};

export const JourneyStrip = memo(JourneyStripImpl);
JourneyStrip.displayName = 'JourneyStrip';

const BAR_HEIGHT = 28;

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s1,
    height: BAR_HEIGHT,
  },
  trainLeg: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: WANTED_TOKENS.spacing.s1,
    paddingHorizontal: WANTED_TOKENS.spacing.s2,
    height: BAR_HEIGHT,
    borderRadius: WANTED_TOKENS.radius.pill,
    overflow: 'hidden',
  },
  trainText: {
    ...typeStyle('caption2', '700'),
  },
  trainDot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: 1.5,
    marginHorizontal: 2,
  },
  walk: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  walkText: {
    ...typeStyle('caption2'),
  },
});
