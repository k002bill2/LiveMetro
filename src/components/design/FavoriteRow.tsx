/**
 * FavoriteRow — single favorite-station card matching the design handoff
 * (main.jsx FavoritesScreen list rows).
 *
 * Composition:
 *   [grip] [LineBadge stack] [Pill nickname + 역명] [방향 · 혼잡도]   N분
 *
 * Purely presentational. The screen wires presses + favorite data; this
 * component owns no state.
 *
 * Phase 3B groundwork: ready to drop into FavoritesScreen / HomeScreen /
 * StationDetailScreen lists once their owning components are migrated.
 */
import React, { memo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { GripVertical, Briefcase } from 'lucide-react-native';

import { weightToFontFamily } from '@/styles/modernTheme';
import { LineBadge, type LineId } from './LineBadge';
import { Pill } from './Pill';
import { CONG_TONE, type CongestionLevel } from './congestion';

interface FavoriteRowProps {
  /** Lines passing through this station (max 2 displayed in stack). */
  lines: LineId[];
  /** Station name (e.g. "강남"). */
  stationName: string;
  /** Optional user-defined alias ("회사", "집") shown as primary Pill. */
  nickname?: string | null;
  /**
   * When true and no `nickname` is set, render an in-card "출퇴근" Pill in
   * place of the nickname. The nickname takes precedence because a custom
   * alias ("회사"/"집") already conveys the commute meaning.
   */
  isCommute?: boolean;
  /** Direction summary ("잠실 방면"). */
  destinationLabel?: string;
  /** Congestion level shown next to direction with tone-colored dot. */
  congestion?: CongestionLevel;
  /**
   * Minutes until next train — the card's primary signal. `null` means no
   * train with a known ETA; renders "정보 없음" instead of a misleading "0분".
   */
  nextMinutes: number | null;
  /**
   * The realtime API is currently failing. Only affects the no-ETA state:
   * renders "연결 안 됨" instead of "정보 없음" so a network/quota failure is
   * not shown as "no train data" (seoul-api-limits: error ≠ empty). A
   * still-fresh cached ETA keeps rendering as minutes.
   */
  connectionLost?: boolean;
  /**
   * When true, append the green "곧 도착" badge under `nextMinutes`.
   * Caller decides the threshold — typical: remaining time ≤ 90s.
   *
   * Sub-minute countdowns (e.g. "44초") are intentionally NOT supported:
   * Seoul Open API polls at ≥30s intervals, so per-second labels are false
   * precision. If a future screen needs them, build a separate component
   * with its own data freshness policy rather than re-adding the prop here.
   */
  imminent?: boolean;
  /** When true, render the drag handle (grip icon). */
  showDragHandle?: boolean;
  /** Pressable affordance — typically navigates to StationDetail. */
  onPress?: () => void;
  /** Optional long-press for edit/reorder mode. */
  onLongPress?: () => void;
  style?: ViewStyle;
  testID?: string;
}

const FavoriteRowImpl: React.FC<FavoriteRowProps> = ({
  lines,
  stationName,
  nickname,
  isCommute = false,
  destinationLabel,
  congestion,
  nextMinutes,
  connectionLost = false,
  imminent = false,
  showDragHandle = false,
  onPress,
  onLongPress,
  style,
  testID,
}) => {
  const semantic = useSemanticTokens();
  const tone = congestion ? CONG_TONE[congestion] : null;

  return (
    <Pressable
      testID={testID ?? `favorite-row-${stationName}`}
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={
        nextMinutes !== null
          ? `${stationName}역 즐겨찾기, ${nextMinutes}분 후 도착`
          : connectionLost
            ? `${stationName}역 즐겨찾기, 실시간 연결 안 됨`
            : `${stationName}역 즐겨찾기, 도착 정보 없음`
      }
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: semantic.bgBase,
          borderColor: semantic.lineSubtle,
          opacity: pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {showDragHandle && (
        <GripVertical
          size={16}
          color={semantic.labelAlt}
          accessibilityLabel="드래그 핸들"
        />
      )}

      {/* Line badges — stack vertically when 2 lines, single inline when 1 */}
      <View style={styles.badgeStack}>
        {lines.slice(0, 2).map((l) => (
          <LineBadge key={String(l)} line={l} size={22} />
        ))}
      </View>

      {/* Center: name + direction/congestion line */}
      <View style={styles.center}>
        <View style={styles.nameRow}>
          {nickname ? (
            <Pill tone="primary" size="sm">
              {nickname}
            </Pill>
          ) : isCommute ? (
            <Pill tone="neutral" size="sm" testID="favorite-commute-pill">
              <View style={styles.commutePill}>
                <Briefcase size={11} color={semantic.labelNeutral} />
                <Text style={[styles.commutePillText, { color: semantic.labelNeutral }]}>
                  출퇴근
                </Text>
              </View>
            </Pill>
          ) : null}
          <Text style={[styles.stationName, { color: semantic.labelStrong }]} numberOfLines={1}>
            {stationName}
          </Text>
        </View>
        <View style={styles.subRow}>
          {destinationLabel && (
            <Text style={[styles.subText, { color: semantic.labelAlt }]} numberOfLines={1}>
              {destinationLabel}
            </Text>
          )}
          {tone && (
            <>
              <Text style={[styles.subText, { color: semantic.labelAlt }]}> · </Text>
              <View style={[styles.congDot, { backgroundColor: tone.color }]} />
              <Text style={[styles.subText, { color: tone.color, fontFamily: weightToFontFamily('700') }]}>
                {tone.label}
              </Text>
            </>
          )}
        </View>
      </View>

      {/* Right: minutes — primary signal */}
      <View style={styles.right}>
        {nextMinutes === null ? (
          <Text style={[styles.noArrival, { color: semantic.labelAlt }]}>
            {connectionLost ? '연결 안 됨' : '정보 없음'}
          </Text>
        ) : (
          <Text style={[styles.minutes, { color: semantic.primaryNormal }]}>
            {nextMinutes}
            <Text style={styles.minutesUnit}>분</Text>
          </Text>
        )}
        {imminent && nextMinutes !== null && (
          <View style={styles.imminentWrap}>
            <View style={[styles.imminentDot, { backgroundColor: '#00A84D' }]} />
            <Text style={[styles.imminentText, { color: '#008F30' }]}>
              곧 도착
            </Text>
          </View>
        )}
      </View>
    </Pressable>
  );
};

export const FavoriteRow = memo(FavoriteRowImpl);
FavoriteRow.displayName = 'FavoriteRow';

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingLeft: 16,
    paddingRight: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  badgeStack: {
    flexDirection: 'column',
    gap: 4,
    minWidth: 22,
  },
  center: {
    flex: 1,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  commutePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  commutePillText: {
    fontSize: 12,
    fontFamily: weightToFontFamily('700'),
  },
  stationName: {
    fontSize: 16,
    lineHeight: 24,
    fontFamily: weightToFontFamily('700'),
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  subText: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: weightToFontFamily('500'),
  },
  congDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    marginRight: 3,
  },
  right: {
    alignItems: 'flex-end',
  },
  minutes: {
    fontSize: 22,
    fontFamily: weightToFontFamily('800'),
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  minutesUnit: {
    fontSize: 13,
    fontFamily: weightToFontFamily('700'),
  },
  noArrival: {
    fontSize: 13,
    fontFamily: weightToFontFamily('600'),
  },
  imminentWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 3,
    marginTop: 2,
  },
  imminentDot: {
    width: 5,
    height: 5,
    borderRadius: 999,
  },
  imminentText: {
    fontSize: 12,
    fontFamily: weightToFontFamily('700'),
  },
});
