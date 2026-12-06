/**
 * HeaderSaveLabel — 설정 하위 화면 헤더 우측 「저장」 라벨 (27·29 기준).
 * 표시 전용: 핸들러는 호출부 TouchableOpacity가 그대로 가진다.
 * 자체적으로 테마를 구독해 focus effect 콜백 deps를 늘리지 않는다.
 */
import React from 'react';
import { Text, StyleSheet } from 'react-native';
import { useSemanticTokens } from '@/services/theme';
import { WANTED_TOKENS, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';

export const HeaderSaveLabel: React.FC = () => {
  const semantic = useSemanticTokens();
  return <Text style={[styles.label, { color: semantic.primaryNormal }]}>저장</Text>;
};

const styles = StyleSheet.create({
  label: {
    fontSize: MIN_FONT_SIZE,
    fontFamily: weightToFontFamily('700'),
    // iOS 네이티브 헤더가 우측 ≈16.7pt를 이미 준다(실측). 시안 화면 끝 여백 20pt →
    // 남은 ≈3.3pt의 최근접 토큰 s1(4). 터치 영역은 호출부 hitSlop 12로 44pt 유지.
    paddingRight: WANTED_TOKENS.spacing.s1,
  },
});

export default HeaderSaveLabel;
