/**
 * RouteTimeline — vertical journey timeline for the home ML hero (디자인 D안
 * 펼침, `D.template.html` `.vt`).
 *
 *   ○ 출발역                      출발 시각
 *   ┃ [배지] N호선 ・ k개 역            m분
 *   ◌ 환승역  환승
 *   ┃ [배지] …
 *   ● 도착역                      도착 시각(accent)
 *
 * Only data the route already has is shown: per-station times and walk
 * minutes are not in the route model, so those texts are omitted (no fake
 * values). Purely presentational.
 */
import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSemanticTokens } from '@/services/theme';
import { WANTED_TOKENS, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';
import { getSubwayLineColor } from '@/utils/colorUtils';
import { truncateMinutes } from '@/utils/dateUtils';
import { resolveCanonicalLineId } from '@/utils/canonicalLine';
import { LineBadge } from './LineBadge';

/** Display leg — structurally the same as the hook's CommuteRouteLeg. */
export interface RouteDisplayLeg {
  readonly lineId: string;
  readonly fromStationName: string;
  readonly toStationName: string;
  readonly stationCount: number;
  readonly minutes: number;
}

/** "2" → "2호선", 'bundang' → "수인분당선"; unknown ids fall back to raw. */
export const routeLineLabel = (lineId: string): string => {
  const canonical = resolveCanonicalLineId(lineId);
  if (canonical === null) return lineId;
  return /^\d+$/.test(canonical) ? `${canonical}호선` : canonical;
};

interface RouteTimelineProps {
  origin: string;
  destination: string;
  departureTime?: string;
  arrivalTime?: string;
  legs: readonly RouteDisplayLeg[];
  testID?: string;
}

const RouteTimelineImpl: React.FC<RouteTimelineProps> = ({
  origin,
  destination,
  departureTime,
  arrivalTime,
  legs,
  testID,
}) => {
  const semantic = useSemanticTokens();
  const nameStyle = [styles.name, { color: semantic.labelStrong }];
  const timeStyle = [styles.time, { color: semantic.labelAlt }];

  return (
    <View testID={testID ?? 'route-timeline'} style={styles.list}>
      <View style={[styles.row, styles.stationRow]}>
        <View style={styles.axis}>
          <View style={styles.stub} />
          <View style={[styles.dot, { borderColor: semantic.labelStrong, backgroundColor: semantic.bgBase }]} />
          {legs.length > 0 ? <View style={[styles.stub, { backgroundColor: getSubwayLineColor(legs[0]!.lineId) }]} /> : <View style={styles.stub} />}
        </View>
        <Text style={[nameStyle, styles.grow]} numberOfLines={1}>{origin}</Text>
        {departureTime ? <Text style={timeStyle}>{departureTime}</Text> : null}
      </View>

      {legs.map((leg, i) => {
        const isLast = i === legs.length - 1;
        return (
          <React.Fragment key={`${leg.lineId}-${i}`}>
            <View style={[styles.row, styles.legRow]} testID={`route-timeline-leg-${i}`}>
              <View style={styles.axis}>
                <View
                  testID={`route-timeline-rail-${i}`}
                  style={[styles.rail, { backgroundColor: getSubwayLineColor(leg.lineId) }]}
                />
              </View>
              <View style={[styles.legLabel, styles.grow]}>
                <LineBadge line={leg.lineId} size={22} />
                <Text style={[styles.legText, { color: semantic.labelNeutral }]} numberOfLines={1}>
                  {`${routeLineLabel(leg.lineId)} ・ ${leg.stationCount}개 역`}
                </Text>
              </View>
              <Text style={timeStyle}>{`${truncateMinutes(leg.minutes)}분`}</Text>
            </View>
            {!isLast && (
              <View style={[styles.row, styles.stationRow]} testID={`route-timeline-transfer-${i}`}>
                <View style={styles.axis}>
                  <View style={[styles.stub, { backgroundColor: getSubwayLineColor(leg.lineId) }]} />
                  <View style={[styles.dot, { borderColor: semantic.labelAlt, backgroundColor: semantic.bgBase }]} />
                  <View style={[styles.stub, { backgroundColor: getSubwayLineColor(legs[i + 1]!.lineId) }]} />
                </View>
                <Text style={[nameStyle, styles.grow]} numberOfLines={1}>
                  {leg.toStationName}
                  <Text style={timeStyle}>{' 환승'}</Text>
                </Text>
              </View>
            )}
          </React.Fragment>
        );
      })}

      <View style={[styles.row, styles.stationRow]}>
        <View style={styles.axis}>
          {legs.length > 0 ? <View style={[styles.stub, { backgroundColor: getSubwayLineColor(legs[legs.length - 1]!.lineId) }]} /> : <View style={styles.stub} />}
          <View style={[styles.dot, styles.dotEnd, { backgroundColor: semantic.primaryNormal }]} />
          <View style={styles.stub} />
        </View>
        <Text style={[nameStyle, styles.grow]} numberOfLines={1}>{destination}</Text>
        {arrivalTime ? (
          <Text style={[styles.time, styles.timeAccent, { color: semantic.accentText }]}>{arrivalTime}</Text>
        ) : null}
      </View>
    </View>
  );
};

export const RouteTimeline = memo(RouteTimelineImpl);
RouteTimeline.displayName = 'RouteTimeline';

const styles = StyleSheet.create({
  list: {
    flexDirection: 'column',
  },
  // Design .vt .r: grid 20px | 1fr | auto, column-gap 12.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: WANTED_TOKENS.spacing.s3,
  },
  stationRow: {
    minHeight: 28,
  },
  legRow: {
    minHeight: 40,
  },
  axis: {
    width: 20,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Rail segment above/below a station dot (design .vbar 4px, line colour).
  stub: {
    width: 4,
    flex: 1,
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 3,
  },
  dotEnd: {
    borderWidth: 0,
  },
  // Column axis: height is the main axis, so grow with flex (alignSelf
  // 'stretch' only affects width and left the rail 0pt tall).
  rail: {
    width: 4,
    flex: 1,
  },
  legLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 6,
  },
  // Design .lg 13/18 600 label-neutral (no 13pt step — local px).
  legText: {
    flexShrink: 1,
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontFamily: weightToFontFamily('600'),
  },
  // Design .nm 13/18 700 label-strong.
  name: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontFamily: weightToFontFamily('700'),
  },
  // Design .tm 12/16 600 label-alt, tabular.
  time: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontFamily: weightToFontFamily('600'),
    fontVariant: ['tabular-nums'],
  },
  timeAccent: {
    fontFamily: weightToFontFamily('700'),
  },
});
