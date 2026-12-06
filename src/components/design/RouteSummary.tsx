/**
 * RouteSummary — home ML hero route area for routes with transfers (디자인
 * D안 「요약 + 펼치기」, `D.template.html`).
 *
 * Collapsed (default): one summary row — origin node + name/time, line-badge
 * chain, destination name/time + node — and a grey transfer bar
 * 「⇄ 환승 N회 ・ 교대, 양재 … 경로 보기 ⌄」. Pressing the bar toggles the
 * vertical {@link RouteTimeline}. The expanded flag is local UI state only:
 * no storage, navigation or data calls.
 */
import React, { memo, useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { ArrowLeftRight, Building2, ChevronDown, ChevronUp, Home as HomeIcon } from 'lucide-react-native';
import { useSemanticTokens } from '@/services/theme';
import { WANTED_TOKENS, weightToFontFamily } from '@/styles/modernTheme';
import { getSubwayLineColor } from '@/utils/colorUtils';
import { fontSizeFor, getLineShortLabel, LineBadge } from './LineBadge';
import { RouteTimeline, routeLineLabel, type RouteDisplayLeg } from './RouteTimeline';

interface RouteSummaryProps {
  origin: string;
  destination: string;
  departureTime?: string;
  arrivalTime?: string;
  /** Per-line legs, origin → destination (≥ 2 for a transfer route). */
  legs: readonly RouteDisplayLeg[];
  transferCount: number;
  testID?: string;
}

const NODE_SIZE = 36;
const BADGE_SIZE = 22;
const RAIL_MIN_WIDTH = 3;
/** Compact outer rails: long enough to read as a line, not a dot (route-rail-stack §1). */
const COMPACT_OUTER_RAIL_MIN = 6;
const CHAIN_GAP = 2;
/** summaryRow columnGap: one gap on each side of the badge chain. */
const ROW_GAP = 6;

/**
 * Approximate ExtraBold glyph width per character, as a fraction of the font size.
 * Hangul/CJK glyphs are near full-em (measured ≈11.3dp for 13px → 0.87, kept at
 * 0.9). Latin capitals, digits and hyphens are narrower (Pretendard ExtraBold
 * capitals ≈0.69em); 0.7 keeps the estimate on the wide side so a pill never
 * overflows, without the 0.9 over-estimate (GTX-A 73dp vs ≈55dp on device).
 */
const HANGUL_GLYPH_RATIO = 0.9;
const LATIN_GLYPH_RATIO = 0.7;
const CJK_GLYPH = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF\u4E00-\u9FFF]/;

/**
 * Floor for time-text auto-shrink (12px → 9px) before it would ellipsize.
 * iOS: honoured (RCTTextShadowView.mm:236, MAX(minimumFontScale·pointSize, 4)).
 * Android (Fabric, RN 0.83): NOT honoured — TextLayoutManager.kt:799-923 reads only
 * paragraphAttributes.minimumFontSize (default 4dp); the public Text prop and view
 * config expose only minimumFontScale (TextProps.js:121, TextNativeComponent.js:44),
 * so there is no public way to pass a floor. Android therefore has no 75% floor;
 * compact mode (below) widens the endpoints so the shrink stays small.
 */
const TIME_MIN_FONT_SCALE = 0.75;

/**
 * Natural width of a 「08:00」 time label in em: measured ≈33.5dp at 12px on device
 * (route-rail-a1 FIX1) → 2.8em, rounded up so the comfort width errs wide.
 */
const TIME_NATURAL_EM = 2.8;
const TIME_FONT_SIZE = 12;

/**
 * Estimated rendered width of a {@link LineBadge}. Single-character labels are a
 * `size` circle; longer labels (신분당, GTX-A) are pills: LineBadge's horizontal
 * padding (round(size·0.32) per side) plus the label text. The text part is an
 * approximation (per glyph: 0.9·fontSize for Hangul, 0.7·fontSize for Latin/digits/
 * hyphen), rounded up so the chain errs wide rather than letting a pill overflow. Only the
 * text part scales with the system font scale (LineBadge Text allows font scaling);
 * padding and the fixed-size single-character circle do not.
 */
const estimateBadgeWidth = (lineId: string, size: number, fontScale: number): number => {
  const label = getLineShortLabel(lineId);
  if (label === null || label.length <= 1) return size;
  const padding = 2 * Math.round(size * 0.32);
  const ems = Array.from(label).reduce(
    (sum, ch) => sum + (CJK_GLYPH.test(ch) ? HANGUL_GLYPH_RATIO : LATIN_GLYPH_RATIO),
    0,
  );
  return padding + Math.ceil(ems * fontSizeFor(size) * fontScale);
};

