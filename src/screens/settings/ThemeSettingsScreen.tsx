/**
 * Theme Settings Screen
 * Configure app theme (light/dark/system)
 *
 * Wanted handoff (settings-detail-2) — 모드 선택 미니 앱 미리보기 3장
 * 그리드 + 시간대별 자동 전환(서울 일출/일몰, sunSchedule) + 강조 색상
 * 8종(colors.primary 계열 오버라이드) + 접근성 빠른 토글
 * (AccessibilityContext). 강조 색상의 정적 WANTED_TOKENS 화면 전면
 * 적용은 후속 작업.
 */

import React, { useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Aperture, Contrast, MoonStar, Type } from 'lucide-react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { WANTED_TOKENS, weightToFontFamily, type WantedSemanticTheme } from '@/styles/modernTheme';
import { useTheme, ThemeMode, useSemanticTokens } from '@/services/theme';
import {
  getAccentColorOption,
  type AccentColorId,
} from '@/services/theme/accentColors';
import { useI18n } from '@/services/i18n';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { SettingsStackParamList } from '@/navigation/types';
import AccentColorSwatches from '@/components/settings/AccentColorSwatches';
import SettingToggle from '@/components/settings/SettingToggle';
import ThemeModePreviewCard from '@/components/settings/ThemeModePreviewCard';

type Props = NativeStackScreenProps<SettingsStackParamList, 'ThemeSettings'>;

interface ThemeModeOption {
  id: ThemeMode;
  titleKo: string;
  titleEn: string;
}

// 디자인 순서: 라이트 → 다크 → 시스템
const THEME_MODE_OPTIONS: readonly ThemeModeOption[] = [
  { id: 'light', titleKo: '라이트', titleEn: 'Light' },
  { id: 'dark', titleKo: '다크', titleEn: 'Dark' },
  { id: 'system', titleKo: '시스템', titleEn: 'System' },
];

