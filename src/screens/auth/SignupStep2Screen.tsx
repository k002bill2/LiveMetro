/**
 * SignupStep2Screen — 회원가입 1/2 (계정 정보 + 약관 동의 하이브리드).
 *
 * 이메일이 없는 계정(Kakao)이 로그인한 뒤 처음 보는 화면이다.
 *
 * Wanted v6 hand-off (auth-signup-steps.jsx Step 2 + auth.jsx 폼):
 *   상단 입력 폼 (이메일 + 닉네임 + 비밀번호 + 비밀번호 확인 + 4-bar 강도 미터)
 *   + 하단 약관 박스 (전체동의 + 필수3 + 선택1).
 *
 * Pre-fill 정책:
 *   - email / nickname: firebaseUser.email / displayName이 있으면 채움
 *     (Kakao 닉네임이 있거나, 이메일을 link한 적 있는 사용자가 다시 들어왔을 때).
 *   - password / passwordConfirm: 항상 빈칸 (보안 — 절대 영속 저장 안 함).
 *
 * 제출 모드:
 *   A) 이메일 + 비밀번호 입력 → linkEmailToCurrentUser (현재 계정에 email
 *      credential 부착) + markTermsAgreed + navigate('SignupStep3').
 *   B) 입력 모두 비움 → markTermsAgreed만 (이메일 없이 진행)
 *      + navigate('SignupStep3'). 이메일은 향후 Settings에서 추가 가능.
 *
 * 필수 약관 3종은 두 모드 모두에서 정통망법/개인정보보호법 §22-2 충족 위해
 * 강제. 미동의 시 CTA 비활성.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TextStyle, TouchableOpacity, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowRight, Check, ChevronRight, Eye, EyeOff, Lock, Mail, User as UserIcon } from 'lucide-react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';

import { WANTED_TOKENS, typeStyle, weightToFontFamily, type WantedSemanticTheme, MIN_FONT_SIZE } from '@/styles/modernTheme';

import { useAuth } from '@/services/auth/AuthContext';
import { useOnboarding } from '@/contexts/OnboardingContext';
import { SignupHeader } from '@/components/auth/SignupHeader';
import { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const NICKNAME_MIN = 2;
const NICKNAME_MAX = 10;
const PASSWORD_MIN = 8;

const isValidEmail = (value: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: '' | '약함' | '보통' | '양호' | '안전';
}

const evalPasswordStrength = (pw: string): PasswordStrength => {
  if (!pw) return { score: 0, label: '' };
  const longEnough = pw.length >= PASSWORD_MIN;
  const hasLetter = /[A-Za-z]/.test(pw);
  const hasNumber = /[0-9]/.test(pw);
  const hasSymbol = /[^A-Za-z0-9]/.test(pw);
  const met = [longEnough, hasLetter, hasNumber, hasSymbol].filter(Boolean).length as
    | 0 | 1 | 2 | 3 | 4;
  const labels: Record<0 | 1 | 2 | 3 | 4, PasswordStrength['label']> = {
    0: '', 1: '약함', 2: '보통', 3: '양호', 4: '안전',
  };
  return { score: met, label: labels[met] };
};

const strengthColor = (score: number, semantic: WantedSemanticTheme): string => {
  switch (score) {
    case 1: return semantic.statusNegative;
    case 2: return semantic.statusCautionary;
    default: return semantic.statusPositive;
  }
};

interface Agreements {
  terms: boolean;
  privacy: boolean;
  age: boolean;
  marketing: boolean;
}

const AGREEMENT_INITIAL: Agreements = {
  terms: false, privacy: false, age: false, marketing: false,
};

interface AgreementRow {
  id: keyof Agreements;
  label: string;
  required: boolean;
  /** Legal document opened by the row's detail button. */
  document?: 'TermsOfService' | 'PrivacyPolicy';
}

