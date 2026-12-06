/**
 * NotificationPermissionScreen — onboarding step 3/4 (알림 권한).
 *
 * Replaces the previous CommuteNotificationScreen in the redefined onboarding
 * flow (Welcome → CommuteRoute → NotificationPermission → Favorites). Where
 * the old screen toggled commute-alert prefs that immediately wrote to a
 * profile, this one is a single-purpose OS permission ask plus three
 * forward-only toggles whose values get committed alongside the route in
 * the final step.
 *
 * Layout (top → bottom):
 *  - OnbHeader (step 3, back + skip)
 *  - Lock-screen notification preview (bgSubtle well + elevated inner card)
 *  - 3 toggle rows grouped in one bordered card: 출근 시간 / 지연 (추천) /
 *    실시간 제보 — Switch carries the on/off state
 *  - Flexible spacer, CTA pinned to the bottom
 *  - Primary CTA "알림 받기" → notificationService.requestPermissions()
 *    then navigate to FavoritesOnboarding regardless of the result
 *  - Secondary text link "다음에" — skip the permission ask and continue
 */
import React, { useCallback, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
// core RN SafeAreaView는 Android no-op — 헤더가 상태바에 깔림 (WelcomeOnboardingScreen 참조)
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Megaphone,
  TramFront,
  type LucideIcon,
} from 'lucide-react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import { WANTED_TOKENS, typeStyle, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';
import { useTheme } from '@/services/theme/themeContext';
import { OnbHeader } from '@/components/onboarding/OnbHeader';
import { useOnboardingCallbacks } from '@/navigation/onboardingCallbacks';
import { OnboardingStackParamList } from '@/navigation/types';
import { notificationService } from '@/services/notification/notificationService';
import { CommuteNotifications, DEFAULT_COMMUTE_NOTIFICATIONS } from '@/models/commute';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'NotificationPermission'>;

type ToggleId = 'departureTimeAlert' | 'delayAlert' | 'communityAlert';

interface ToggleSpec {
  id: ToggleId;
  label: string;
  hint: string;
  icon: LucideIcon;
  // Wanted handoff: each toggle has a colored 36×36 icon container.
  // Tints encode notification semantics (blue=routine, red=delay, amber=user-report).
  accentFg: string;
  /** Lighter foreground for dark tiles (light-palette 700 tones read muddy). */
  accentFgDark: string;
  accentBg: string;
  recommended?: boolean;
  defaultOn: boolean;
}

// Onboarding step 3 surfaces three of the most user-visible alert types
// per the Wanted handoff: 출근 시간 / 지연(추천) / 실시간 제보. The full
// CommuteNotifications shape is committed downstream in step 4, with these
// three values overlaid on DEFAULT_COMMUTE_NOTIFICATIONS.
const TOGGLES: readonly ToggleSpec[] = [
  {
    id: 'departureTimeAlert',
    label: '출근 시간 알림',
    hint: '평소 출발 5분 전',
    icon: Clock,
    // primary tone — semantic primaryNormal/primaryBg are applied at render
    accentFg: WANTED_TOKENS.blue[500],
    accentFgDark: WANTED_TOKENS.blue[400],
    accentBg: 'rgba(0,102,255,0.12)',
    defaultOn: true,
  },
  {
    id: 'delayAlert',
    label: '지연 알림',
    hint: '5분 이상 지연 시 즉시',
    icon: AlertTriangle,
    accentFg: WANTED_TOKENS.status.red500,
    accentFgDark: WANTED_TOKENS.status.red500,
    accentBg: 'rgba(255,66,66,0.10)',
    recommended: true,
    defaultOn: true,
  },
  {
    id: 'communityAlert',
    label: '실시간 제보 알림',
    hint: '검증된 제보 도착 시',
    icon: Megaphone,
    accentFg: WANTED_TOKENS.status.amber700,
    accentFgDark: WANTED_TOKENS.status.yellow500,
    accentBg: 'rgba(255,180,0,0.16)',
    defaultOn: false,
  },
];

