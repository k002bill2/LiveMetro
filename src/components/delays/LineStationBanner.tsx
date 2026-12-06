/**
 * Line + Station Banner
 *
 * 제보 작성폼 상단의 큰 컨텍스트 배너. 노선과 역이 선택되었을 때
 * 시안 #2의 초록색 박스로 표시 — 사용자가 작성 중에 컨텍스트를 잃지 않도록.
 *
 * 노선/역 미선택 시 hidden.
 */

import React, { useMemo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { View, Text, StyleSheet } from 'react-native';
import { MapPin } from 'lucide-react-native';

import { LineBadge, type LineId } from '@/components/design';
import { WANTED_TOKENS, weightToFontFamily, type WantedSemanticTheme, MIN_FONT_SIZE } from '@/styles/modernTheme';

interface LineStationBannerProps {
  lineId?: string;
  stationName?: string;
}

export const LineStationBanner: React.FC<LineStationBannerProps> = ({ lineId, stationName }) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  if (!lineId || !stationName) {
    return null;
  }

  return (
    <View
      testID="line-station-banner"
      style={styles.banner}
      accessibilityRole="summary"
      accessibilityLabel={`제보 대상 ${lineId}호선 ${stationName}역`}
    >
      <LineBadge line={lineId as LineId} size={28} />

      <View style={styles.textColumn}>
        <Text style={styles.eyebrow}>제보 대상</Text>
        <Text style={styles.title}>
          {lineId}호선 · {stationName}역
        </Text>
      </View>

      <View style={styles.pinWrap}>
        <MapPin size={18} color={semantic.labelAlt} strokeWidth={2} />
      </View>
    </View>
  );
};

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s3,
      minHeight: 56,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: WANTED_TOKENS.spacing.s3,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      backgroundColor: semantic.bgBase,
    },
    textColumn: {
      flex: 1,
      gap: 2,
    },
    eyebrow: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontWeight: '600',
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelAlt,
    },
    title: {
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '700',
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    pinWrap: {
      width: 24,
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });

export default LineStationBanner;