export const ThemeSettingsScreen: React.FC<Props> = () => {
  const {
    themeMode,
    setThemeMode,
    isDark,
    accentColorId,
    setAccentColor,
    autoSwitchEnabled,
    setAutoSwitchEnabled,
  } = useTheme();
  const semantic = useSemanticTokens();
  const { language } = useI18n();
  const { settings, updateSettings } = useAccessibility();

  const styles = useMemo(() => createStyles(semantic), [semantic]);

  // 미리보기 카드 탭 — 화면 유지(즉시 미리보기 반영), goBack 없음 (핸드오프 동작)
  // 자동 전환 중이면 수동 선택이 우선하도록 자동 전환을 해제한다.
  const handleThemeChange = useCallback(
    (theme: ThemeMode): void => {
      if (autoSwitchEnabled) {
        void setAutoSwitchEnabled(false);
      }
      void setThemeMode(theme);
    },
    [autoSwitchEnabled, setAutoSwitchEnabled, setThemeMode],
  );

  const handleToggleAutoSwitch = useCallback(
    (value: boolean): void => {
      void setAutoSwitchEnabled(value);
    },
    [setAutoSwitchEnabled],
  );

  const handleSelectAccent = useCallback(
    (id: AccentColorId): void => {
      void setAccentColor(id);
    },
    [setAccentColor],
  );

  const handleToggleHighContrast = useCallback(
    (value: boolean): void => {
      void updateSettings({ highContrastEnabled: value });
    },
    [updateSettings],
  );

  const handleToggleBoldText = useCallback(
    (value: boolean): void => {
      void updateSettings({ boldTextEnabled: value });
    },
    [updateSettings],
  );

  const handleToggleReduceMotion = useCallback(
    (value: boolean): void => {
      void updateSettings({ reduceMotionEnabled: value });
    },
    [updateSettings],
  );

  const ko = language === 'ko';
  const currentAccent = getAccentColorOption(accentColorId);

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.container}>
      <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer}>
        {/* 모드 — 미니 앱 미리보기 3장 그리드 (카드 밖, 페이지 배경 위) */}
        <View style={[styles.groupLabel, styles.groupLabelFirst]}>
          <Text style={styles.groupLabelText}>{ko ? '모드' : 'Mode'}</Text>
        </View>
        <View
          style={[styles.modeGrid, autoSwitchEnabled && styles.modeGridDimmed]}
        >
          {THEME_MODE_OPTIONS.map((option) => (
            <ThemeModePreviewCard
              key={option.id}
              mode={option.id}
              title={ko ? option.titleKo : option.titleEn}
              selected={!autoSwitchEnabled && themeMode === option.id}
              onPress={() => handleThemeChange(option.id)}
            />
          ))}
        </View>
        <Text style={styles.modeCaption}>
          {ko
            ? `현재 적용된 테마: ${isDark ? '다크 모드' : '라이트 모드'}`
            : `Currently applied: ${isDark ? 'Dark Mode' : 'Light Mode'}`}
        </Text>

        {/* 다크 모드 자동 전환 — 서울 일출/일몰 기준 (themeContext 실연동) */}
        <View style={styles.groupLabel}>
          <Text style={styles.groupLabelText}>
            {ko ? '다크 모드 자동 전환' : 'Auto Dark Mode'}
          </Text>
        </View>
        <View style={styles.card}>
          <SettingToggle
            icon={MoonStar}
            label={ko ? '시간대별 자동 전환' : 'Switch by Time of Day'}
            subtitle={
              ko
                ? '해 진 후 다크 · 해 뜬 후 라이트'
                : 'Dark after sunset · light after sunrise'
            }
            value={autoSwitchEnabled}
            onValueChange={handleToggleAutoSwitch}
          />
          <Text style={[styles.cardFooter, styles.cardFooterAfterToggle]}>
            {autoSwitchEnabled
              ? ko
                ? '서울 일출 · 일몰 기준으로 자동 전환돼요.'
                : 'Switches automatically at Seoul sunrise and sunset.'
              : ko
                ? '직접 모드를 선택해 사용해요.'
                : 'Pick a mode above to use it manually.'}
          </Text>
        </View>

        {/* 강조 색상 — colors.primary 계열 오버라이드 */}
        <View style={styles.groupLabel}>
          <Text style={styles.groupLabelText}>
            {ko ? '강조 색상' : 'Accent Color'}
          </Text>
          <Text style={styles.groupLabelHint} testID="accent-current-label">
            {ko ? currentAccent.labelKo : currentAccent.labelEn}
          </Text>
        </View>
        {/* AccentColorSwatches(설정 A 레인)가 자체 카드를 그리므로 외곽 카드 없이 배치 */}
        <View style={styles.swatchWrap}>
          <AccentColorSwatches
            selectedId={accentColorId}
            onSelect={handleSelectAccent}
          />
        </View>
        <Text style={styles.sectionCaption}>
          {ko
            ? '버튼, 링크, 활성 탭 등 주요 액션에 사용되는 색상이에요.'
            : 'Used for buttons, links, active tabs, and other key actions.'}
        </Text>

        {/* 접근성 빠른 설정 — AccessibilityContext 실연동 */}
        <View style={styles.groupLabel}>
          <Text style={styles.groupLabelText}>{ko ? '접근성' : 'Accessibility'}</Text>
        </View>
        <View style={styles.card}>
          <View style={styles.clipLastDivider}>
            <SettingToggle
              icon={Contrast}
              label={ko ? '고대비 모드' : 'High Contrast'}
              subtitle={ko ? '텍스트와 배경 대비 강화' : 'Stronger text/background contrast'}
              value={settings.highContrastEnabled}
              onValueChange={handleToggleHighContrast}
            />
            <SettingToggle
              icon={Type}
              label={ko ? '굵은 글씨' : 'Bold Text'}
              subtitle={ko ? '모든 텍스트를 굵게' : 'Bolder text everywhere'}
              value={settings.boldTextEnabled}
              onValueChange={handleToggleBoldText}
            />
            <SettingToggle
              icon={Aperture}
              label={ko ? '모션 줄이기' : 'Reduce Motion'}
              subtitle={ko ? '화면 전환 애니메이션 비활성화' : 'Disable transition animations'}
              value={settings.reduceMotionEnabled}
              onValueChange={handleToggleReduceMotion}
            />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

/* Design artboard 34 (테마): .gl group label(13/700, 24·20·8 padding) →
 * .card(radius 16, margin 20) with the caption as an in-card .ft strip. */
const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: semantic.bgSubtlePage,
    },
    content: {
      flex: 1,
    },
    contentContainer: {
      paddingBottom: WANTED_TOKENS.spacing.s8,
    },
    groupLabel: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: WANTED_TOKENS.spacing.s2,
      paddingTop: WANTED_TOKENS.spacing.s6,
      paddingBottom: WANTED_TOKENS.spacing.s2,
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
    },
    groupLabelFirst: {
      paddingTop: WANTED_TOKENS.spacing.s2,
    },
    groupLabelText: {
      fontSize: 13,
      lineHeight: 18,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelAlt,
    },
    groupLabelHint: {
      fontSize: 13,
      lineHeight: 18,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
    },
    modeGrid: {
      flexDirection: 'row',
      gap: WANTED_TOKENS.spacing.s2,
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
    },
    modeGridDimmed: {
      opacity: 0.5,
    },
    modeCaption: {
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingTop: WANTED_TOKENS.spacing.s2,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
    },
    card: {
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      overflow: 'hidden',
    },
    swatchWrap: {
      marginHorizontal: WANTED_TOKENS.spacing.s5,
    },
    sectionCaption: {
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingTop: WANTED_TOKENS.spacing.s2,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
    },
    // SettingToggle draws a bottom divider on every row; pull the last one
    // under the card's clipped edge so it doesn't double the card border.
    clipLastDivider: {
      marginBottom: -1,
    },
    cardFooterAfterToggle: {
      borderTopWidth: 0,
    },
    cardFooter: {
      paddingVertical: WANTED_TOKENS.spacing.s3,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      backgroundColor: semantic.bgSubtle,
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
  });

export default ThemeSettingsScreen;