const AGREEMENT_ROWS: readonly AgreementRow[] = [
  { id: 'terms', label: '이용약관', required: true, document: 'TermsOfService' },
  { id: 'privacy', label: '개인정보 처리방침', required: true, document: 'PrivacyPolicy' },
  { id: 'age', label: '만 14세 이상입니다', required: true },
  { id: 'marketing', label: '마케팅 정보 수신', required: false },
];

export const SignupStep2Screen: React.FC = () => {
  const semantic = useSemanticTokens();
  const navigation = useNavigation<Nav>();
  const { firebaseUser, linkEmailToCurrentUser } = useAuth();
  const { markTermsAgreed } = useOnboarding();

  // Pre-fill from Firebase user only — never from a stash, never from
  // password storage. Users with a previously linked email
  // see their address pre-filled here; fresh users get empty fields.
  const [email, setEmail] = useState(firebaseUser?.email ?? '');
  const [nickname, setNickname] = useState(firebaseUser?.displayName ?? '');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreements, setAgreements] = useState<Agreements>(AGREEMENT_INITIAL);
  const [submitting, setSubmitting] = useState(false);

  const strength = useMemo(() => evalPasswordStrength(password), [password]);
  const passwordsMatch = password.length > 0 && password === passwordConfirm;
  const requiredAgreed = agreements.terms && agreements.privacy && agreements.age;
  const allAgreed =
    agreements.terms && agreements.privacy && agreements.age && agreements.marketing;

  // Mode detection: if user typed ANY email/password char they're opting
  // into the email-link mode and must complete the form fully. Otherwise
  // (all empty) they proceed without an email.
  const wantsEmailLink = email.trim().length > 0 || password.length > 0;
  const emailFormValid =
    isValidEmail(email.trim()) &&
    nickname.trim().length >= NICKNAME_MIN &&
    nickname.trim().length <= NICKNAME_MAX &&
    strength.score === 4 &&
    passwordsMatch;

  const canSubmit =
    requiredAgreed && !submitting && (!wantsEmailLink || emailFormValid);

  const toggleAll = useCallback(() => {
    setAgreements((prev) => {
      const next = !(prev.terms && prev.privacy && prev.age && prev.marketing);
      return { terms: next, privacy: next, age: next, marketing: next };
    });
  }, []);

  const toggleOne = useCallback((id: keyof Agreements) => {
    setAgreements((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const openDocument = useCallback((document: AgreementRow['document']) => {
    if (!document) return;
    navigation.navigate(document);
  }, [navigation]);

  const handleSubmit = useCallback(async () => {
    if (submitting) return;
    if (!requiredAgreed) {
      Alert.alert('오류', '필수 약관에 모두 동의해주세요.');
      return;
    }
    if (wantsEmailLink && !emailFormValid) {
      Alert.alert(
        '오류',
        '입력하신 이메일/비밀번호가 형식에 맞지 않습니다. 비워두면 이메일 없이 진행할 수 있어요.',
      );
      return;
    }

    setSubmitting(true);
    try {
      if (wantsEmailLink) {
        await linkEmailToCurrentUser(email.trim(), password, nickname.trim());
      }
      await markTermsAgreed();
      navigation.navigate('SignupStep3');
    } catch (err) {
      console.error('SignupStep2 submit error:', err);
      const message = err instanceof Error ? err.message : '진행 중 오류가 발생했습니다.';
      Alert.alert('오류', message);
    } finally {
      setSubmitting(false);
    }
  }, [
    submitting,
    requiredAgreed,
    wantsEmailLink,
    emailFormValid,
    email,
    nickname,
    password,
    linkEmailToCurrentUser,
    markTermsAgreed,
    navigation,
  ]);

  const inputRowStyle: ViewStyle = {
    height: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    borderWidth: 1,
    borderColor: semantic.lineNormal,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s2,
    backgroundColor: semantic.bgBase,
  };

  const inputInside: TextStyle = {
    flex: 1,
    fontSize: MIN_FONT_SIZE,
    fontFamily: weightToFontFamily('500'),
    color: semantic.labelNormal,
    paddingVertical: 0,
  };

  const labelStyle: TextStyle = {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontFamily: weightToFontFamily('700'),
    color: semantic.labelNeutral,
  };

  const hintStyle: TextStyle = {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontFamily: weightToFontFamily('500'),
    color: semantic.labelAlt,
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: semantic.bgBase }]} testID="signup-step2">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <SignupHeader currentStep={1} testID="signup-step2-header" />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text
            style={[styles.title, { color: semantic.labelStrong }]}
            testID="signup-step2-title"
          >
            계정 만들기
          </Text>
          <Text
            style={[styles.subtitle, { color: semantic.labelAlt }]}
            testID="signup-step2-subtitle"
          >
            이메일로 가입하면 출퇴근 기록 저장과{'\n'}기기 간 동기화를 사용할 수 있어요.
          </Text>

          <View style={styles.fields}>
          {/* Email — optional */}
          <View style={styles.field}>
            <Text style={[labelStyle, styles.fieldLabelSpacing]}>이메일</Text>
            <View style={inputRowStyle}>
              <Mail size={18} color={semantic.labelAlt} strokeWidth={2} />
              <TextInput
                style={inputInside}
                value={email}
                onChangeText={setEmail}
                placeholder="example@mail.com"
                placeholderTextColor={semantic.labelAlt}
                keyboardType="email-address"
                autoCapitalize="none"
                textContentType="emailAddress"
                autoComplete="email"
                testID="email-input"
                accessibilityLabel="이메일 입력"
              />
            </View>
          </View>

          {/* Nickname */}
          <View style={styles.field}>
            <View style={styles.fieldHeader}>
              <Text style={labelStyle}>닉네임</Text>
              <Text style={hintStyle}>{NICKNAME_MIN}~{NICKNAME_MAX}자</Text>
            </View>
            <View style={inputRowStyle}>
              <UserIcon size={18} color={semantic.labelAlt} strokeWidth={2} />
              <TextInput
                style={inputInside}
                value={nickname}
                onChangeText={(v) => setNickname(v.slice(0, NICKNAME_MAX))}
                placeholder="지수"
                placeholderTextColor={semantic.labelAlt}
                autoCapitalize="words"
                textContentType="name"
                testID="nickname-input"
                accessibilityLabel="닉네임 입력"
              />
            </View>
          </View>

          {/* Password */}
          <View style={styles.field}>
            <View style={styles.fieldHeader}>
              <Text style={labelStyle}>비밀번호</Text>
              <Text style={hintStyle}>8자 이상 · 영문/숫자/기호</Text>
            </View>
            <View style={inputRowStyle}>
              <Lock size={18} color={semantic.labelAlt} strokeWidth={2} />
              <TextInput
                style={inputInside}
                value={password}
                onChangeText={setPassword}
                placeholder="비밀번호"
                placeholderTextColor={semantic.labelAlt}
                secureTextEntry={!showPassword}
                textContentType="newPassword"
                autoComplete="password-new"
                testID="password-input"
                accessibilityLabel="비밀번호 입력"
              />
              <TouchableOpacity
                onPress={() => setShowPassword((p) => !p)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
                style={styles.iconButton}
                testID="password-toggle"
              >
                {showPassword ? (
                  <EyeOff size={18} color={semantic.labelAlt} strokeWidth={2} />
                ) : (
                  <Eye size={18} color={semantic.labelAlt} strokeWidth={2} />
                )}
              </TouchableOpacity>
            </View>
            {password.length > 0 ? (
              <View style={styles.strengthRow} testID="password-strength">
                <View style={styles.strengthBars}>
                  {[1, 2, 3, 4].map((i) => {
                    const filled = i <= strength.score;
                    return (
                      <View
                        key={i}
                        style={[
                          styles.strengthBar,
                          {
                            backgroundColor: filled
                              ? strengthColor(strength.score, semantic)
                              : semantic.lineNormal,
                          },
                        ]}
                      />
                    );
                  })}
                </View>
                {strength.label ? (
                  <Text
                    style={[
                      styles.strengthLabel,
                      {
                        color: strengthColor(strength.score, semantic),
                        fontFamily: weightToFontFamily('700'),
                      },
                    ]}
                  >
                    {strength.label}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Password confirm */}
          <View style={styles.field}>
            <Text style={[labelStyle, styles.fieldLabelSpacing]}>비밀번호 확인</Text>
            <View style={inputRowStyle}>
              <Lock size={18} color={semantic.labelAlt} strokeWidth={2} />
              <TextInput
                style={inputInside}
                value={passwordConfirm}
                onChangeText={setPasswordConfirm}
                placeholder="비밀번호 다시 입력"
                placeholderTextColor={semantic.labelAlt}
                secureTextEntry={!showPassword}
                textContentType="newPassword"
                testID="password-confirm-input"
                accessibilityLabel="비밀번호 확인 입력"
              />
              {passwordsMatch ? (
                <View style={styles.matchBadge} testID="password-confirm-match">
                  <Check size={18} color={semantic.statusPositive} strokeWidth={2.4} />
                </View>
              ) : null}
            </View>
            {passwordsMatch ? (
              <Text
                style={[styles.matchCaption, { color: semantic.positiveText }]}
                testID="password-confirm-match-caption"
              >
                비밀번호가 일치해요.
              </Text>
            ) : null}
          </View>

          </View>

          {/* Agreements */}
          <View
            style={[
              styles.agreementBox,
              { backgroundColor: semantic.bgBase, borderColor: semantic.lineSubtle },
            ]}
            testID="agreements-box"
          >
            <Pressable
              onPress={toggleAll}
              accessibilityRole="checkbox"
              accessibilityLabel="전체 동의"
              accessibilityState={{ checked: allAgreed }}
              style={[styles.agreementHeaderRow, { backgroundColor: semantic.bgSubtle }]}
              testID="agreement-all"
            >
              <CheckBox
                checked={allAgreed}
                primary={semantic.primaryNormal}
                subtle={semantic.lineNormal}
                base={semantic.bgBase}
                mark={semantic.labelOnColor}
              />
              <Text
                style={[
                  styles.agreementHeaderLabel,
                  { color: semantic.labelStrong, fontFamily: weightToFontFamily('700') },
                ]}
              >
                전체 동의
              </Text>
            </Pressable>
            {AGREEMENT_ROWS.map((row) => {
              const checked = agreements[row.id];
              return (
                <View key={row.id} style={styles.agreementRow}>
                  <Pressable
                    onPress={() => toggleOne(row.id)}
                    accessibilityRole="checkbox"
                    accessibilityLabel={`${row.required ? '필수' : '선택'} ${row.label}`}
                    accessibilityState={{ checked }}
                    style={styles.agreementCheckArea}
                    testID={`agreement-${row.id}`}
                  >
                    <CheckBox
                      checked={checked}
                      primary={semantic.primaryNormal}
                      subtle={semantic.lineNormal}
                      base={semantic.bgBase}
                      mark={semantic.labelOnColor}
                    />
                    <Text
                      style={[
                        styles.agreementLabel,
                        {
                          color: semantic.labelNeutral,
                          fontFamily: weightToFontFamily('500'),
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: row.required ? semantic.primaryNormal : semantic.labelAlt,
                          fontFamily: weightToFontFamily('700'),
                        }}
                      >
                        ({row.required ? '필수' : '선택'}){' '}
                      </Text>
                      {row.label}
                    </Text>
                  </Pressable>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`${row.label} 자세히 보기`}
                    hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
                    onPress={() => openDocument(row.document)}
                    style={styles.agreementDetail}
                    testID={`agreement-${row.id}-detail`}
                  >
                    <ChevronRight size={16} color={semantic.labelAlt} strokeWidth={2} />
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>

          {/* Submit — pinned to the bottom via flexGrow body + marginTop:auto */}
          <View style={styles.footer}>
          <TouchableOpacity
            testID="signup-step2-cta"
            style={[
              styles.primary,
              { backgroundColor: canSubmit ? semantic.primaryNormal : semantic.bgSubtle },
            ]}
            onPress={handleSubmit}
            disabled={!canSubmit}
            accessibilityRole="button"
            accessibilityLabel="가입하고 시작하기"
          >
            <Text
              style={[
                styles.primaryLabel,
                {
                  color: canSubmit ? semantic.labelOnColor : semantic.labelDisabled,
                  fontFamily: weightToFontFamily('700'),
                },
              ]}
            >
              {submitting ? '처리중…' : '가입하고 시작하기'}
            </Text>
            {!submitting && canSubmit && (
              <ArrowRight size={16} color={semantic.labelOnColor} strokeWidth={2.4} />
            )}
          </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

interface CheckBoxProps {
  checked: boolean;
  primary: string;
  subtle: string;
  base: string;
  mark: string;
}

const CheckBox: React.FC<CheckBoxProps> = ({ checked, primary, subtle, base, mark }) => (
  <View
    style={[
      checkBoxStyles.box,
      {
        backgroundColor: checked ? primary : base,
        borderColor: checked ? primary : subtle,
      },
    ]}
  >
    {checked ? <Check size={14} color={mark} strokeWidth={3} /> : null}
  </View>
);

const checkBoxStyles = StyleSheet.create({
  box: {
    width: 22,
    height: 22,
    borderRadius: WANTED_TOKENS.radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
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
  fields: {
    marginTop: WANTED_TOKENS.spacing.s4,
    gap: WANTED_TOKENS.spacing.s5,
  },
  field: {},
  fieldHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s2,
    marginBottom: WANTED_TOKENS.spacing.s2,
  },
  fieldLabelSpacing: {
    marginBottom: WANTED_TOKENS.spacing.s2,
  },
  iconButton: {
    width: 44,
    height: 44,
    marginRight: -12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strengthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s2,
    marginTop: WANTED_TOKENS.spacing.s2,
  },
  strengthBars: {
    flex: 1,
    flexDirection: 'row',
    gap: WANTED_TOKENS.spacing.s1,
  },
  strengthBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  strengthLabel: {
    ...typeStyle('caption2', '700'),
    minWidth: 30,
    textAlign: 'right',
  },
  matchBadge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  matchCaption: {
    marginTop: WANTED_TOKENS.spacing.s2,
    ...typeStyle('caption2'),
  },
  agreementBox: {
    marginTop: WANTED_TOKENS.spacing.s6,
    borderRadius: WANTED_TOKENS.radius.r8,
    borderWidth: 1,
    overflow: 'hidden',
  },
  agreementHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s3,
    minHeight: 56,
    paddingVertical: 14,
    paddingHorizontal: WANTED_TOKENS.spacing.s4,
  },
  agreementHeaderLabel: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 22,
    fontFamily: weightToFontFamily('700'),
  },
  agreementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingVertical: 2,
    paddingLeft: WANTED_TOKENS.spacing.s4,
    paddingRight: WANTED_TOKENS.spacing.s1,
  },
  agreementCheckArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: WANTED_TOKENS.spacing.s3,
  },
  agreementLabel: {
    flexShrink: 1,
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontFamily: weightToFontFamily('500'),
  },
  agreementDetail: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    marginTop: 'auto',
    paddingTop: WANTED_TOKENS.spacing.s6,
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
    fontSize: 16,
    lineHeight: 22,
    fontFamily: weightToFontFamily('700'),
  },
});

export default SignupStep2Screen;
