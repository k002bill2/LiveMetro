/**
 * Language Settings Screen
 * Configure app language (Korean / English)
 *
 * Wanted handoff (settings-detail-2) — 언어 코드 칩(KO/EN) + 이름/원어 2줄 + 우측
 * 라디오 서클 row 패턴. 디자인의 8개국어 목록 중 앱이 실제 지원하는 한국어/영어만
 * 노출 (시스템 언어 따르기 · 역명 병기 · 제보 자동 번역은 미지원으로 생략).
 */

import React, { useCallback, useMemo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { WANTED_TOKENS, weightToFontFamily, type WantedSemanticTheme, MIN_FONT_SIZE } from '@/styles/modernTheme';
import { useI18n, Language } from '@/services/i18n';

import { SettingsStackParamList } from '@/navigation/types';

type Props = NativeStackScreenProps<SettingsStackParamList, 'LanguageSettings'>;

interface LanguageOptionData {
  id: Language;
  /** 언어 코드 칩 표기 (디자인 33 .lc: 36×36 r10 12/800) */
  code: string;
  /** 해당 언어 표기 (디자인: name 15/700) */
  name: string;
  /** 현재 언어 기준 보조 표기 (디자인: native 11.5/600) */
  native: string;
}

const LANGUAGE_OPTIONS: readonly LanguageOptionData[] = [
  { id: 'ko', code: 'KO', name: '한국어', native: 'Korean' },
  { id: 'en', code: 'EN', name: 'English', native: '영어' },
];

export const LanguageSettingsScreen: React.FC<Props> = ({ navigation }) => {
  const { language, setLanguage, t } = useI18n();
  const semantic = useSemanticTokens();

  const styles = useMemo(() => createStyles(semantic), [semantic]);

  const handleLanguageChange = useCallback(
    async (lang: Language): Promise<void> => {
      if (lang !== language) {
        await setLanguage(lang);
      }
      navigation.goBack();
    },
    [language, setLanguage, navigation],
  );

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.container}>
      <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer}>
        <View style={styles.groupLabel}>
          <Text style={styles.groupLabelText}>{t.languageSettings.title}</Text>
          {/* 디자인 33 .gl .hint — 실제 노출 언어 수(LANGUAGE_OPTIONS) */}
          <Text style={styles.groupLabelHint} testID="language-count-hint">
            {language === 'ko'
              ? `${LANGUAGE_OPTIONS.length}개 언어`
              : `${LANGUAGE_OPTIONS.length} languages`}
          </Text>
        </View>
        <View style={styles.card}>
          {LANGUAGE_OPTIONS.map((option, index) => {
            const selected = language === option.id;
            return (
              <TouchableOpacity
                key={option.id}
                style={[styles.languageRow, index > 0 && styles.rowDivider]}
                onPress={() => handleLanguageChange(option.id)}
                accessibilityRole="button"
                accessibilityLabel={option.name}
                accessibilityState={{ selected }}
                testID={`language-${option.id}`}
              >
                <View
                  style={styles.codeChip}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  <Text style={styles.codeChipText}>{option.code}</Text>
                </View>
                <View style={styles.labelColumn}>
                  <Text style={styles.name}>{option.name}</Text>
                  <Text style={styles.native}>{option.native}</Text>
                </View>
                <View style={[styles.radio, selected && styles.radioSelected]} />
              </TouchableOpacity>
            );
          })}
          <Text style={styles.footerCaption}>
            {language === 'ko'
              ? '언어를 변경하면 앱 전체에 즉시 적용됩니다.'
              : 'Language changes will be applied immediately throughout the app.'}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

/* Design artboard 33 (언어): .gl group label → .card(radius 16, margin 20)
 * → .row(14/16, min 56) + .rd radio + .ft footer strip inside the card. */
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
      paddingTop: WANTED_TOKENS.spacing.s2,
      paddingBottom: WANTED_TOKENS.spacing.s2,
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
    },
    groupLabelText: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelAlt,
    },
    groupLabelHint: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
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
    languageRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s3,
      minHeight: 56,
      paddingVertical: 14,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
    },
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
    codeChip: {
      width: 36,
      height: 36,
      borderRadius: WANTED_TOKENS.radius.r5,
      backgroundColor: semantic.bgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    codeChipText: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('800'),
      color: semantic.labelNeutral,
    },
    labelColumn: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    name: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 22,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    native: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
    },
    radio: {
      width: 22,
      height: 22,
      borderRadius: WANTED_TOKENS.radius.pill,
      borderWidth: 2,
      borderColor: semantic.lineNormal,
      backgroundColor: semantic.bgBase,
    },
    radioSelected: {
      borderWidth: 6,
      borderColor: semantic.primaryNormal,
    },
    footerCaption: {
      paddingVertical: WANTED_TOKENS.spacing.s3,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      backgroundColor: semantic.bgSubtle,
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
  });

export default LanguageSettingsScreen;