export const NotificationPermissionScreen: React.FC<Props> = ({ navigation, route }) => {
  const { isDark } = useTheme();
  const semantic = useSemanticTokens();
  const { onSkip } = useOnboardingCallbacks();

  // Local toggle state. The values flow forward through navigation to the
  // Favorites step which commits them with the route.
  const [departureTimeAlert, setDepartureTimeAlert] = useState(true);
  const [delayAlert, setDelayAlert] = useState(true);
  const [communityAlert, setCommunityAlert] = useState(false);
  const [requesting, setRequesting] = useState(false);

  const toggleValues: Record<ToggleId, boolean> = {
    departureTimeAlert,
    delayAlert,
    communityAlert,
  };
  const toggleSetters: Record<ToggleId, (v: boolean) => void> = {
    departureTimeAlert: setDepartureTimeAlert,
    delayAlert: setDelayAlert,
    communityAlert: setCommunityAlert,
  };

  // Wanted handoff dropped the dedicated transfer/incident toggles from
  // step 3, but the underlying CommuteNotifications model still carries
  // them. We seed the new keys from the user's choices and leave the
  // legacy keys at their defaults so existing settings consumers keep
  // working unchanged.
  const buildNotifications = useCallback((): CommuteNotifications => ({
    ...DEFAULT_COMMUTE_NOTIFICATIONS,
    delayAlert,
    departureTimeAlert,
    communityAlert,
  }), [delayAlert, departureTimeAlert, communityAlert]);

  const proceed = useCallback(
    (notificationGranted: boolean) => {
      navigation.navigate('FavoritesOnboarding', {
        route: route.params.route,
        notificationGranted,
        notifications: buildNotifications(),
      });
    },
    [navigation, route.params.route, buildNotifications],
  );

  const handleAllow = useCallback(async () => {
    if (requesting) return;
    setRequesting(true);
    try {
      // Returns Notifications.PermissionResponse — granted iff status is
      // 'granted'. We don't block the flow on denial.
      const response = await notificationService.requestPermissions();
      const granted = response?.granted === true || response?.status === 'granted';
      proceed(granted);
    } catch (err) {
      console.error('Notification permission request error:', err);
      proceed(false);
    } finally {
      setRequesting(false);
    }
  }, [requesting, proceed]);

  const handleLater = useCallback(() => {
    proceed(false);
  }, [proceed]);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: semantic.bgSubtlePage }]}
      testID="notification-permission"
    >
      <OnbHeader
        currentStep={4}
        totalSteps={5}
        onBack={() => navigation.canGoBack() && navigation.goBack()}
        onSkip={onSkip}
      />
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.head}>
          <Text
            style={[styles.eyebrow, { color: semantic.accentText }]}
            testID="notification-eyebrow"
          >
            STEP 4 / 5
          </Text>
          <Text
            style={[styles.title, { color: semantic.labelStrong }]}
            testID="notification-title"
          >
            {'어떤 알림을\n받고 싶으세요?'}
          </Text>
          <Text style={[styles.subtitle, { color: semantic.labelAlt }]}>
            {'출퇴근 시간대에만 조용히 알려드려요\n언제든 끌 수 있어요'}
          </Text>
        </View>

        {/* Lock-screen notification preview — design refresh: neutral
            bgSubtle well with caption, elevated notification card inside. */}
        <View
          style={[styles.preview, { backgroundColor: semantic.bgSubtle }]}
          testID="notification-preview"
        >
          <Text style={[styles.previewEyebrow, { color: semantic.labelAlt }]}>
            미리보기 · 잠금 화면
          </Text>
          <View
            style={[
              styles.previewInner,
              {
                backgroundColor: semantic.bgBase,
                shadowOpacity: isDark ? 0 : 0.06,
              },
            ]}
          >
            <View style={[styles.previewIcon, { backgroundColor: semantic.primaryNormal }]}>
              <TramFront size={18} color={semantic.labelOnColor} strokeWidth={2.2} />
            </View>
            <View style={styles.previewBodyCol}>
              <View style={styles.previewBodyHeader}>
                <Text style={[styles.previewApp, { color: semantic.labelNeutral }]}>
                  LiveMetro
                </Text>
                <Text style={[styles.previewWhen, { color: semantic.labelAlt }]}>
                  지금
                </Text>
              </View>
              <Text style={[styles.previewTitle, { color: semantic.labelStrong }]}>
                홍대입구 → 강남, 오늘은{' '}
                <Text style={{ color: semantic.primaryNormal }}>32분</Text> 예상
              </Text>
              <Text style={[styles.previewBody, { color: semantic.labelAlt }]}>
                평소보다 4분 빠름 · 08:30 출발 권장
              </Text>
            </View>
          </View>
        </View>

        {/* Toggle rows — design refresh: one bordered card, hairline dividers */}
        <View
          style={[
            styles.toggles,
            { backgroundColor: semantic.bgBase, borderColor: semantic.lineSubtle },
          ]}
          testID="notification-toggles"
        >
          {TOGGLES.map((t, index) => {
            const value = toggleValues[t.id];
            const setter = toggleSetters[t.id];
            const ToggleIcon = t.icon;
            const isPrimaryTone = t.id === 'departureTimeAlert';
            return (
              <View
                key={t.id}
                testID={`toggle-${t.id}`}
                style={[
                  styles.toggle,
                  index > 0 && [styles.toggleDivider, { borderTopColor: semantic.lineSubtle }],
                ]}
              >
                <View
                  style={[
                    styles.toggleIcon,
                    { backgroundColor: isPrimaryTone ? semantic.primaryBg : t.accentBg },
                  ]}
                >
                  <ToggleIcon
                    size={18}
                    color={
                      isPrimaryTone
                        ? semantic.primaryNormal
                        : isDark
                          ? t.accentFgDark
                          : t.accentFg
                    }
                    strokeWidth={2.2}
                  />
                </View>
                <View style={styles.toggleBody}>
                  <View style={styles.toggleHeader}>
                    <Text style={[styles.toggleLabel, { color: semantic.labelStrong }]}>
                      {t.label}
                    </Text>
                    {t.recommended ? (
                      <Text
                        style={[
                          styles.recommendedTag,
                          {
                            color: semantic.primaryNormal,
                            backgroundColor: semantic.primaryBg,
                          },
                        ]}
                      >
                        추천
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[styles.toggleHint, { color: semantic.labelAlt }]}>
                    {t.hint}
                  </Text>
                </View>
                <Switch
                  testID={`switch-${t.id}`}
                  value={value}
                  onValueChange={setter}
                  trackColor={{ true: semantic.primaryNormal, false: semantic.lineNormal }}
                  // Wanted handoff (image 16): toggles render slightly more
                  // compact than the platform default. RN's Switch can't be
                  // sized via props on iOS, so we scale the rendered control
                  // — the touch target stays full-size for accessibility.
                  style={styles.toggleSwitch}
                />
              </View>
            );
          })}
        </View>

        <View style={styles.spacer} />

        <View style={styles.ctaWrap}>
          <TouchableOpacity
            testID="notification-allow"
            style={[
              styles.primary,
              {
                backgroundColor: requesting ? semantic.primaryHover : semantic.primaryNormal,
              },
            ]}
            onPress={handleAllow}
            disabled={requesting}
            accessibilityRole="button"
            accessibilityLabel="허용하고 다음"
          >
            <Text style={[styles.primaryLabel, { color: semantic.labelOnColor }]}>
              {requesting ? '요청 중…' : '허용하고 다음'}
            </Text>
            {!requesting ? (
              <ArrowRight size={18} color={semantic.labelOnColor} strokeWidth={2.4} />
            ) : null}
          </TouchableOpacity>

          <TouchableOpacity
            testID="notification-later"
            style={styles.later}
            onPress={handleLater}
            accessibilityRole="button"
            accessibilityLabel="다음에"
          >
            <Text style={[styles.laterLabel, { color: semantic.labelAlt }]}>
              다음에
            </Text>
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
  // Design .eb — 12/16 700 accent-text. 번호는 앱 온보딩 5단계 기준
  // (OnbHeader currentStep=4 / totalSteps=5, OnboardingNavigator 순서).
  eyebrow: {
    ...typeStyle('caption2', '700'),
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
  preview: {
    marginHorizontal: WANTED_TOKENS.spacing.s5,
    padding: WANTED_TOKENS.spacing.s4,
    borderRadius: WANTED_TOKENS.radius.r10,
    gap: WANTED_TOKENS.spacing.s3,
  },
  previewEyebrow: {
    ...typeStyle('caption2', '500'),
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    letterSpacing: 0,
    fontWeight: '500',
  },
  previewInner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: WANTED_TOKENS.spacing.s3,
    borderRadius: WANTED_TOKENS.radius.r8,
    padding: 14,
    ...WANTED_TOKENS.shadow.flat,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 2,
  },
  previewIcon: {
    width: 36,
    height: 36,
    borderRadius: WANTED_TOKENS.radius.r5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBodyCol: {
    flex: 1,
    minWidth: 0,
    gap: WANTED_TOKENS.spacing.s1,
  },
  previewBodyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewApp: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
  },
  previewWhen: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontWeight: '500',
    fontFamily: weightToFontFamily('500'),
  },
  previewTitle: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 22,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
  },
  previewBody: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontWeight: '500',
    fontFamily: weightToFontFamily('500'),
  },
  toggles: {
    marginTop: WANTED_TOKENS.spacing.s4,
    marginHorizontal: WANTED_TOKENS.spacing.s5,
    borderRadius: WANTED_TOKENS.radius.r8,
    borderWidth: 1,
    overflow: 'hidden',
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingVertical: 14,
    paddingHorizontal: WANTED_TOKENS.spacing.s4,
    gap: WANTED_TOKENS.spacing.s3,
  },
  toggleDivider: {
    borderTopWidth: 1,
  },
  toggleIcon: {
    width: 36,
    height: 36,
    borderRadius: WANTED_TOKENS.radius.r5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleBody: {
    flex: 1,
  },
  toggleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toggleLabel: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 22,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
  },
  recommendedTag: {
    ...typeStyle('caption2', '700'),
    letterSpacing: 0,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: WANTED_TOKENS.radius.r2,
    overflow: 'hidden',
    fontWeight: '700',
  },
  toggleHint: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontWeight: '500',
    fontFamily: weightToFontFamily('500'),
  },
  toggleSwitch: {
    transform: [{ scaleX: 0.88 }, { scaleY: 0.88 }],
  },
  spacer: {
    flex: 1,
    minHeight: WANTED_TOKENS.spacing.s4,
  },
  ctaWrap: {
    paddingTop: WANTED_TOKENS.spacing.s4,
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingBottom: WANTED_TOKENS.spacing.s6,
    gap: WANTED_TOKENS.spacing.s2,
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
  later: {
    minHeight: 44,
    paddingVertical: WANTED_TOKENS.spacing.s3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laterLabel: {
    ...typeStyle('caption1', '600'),
    fontWeight: '600',
  },
});

export default NotificationPermissionScreen;
