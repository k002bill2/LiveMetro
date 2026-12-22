/**
 * LegalDocumentScreen — shared long-form legal document layout.
 * Wanted handoff: settings-detail-2.jsx `LegalScreen` (lines 607-712).
 *
 * Layout: meta card (file-text tile + version title + last-updated +
 * intro) → table of contents (tap scrolls to the section) → numbered
 * sections ("제 N 조" eyebrow + title + bullet paragraphs) → contact
 * footer card highlighting SUPPORT_EMAIL.
 *
 * 37/38: the footer note leads with a decorative Mail icon and its
 * 「앱 내 도움말」 link opens the existing Settings-stack `Help` route. The
 * logged-out stack has no `Help`, so there the link opens a mailto instead.
 *
 * Deliberate delta vs handoff: the PDF download pill is omitted — the app
 * has no document-export capability yet, and a dead button would violate
 * the no-dead-control policy.
 */

import React, { useCallback, useMemo, useRef } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Alert, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View, type LayoutChangeEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, FileText, Mail } from 'lucide-react-native';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { WANTED_TOKENS, typeStyle, weightToFontFamily, type WantedSemanticTheme, MIN_FONT_SIZE } from '@/styles/modernTheme';
import { SettingsStackParamList } from '@/navigation/types';
import { SUPPORT_EMAIL } from '@/utils/helpContent';

const HELP_LINK_LABEL = '앱 내 도움말';

/** One numbered article ("제 N 조") of a legal document. */
export interface LegalSection {
  readonly num: string;
  readonly title: string;
  readonly body: readonly string[];
}

export interface LegalDocumentScreenProps {
  /** Lead paragraph shown inside the meta card. */
  readonly intro: string;
  readonly sections: readonly LegalSection[];
  /** e.g. '2025년 11월 1일' */
  readonly lastUpdated: string;
  /** e.g. '3.2' */
  readonly version: string;
}

