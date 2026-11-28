/**
 * DelayCertEligibleRow — 발급 가능 탭 이력 row.
 *
 * 디자인 리프레시(아트보드 32): 날짜 컬럼(MM.DD 강조 + 요일 캡션) +
 * LineBadge + 역명 + "HH:MM 탑승 · 사유" + 우측 지연 분.
 * 만료=회색 + opacity 0.55 + "발급 기한 만료", 발급됨 배지, "발급" outline 버튼.
 */

import React, { memo, useCallback, useMemo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { DelayHistoryEntry } from '@/models/delayCertificate';
import { LineBadge } from '@/components/design/LineBadge';
import { truncateMinutes } from '@/utils/dateUtils';
import { WEEKDAY_SHORT, formatEntrySub, formatMonthDay, isEntryExpired, toDate } from '@/components/delays/certificate/delayCertFormat';
import { WANTED_TOKENS, typeStyle, type WantedSemanticTheme } from '@/styles/modernTheme';

interface DelayCertEligibleRowProps {
  entry: DelayHistoryEntry;
  isFirst: boolean;
  isLast: boolean;
  onGenerate: (entry: DelayHistoryEntry) => void;
}

const DelayCertEligibleRowImpl: React.FC<DelayCertEligibleRowProps> = ({
  entry,
  isFirst,
  isLast,
  onGenerate,
}) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  const handleGenerate = useCallback(() => {
    onGenerate(entry);
  }, [entry, onGenerate]);

  const timestamp = toDate(entry.timestamp);
  const expired = isEntryExpired(entry.timestamp);
  const delayColor = expired ? semantic.labelAlt : semantic.statusNegative;

  return (
    <View
      style={[
        styles.row,
        isFirst && styles.rowFirst,
        isLast && styles.rowLastRadius,
        expired && styles.rowExpired,
      ]}
      testID={`history-row-${entry.id}`}
    >
      {/* 날짜 컬럼 */}
      <View style={styles.dateCol}>
        <Text style={styles.dateColMonthDay}>{formatMonthDay(timestamp)}</Text>
        <Text style={styles.dateColWeekday}>
          {WEEKDAY_SHORT[timestamp.getDay()]}
        </Text>
      </View>

      {/* 본문 */}
      <View style={styles.rowBody}>
        <View style={styles.rowTitleLine}>
          <LineBadge line={entry.lineId} size={18} />
          <Text style={styles.rowStation} numberOfLines={1}>
            {entry.stationName}
          </Text>
        </View>
        <Text style={styles.rowSub} numberOfLines={1}>
          {formatEntrySub(entry)}
        </Text>
      </View>

      {/* 우측 — 지연 분 + 액션 */}
      <View style={styles.rowRight}>
        <View style={styles.rowDelayLine}>
          <Text style={[styles.rowDelayValue, { color: delayColor }]}>
            {truncateMinutes(entry.delayMinutes)}
          </Text>
          <Text style={[styles.rowDelayUnit, { color: delayColor }]}>분</Text>
        </View>
        {expired ? (
          <Text style={styles.rowExpiredLabel}>발급 기한 만료</Text>
        ) : entry.certificateGenerated ? (
          <View style={styles.rowIssuedBadge}>
            <Text style={styles.rowIssuedBadgeText}>발급됨</Text>
          </View>
        ) : (
          <TouchableOpacity
            style={styles.rowIssuePill}
            onPress={handleGenerate}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={`${entry.stationName} 지연증명서 발급`}
            testID={`issue-pill-${entry.id}`}
          >
            <Text style={styles.rowIssuePillText}>발급</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s3,
      paddingVertical: WANTED_TOKENS.spacing.s4,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      backgroundColor: semantic.bgBase,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderLeftColor: semantic.lineSubtle,
      borderRightColor: semantic.lineSubtle,
      borderBottomWidth: 1,
      borderBottomColor: semantic.lineSubtle,
    },
    rowFirst: {
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
      borderTopLeftRadius: WANTED_TOKENS.radius.r8,
      borderTopRightRadius: WANTED_TOKENS.radius.r8,
    },
    rowLastRadius: {
      borderBottomLeftRadius: WANTED_TOKENS.radius.r8,
      borderBottomRightRadius: WANTED_TOKENS.radius.r8,
    },
    rowExpired: {
      opacity: 0.55,
    },
    dateCol: {
      width: 44,
      flexShrink: 0,
      alignItems: 'flex-start',
    },
    dateColMonthDay: {
      ...typeStyle('caption1', '700'),
      color: semantic.labelStrong,
    },
    dateColWeekday: {
      ...typeStyle('caption2', '500'),
      color: semantic.labelAlt,
      marginTop: 2,
    },
    rowBody: {
      flex: 1,
      minWidth: 0,
    },
    rowTitleLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    rowStation: {
      ...typeStyle('caption1', '700'),
      color: semantic.labelStrong,
      flexShrink: 1,
    },
    rowSub: {
      ...typeStyle('caption2', '500'),
      color: semantic.labelAlt,
      marginTop: 3,
    },
    rowRight: {
      flexShrink: 0,
      alignItems: 'flex-end',
      gap: WANTED_TOKENS.spacing.s1,
    },
    rowDelayLine: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 1,
    },
    rowDelayValue: {
      ...typeStyle('label2', '800'),
    },
    rowDelayUnit: {
      ...typeStyle('label2', '800'),
    },
    rowExpiredLabel: {
      ...typeStyle('caption2', '500'),
      color: semantic.labelAlt,
    },
    rowIssuedBadge: {
      minHeight: 32,
      justifyContent: 'center',
      paddingHorizontal: WANTED_TOKENS.spacing.s3,
      borderRadius: WANTED_TOKENS.radius.r4,
      backgroundColor: semantic.bgSubtle,
    },
    rowIssuedBadgeText: {
      ...typeStyle('caption2', '700'),
      color: semantic.labelAlt,
    },
    rowIssuePill: {
      minHeight: 32,
      justifyContent: 'center',
      paddingHorizontal: WANTED_TOKENS.spacing.s3,
      borderRadius: WANTED_TOKENS.radius.r4,
      borderWidth: 1,
      borderColor: semantic.primaryNormal,
      backgroundColor: semantic.bgBase,
    },
    rowIssuePillText: {
      ...typeStyle('caption1', '700'),
      color: semantic.primaryNormal,
    },
  });

export const DelayCertEligibleRow = memo(DelayCertEligibleRowImpl);
DelayCertEligibleRow.displayName = 'DelayCertEligibleRow';
