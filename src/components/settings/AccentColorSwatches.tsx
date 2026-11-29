/**
 * AccentColorSwatches — 강조 색상 8종 스와치 그리드 (테마 설정 화면).
 *
 * Wanted handoff: 흰 카드 안에 원형 스와치, 선택된 색은
 * bgBase 2px 간격 + labelStrong 링(바깥 4px까지, 디자인 34 .sw8) + 흰색 체크로 표시. 4열(4×2) 그리드(34 기준).
 * footer가 있으면 카드 안 하단 회색 푸터로 붙인다(생략 시 그리드만).
 */

import React, { memo, useCallback, useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Check } from 'lucide-react-native';

import { useTheme, useSemanticTokens } from '@/services/theme';
import {
  ACCENT_COLORS,
  type AccentColorId,
  type AccentColorOption,
} from '@/services/theme/accentColors';
import { WANTED_TOKENS, type WantedSemanticTheme } from '@/styles/modernTheme';

interface AccentColorSwatchesProps {
  selectedId: AccentColorId;
  onSelect: (id: AccentColorId) => void;
  /** 카드 안 하단 푸터(안내 문구 등). 생략 시 렌더하지 않음. */
  footer?: React.ReactNode;
}

interface SwatchProps {
  option: AccentColorOption;
  selected: boolean;
  isDark: boolean;
  onSelect: (id: AccentColorId) => void;
}

const Swatch: React.FC<SwatchProps> = memo(
  ({ option, selected, isDark, onSelect }) => {
    const handlePress = useCallback(() => {
      onSelect(option.id);
    }, [onSelect, option.id]);

    const semantic = useSemanticTokens();
    const hex = isDark ? option.dark : option.light;

    return (
      <View style={swatchStyles.cell}>
      <TouchableOpacity
        style={[
          swatchStyles.ring,
          selected && { borderColor: semantic.labelStrong, backgroundColor: semantic.bgBase },
        ]}
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={`강조 색상 ${option.labelKo}`}
        accessibilityState={{ selected }}
        testID={`accent-${option.id}`}
      >
        <View style={[swatchStyles.circle, { backgroundColor: hex }]}>
          {selected && <Check size={20} color="#FFFFFF" strokeWidth={3} />}
        </View>
      </TouchableOpacity>
      </View>
    );
  }
);
Swatch.displayName = 'AccentColorSwatch';

const AccentColorSwatchesImpl: React.FC<AccentColorSwatchesProps> = ({
  selectedId,
  onSelect,
  footer,
}) => {
  const { isDark } = useTheme();
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  return (
    <View style={styles.card} testID="accent-color-swatches">
      <View style={styles.grid}>
        {ACCENT_COLORS.map((option) => (
          <Swatch
            key={option.id}
            option={option}
            selected={option.id === selectedId}
            isDark={isDark}
            onSelect={onSelect}
          />
        ))}
      </View>
      {footer}
    </View>
  );
};

const swatchStyles = StyleSheet.create({
  cell: {
    // 4열: 셀 폭 25% 안에서 가운데 정렬.
    width: '25%',
    alignItems: 'center',
  },
  ring: {
    width: 52,
    height: 52,
    borderRadius: WANTED_TOKENS.radius.pill,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    width: 44,
    height: 44,
    borderRadius: WANTED_TOKENS.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    card: {
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      overflow: 'hidden',
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      rowGap: WANTED_TOKENS.spacing.s3,
      paddingHorizontal: WANTED_TOKENS.spacing.s2,
      paddingVertical: WANTED_TOKENS.spacing.s4,
    },
  });

export const AccentColorSwatches = memo(AccentColorSwatchesImpl);
AccentColorSwatches.displayName = 'AccentColorSwatches';

export default AccentColorSwatches;