/**
 * Content minimum of the badge chain. Full: Σ badge widths, 2n rails at their
 * minimum and (3n−1) gaps → 34n−2 for single-character badges. Compact (inner
 * rails not rendered): Σ badges, the two 6dp outer rails and (n+1) gaps → 24n+14.
 * Pill badges count at their estimated width so they cannot overflow onto the
 * destination endpoint.
 */
const chainMinWidth = (legs: readonly RouteDisplayLeg[], fontScale: number, compact: boolean): number => {
  const badges = legs.reduce((sum, leg) => sum + estimateBadgeWidth(leg.lineId, BADGE_SIZE, fontScale), 0);
  return compact
    ? badges + 2 * COMPACT_OUTER_RAIL_MIN + (legs.length + 1) * CHAIN_GAP
    : badges + 2 * legs.length * RAIL_MIN_WIDTH + (3 * legs.length - 1) * CHAIN_GAP;
};

/**
 * Whether the summary row is too narrow for the full chain next to two endpoints
 * at their comfort width (node + gap + natural time width). Compact drops the
 * inner (transfer) rails from the tree — a 0-min rail still rendered as a 1px tick
 * and kept its two columnGaps on device. Unmeasured rows and single legs (no
 * inner rails) are never compact.
 */
export const routeChainCompact = (
  rowWidth: number | undefined,
  legs: readonly RouteDisplayLeg[],
  fontScale: number,
): boolean => {
  if (rowWidth === undefined || legs.length < 2) return false;
  const endpointComfort = NODE_SIZE + WANTED_TOKENS.spacing.s2 + Math.ceil(TIME_NATURAL_EM * TIME_FONT_SIZE * fontScale);
  return rowWidth - 2 * ROW_GAP - 2 * endpointComfort < chainMinWidth(legs, fontScale, false);
};

/**
 * Per-endpoint max width: half of the summary row left after the chain minimum and
 * the two row gaps, so a long origin name cannot take the destination's width
 * (flex shrink is proportional to the content basis). Unbounded until the row is
 * measured; never below the node so the cap cannot squeeze the node itself.
 */
export const routeEndpointMaxWidth = (rowWidth: number | undefined, chainMin: number): number | undefined =>
  rowWidth === undefined ? undefined : Math.max(NODE_SIZE, (rowWidth - chainMin - 2 * ROW_GAP) / 2);

