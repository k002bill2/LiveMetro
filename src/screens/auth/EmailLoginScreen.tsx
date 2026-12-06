/**
 * EmailLoginScreen — secondary auth screen split out of the legacy AuthScreen.
 *
 * Hosts the email + password form, the auto-login toggle, and the password
 * reset link. The Wanted handoff keeps these flows out of the main entry
 * (AuthScreen) so it can stay light + biometric-first.
 */
import React, { useCallback, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, ViewStyle, TextStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';

import { WANTED_TOKENS, typeStyle, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';

import { useAuth } from '@/services/auth/AuthContext';
import { isBiometricAvailable, isBiometricLoginEnabled, getBiometricTypeName, enableBiometricLogin } from '@/services/auth/biometricService';
import { analyzeAuthError, printFirebaseDebugInfo } from '@/utils/firebaseDebug';
import { AppStackParamList } from '@/navigation/types';

const isValidEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

type Nav = NativeStackNavigationProp<AppStackParamList>;

export const EmailLoginScreen: React.FC = () => {
  const semantic = useSemanticTokens();
  const navigation = useNavigation<Nav>();
  const { signInWithEmail, resetPassword } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const promptBiometricSetup = useCallback(
    async (loginEmail: string, loginPassword: string): Promise<void> => {
      const available = await isBiometricAvailable();
      if (!available) return;
      const enabled = await isBiometricLoginEnabled();
      if (enabled) return;
      const typeName = await getBiometricTypeName();
      Alert.alert(
        `${typeName} 설정`,
        `다음에 ${typeName}로 빠르게 로그인하시겠습니까?`,
        [
          { text: '나중에', style: 'cancel' },
          {
            text: '설정하기',
            onPress: async () => {
              const success = await enableBiometricLogin(loginEmail, loginPassword);
              if (success) {
                Alert.alert('완료', `${typeName} 로그인이 활성화되었습니다.`);
              }
            },
          },
        ]
      );
    },
    []
  );

  const handleSubmit = useCallback(async () => {
    if (!email.trim()) {
      Alert.alert('오류', '이메일을 입력해주세요.');
      return;
    }
    if (!isValidEmail(email.trim())) {
      Alert.alert('오류', '올바른 이메일 형식을 입력해주세요.');
      return;
    }
    if (!password.trim()) {
      Alert.alert('오류', '비밀번호를 입력해주세요.');
      return;
    }
    if (password.length < 6) {
      Alert.alert('오류', '비밀번호는 최소 6자 이상이어야 합니다.');
      return;
    }

    setLoading(true);
    const trimmedEmail = email.trim();
    try {
      await signInWithEmail(trimmedEmail, password);
      await promptBiometricSetup(trimmedEmail, password);
    } catch (err) {
      console.error('Auth error:', err);
      const debugInfo = analyzeAuthError(err);
      printFirebaseDebugInfo(debugInfo);
      const message =
        debugInfo.errorType === 'AUTH_DISABLED'
          ? 'Firebase 콘솔에서 이메일/비밀번호 인증을 활성화해야 합니다.'
          : err instanceof Error
            ? err.message
            : '로그인에 실패했습니다.';
      Alert.alert('로그인 실패', message);
    } finally {
      setLoading(false);
    }
  }, [email, password, signInWithEmail, promptBiometricSetup]);

  const handleForgotPassword = useCallback(async () => {
    if (!email.trim()) {
      Alert.alert('알림', '이메일을 먼저 입력해주세요.');
      return;
    }
    if (!isValidEmail(email.trim())) {
      Alert.alert('오류', '올바른 이메일 형식을 입력해주세요.');
      return;
    }
    try {
      setLoading(true);
      await resetPassword(email.trim());
      Alert.alert('이메일 전송 완료', `${email}로 비밀번호 재설정 이메일을 보냈습니다.`);
    } catch (err) {
      console.error('Password reset error:', err);
      Alert.alert('오류', '비밀번호 재설정 이메일 전송에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  }, [email, resetPassword]);

  const inputStyle: TextStyle = {
    height: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    borderWidth: 1,
    borderColor: semantic.lineNormal,
    paddingHorizontal: 14,
    fontSize: MIN_FONT_SIZE,
    fontFamily: weightToFontFamily('500'),
    color: semantic.labelNormal,
    backgroundColor: semantic.bgBase,
  };

  const labelStyle: TextStyle = {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontFamily: weightToFontFamily('700'),
    color: semantic.labelNeutral,
    marginBottom: WANTED_TOKENS.spacing.s2,
  };

  const primaryStyle: ViewStyle = {
    height: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    backgroundColor: loading ? semantic.primaryHover : semantic.primaryNormal,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: WANTED_TOKENS.spacing.s4,
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: semantic.bgBase }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <View style={styles.topBar}>
          <TouchableOpacity
            testID="email-login-back"
            onPress={() => navigation.canGoBack() && navigation.goBack()}
            accessible
            accessibilityRole="button"
            accessibilityLabel="뒤로 가기"
            style={styles.backButton}
          >
            <ChevronLeft size={24} color={semantic.labelNeutral} strokeWidth={2} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text
            style={[
              styles.title,
              { color: semantic.labelStrong },
            ]}
          >
            이메일로 로그인
          </Text>
          <Text style={[styles.subtitle, { color: semantic.labelAlt }]}>
            계정 정보를 입력해주세요.
          </Text>

          <View style={styles.field}>
            <Text style={labelStyle}>이메일</Text>
            <TextInput
              style={inputStyle}
              value={email}
              onChangeText={setEmail}
              placeholder="example@gmail.com"
              placeholderTextColor={semantic.labelAlt}
              keyboardType="email-address"
              autoCapitalize="none"
              textContentType="emailAddress"
              autoComplete="email"
              testID="email-input"
              accessibilityLabel="이메일 입력"
            />
          </View>

          <View style={styles.field}>
            <Text style={labelStyle}>비밀번호</Text>
            <TextInput
              style={inputStyle}
              value={password}
              onChangeText={setPassword}
              placeholder="비밀번호를 입력하세요"
              placeholderTextColor={semantic.labelAlt}
              secureTextEntry
              textContentType="password"
              autoComplete="password"
              testID="password-input"
              accessibilityLabel="비밀번호 입력"
            />
          </View>

          {/* Staying signed in is handled by Firebase Auth persistence, so
              there is no auto-login option to toggle. */}
          <Text
            testID="session-persist-note"
            style={[styles.persistNote, { color: semantic.labelAlt }]}
          >
            로그아웃하기 전까지 로그인 상태가 유지됩니다
          </Text>

          <TouchableOpacity
            testID="submit-button"
            style={primaryStyle}
            onPress={handleSubmit}
            disabled={loading}
            accessible
            accessibilityRole="button"
            accessibilityLabel="로그인"
          >
            <Text style={styles.primaryLabel}>{loading ? '처리중...' : '로그인'}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="forgot-password"
            style={styles.linkRow}
            onPress={handleForgotPassword}
            disabled={loading}
          >
            <Text style={[styles.linkText, { color: semantic.labelAlt }]}>
              비밀번호를 잊으셨나요?
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="goto-signup"
            style={styles.linkRow}
            onPress={() => navigation.navigate('SignupStep1')}
          >
            <Text style={[styles.linkText, styles.linkTextStrong, { color: semantic.primaryNormal }]}>
              계정이 없으신가요? 가입하기
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    minHeight: 60,
    justifyContent: 'center',
    paddingVertical: WANTED_TOKENS.spacing.s2,
    paddingHorizontal: WANTED_TOKENS.spacing.s2,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: WANTED_TOKENS.radius.r4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingTop: WANTED_TOKENS.spacing.s3,
    paddingBottom: WANTED_TOKENS.spacing.s8,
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
  field: {
    marginTop: WANTED_TOKENS.spacing.s5,
  },
  persistNote: {
    marginTop: WANTED_TOKENS.spacing.s3,
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontFamily: weightToFontFamily('500'),
  },
  primaryLabel: {
    color: '#FFFFFF',
    ...typeStyle('label2', '700'),
  },
  linkRow: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  linkText: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 22,
    fontFamily: weightToFontFamily('600'),
  },
  linkTextStrong: {
    fontFamily: weightToFontFamily('700'),
  },
});

export default EmailLoginScreen;
