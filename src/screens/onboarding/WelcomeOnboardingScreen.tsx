/**
 * WelcomeOnboardingScreen — onboarding step 1/4 (시작 전 안내).
 *
 * Layout (top → bottom):
 *  - OnbHeader (step 1, no back / no skip — entry screen)
 *  - WelcomeHero (3 weaving curves + center pin, see WelcomeHero.tsx)
 *  - STEP eyebrow + 2-line title + subtitle (Wanted handoff copy)
 *  - 3 value-prop rows grouped in one bordered card (nearby / ML / delay)
 *  - Flexible spacer, then privacy note + primary CTA pinned to the bottom
 *  - Primary CTA "시작하기 →" → navigate('CommuteRoute')
 *
 * The pulse animation was replaced by a static SVG weave per the Wanted
 * design — the static treatment matches the rest of the onboarding's calm
 * pace and keeps the focal point on the title/CTA rather than motion.
 */
import React, { useCallback } from 'react';
import { useSemanticTokens } from '@/services/theme';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
// core RN SafeAreaView는 Android에서 inset을 적용하지 않는 no-op이라
// OnbHeader가 상태바 아래에 깔린다 (E2E run 31864042720 스크린샷 실증,
// UiAutomator는 상태바에 가린 뷰를 트리에서 제외해 skip 탐지도 불가).
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowRight,
  BellRing,
  MapPin,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from 'lucide-react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import { WANTED_TOKENS, typeStyle, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';
import { useTheme } from '@/services/theme/themeContext';
import { OnbHeader } from '@/components/onboarding/OnbHeader';
import { WelcomeHero } from '@/components/onboarding/WelcomeHero';
import { OnboardingStackParamList } from '@/navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'WelcomeOnboarding'>;

type ValueTone = 'primary' | 'violet' | 'warn';

interface ValueProp {
  id: string;
  icon: LucideIcon;
  tone: ValueTone;
  title: string;
  body: string;
}

// Wanted handoff: three card icons match the value-prop tints used on the
// design system (blue=primary feature, violet=ML/AI, amber=alert/warn).
const VALUE_PROPS: readonly ValueProp[] = [
  {
    id: 'nearby',
    icon: MapPin,
    tone: 'primary',
    title: '주변 역 자동 검색',
    body: '근처 지하철역을 찾아 표시해요',
  },
  {
    id: 'ml',
    icon: Sparkles,
    tone: 'violet',
    title: '출퇴근 예측',
    body: '내 출퇴근 기록으로 소요 시간 예측',
  },
  {
    id: 'alerts',
    icon: BellRing,
    tone: 'warn',
    title: '실시간 지연 알림',
    body: '내 노선 지연을 즉시 알려드려요',
  },
];

// Icon tile tints. primary uses semantic tokens; violet/warn have no semantic
// bg/text token yet (dr-common2 adds vioBg/warnBg) — approximated with the
// palette text tones and a translucent tint that reads on both themes.
const toneColors = (
  tone: ValueTone,
  semantic: ReturnType<typeof useSemanticTokens>,
  isDark: boolean,
): { bg: string; fg: string } => {
  const { status } = WANTED_TOKENS;
  switch (tone) {
    case 'violet':
      return { bg: 'rgba(151,71,255,0.12)', fg: isDark ? status.violet500 : status.violet700 };
    case 'warn':
      return { bg: 'rgba(255,180,0,0.16)', fg: isDark ? status.yellow500 : status.amber700 };
    default:
      return { bg: semantic.primaryBg, fg: semantic.primaryNormal };
  }
};

