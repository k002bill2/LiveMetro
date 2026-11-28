/**
 * SignupHeader — shared progress indicator across signup wizard steps 1/3 → 3/3.
 *
 * Renders an optional ChevronLeft (in a soft circular tap target), a
 * 3-segment horizontal progress bar highlighting filled steps, and a
 * "{current}/{total}" caption on the right. Aligned with the Wanted v6
 * hand-off (auth-signup-steps.jsx SignupHeader): segment bars, not dots.
 */
import React from 'react';
import { useSemanticTokens } from '@/services/theme';
import { StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';

import { WANTED_TOKENS, typeStyle } from '@/styles/modernTheme';

export type SignupStep = 1 | 2 | 3;

interface SignupHeaderProps {
  currentStep: SignupStep;
  totalSteps?: 3;
  onBack?: () => void;
  testID?: string;
}

const TOTAL_DEFAULT: 3 = 3;

export const SignupHeader: React.FC<SignupHeaderProps> = ({
  currentStep,
  totalSteps = TOTAL_DEFAULT,
  onBack,
  testID = 'signup-header',
}) => {
  const semantic = useSemanticTokens();

  const segments = Array.from({ length: totalSteps }, (_, i) => i + 1);

  return (
    <View style={styles.container} testID={testID}>
      <View style={styles.backSlot}>
        {onBack ? (
          <TouchableOpacity
            testID={`${testID}-back`}
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="뒤로 가기"
            style={styles.backButton}
          >
            <ChevronLeft size={24} color={semantic.labelNeutral} strokeWidth={2} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View
        style={styles.gauge}
        accessibilityRole="progressbar"
        accessibilityLabel={`회원가입 ${currentStep}단계, 전체 ${totalSteps}단계`}
        testID={`${testID}-gauge`}
      >
        {segments.map((step) => {
          const isFilled = step <= currentStep;
          const segStyle: ViewStyle = {
            flex: 1,
            height: 4,
            borderRadius: 2,
            backgroundColor: isFilled ? semantic.primaryNormal : semantic.lineNormal,
          };
          return <View key={step} style={segStyle} testID={`${testID}-segment-${step}`} />;
        })}
      </View>

      <View style={styles.counterSlot}>
        <Text
          style={[
            styles.counter,
            { color: semantic.labelAlt },
          ]}
          testID={`${testID}-counter`}
        >
          {currentStep} / {totalSteps}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: WANTED_TOKENS.spacing.s2,
    paddingLeft: WANTED_TOKENS.spacing.s2,
    paddingRight: WANTED_TOKENS.spacing.s5,
    minHeight: 60,
    gap: WANTED_TOKENS.spacing.s2,
  },
  backSlot: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: WANTED_TOKENS.radius.r4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gauge: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s1,
  },
  counterSlot: {
    minWidth: 36,
    marginLeft: WANTED_TOKENS.spacing.s2,
    alignItems: 'flex-end',
  },
  counter: {
    ...typeStyle('caption2', '600'),
    fontVariant: ['tabular-nums'],
  },
});

export default SignupHeader;
