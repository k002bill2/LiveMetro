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
import { LineBadge } from './LineBadge';
import { RouteTimeline, routeLineLabel, type RouteDisplayLeg } from './RouteTimeline';
import {
  BADGE_SIZE,
  CHAIN_GAP,
  chainMinWidth,
  chooseRouteLayout,
  COMPACT_OUTER_RAIL_MIN,
  NODE_SIZE,
  RAIL_MIN_WIDTH,
  ROW_GAP,
  routeEndpointMaxWidth,
  stackedChainWidth,
  TIME_MIN_FONT_SCALE,
} from '@/components/design/routeSummaryLayout';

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

/** Stacked rail row: the chain gets the width beside the two nodes, with the
 * full/compact rail rule re-applied to it; if even compact cannot fit, the badge
 * row wraps (no content minimum) instead of overlapping a node. */
const stackedChain = (
  rowWidth: number,
  legs: readonly RouteDisplayLeg[],
  fontScale: number,
): { compact: boolean; wrap: boolean } => {
  const available = stackedChainWidth(rowWidth);
  return {
    compact: available < chainMinWidth(legs, fontScale, false),
    wrap: available < chainMinWidth(legs, fontScale, true),
  };
};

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
  // Measured on summaryRow, whose width is set by the container (stretch), never
  // by the mode's content — stacking cannot change it, so the mode cannot oscillate.
  const [rowWidth, setRowWidth] = useState<number | undefined>(undefined);
  const toggle = useCallback((): void => setExpanded((v) => !v), []);
  const onRowLayout = useCallback((e: LayoutChangeEvent): void => setRowWidth(e.nativeEvent.layout.width), []);
  const mode = chooseRouteLayout(rowWidth, legs, fontScale, Boolean(departureTime || arrivalTime));
  const stacked = mode === 'stacked' && rowWidth !== undefined ? stackedChain(rowWidth, legs, fontScale) : null;
  const compact = stacked ? stacked.compact : mode === 'compact';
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

  const originNode = (
    <View testID="route-summary-origin-node" style={[styles.node, { backgroundColor: semantic.primaryBg }]}>
      <HomeIcon size={16} color={semantic.accentText} strokeWidth={2.2} />
    </View>
  );
  const destinationNode = (
    <View style={[styles.node, { backgroundColor: semantic.primaryNormal }]}>
      <Building2 size={16} color={semantic.labelOnColor} strokeWidth={2.2} />
    </View>
  );
  const originText = (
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
  );
  const destinationText = (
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
  );
  const badgeChain = (
    <View
      style={[styles.badgeChain, stacked?.wrap ? styles.badgeChainWrap : { minWidth: chainMin }]}
      testID="route-summary-badges"
    >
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
  );

  return (
    <View testID={testID ?? 'route-summary'} style={styles.container}>
      <View
        testID="route-summary-row"
        onLayout={onRowLayout}
        accessible accessibilityRole="text" accessibilityLabel={`경로: ${routeA11y}`}>
        {stacked ? (
          <View testID="route-summary-layout-stacked" style={styles.stack}>
            <View testID="route-summary-rail-row" style={styles.inlineRow}>
              {originNode}
              {badgeChain}
              {destinationNode}
            </View>
            <View testID="route-summary-text-row" style={styles.inlineRow}>
              <View testID="route-summary-origin-endpoint" style={styles.stackedEndpoint}>{originText}</View>
              <View testID="route-summary-destination-endpoint" style={[styles.stackedEndpoint, styles.endpointTextEnd]}>
                {destinationText}
              </View>
            </View>
          </View>
        ) : (
          <View testID={`route-summary-layout-${mode}`} style={styles.inlineRow}>
            <View testID="route-summary-origin-endpoint" style={endpointStyle}>
              {originNode}
              {originText}
            </View>
            {badgeChain}
            <View testID="route-summary-destination-endpoint" style={endpointStyle}>
              {destinationText}
              {destinationNode}
            </View>
          </View>
        )}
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
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: ROW_GAP,
  },
  // Stacked (route-rail-stack §2): rail row above text row.
  stack: {
    flexDirection: 'column',
    rowGap: 4,
  },
  stackedEndpoint: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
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
  badgeChainWrap: {
    flexWrap: 'wrap',
    rowGap: CHAIN_GAP,
    minWidth: 0,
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
