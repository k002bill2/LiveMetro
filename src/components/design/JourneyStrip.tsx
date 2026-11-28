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
import React, { memo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { ArrowRight, Footprints } from 'lucide-react-native';

import { WANTED_TOKENS, typeStyle } from '@/styles/modernTheme';
import { getSubwayLineColor } from '@/utils/colorUtils';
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

const labelFor = (leg: Extract<JourneyStripLeg, { type: 'train' }>): string => {
  if (leg.label) return leg.label;
  // Prefer the registered short Korean label (LineBadge SoT) so graph slugs
  // like 'airport'/'gyeongui'/'bundang' render as '공항'/'경의'/'분당'
  // instead of the first ASCII character.
  const short = getLineShortLabel(leg.lineId);
  if (short) return short;
  return /^\d+$/.test(leg.lineId) ? leg.lineId : leg.lineId.charAt(0);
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
        const lineColor = getSubwayLineColor(leg.lineId);
        const flex = weightToFlex(leg.weight ?? leg.minutes);
        return (
          <View
            key={`train-${i}-${leg.lineId}`}
            style={[
              styles.trainLeg,
              { backgroundColor: lineColor, flex, minWidth: 36 },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[styles.trainText, { color: semantic.labelOnColor }]}
            >
              {labelFor(leg)}
            </Text>
            <View
              style={[styles.trainDot, { backgroundColor: semantic.labelOnColor }]}
            />
            <Text
              numberOfLines={1}
              style={[styles.trainText, { color: semantic.labelOnColor }]}
            >
              {truncateMinutes(leg.minutes)}분
            </Text>
          </View>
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
    width: 3,
    height: 3,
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
