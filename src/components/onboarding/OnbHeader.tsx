/**
 * OnbHeader — shared progress indicator across the onboarding wizard
 * (Welcome → CommuteRoute → NotificationPermission → Favorites).
 *
 * Mirrors `src/components/auth/SignupHeader.tsx` structure (chevron + dot
 * gauge + counter) but adds a right-side "건너뛰기" text link, which the
 * onboarding flow exposes from step 2/4 onwards. Step 1/4 hides both back
 * and skip — it is the entry screen.
 */
import React from 'react';
import { useSemanticTokens } from '@/services/theme';
import { StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';

import { WANTED_TOKENS, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';

export type OnbStep = 1 | 2 | 3 | 4 | 5;

interface OnbHeaderProps {
  currentStep: OnbStep;
  totalSteps?: 4 | 5;
  onBack?: () => void;
  onSkip?: () => void;
  testID?: string;
}

// 5-step flow (Welcome → Route → Time → Notification → Favorites). The
// dedicated CommuteTime step was reintroduced for explicit time setup
// during initial onboarding (image 17 layout).
const TOTAL_DEFAULT: 5 = 5;

export const OnbHeader: React.FC<OnbHeaderProps> = ({
  currentStep,
  totalSteps = TOTAL_DEFAULT,
  onBack,
  onSkip,
  testID = 'onb-header',
}) => {
  const semantic = useSemanticTokens();

  const dots = Array.from({ length: totalSteps }, (_, i) => i + 1);

  return (
    // collapsable={false}: E2E CI(release)에서 이 헤더 서브트리가 UiAutomator
    // a11y 트리에서 통째로 사라지는 현상이 관측됐다 (2026-08-15, run
    // 31859235020 — 같은 코드가 8/13엔 skip을 68회 노출). Android 뷰
    // 평탄화가 개입할 여지를 제거해 네이티브 뷰 실체화를 강제한다.
    <View style={styles.container} testID={testID} collapsable={false}>
      <View style={styles.side}>
        {onBack ? (
          <TouchableOpacity
            testID={`${testID}-back`}
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="뒤로 가기"
            style={styles.iconButton}
          >
            <ChevronLeft size={24} color={semantic.labelNeutral} strokeWidth={2} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View
        style={styles.gauge}
        accessibilityRole="progressbar"
        accessibilityLabel={`온보딩 ${currentStep}단계, 전체 ${totalSteps}단계`}
      >
        {dots.map((step) => {
          const isActive = step <= currentStep;
          const segmentStyle: ViewStyle = {
            backgroundColor: isActive ? semantic.primaryNormal : semantic.lineNormal,
          };
          return <View key={step} style={[styles.segment, segmentStyle]} />;
        })}
      </View>

      <View style={[styles.side, styles.sideRight]}>
        {onSkip ? (
          <TouchableOpacity
            testID={`${testID}-skip`}
            onPress={onSkip}
            accessibilityRole="button"
            accessibilityLabel="건너뛰기"
            style={styles.textButton}
          >
            <Text
              style={[
                styles.skipLabel,
                { color: semantic.labelAlt, fontFamily: weightToFontFamily('700') },
              ]}
            >
              건너뛰기
            </Text>
          </TouchableOpacity>
        ) : (
          <Text
            style={[
              styles.counter,
              { color: semantic.labelAlt, fontFamily: weightToFontFamily('600') },
            ]}
            testID={`${testID}-counter`}
          >
            {currentStep}/{totalSteps}
          </Text>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  // Design .hx: padding 8 · gap 8 · min-height 60, 44pt icon/text buttons.
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: WANTED_TOKENS.spacing.s2,
    gap: WANTED_TOKENS.spacing.s2,
    minHeight: 60,
  },
  side: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  sideRight: {
    alignItems: 'flex-end',
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textButton: {
    height: 44,
    paddingHorizontal: WANTED_TOKENS.spacing.s3,
    justifyContent: 'center',
  },
  // Design .prog: equal-width 4px segments, 4px gap.
  gauge: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  segment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  counter: {
    fontSize: WANTED_TOKENS.type.caption1.size,
    fontWeight: '600',
    fontFamily: weightToFontFamily('600'),
    letterSpacing: 0.2,
  },
  skipLabel: {
    fontSize: MIN_FONT_SIZE,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
    letterSpacing: 0.2,
  },
});

export default OnbHeader;
