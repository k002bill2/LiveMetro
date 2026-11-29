/**
 * RouteDirect — home ML hero route area for 환승 0회 routes (디자인 01 노드형).
 *
 *   (집) 홍대입구 ┈┈ (2) 2호선 ━━━ (건물) 강남
 *        08:32          환승 없음  8개 역 ・ 18분   09:00
 *
 * Reuses RouteSummary's node language. Walk minutes are not in the route
 * model, so that connector label is omitted (no fake values). Presentational.
 */
import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Building2, Home as HomeIcon } from 'lucide-react-native';
import { useSemanticTokens } from '@/services/theme';
import { WANTED_TOKENS, weightToFontFamily } from '@/styles/modernTheme';
import { getSubwayLineColor } from '@/utils/colorUtils';
import { truncateMinutes } from '@/utils/dateUtils';
import { LineBadge } from './LineBadge';
import { routeLineLabel, type RouteDisplayLeg } from './RouteTimeline';

interface RouteDirectProps {
  origin: string;
  destination: string;
  departureTime?: string;
  arrivalTime?: string;
  leg: RouteDisplayLeg;
  testID?: string;
}

const NODE_SIZE = 44;

const RouteDirectImpl: React.FC<RouteDirectProps> = ({
  origin,
  destination,
  departureTime,
  arrivalTime,
  leg,
  testID,
}) => {
  const semantic = useSemanticTokens();
  const lineColor = getSubwayLineColor(leg.lineId);
  const lineLabel = routeLineLabel(leg.lineId);
  const segmentText = `${leg.stationCount}개 역 ・ ${truncateMinutes(leg.minutes)}분`;
  const a11y = [
    departureTime ? `${departureTime} ${origin} 출발` : `${origin} 출발`,
    `${lineLabel} ${segmentText} 환승 없음`,
    arrivalTime ? `${arrivalTime} ${destination} 도착` : `${destination} 도착`,
  ].join(', ');

  return (
    <View
      testID={testID ?? 'route-direct'}
      accessible
      accessibilityRole="text"
      accessibilityLabel={`경로: ${a11y}`}
      style={styles.row}
    >
      <View style={styles.endpoint}>
        <View
          importantForAccessibility="no-hide-descendants"
          style={[styles.node, styles.nodeOrigin, { backgroundColor: semantic.primaryBg, borderColor: semantic.primaryNormal }]}
        >
          <HomeIcon size={18} color={semantic.accentText} strokeWidth={2} />
        </View>
        <Text style={[styles.name, { color: semantic.labelStrong }]} numberOfLines={1}>{origin}</Text>
        {departureTime ? <Text style={[styles.time, { color: semantic.labelAlt }]}>{departureTime}</Text> : null}
      </View>

      <View style={[styles.connector, { borderTopColor: semantic.lineNormal }]} />

      <View style={styles.endpoint}>
        <LineBadge line={leg.lineId} size={NODE_SIZE} testID="route-direct-badge" />
        <Text style={[styles.name, { color: semantic.labelStrong }]} numberOfLines={1}>{lineLabel}</Text>
        <Text style={[styles.time, { color: semantic.labelAlt }]}>환승 없음</Text>
      </View>

      <View style={styles.segment}>
        <View style={[styles.rail, { backgroundColor: lineColor }]} />
        <Text style={[styles.time, styles.segmentText, { color: semantic.labelNeutral }]} numberOfLines={1}>
          {segmentText}
        </Text>
      </View>

      <View style={styles.endpoint}>
        <View
          importantForAccessibility="no-hide-descendants"
          style={[styles.node, { backgroundColor: semantic.primaryNormal }]}
        >
          <Building2 size={18} color={semantic.labelOnColor} strokeWidth={2} />
        </View>
        <Text style={[styles.name, { color: semantic.labelStrong }]} numberOfLines={1}>{destination}</Text>
        {arrivalTime ? (
          <Text style={[styles.time, styles.timeAccent, { color: semantic.accentText }]}>{arrivalTime}</Text>
        ) : null}
      </View>
    </View>
  );
};

export const RouteDirect = memo(RouteDirectImpl);
RouteDirect.displayName = 'RouteDirect';

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    columnGap: WANTED_TOKENS.spacing.s1,
  },
  endpoint: {
    alignItems: 'center',
    rowGap: 6,
    flexShrink: 0,
    maxWidth: 72,
  },
  node: {
    width: NODE_SIZE,
    height: NODE_SIZE,
    borderRadius: NODE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeOrigin: {
    borderWidth: 2,
  },
  // Dotted walk connector (no minutes label — data absent).
  connector: {
    flex: 1,
    minWidth: 12,
    height: NODE_SIZE / 2,
    borderTopWidth: 2,
    borderStyle: 'dotted',
  },
  segment: {
    flex: 1,
    minWidth: 52,
    alignItems: 'center',
    rowGap: 6,
  },
  rail: {
    alignSelf: 'stretch',
    height: 3,
    borderRadius: 2,
    marginTop: NODE_SIZE / 2 - 1,
  },
  segmentText: {
    fontFamily: weightToFontFamily('700'),
  },
  name: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: weightToFontFamily('700'),
  },
  time: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: weightToFontFamily('600'),
    fontVariant: ['tabular-nums'],
  },
  timeAccent: {
    fontFamily: weightToFontFamily('700'),
  },
});
