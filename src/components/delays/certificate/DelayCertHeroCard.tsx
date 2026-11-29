/**
 * DelayCertHeroCard — 발급 가능한 최근 지연 히어로 카드.
 *
 * 디자인 리프레시(아트보드 32): 흰 카드(bgBase·lineSubtle·radius 20) + eyebrow +
 * 지연 분 44/800 + 날짜 + 호선 배지 + 역명 + 탑승 시각 + primary "증명서 발급" CTA.
 * 발급 가능한 지연이 없으면 빈 상태 카드(공간 확보, 빈 화면 금지).
 */

import React, { memo, useCallback, useMemo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Download, FileCheck2, FileText } from 'lucide-react-native';

import { DelayHistoryEntry } from '@/models/delayCertificate';
import { LineBadge } from '@/components/design/LineBadge';
import { truncateMinutes } from '@/utils/dateUtils';
import { CERT_VALID_DAYS, formatBoardTime, formatHeroDate, toDate } from '@/components/delays/certificate/delayCertFormat';
import { WANTED_TOKENS, typeStyle, weightToFontFamily, type WantedSemanticTheme } from '@/styles/modernTheme';

interface DelayCertHeroCardProps {
  /** 발급 가능한 가장 최근 지연 — 없으면 빈 상태 카드 */
  entry: DelayHistoryEntry | null;
  onIssue: (entry: DelayHistoryEntry) => void;
}

const DelayCertHeroCardImpl: React.FC<DelayCertHeroCardProps> = ({
  entry,
  onIssue,
}) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  const handleIssue = useCallback(() => {
    if (entry) onIssue(entry);
  }, [entry, onIssue]);

  if (!entry) {
    return (
      <View style={styles.heroWrap}>
        <View style={styles.heroEmpty} testID="hero-empty">
          <FileText size={36} color={semantic.labelAlt} />
          <Text style={styles.heroEmptyTitle}>
            최근 {CERT_VALID_DAYS}일 내 발급 가능한 지연이 없어요
          </Text>
          <Text style={styles.heroEmptySub}>
            지연이 감지되면 자동으로 기록돼요
          </Text>
        </View>
      </View>
    );
  }

  const timestamp = toDate(entry.timestamp);

  return (
    <View style={styles.heroWrap}>
      <View style={styles.heroCard} testID="hero-card">
        <View style={styles.heroEyebrowRow}>
          <FileCheck2 size={14} color={semantic.labelAlt} strokeWidth={2.2} />
          <Text style={styles.heroEyebrow}>발급 가능한 최근 지연</Text>
        </View>

        <View style={styles.heroDelayRow}>
          <Text style={styles.heroDelayValue} testID="hero-delay-minutes">
            {truncateMinutes(entry.delayMinutes)}
          </Text>
          <Text style={styles.heroDelayUnit}>분 지연</Text>
          <View style={styles.heroDatePill}>
            <Text style={styles.heroDatePillText}>{formatHeroDate(timestamp)}</Text>
          </View>
        </View>

        <View style={styles.heroStationRow}>
          <LineBadge line={entry.lineId} size={22} />
          <Text style={styles.heroStationName}>{entry.stationName}</Text>
          <Text style={styles.heroBoardTime}>
            {formatBoardTime(timestamp)} 탑승
          </Text>
        </View>

        <TouchableOpacity
          style={styles.heroCta}
          onPress={handleIssue}
          accessibilityRole="button"
          accessibilityLabel="지연증명서 발급"
          testID="hero-issue-cta"
        >
          <Download size={18} color={semantic.labelOnColor} strokeWidth={2.2} />
          <Text style={styles.heroCtaText}>증명서 발급</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    heroWrap: {
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingTop: WANTED_TOKENS.spacing.s1,
      paddingBottom: WANTED_TOKENS.spacing.s4,
    },
    heroCard: {
      borderRadius: WANTED_TOKENS.radius.r10,
      padding: WANTED_TOKENS.spacing.s5,
      backgroundColor: semantic.bgBase,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
    },
    heroEyebrowRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    heroEyebrow: {
      ...typeStyle('caption2', '700'),
      color: semantic.labelAlt,
    },
    heroDelayRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: WANTED_TOKENS.spacing.s1,
      marginTop: WANTED_TOKENS.spacing.s2,
    },
    heroDelayValue: {
      fontSize: 44,
      lineHeight: 48,
      fontFamily: weightToFontFamily('800'),
      color: semantic.labelStrong,
      letterSpacing: -1.3,
    },
    heroDelayUnit: {
      ...typeStyle('headline2', '700'),
      color: semantic.labelStrong,
    },
    heroDatePill: {
      marginLeft: 'auto',
    },
    heroDatePillText: {
      ...typeStyle('caption1', '500'),
      color: semantic.labelAlt,
    },
    heroStationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: WANTED_TOKENS.spacing.s2,
    },
    heroStationName: {
      ...typeStyle('label2', '700'),
      color: semantic.labelStrong,
      flexShrink: 1,
    },
    heroBoardTime: {
      marginLeft: 'auto',
      ...typeStyle('caption1', '500'),
      color: semantic.labelAlt,
    },
    heroCta: {
      marginTop: WANTED_TOKENS.spacing.s4,
      width: '100%',
      minHeight: 48,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      borderRadius: WANTED_TOKENS.radius.r6,
      backgroundColor: semantic.primaryNormal,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    heroCtaText: {
      ...typeStyle('label2', '700'),
      color: semantic.labelOnColor,
    },
    heroEmpty: {
      minHeight: 150,
      borderRadius: WANTED_TOKENS.radius.r10,
      backgroundColor: semantic.bgBase,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      gap: WANTED_TOKENS.spacing.s2,
    },
    heroEmptyTitle: {
      ...typeStyle('body2', '700'),
      color: semantic.labelStrong,
      textAlign: 'center',
    },
    heroEmptySub: {
      ...typeStyle('caption1', '500'),
      color: semantic.labelAlt,
      textAlign: 'center',
    },
  });

export const DelayCertHeroCard = memo(DelayCertHeroCardImpl);
DelayCertHeroCard.displayName = 'DelayCertHeroCard';
