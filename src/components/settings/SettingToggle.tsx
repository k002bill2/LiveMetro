/**
 * Setting Toggle Component
 * Reusable toggle switch for settings screens.
 *
 * Phase 45 — Wanted Design System migration. Uses RN's <Switch> per
 * Settings audit SE3 ✅ closure (OS-standard toggle is intentional).
 */

import React, { useMemo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { View, Text, Switch, StyleSheet } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { WANTED_TOKENS, weightToFontFamily, type WantedSemanticTheme } from '@/styles/modernTheme';

interface SettingToggleProps {
  label: string;
  subtitle?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  icon?: LucideIcon;
  /** 아이콘 타일 틴트(배경·글리프 색). 생략 시 기존 중립(bgSubtle·labelStrong). */
  iconTint?: { bg: string; fg: string };
  testID?: string;
}

export const SettingToggle: React.FC<SettingToggleProps> = ({
  label,
  subtitle,
  value,
  onValueChange,
  disabled = false,
  icon: IconComponent,
  iconTint,
  testID,
}) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  return (
    <View style={[styles.container, disabled && styles.containerDisabled]}>
      <View style={styles.leftContent}>
        {IconComponent && (
          <View style={[styles.iconContainer, iconTint && { backgroundColor: iconTint.bg }]}>
            <IconComponent size={16} color={iconTint?.fg ?? semantic.labelStrong} strokeWidth={2} />
          </View>
        )}
        <View style={styles.textContainer}>
          <Text style={[styles.label, disabled && styles.labelDisabled]}>
            {label}
          </Text>
          {subtitle && (
            <Text
              style={[styles.subtitle, disabled && styles.subtitleDisabled]}
              // 29 N: iOS가 한글 부제를 음절 단위로 끊어 한 글자만 다음 줄로 넘기던 문제.
              lineBreakStrategyIOS="hangul-word"
            >
              {subtitle}
            </Text>
          )}
        </View>
      </View>
      <Switch
        testID={testID}
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{
          false: semantic.lineNormal,
          true: WANTED_TOKENS.blue[500],
        }}
        thumbColor="#FFFFFF"
        ios_backgroundColor={semantic.lineNormal}
        // Wanted handoff renders smaller toggles than RN's iOS default
        // (51×31). Scale 0.85 → ~43×26, matching the design's track width.
        style={{ transform: [{ scaleX: 0.85 }, { scaleY: 0.85 }] }}
      />
    </View>
  );
};

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: WANTED_TOKENS.spacing.s4,
      borderBottomWidth: 1,
      borderBottomColor: semantic.lineSubtle,
    },
    containerDisabled: {
      opacity: 0.5,
    },
    leftContent: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    iconContainer: {
      // Design refresh (dr-settings-a 26-30 Row.icon): 36×36, radius 10 →
      // nearest token r5. Cascades to every SettingToggle consumer.
      width: 36,
      height: 36,
      backgroundColor: semantic.bgSubtle,
      borderRadius: WANTED_TOKENS.radius.r5,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    textContainer: {
      flex: 1,
    },
    label: {
      // Design 15/700 → nearest label2 token size.
      fontSize: WANTED_TOKENS.type.label2.size,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    labelDisabled: {
      color: semantic.labelDisabled,
    },
    subtitle: {
      // Design refresh (dr-settings-a Row.sub): 13/500 → nearest caption1 token.
      fontSize: WANTED_TOKENS.type.caption1.size,
      fontFamily: weightToFontFamily('500'),
      lineHeight: WANTED_TOKENS.type.caption1.lh,
      color: semantic.labelAlt,
      marginTop: 2,
    },
    subtitleDisabled: {
      color: semantic.labelDisabled,
    },
  });

export default SettingToggle;
