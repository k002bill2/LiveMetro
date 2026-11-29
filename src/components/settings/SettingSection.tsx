/**
 * Setting Section Component
 * Reusable section wrapper for settings screens.
 *
 * Phase 45 — migrated from legacy COLORS/SPACING/RADIUS/TYPOGRAPHY API
 * to Wanted Design System tokens (WANTED_TOKENS + weightToFontFamily +
 * isDark-driven semantic theme). Visual rules match the bundle's
 * uppercase caption header + rounded card pattern (audit SE2 ✅ Phase 40).
 */

import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import {
  WANTED_TOKENS,
  weightToFontFamily,
  type WantedSemanticTheme,
} from '@/styles/modernTheme';
import { useSemanticTokens } from '@/services/theme';

interface SettingSectionProps {
  title?: string;
  children: React.ReactNode;
  style?: ViewStyle;
  /** Optional node rendered on the right of the title, on the same baseline. */
  trailing?: React.ReactNode;
  /**
   * true면 바깥 카드(배경·테두리·radius) 없이 자식을 페이지 위에 바로 놓는다
   * (30 알림 방식 그리드처럼 자식이 이미 카드인 경우). 기본 false = 기존 카드.
   */
  bare?: boolean;
}

export const SettingSection: React.FC<SettingSectionProps> = ({
  title,
  children,
  style,
  trailing,
  bare = false,
}) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  return (
    <View style={[styles.section, style]}>
      {title && (
        <View style={styles.titleRow}>
          <Text style={styles.sectionTitle}>{title}</Text>
          {trailing}
        </View>
      )}
      <View style={bare ? styles.sectionContentBare : styles.sectionContent}>{children}</View>
    </View>
  );
};

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    section: {
      marginBottom: WANTED_TOKENS.spacing.s5,
    },
    titleRow: {
      // Row wrapper so an optional `trailing` node sits on the title's right,
      // sharing the same baseline. Carries the spacing the title used to own
      // (s4 horizontal inset + s2 bottom gap) so the title-only case is
      // visually unchanged.
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      marginBottom: WANTED_TOKENS.spacing.s2,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
    },
    sectionTitle: {
      // Design refresh (dr-settings-a, artboards 26-30 `.gl` group label):
      // 13/700 labelAlt, no uppercase/tracking. 13px → nearest caption1 token.
      fontSize: WANTED_TOKENS.type.caption1.size,
      fontWeight: '700',
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelAlt,
    },
    sectionContent: {
      backgroundColor: semantic.bgBase,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      overflow: 'hidden',
    },
    sectionContentBare: {
      marginHorizontal: WANTED_TOKENS.spacing.s5,
    },
  });

export default SettingSection;