export const LegalDocumentScreen: React.FC<LegalDocumentScreenProps> = ({
  intro,
  sections,
  lastUpdated,
  version,
}) => {
  const navigation = useNavigation<NavigationProp<SettingsStackParamList>>();
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  const hasHelpRoute = navigation.getState().routeNames.includes('Help');

  const handleHelpPress = useCallback((): void => {
    if (!hasHelpRoute) {
      Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {
        Alert.alert('이메일 앱을 열 수 없어요', `${SUPPORT_EMAIL}으로 문의해주세요.`);
      });
      return;
    }
    // pop:true — Help가 이미 스택에 있으면 그 화면으로 돌아가고(왕복 시 누적 방지), 없으면 새로 연다.
    navigation.navigate('Help', undefined, { pop: true });
  }, [hasHelpRoute, navigation]);

  const scrollRef = useRef<ScrollView>(null);
  // y-offsets of each section container relative to the scroll content.
  // Filled by onLayout; a TOC tap before layout settles is a no-op scroll
  // to 0 — harmless, so no guard state needed.
  const sectionYsRef = useRef<number[]>([]);

  const handleSectionLayout = useCallback(
    (index: number, event: LayoutChangeEvent): void => {
      sectionYsRef.current[index] = event.nativeEvent.layout.y;
    },
    [],
  );

  const handleTocPress = useCallback((index: number): void => {
    const y = sectionYsRef.current[index] ?? 0;
    scrollRef.current?.scrollTo({ y, animated: true });
  }, []);

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.container}>
      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={true}
      >
        {/* Meta card — version title + last updated + intro */}
        <View style={styles.metaCard} testID="legal-meta-card">
          <View style={styles.metaHeader}>
            <View style={styles.metaIconTile}>
              <FileText size={16} color={semantic.accentText} strokeWidth={2} />
            </View>
            <View style={styles.metaHeaderText}>
              <Text style={styles.metaTitle}>버전 {version}</Text>
              <Text style={styles.metaSub}>최종 개정 {lastUpdated}</Text>
            </View>
          </View>
          <Text style={styles.metaIntro} lineBreakStrategyIOS="hangul-word">{intro}</Text>
        </View>

        {/* Table of contents */}
        <View style={styles.groupLabelRow}>
          <Text style={styles.groupLabel}>목차</Text>
          <Text style={styles.groupLabelHint}>{sections.length}개 항목</Text>
        </View>
        <View style={styles.tocCard}>
          {sections.map((section, index) => (
            <TouchableOpacity
              key={section.num}
              style={[styles.tocRow, index > 0 && styles.tocRowDivider]}
              onPress={() => handleTocPress(index)}
              accessibilityRole="button"
              accessibilityLabel={`${section.title} 섹션으로 이동`}
              testID={`legal-toc-item-${index}`}
            >
              <View style={styles.tocBadge}>
                <Text style={styles.tocBadgeText}>{index + 1}</Text>
              </View>
              <Text style={styles.tocTitle} numberOfLines={1}>
                {section.title}
              </Text>
              <ChevronRight size={16} color={semantic.labelAlt} />
            </TouchableOpacity>
          ))}
        </View>

        {/* Body sections */}
        {sections.map((section, index) => (
          <View
            key={section.num}
            style={styles.section}
            onLayout={(event) => handleSectionLayout(index, event)}
            testID={`legal-section-${index}`}
          >
            <Text style={styles.sectionEyebrow}>{section.num}</Text>
            <Text
              style={styles.sectionTitle}
              lineBreakStrategyIOS="hangul-word"
              testID="legal-section-title"
            >
              {section.title}
            </Text>
            <View style={styles.sectionBody}>
              {section.body.map((paragraph) => (
                <View key={paragraph} style={styles.bulletRow}>
                  <View style={styles.bulletDot} />
                  <Text style={styles.bulletText} lineBreakStrategyIOS="hangul-word">
                    {paragraph}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ))}

        {/* Contact footer — design .note: Mail 16 + text, gap 8. The whole note is
            the 44pt+ hit area for the 「앱 내 도움말」 link (Help route, or mailto when logged out). */}
        <TouchableOpacity
          style={styles.footerCard}
          onPress={handleHelpPress}
          activeOpacity={0.7}
          accessibilityRole="link"
          accessibilityLabel={`관련 문의는 ${SUPPORT_EMAIL} 또는 ${HELP_LINK_LABEL}을 통해 보내주세요.`}
          accessibilityHint={hasHelpRoute ? '도움말 화면으로 이동해요' : '이메일 앱을 열어요'}
          testID="legal-help-link"
        >
          <View
            style={styles.footerIcon}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Mail size={16} color={semantic.labelAlt} strokeWidth={2} />
          </View>
          <Text style={styles.footerText} lineBreakStrategyIOS="hangul-word">
            관련 문의는 <Text style={styles.footerEmail}>{SUPPORT_EMAIL}</Text>{' '}
            또는 <Text style={styles.footerLink}>{HELP_LINK_LABEL}</Text>을 통해 보내주세요.
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
};

LegalDocumentScreen.displayName = 'LegalDocumentScreen';

/* Design artboards 37/38: .card.p meta → .gl 목차 + .card rows(.ix 24px)
 * → .art sections(28/20, gap 8; 15/26 bullets) → .note footer. */
const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: semantic.bgSubtlePage },
    scrollView: { flex: 1 },
    content: { paddingBottom: WANTED_TOKENS.spacing.s8 },
    /* Meta card — design .card.p */
    metaCard: {
      marginTop: WANTED_TOKENS.spacing.s2,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      padding: WANTED_TOKENS.spacing.s4,
      gap: WANTED_TOKENS.spacing.s3,
      borderRadius: WANTED_TOKENS.radius.r8,
      backgroundColor: semantic.bgBase,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
    },
    metaHeader: { flexDirection: 'row', alignItems: 'center', gap: WANTED_TOKENS.spacing.s3 },
    /* design .ico.b — 36px tile, r10, primary-bg */
    metaIconTile: {
      width: 36,
      height: 36,
      borderRadius: WANTED_TOKENS.radius.r5,
      backgroundColor: semantic.primaryBg,
      justifyContent: 'center',
      alignItems: 'center',
    },
    metaHeaderText: { flex: 1, minWidth: 0, gap: 2 },
    metaTitle: { fontSize: MIN_FONT_SIZE, lineHeight: 22, fontFamily: weightToFontFamily('700'), color: semantic.labelStrong },
    metaSub: { fontSize: MIN_FONT_SIZE, lineHeight: 20, fontFamily: weightToFontFamily('500'), color: semantic.labelAlt },
    metaIntro: { fontSize: MIN_FONT_SIZE, lineHeight: 22, fontFamily: weightToFontFamily('500'), color: semantic.labelNeutral },
    /* Group label (목차) — design .gl */
    groupLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: WANTED_TOKENS.spacing.s6,
      paddingBottom: WANTED_TOKENS.spacing.s2,
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
    },
    groupLabel: { fontSize: MIN_FONT_SIZE, lineHeight: 20, fontFamily: weightToFontFamily('700'), color: semantic.labelAlt },
    groupLabelHint: { fontSize: MIN_FONT_SIZE, lineHeight: 20, fontFamily: weightToFontFamily('500'), color: semantic.labelAlt },
    /* Table of contents */
    tocCard: {
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      borderRadius: WANTED_TOKENS.radius.r8,
      backgroundColor: semantic.bgBase,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      overflow: 'hidden',
    },
    tocRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s3,
      minHeight: 48,
      paddingVertical: 10,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
    },
    tocRowDivider: { borderTopWidth: 1, borderTopColor: semantic.lineSubtle },
    /* design .ix — 24px, r8 */
    tocBadge: {
      width: 24,
      minHeight: 24,
      borderRadius: WANTED_TOKENS.radius.r4,
      backgroundColor: semantic.bgSubtle,
      justifyContent: 'center',
      alignItems: 'center',
    },
    tocBadgeText: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('800'),
      color: semantic.labelNeutral,
      fontVariant: ['tabular-nums'],
    },
    tocTitle: { flex: 1, fontSize: MIN_FONT_SIZE, lineHeight: 22, fontFamily: weightToFontFamily('700'), color: semantic.labelStrong },
    /* Body sections — design .art */
    section: { paddingTop: 28, paddingHorizontal: WANTED_TOKENS.spacing.s5, gap: WANTED_TOKENS.spacing.s2 },
    /* design .eb — 12/16/700, --accent-text */
    sectionEyebrow: { ...typeStyle('caption2', '700'), color: semantic.accentText },
    sectionTitle: { ...typeStyle('headline1', '700'), color: semantic.labelStrong },
    sectionBody: { marginTop: WANTED_TOKENS.spacing.s1, gap: WANTED_TOKENS.spacing.s2 },
    bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: WANTED_TOKENS.spacing.s2 },
    bulletDot: {
      // Centers the 4px dot on the first 26px text line.
      marginTop: 11,
      width: 4,
      height: 4,
      borderRadius: WANTED_TOKENS.radius.pill,
      backgroundColor: semantic.labelNeutral,
    },
    bulletText: { flex: 1, fontSize: MIN_FONT_SIZE, lineHeight: 26, fontFamily: weightToFontFamily('500'), color: semantic.labelNeutral },
    /* Contact footer — design .note */
    footerCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: WANTED_TOKENS.spacing.s2,
      minHeight: 44,
      marginTop: WANTED_TOKENS.spacing.s8,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      paddingVertical: WANTED_TOKENS.spacing.s3,
      paddingHorizontal: 14,
      borderRadius: WANTED_TOKENS.radius.r6,
      backgroundColor: semantic.bgSubtle,
    },
    /* design .note .i — margin-top 2 aligns the 16px icon to the 20px line */
    footerIcon: { marginTop: 2 },
    footerText: { flex: 1, fontSize: MIN_FONT_SIZE, lineHeight: 20, fontFamily: weightToFontFamily('500'), color: semantic.labelAlt },
    // Footer sits on the bgSubtle note: light accentText there is 4.14:1 (< 4.5),
    // so light sets (labelStrong #000) use primaryPress (7.07:1); dark keeps accentText.
    footerEmail: {
      color:
        semantic.labelStrong === WANTED_TOKENS.light.labelStrong
          ? semantic.primaryPress
          : semantic.accentText,
      fontFamily: weightToFontFamily('700'),
    },
    /* design: <a style="text-decoration: underline"> inheriting the note color */
    footerLink: { textDecorationLine: 'underline' },
  });

export default LegalDocumentScreen;
