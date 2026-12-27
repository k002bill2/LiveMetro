/**
 * TermsConsentScreen — 회원가입 1/2 (약관 동의).
 *
 * 이메일이 있는 계정(Google·Apple 등)인데 이 기기에 동의 기록이 없을 때 가입 완료
 * 화면보다 먼저 나온다. 이메일이 없는 계정(Kakao)은 SignupStep2Screen을 쓴다.
 */
import React, { useCallback, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowRight, Mail } from 'lucide-react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';

import { WANTED_TOKENS, typeStyle, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';

import { useAuth } from '@/services/auth/AuthContext';
import { useOnboarding } from '@/contexts/OnboardingContext';
import {
  AgreementList,
  REQUIRED_AGREEMENT_ROWS,
  useAgreements,
  type LegalDocument,
} from '@/components/auth/AgreementList';
import { SignupHeader } from '@/components/auth/SignupHeader';
import { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export const TermsConsentScreen: React.FC = () => {
  const semantic = useSemanticTokens();
  const navigation = useNavigation<Nav>();
  const { user, signOut } = useAuth();
  const { markTermsAgreed, hasCompletedOnboarding } = useOnboarding();
  const agreements = useAgreements(REQUIRED_AGREEMENT_ROWS);
  const [pending, setPending] = useState<'agree' | 'signOut' | null>(null);

  const email = user?.email ?? '';
  const canSubmit = agreements.requiredAgreed && pending === null;

  const openDocument = useCallback((document: LegalDocument) => {
    navigation.navigate(document);
  }, [navigation]);

  const handleAgree = useCallback(async () => {
    setPending('agree');
    const saved = await markTermsAgreed();
    setPending(null);
    if (!saved) {
      Alert.alert('오류', '동의 내용을 저장하지 못했습니다. 다시 시도해 주세요.');
      return;
    }
    // After onboarding the saved agreement alone makes RootNavigator open main.
    if (!hasCompletedOnboarding) navigation.navigate('SignupStep3');
  }, [markTermsAgreed, hasCompletedOnboarding, navigation]);

  const handleSwitchAccount = useCallback(async () => {
    setPending('signOut');
    try {
      await signOut();
    } catch (err) {
      Alert.alert('오류', err instanceof Error ? err.message : '로그아웃에 실패했습니다.');
    } finally {
      setPending(null);
    }
  }, [signOut]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: semantic.bgBase }]} testID="terms-consent">
      <SignupHeader currentStep={1} testID="terms-consent-header" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={[styles.title, { color: semantic.labelStrong }]} accessibilityRole="header">
          약관에 동의해 주세요
        </Text>
        <Text style={[styles.subtitle, { color: semantic.labelAlt }]}>
          아래 계정으로 LiveMetro를 시작합니다.
        </Text>

        <View
          style={[
            styles.account,
            { backgroundColor: semantic.bgSubtlePage, borderColor: semantic.lineNormal },
          ]}
          accessible
          accessibilityLabel={`로그인한 계정 ${email}`}
        >
          <View style={styles.accountIcon} testID="terms-consent-account-icon">
            <Mail size={18} color={semantic.labelAlt} strokeWidth={2} />
          </View>
          <Text style={[styles.accountEmail, { color: semantic.labelNormal }]}>{email}</Text>
        </View>

        <AgreementList
          rows={REQUIRED_AGREEMENT_ROWS}
          agreements={agreements}
          onOpenDocument={openDocument}
        />

        <View style={styles.footer}>
          <TouchableOpacity
            testID="terms-consent-cta"
            style={[
              styles.primary,
              { backgroundColor: canSubmit ? semantic.primaryNormal : semantic.bgSubtle },
            ]}
            onPress={handleAgree}
            disabled={!canSubmit}
            accessibilityRole="button"
            accessibilityLabel="동의하고 계속하기"
            accessibilityState={{ disabled: !canSubmit }}
          >
            <Text
              style={[
                styles.primaryLabel,
                { color: canSubmit ? semantic.labelOnColor : semantic.labelDisabled },
              ]}
            >
              {pending === 'agree' ? '처리중…' : '동의하고 계속하기'}
            </Text>
            {canSubmit ? (
              <ArrowRight size={16} color={semantic.labelOnColor} strokeWidth={2.4} />
            ) : null}
          </TouchableOpacity>
          <TouchableOpacity
            testID="terms-consent-switch-account"
            style={styles.secondary}
            onPress={handleSwitchAccount}
            disabled={pending !== null}
            accessibilityRole="button"
            accessibilityLabel="다른 계정으로 로그인"
            accessibilityState={{ disabled: pending !== null }}
          >
            <Text style={[styles.secondaryLabel, { color: semantic.labelAlt }]}>
              다른 계정으로 로그인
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
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingTop: WANTED_TOKENS.spacing.s3,
    paddingBottom: WANTED_TOKENS.spacing.s6,
  },
  title: {
    ...typeStyle('title2'),
  },
  subtitle: {
    marginTop: 6,
    fontSize: MIN_FONT_SIZE,
    lineHeight: 24,
    fontFamily: weightToFontFamily('500'),
  },
  account: {
    marginTop: WANTED_TOKENS.spacing.s5,
    minHeight: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: WANTED_TOKENS.spacing.s3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s2,
  },
  accountIcon: { flexShrink: 0 },
  // A long address wraps inside the box; the web needs minWidth for that.
  accountEmail: {
    flex: 1,
    minWidth: 0,
    fontSize: MIN_FONT_SIZE,
    fontFamily: weightToFontFamily('500'),
  },
  footer: {
    marginTop: 'auto',
    paddingTop: WANTED_TOKENS.spacing.s6,
    gap: WANTED_TOKENS.spacing.s2,
  },
  primary: {
    flexDirection: 'row',
    minHeight: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryLabel: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: weightToFontFamily('700'),
  },
  secondary: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    fontSize: MIN_FONT_SIZE,
    fontFamily: weightToFontFamily('700'),
  },
});

export default TermsConsentScreen;