const RouteSummaryImpl: React.FC<RouteSummaryProps> = ({
  origin,
  destination,
  departureTime,
  arrivalTime,
  legs,
  transferCount,
  testID,
}) => {
  const semantic = useSemanticTokens();
  const { fontScale } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  const [rowWidth, setRowWidth] = useState<number | undefined>(undefined);
  const toggle = useCallback((): void => setExpanded((v) => !v), []);
  const onRowLayout = useCallback((e: LayoutChangeEvent): void => setRowWidth(e.nativeEvent.layout.width), []);
  const compact = routeChainCompact(rowWidth, legs, fontScale);
  const chainMin = chainMinWidth(legs, fontScale, compact);
  const endpointStyle = [styles.endpoint, { maxWidth: routeEndpointMaxWidth(rowWidth, chainMin) }];
  const lastLeg = legs.length - 1;

  const transferStations = legs.slice(0, -1).map((l) => l.toStationName);
  const transferText = [`환승 ${transferCount}회`, transferStations.join(', ')]
    .filter((s) => s.length > 0)
    .join(' ・ ');
  const routeA11y = [
    departureTime ? `${departureTime} ${origin} 출발` : `${origin} 출발`,
    ...legs.map((l) => `${routeLineLabel(l.lineId)} ${l.stationCount}개 역`),
    arrivalTime ? `${arrivalTime} ${destination} 도착` : `${destination} 도착`,
  ].join(', ');
  const Chevron = expanded ? ChevronUp : ChevronDown;

  return (
    <View testID={testID ?? 'route-summary'} style={styles.container}>
      <View
        testID="route-summary-row"
        style={styles.summaryRow}
        onLayout={onRowLayout}
        accessible accessibilityRole="text" accessibilityLabel={`경로: ${routeA11y}`}>
        <View testID="route-summary-origin-endpoint" style={endpointStyle}>
          <View testID="route-summary-origin-node" style={[styles.node, { backgroundColor: semantic.primaryBg }]}>
            <HomeIcon size={16} color={semantic.accentText} strokeWidth={2.2} />
          </View>
          <View style={styles.endpointText}>
            <Text style={[styles.name, { color: semantic.labelStrong }]} numberOfLines={1}>{origin}</Text>
            {departureTime ? (
              <Text
                style={[styles.time, { color: semantic.labelAlt }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={TIME_MIN_FONT_SCALE}
              >
                {departureTime}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={[styles.badgeChain, { minWidth: chainMin }]} testID="route-summary-badges">
          {legs.map((leg, i) => {
            const railStyle = [
              styles.rail,
              { backgroundColor: getSubwayLineColor(leg.lineId) },
              compact ? { minWidth: COMPACT_OUTER_RAIL_MIN } : null,
            ];
            // Compact: only the outer rails (origin → first badge, last badge →
            // destination) are rendered; transfer rails are dropped, not squeezed.
            const showA = !compact || i === 0;
            const showB = !compact || i === lastLeg;
            return (
              <React.Fragment key={`${leg.lineId}-${i}`}>
                {showA ? <View testID={`route-summary-rail-${i}-a`} importantForAccessibility="no" style={railStyle} /> : null}
                <LineBadge line={leg.lineId} size={BADGE_SIZE} testID={`route-summary-badge-${i}`} />
                {showB ? <View testID={`route-summary-rail-${i}-b`} importantForAccessibility="no" style={railStyle} /> : null}
              </React.Fragment>
            );
          })}
        </View>

        <View testID="route-summary-destination-endpoint" style={endpointStyle}>
          <View style={[styles.endpointText, styles.endpointTextEnd]}>
            <Text style={[styles.name, { color: semantic.labelStrong }]} numberOfLines={1}>{destination}</Text>
            {arrivalTime ? (
              <Text
                style={[styles.time, styles.timeAccent, { color: semantic.accentText }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={TIME_MIN_FONT_SCALE}
              >
                {arrivalTime}
              </Text>
            ) : null}
          </View>
          <View style={[styles.node, { backgroundColor: semantic.primaryNormal }]}>
            <Building2 size={16} color={semantic.labelOnColor} strokeWidth={2.2} />
          </View>
        </View>
      </View>

      <Pressable
        testID="route-summary-toggle"
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={`경로 보기, 환승 ${transferCount}회`}
        accessibilityState={{ expanded }}
        style={({ pressed }) => [styles.toggle, { backgroundColor: semantic.bgSubtle, opacity: pressed ? 0.8 : 1 }]}
      >
        <ArrowLeftRight size={16} color={semantic.labelNeutral} strokeWidth={2.2} />
        <Text style={[styles.toggleText, { color: semantic.labelNeutral }]} numberOfLines={1}>
          {transferText}
        </Text>
        <Text style={[styles.time, { color: semantic.labelAlt }]}>{expanded ? '접기' : '경로 보기'}</Text>
        <Chevron size={16} color={semantic.labelAlt} strokeWidth={2.2} />
      </Pressable>

      {expanded && (
        <RouteTimeline
          origin={origin}
          destination={destination}
          departureTime={departureTime}
          arrivalTime={arrivalTime}
          legs={legs}
        />
      )}
    </View>
  );
};

export const RouteSummary = memo(RouteSummaryImpl);
RouteSummary.displayName = 'RouteSummary';

const styles = StyleSheet.create({
  // Design .col gap 12.
  container: {
    rowGap: WANTED_TOKENS.spacing.s3,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 6,
  },
  endpoint: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: WANTED_TOKENS.spacing.s2,
    flexShrink: 1,
    // Shrinks below its text width so name/time truncate, but never below the
    // node, so the node cannot spill onto the badge chain.
    minWidth: NODE_SIZE,
  },
  endpointText: {
    flexShrink: 1,
    minWidth: 0,
  },
  endpointTextEnd: {
    alignItems: 'flex-end',
  },
  node: {
    width: NODE_SIZE,
    height: NODE_SIZE,
    borderRadius: NODE_SIZE / 2,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Basis 0: takes only the width the endpoints leave (an auto basis let the
  // flex:1 rails claim the whole row on device). Content minimum is inline.
  badgeChain: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: CHAIN_GAP,
  },
  rail: {
    flex: 1,
    minWidth: RAIL_MIN_WIDTH,
    height: 4,
    borderRadius: 2,
  },
  // Design .nm 13/18 700.
  name: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: weightToFontFamily('700'),
  },
  // Design .tm 12/16 600, tabular.
  time: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: weightToFontFamily('600'),
    fontVariant: ['tabular-nums'],
  },
  timeAccent: {
    fontFamily: weightToFontFamily('700'),
  },
  // Design .tg: bg-subtle, radius 12, min-height 44, padding 0 12, gap 8.
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: WANTED_TOKENS.spacing.s2,
    minHeight: 44,
    paddingHorizontal: WANTED_TOKENS.spacing.s3,
    borderRadius: WANTED_TOKENS.radius.r6,
  },
  toggleText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: weightToFontFamily('600'),
  },
});