export const WelcomeOnboardingScreen: React.FC<Props> = ({ navigation }) => {
  const { isDark } = useTheme();
  const semantic = useSemanticTokens();

  const handleStart = useCallback(() => {
    navigation.navigate('CommuteRoute');
  }, [navigation]);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: semantic.bgBase }]}
      testID="welcome-onboarding"
    >
      <OnbHeader currentStep={1} />
      <ScrollView contentContainerStyle={styles.body}>
        <WelcomeHero
          primaryColor={semantic.primaryNormal}
          pinIconColor={semantic.labelOnColor}
          ringColor={semantic.bgBase}
          isDark={isDark}
        />

        <View style={styles.head}>
          <Text
            style={[styles.stepEyebrow, { color: semantic.primaryNormal }]}
            testID="welcome-eyebrow"
            accessibilityRole="text"
          >
            STEP 1 / 5
          </Text>
          <Text
            style={[styles.title, { color: semantic.labelStrong }]}
            testID="welcome-title"
          >
            {'시작 전에\n몇 가지만 확인할게요'}
          </Text>
          <Text style={[styles.subtitle, { color: semantic.labelAlt }]}>
            {'더 정확한 출퇴근 예측을 위해\n아래 정보가 필요해요. 1분이면 끝나요.'}
          </Text>
        </View>

        <View
          style={[
            styles.cards,
            { backgroundColor: semantic.bgBase, borderColor: semantic.lineSubtle },
          ]}
          testID="welcome-cards"
        >
          {VALUE_PROPS.map((p, index) => {
            const Icon = p.icon;
            const tone = toneColors(p.tone, semantic, isDark);
            return (
              <View
                key={p.id}
                style={[
                  styles.card,
                  index > 0 && [styles.cardDivider, { borderTopColor: semantic.lineSubtle }],
                ]}
                testID={`welcome-card-${p.id}`}
              >
                <View style={[styles.cardIcon, { backgroundColor: tone.bg }]}>
                  <Icon size={18} color={tone.fg} strokeWidth={2.2} />
                </View>
                <View style={styles.cardBody}>
                  <Text style={[styles.cardTitle, { color: semantic.labelStrong }]}>
                    {p.title}
                  </Text>
                  <Text style={[styles.cardCopy, { color: semantic.labelAlt }]}>
                    {p.body}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>

        <View style={styles.spacer} />

        <View
          style={[styles.privacyBox, { backgroundColor: semantic.bgSubtle }]}
          testID="welcome-privacy"
        >
          <ShieldCheck
            size={16}
            color={semantic.labelAlt}
            strokeWidth={2.2}
            style={styles.privacyIcon}
          />
          <Text style={[styles.privacyText, { color: semantic.labelAlt }]}>
            {'계정, 설정, 출퇴근 경로는 서버에 저장되며,\n언제든지 설정에서 변경할 수 있어요.'}
          </Text>
        </View>

        <View style={styles.ctaWrap}>
          <TouchableOpacity
            testID="welcome-cta"
            style={[styles.primary, { backgroundColor: semantic.primaryNormal }]}
            onPress={handleStart}
            accessibilityRole="button"
            accessibilityLabel="시작하기"
          >
            <Text style={[styles.primaryLabel, { color: semantic.labelOnColor }]}>
              시작하기
            </Text>
            <ArrowRight size={18} color={semantic.labelOnColor} strokeWidth={2.4} />
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  body: {
    flexGrow: 1,
  },
  head: {
    paddingTop: WANTED_TOKENS.spacing.s3,
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingBottom: WANTED_TOKENS.spacing.s4,
    gap: 6,
  },
  stepEyebrow: {
    ...typeStyle('caption2', '700'),
    fontWeight: '700',
  },
  title: {
    ...typeStyle('title2', '700'),
    lineHeight: 38,
    fontWeight: '700',
  },
  subtitle: {
    ...typeStyle('body2', '500'),
    fontSize: MIN_FONT_SIZE,
    fontWeight: '500',
  },
  cards: {
    marginTop: WANTED_TOKENS.spacing.s2,
    marginHorizontal: WANTED_TOKENS.spacing.s5,
    borderRadius: WANTED_TOKENS.radius.r8,
    borderWidth: 1,
    overflow: 'hidden',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s3,
    minHeight: 56,
    paddingVertical: 14,
    paddingHorizontal: WANTED_TOKENS.spacing.s4,
  },
  cardDivider: {
    borderTopWidth: 1,
  },
  cardIcon: {
    width: 36,
    height: 36,
    borderRadius: WANTED_TOKENS.radius.r5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
  },
  cardTitle: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 22,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
  },
  cardCopy: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontWeight: '500',
    fontFamily: weightToFontFamily('500'),
  },
  spacer: {
    flex: 1,
    minHeight: WANTED_TOKENS.spacing.s4,
  },
  privacyBox: {
    marginHorizontal: WANTED_TOKENS.spacing.s5,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: WANTED_TOKENS.spacing.s2,
    paddingHorizontal: 14,
    paddingVertical: WANTED_TOKENS.spacing.s3,
    borderRadius: WANTED_TOKENS.radius.r6,
  },
  privacyIcon: {
    marginTop: 2,
  },
  privacyText: {
    flex: 1,
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontWeight: '500',
    fontFamily: weightToFontFamily('500'),
  },
  ctaWrap: {
    paddingTop: WANTED_TOKENS.spacing.s4,
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingBottom: WANTED_TOKENS.spacing.s6,
  },
  primary: {
    flexDirection: 'row',
    height: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryLabel: {
    ...typeStyle('label2', '700'),
    fontWeight: '700',
  },
});

export default WelcomeOnboardingScreen;
