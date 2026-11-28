/**
 * StationDetailHeader — top bar + station hero block (Wanted Design System).
 *
 * Mirrors the design handoff:
 *   ◁                          ⤴ ★
 *   [LineBadge] [LineBadge]
 *   강남                          ← title1, weight 800
 *   Gangnam · 222 · 신분당 D07     ← caption with `label-alt`
 */
import React, { memo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Text, TouchableOpacity, View, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { ChevronLeft, Share2, Star } from 'lucide-react-native';
import { WANTED_TOKENS, typeStyle } from '@/styles/modernTheme';

import { LineBadge, type LineId } from '@/components/design';

interface StationDetailHeaderProps {
  stationName: string;
  /** Sub-line such as "Gangnam · 222 · 신분당 D07" */
  subtitle?: string;
  /** One badge per line ID. Order is preserved. */
  lines: readonly LineId[];
  isFavorite: boolean;
  onBack: () => void;
  onShare: () => void;
  onToggleFavorite: () => void;
  testID?: string;
}

const StationDetailHeaderImpl: React.FC<StationDetailHeaderProps> = ({
  stationName,
  subtitle,
  lines,
  isFavorite,
  onBack,
  onShare,
  onToggleFavorite,
  testID,
}) => {
  const semantic = useSemanticTokens();

  const titleStyle: TextStyle = {
    marginTop: WANTED_TOKENS.spacing.s3,
    ...typeStyle('title1'),
    color: semantic.labelStrong,
  };

  const subtitleStyle: TextStyle = {
    marginTop: 2,
    ...typeStyle('caption1'),
    color: semantic.labelAlt,
  };

  const iconColor = semantic.labelNeutral;
  const favoriteColor = isFavorite ? semantic.primaryNormal : semantic.labelNeutral;

  const topBarStyle: ViewStyle = {
    padding: WANTED_TOKENS.spacing.s2,
    flexDirection: 'row',
    alignItems: 'center',
  };

  // Centered screen title that replaces the now-hidden native header. Lives in
  // the flex:1 middle zone so it sits at the true screen center regardless of
  // the back vs share+favorite side widths.
  const topBarTitleStyle: TextStyle = {
    flex: 1,
    textAlign: 'center',
    ...typeStyle('headline2', '700'),
    color: semantic.labelStrong,
  };

  const heroStyle: ViewStyle = {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingTop: WANTED_TOKENS.spacing.s2,
    paddingBottom: WANTED_TOKENS.spacing.s5,
  };

  return (
    <View testID={testID}>
      <View style={topBarStyle}>
        <View style={styles.side}>
          <TouchableOpacity
            testID={testID ? `${testID}-back` : undefined}
            onPress={onBack}
            accessible
            accessibilityRole="button"
            accessibilityLabel="뒤로 가기"
            style={styles.iconButton}
          >
            <ChevronLeft size={26} strokeWidth={2} color={iconColor} />
          </TouchableOpacity>
        </View>
        <Text style={topBarTitleStyle} numberOfLines={1}>
          역 상세정보
        </Text>
        <View style={[styles.actionGroup, styles.side]}>
          <TouchableOpacity
            testID={testID ? `${testID}-share` : undefined}
            onPress={onShare}
            accessible
            accessibilityRole="button"
            accessibilityLabel="공유하기"
            style={styles.iconButton}
          >
            <Share2 size={20} color={iconColor} />
          </TouchableOpacity>
          <TouchableOpacity
            testID={testID ? `${testID}-favorite` : undefined}
            onPress={onToggleFavorite}
            accessible
            accessibilityRole="button"
            accessibilityLabel={isFavorite ? '즐겨찾기 해제' : '즐겨찾기 추가'}
            accessibilityState={{ selected: isFavorite }}
            style={styles.iconButton}
          >
            <Star
              size={20}
              color={favoriteColor}
              fill={isFavorite ? favoriteColor : 'transparent'}
              strokeWidth={2.2}
            />
          </TouchableOpacity>
        </View>
      </View>
      <View style={heroStyle}>
        <View style={styles.lineRow}>
          {lines.map((line, idx) => (
            <LineBadge
              key={`${line}-${idx}`}
              line={line}
              size={28}
              testID={testID ? `${testID}-line-${idx}` : undefined}
            />
          ))}
        </View>
        <Text style={titleStyle} accessibilityRole="header">
          {stationName}
        </Text>
        {subtitle ? <Text style={subtitleStyle}>{subtitle}</Text> : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  // Left (back) and right (share+favorite) zones each take flex:1 so the
  // middle title zone is centered on the screen, not between the icons.
  side: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  // 디자인: 아이콘 버튼 44×44 고정 터치 영역.
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});

export const StationDetailHeader = memo(StationDetailHeaderImpl);
StationDetailHeader.displayName = 'StationDetailHeader';
