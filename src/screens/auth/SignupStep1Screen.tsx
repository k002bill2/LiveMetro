/**
 * SignupStep1Screen — 회원가입 1/3 (휴대전화 인증).
 *
 * Two internal phases driven by `phase` state:
 *   - 'input': phone + 번호 제공·이용 동의(필수) → "인증 요청" CTA
 *   - 'otp':   6-digit OTP entry with countdown + resend → "인증" → SignupStep2 (RootNavigator 가 전환)
 *
 * 인증은 Firebase 전화 인증(AuthContext 의 signInWithPhoneNumber)이 처리한다.
 * 번호가 Google 로 넘어가므로 동의 전에는 인증을 요청하지 않는다.
 * 동의 여부는 이 화면의 상태로만 두며, 동의 시각을 서버에 남기지 않는다.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import {
  Alert,
  Animated,
  Easing,
  KeyboardAvoidingView,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputKeyPressEventData,
  TextInputSelectionChangeEventData,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RecaptchaVerifierHandle, RecaptchaVerifierModal } from '@/components/auth/recaptcha/RecaptchaVerifierModal';
import { ArrowRight, Smartphone } from 'lucide-react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';

import { WANTED_TOKENS, typeStyle, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';
import { useShouldReduceMotion } from '@/contexts/AccessibilityContext';
import { SignupHeader } from '@/components/auth/SignupHeader';
import { CheckBox } from '@/screens/auth/SignupStep2Screen';
import { RootStackParamList } from '@/navigation/RootNavigator';
import { useAuth } from '@/services/auth/AuthContext';
import { firebaseConfig } from '@/services/firebase/config';
import { toE164KR } from '@/utils/phoneFormat';
import { distributeOtpDigits, extractInsertedDigits, OtpCellSelection } from '@/screens/auth/otpInput';
import { useSmsUserConsent } from '@/hooks/useSmsUserConsent';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Phase = 'input' | 'otp';

const CONSENT_ROWS: readonly { label: string; value: string }[] = [
  { label: '받는 곳', value: 'Google' },
  { label: '항목', value: '휴대전화번호' },
  { label: '목적', value: '인증 문자 발송과 로그인, Google 서비스 전반의 스팸·악용 방지' },
  {
    label: '보관',
    value: '로그인 계정의 번호는 탈퇴할 때 삭제해요. Google이 스팸 방지용으로 보관하는 기간은 확인되지 않았어요.',
  },
];

const OTP_LENGTH = 6;
const OTP_TIMEOUT_SECONDS = 168; // 02:48

const formatPhone = (digits: string): string => {
  if (digits.length <= 3) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7, 11)}`;
};

const maskPhone = (digits: string): string => {
  if (digits.length < 11) return formatPhone(digits);
  return `${digits.slice(0, 3)}-****-${digits.slice(7, 11)}`;
};

const formatTimer = (seconds: number): string => {
  const mm = Math.floor(seconds / 60).toString().padStart(2, '0');
  const ss = (seconds % 60).toString().padStart(2, '0');
  return `${mm}:${ss}`;
};

interface PhoneConsentBoxProps {
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
  onOpenPolicy: () => void;
}

const PhoneConsentBox: React.FC<PhoneConsentBoxProps> = ({ checked, disabled, onToggle, onOpenPolicy }) => {
  const semantic = useSemanticTokens();
  return (
    <View
      style={[styles.consentBox, { backgroundColor: semantic.bgBase, borderColor: semantic.lineSubtle }]}
      testID="phone-consent-box"
    >
      <Pressable
        onPress={onToggle}
        disabled={disabled}
        accessibilityRole="checkbox"
        accessibilityLabel="필수 휴대전화번호 제공·이용 동의"
        accessibilityState={{ checked, disabled }}
        style={[styles.consentHeader, { backgroundColor: semantic.bgSubtle }]}
        testID="phone-consent-checkbox"
      >
        <CheckBox
          checked={checked}
          primary={semantic.primaryNormal}
          subtle={semantic.lineNormal}
          base={semantic.bgBase}
          mark={semantic.labelOnColor}
        />
        <Text style={[styles.consentHeaderLabel, { color: semantic.labelStrong }]}>
          <Text style={{ color: semantic.primaryNormal }}>(필수)</Text> 휴대전화번호 제공·이용 동의
        </Text>
      </Pressable>
      <View style={styles.consentBody}>
        {CONSENT_ROWS.map((row) => (
          <View key={row.label} style={styles.consentRow} accessible>
            <Text style={[styles.consentText, styles.consentRowLabel, { color: semantic.labelAlt }]}>
              {row.label}
            </Text>
            <Text style={[styles.consentText, styles.consentRowValue, { color: semantic.labelNormal }]}>
              {row.value}
            </Text>
          </View>
        ))}
        <Text style={[styles.consentText, { color: semantic.labelAlt }]}>
          동의하지 않아도 되지만, 휴대전화로는 가입할 수 없어요. 간편 로그인은 이용할 수 있어요.
        </Text>
        <Pressable
          onPress={onOpenPolicy}
          accessibilityRole="link"
          accessibilityLabel="개인정보처리방침 보기"
          style={styles.consentLink}
          testID="phone-consent-policy-link"
        >
          <Text style={[styles.consentLinkLabel, { color: semantic.primaryNormal }]}>
            개인정보처리방침 보기
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

export const SignupStep1Screen: React.FC = () => {
  const semantic = useSemanticTokens();
  const navigation = useNavigation<Nav>();
  const { requestPhoneVerification, confirmPhoneCode } = useAuth();

  const [phase, setPhase] = useState<Phase>('input');
  const [requesting, setRequesting] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const [phone, setPhone] = useState('');
  const [phoneConsented, setPhoneConsented] = useState(false);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  // #378: 인증번호 요청·재전송마다 증가 → SMS User Consent 수신 대기를 다시 시작한다.
  const [otpSession, setOtpSession] = useState(0);
  const [smsListenActive, setSmsListenActive] = useState(false);
  const [otpRequest, setOtpRequest] = useState<{ kind: 'initial' | 'resend'; phone: string } | null>(null);
  const [pendingSmsCode, setPendingSmsCode] = useState<string | null>(null);

  const [otpDigits, setOtpDigits] = useState<string[]>(() => Array(OTP_LENGTH).fill(''));
  const [secondsLeft, setSecondsLeft] = useState(OTP_TIMEOUT_SECONDS);
  const otpRefs = useRef<(TextInput | null)[]>(Array(OTP_LENGTH).fill(null));
  // 칸별 [최근, 그 직전] 선택. Android 는 변경 후 선택이 먼저 올 수 있어 직전 것도 보관한다.
  const otpSelectionsRef = useRef<[OtpCellSelection | null, OtpCellSelection | null][]>(
    Array.from({ length: OTP_LENGTH }, () => [null, null]),
  );
  // #379 FIX2: 칸별 "포커스 후 첫 선택 이벤트 재선택 1회" 플래그 (onFocus 설정, 첫 선택 이벤트·onBlur 에서 해제).
  const otpReselectPendingRef = useRef<boolean[]>(Array(OTP_LENGTH).fill(false));
  const recordOtpSelection = useCallback((index: number, sel: OtpCellSelection) => {
    const [latest] = otpSelectionsRef.current[index] ?? [null, null];
    otpSelectionsRef.current[index] = [sel, latest];
  }, []);
  const recaptchaRef = useRef<RecaptchaVerifierHandle>(null);

  const shouldReduceMotion = useShouldReduceMotion();
  const cursorOpacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (phase !== 'otp') return undefined;
    // Reduce motion: keep the cursor fully visible (no blink) instead of looping.
    if (shouldReduceMotion) {
      cursorOpacity.setValue(1);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(cursorOpacity, {
          toValue: 0,
          duration: 500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(cursorOpacity, {
          toValue: 1,
          duration: 500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, cursorOpacity, shouldReduceMotion]);

  useEffect(() => {
    if (phase !== 'otp') return undefined;
    const id = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [phase]);

  const isInputComplete = phone.length === 11 && phoneConsented;

  const isOtpComplete = useMemo(() => otpDigits.every((d) => d.length === 1), [otpDigits]);

  const beginOtpRequest = useCallback((kind: 'initial' | 'resend'): void => {
    setRequesting(true);
    setPendingSmsCode(null);
    setOtpDigits(Array(OTP_LENGTH).fill(''));
    otpSelectionsRef.current = Array.from({ length: OTP_LENGTH }, () => [null, null]);
    otpReselectPendingRef.current = Array(OTP_LENGTH).fill(false);
    setOtpSession((n) => n + 1);
    setSmsListenActive(true);
    setOtpRequest({ kind, phone });
  }, [phone]);

  const handleRequestOtp = useCallback((): void => {
    if (!phoneConsented || !isInputComplete || requesting) return;
    if (!recaptchaRef.current) {
      Alert.alert('오류', '인증 모듈을 초기화하지 못했습니다. 잠시 후 다시 시도해주세요.');
      return;
    }
    beginOtpRequest('initial');
  }, [phoneConsented, isInputComplete, requesting, beginOtpRequest]);

  const handleResend = useCallback((): void => {
    if (!recaptchaRef.current || requesting || verifying) return;
    beginOtpRequest('resend');
  }, [requesting, verifying, beginOtpRequest]);

  // 요청 Promise보다 먼저 도착한 코드도 OTP 단계까지 보관한다. 자동 제출은 하지 않는다.
  const handleSmsCode = useCallback(
    (code: string): void => {
      if (verifying) return;
      setPendingSmsCode(code);
    },
    [verifying],
  );
  useSmsUserConsent(smsListenActive, handleSmsCode, otpSession, OTP_LENGTH);

  // 훅의 수신 시작 effect 다음에 발송한다. 성공 시 세션을 바꾸거나 재시작하지 않는다.
  useEffect(() => {
    if (otpRequest === null) return undefined;
    const verifier = recaptchaRef.current;
    if (!verifier) {
      setSmsListenActive(false);
      setOtpRequest(null);
      setRequesting(false);
      return undefined;
    }
    let cancelled = false;
    const send = async (): Promise<void> => {
      try {
        const id = await requestPhoneVerification(toE164KR(otpRequest.phone), verifier);
        if (cancelled) return;
        setVerificationId(id);
        setSecondsLeft(OTP_TIMEOUT_SECONDS);
        setPhase('otp');
        // 재전송은 칸이 비워지므로 첫 칸으로 포커스를 되돌린다. 보관 코드가 있으면 아래 effect가 마지막 칸으로 옮긴다.
        if (otpRequest.kind === 'resend') otpRefs.current[0]?.focus();
      } catch (err) {
        if (cancelled) return;
        setSmsListenActive(false);
        setPendingSmsCode(null);
        Alert.alert(otpRequest.kind === 'initial' ? '인증 요청 실패' : '재전송 실패',
          err instanceof Error ? err.message : '잠시 후 다시 시도해주세요.');
      } finally {
        if (!cancelled) {
          setOtpRequest(null);
          setRequesting(false);
        }
      }
    };
    void send();
    return () => { cancelled = true; };
  }, [otpRequest, requestPhoneVerification]);

  useEffect(() => {
    if (phase !== 'otp' || requesting || verifying || pendingSmsCode === null) return;
    setOtpDigits([...distributeOtpDigits(Array(OTP_LENGTH).fill(''), 0, pendingSmsCode).cells]);
    setPendingSmsCode(null);
    otpSelectionsRef.current = Array.from({ length: OTP_LENGTH }, () => [null, null]);
    otpReselectPendingRef.current = Array(OTP_LENGTH).fill(false);
    otpRefs.current[OTP_LENGTH - 1]?.focus();
  }, [phase, requesting, verifying, pendingSmsCode]);

  const handleOtpChange = useCallback((index: number, value: string) => {
    const digits = value.replace(/[^0-9]/g, '');
    const current = otpDigits[index] ?? '';
    // #379: 값만으로는 "기존 숫자가 선택된 채 붙여넣기"와 "기존 숫자 뒤에 입력"을 구분할 수 없다.
    // 직전 선택(onSelectionChange 기록)으로 실제 삽입 문자열을 복원하고, 기록이 없거나
    // 믿을 수 없으면 커서 끝을 가정한다. 한 번 쓴 선택은 버린다(다음 변경에 재사용 금지).
    const [latest, earlier] = otpSelectionsRef.current[index] ?? [null, null];
    const inserted = extractInsertedDigits(current, digits, latest, earlier);
    otpSelectionsRef.current[index] = [null, null];
    // SMS 자동완성·전체 코드 붙여넣기(≥6자리)는 첫 칸부터, 부분 붙여넣기는 현재 칸부터 뒤로 분배한다.
    const { focusIndex } = distributeOtpDigits(otpDigits, index, inserted);
    setOtpDigits((prev) => [...distributeOtpDigits(prev, index, inserted).cells]);
    if (focusIndex !== null) {
      otpRefs.current[focusIndex]?.focus();
    }
  }, [otpDigits]);

  const handleOtpSelectionChange = useCallback(
    (index: number, e: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => {
      const { start, end } = e.nativeEvent.selection;
      const current = otpDigits[index] ?? '';
      const reselect = otpReselectPendingRef.current[index] === true;
      otpReselectPendingRef.current[index] = false;
      // #379 FIX2: 포커스 후 첫 선택이 접힌 커서면(iOS 탭 caret 배치가 onFocus 전체 선택을 덮음)
      // 네이티브 선택 자체를 전체 선택으로 되돌린다 → 붙여넣기가 OS 에서도 교체로 처리된다.
      // 1회 한정: 이후 선택 이벤트(사용자 커서 이동)는 그대로 기록한다.
      if (reselect && start === end && current.length > 0) {
        otpRefs.current[index]?.setSelection?.(0, current.length);
        recordOtpSelection(index, { start: 0, end: current.length, value: current });
        return;
      }
      recordOtpSelection(index, { start, end, value: current });
    },
    [otpDigits, recordOtpSelection],
  );

  // #379: iOS Fabric 은 사용자 탭 포커스에서 selectTextOnFocus 를 적용하지 않는다 → 직접 선택한다.
  // JS 에서 건 선택은 onSelectionChange 로 돌아오지 않으므로(iOS _comingFromJS) 기록도 직접 남긴다.
  const handleOtpFocus = useCallback(
    (index: number) => {
      const current = otpDigits[index] ?? '';
      otpReselectPendingRef.current[index] = true;
      if (!current) return;
      // jest mock·웹 구현에는 setSelection 이 없을 수 있다 → 있을 때만 호출(선택 기록은 그대로 남긴다).
      otpRefs.current[index]?.setSelection?.(0, current.length);
      recordOtpSelection(index, { start: 0, end: current.length, value: current });
    },
    [otpDigits, recordOtpSelection],
  );

  const handleOtpBlur = useCallback((index: number) => {
    otpReselectPendingRef.current[index] = false;
  }, []);

  const handleOtpKeyPress = useCallback(
    (index: number, e: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
      const { key } = e.nativeEvent;
      if (key === 'Backspace' && !otpDigits[index] && index > 0) {
        otpRefs.current[index - 1]?.focus();
        return;
      }
      // #379 FIX3: 선택된 숫자 위에 같은 숫자를 치면 Android 는 텍스트 불변이라 onChangeText 를 내지 않는다
      // → 키 입력으로 다음 칸 이동을 보장한다. changeText 가 함께 오는 플랫폼도 같은 칸(index+1)을 focus → 멱등.
      if (/^[0-9]$/.test(key) && key === otpDigits[index] && index + 1 < OTP_LENGTH) {
        otpRefs.current[index + 1]?.focus();
      }
    },
    [otpDigits],
  );

  const handleVerify = useCallback(async () => {
    if (!isOtpComplete || verifying || !verificationId) return;
    setVerifying(true);
    try {
      await confirmPhoneCode(verificationId, otpDigits.join(''));
      // signInWithCredential succeeded inside the handler. The
      // onAuthStateChanged listener will flip user → truthy and the
      // RootNavigator will route to SignupStep2 (계정 정보 + 약관 동의)
      // because phone-only users still need to accept terms (정통망법 +
      // 개인정보보호법 §22-2). Email/nickname/password are optional in
      // SignupStep2 — users can add them now or link later from Settings.
    } catch (err) {
      Alert.alert('인증 실패', err instanceof Error ? err.message : '인증번호를 다시 확인해주세요.');
    } finally {
      setVerifying(false);
    }
  }, [isOtpComplete, verifying, verificationId, otpDigits, confirmPhoneCode]);

  const handleBack = useCallback(() => {
    setSmsListenActive(false);
    setPendingSmsCode(null);
    setOtpRequest(null);
    setRequesting(false);
    if (phase === 'otp') {
      setPhase('input');
      return;
    }
    if (navigation.canGoBack()) navigation.goBack();
  }, [phase, navigation]);

  const togglePhoneConsent = useCallback(() => setPhoneConsented((prev) => !prev), []);
  const openPrivacyPolicy = useCallback(() => navigation.navigate('PrivacyPolicy'), [navigation]);

  const primaryStyle = useCallback(
    (enabled: boolean): ViewStyle => ({
      height: 56,
      borderRadius: WANTED_TOKENS.radius.r8,
      backgroundColor: enabled ? semantic.primaryNormal : semantic.lineSubtle,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: WANTED_TOKENS.spacing.s6,
    }),
    [semantic.primaryNormal, semantic.lineSubtle],
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: semantic.bgBase }]} testID="signup-step1">
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <SignupHeader currentStep={1} onBack={handleBack} />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {phase === 'input' ? (
            <>
              <Text
                style={[styles.stepCaption, { color: semantic.primaryNormal }]}
                testID="signup-step1-step-caption"
              >
                STEP 1 / 3
              </Text>
              <Text
                style={[styles.title, { color: semantic.labelStrong }]}
                testID="signup-step1-title"
              >
                휴대전화 인증
              </Text>
              <Text style={[styles.subtitle, { color: semantic.labelAlt }]}>
                휴대폰 번호로 인증을 진행해요.{'\n'}입력하신 번호는 가입과 로그인에 사용해요.
              </Text>

              <View style={styles.field}>
                <View style={styles.fieldHeader}>
                  <Text style={[styles.inputLabel, styles.fieldHeaderLabel, { color: semantic.labelNeutral }]}>
                    휴대폰 번호
                  </Text>
                  <Text style={[styles.fieldHint, { color: semantic.labelAlt }]}>
                    {"' - ' 없이 입력"}
                  </Text>
                </View>
                <View
                  style={[
                    styles.inputRow,
                    { borderColor: semantic.lineNormal, backgroundColor: semantic.bgBase },
                  ]}
                >
                  <Smartphone size={18} color={semantic.labelAlt} strokeWidth={2} />
                  <TextInput
                    testID="phone-input"
                    value={phone}
                    onChangeText={(v) => setPhone(v.replace(/[^0-9]/g, '').slice(0, 11))}
                    placeholder="01012345678"
                    placeholderTextColor={semantic.labelAlt}
                    keyboardType="number-pad"
                    style={[styles.inputInside, { color: semantic.labelNormal }]}
                  />
                </View>
              </View>

              <PhoneConsentBox
                checked={phoneConsented}
                disabled={requesting}
                onToggle={togglePhoneConsent}
                onOpenPolicy={openPrivacyPolicy}
              />

              <View style={styles.spacer} />
              <TouchableOpacity
                testID="request-otp-button"
                style={[styles.primaryRow, primaryStyle(isInputComplete && !requesting), styles.ctaLg]}
                disabled={!isInputComplete || requesting}
                onPress={handleRequestOtp}
                accessibilityRole="button"
                accessibilityLabel="인증 요청"
              >
                <Text
                  style={[
                    styles.primaryLabel,
                    {
                      color: isInputComplete ? semantic.labelOnColor : semantic.labelAlt,
                      fontFamily: weightToFontFamily('700'),
                    },
                  ]}
                >
                  {requesting ? '요청 중…' : '인증 요청'}
                </Text>
                {!requesting && isInputComplete && (
                  <ArrowRight size={18} color={semantic.labelOnColor} strokeWidth={2.4} />
                )}
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text
                style={[styles.title, { color: semantic.labelStrong }]}
                testID="otp-title"
              >
                인증번호 입력
              </Text>
              <Text style={[styles.subtitle, { color: semantic.labelAlt }]}>
                {maskPhone(phone)}로 6자리 인증번호를 보냈어요
              </Text>

              <View style={styles.otpRow} testID="otp-row">
                {otpDigits.map((digit, idx) => {
                  const isCursor = !digit && idx === otpDigits.findIndex((d) => !d);
                  return (
                    <View key={idx} style={styles.otpCellWrapper}>
                      <TextInput
                        testID={`otp-cell-${idx}`}
                        ref={(r) => {
                          otpRefs.current[idx] = r;
                        }}
                        value={digit}
                        onChangeText={(v) => handleOtpChange(idx, v)}
                        onKeyPress={(e) => handleOtpKeyPress(idx, e)}
                        onSelectionChange={(e) => handleOtpSelectionChange(idx, e)}
                        onFocus={() => handleOtpFocus(idx)}
                        onBlur={() => handleOtpBlur(idx)}
                        keyboardType="number-pad"
                        // maxLength 1 이면 OS 가 자동완성한 6자리를 1자리로 잘라버린다. +1 은 채워진 칸에 붙여넣을 때 기존 숫자 몫.
                        maxLength={OTP_LENGTH + 1}
                        // #379: Android 는 탭 포커스 포함 기존 값을 선택한다(네이티브 setSelectAllOnFocus). iOS 탭 경로는 handleOtpFocus 가 맡는다.
                        selectTextOnFocus
                        textContentType="oneTimeCode"
                        autoComplete="sms-otp"
                        style={[
                          styles.otpCell,
                          {
                            color: semantic.labelStrong,
                            borderColor: digit ? semantic.primaryNormal : semantic.lineNormal,
                            backgroundColor: semantic.bgBase,
                            fontFamily: weightToFontFamily('800'),
                          },
                        ]}
                      />
                      {isCursor ? (
                        <Animated.View
                          style={[
                            styles.otpCursor,
                            { backgroundColor: semantic.primaryNormal, opacity: cursorOpacity },
                          ]}
                          pointerEvents="none"
                        />
                      ) : null}
                    </View>
                  );
                })}
              </View>

              <View style={styles.timerRow}>
                <Text style={[styles.timer, { color: semantic.primaryNormal }]}>
                  {formatTimer(secondsLeft)}
                </Text>
                <TouchableOpacity
                  testID="resend-button"
                  onPress={handleResend}
                  disabled={secondsLeft > 0}
                  accessibilityRole="button"
                  accessibilityLabel="인증번호 재전송"
                >
                  <Text
                    style={[
                      styles.resendLabel,
                      {
                        color: secondsLeft > 0 ? semantic.labelAlt : semantic.primaryNormal,
                      },
                    ]}
                  >
                    재전송
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                testID="verify-button"
                style={[primaryStyle(isOtpComplete && !verifying), styles.ctaLg]}
                disabled={!isOtpComplete || verifying}
                onPress={handleVerify}
                accessibilityRole="button"
                accessibilityLabel="인증 확인"
              >
                <Text
                  style={[
                    styles.primaryLabel,
                    {
                      color: isOtpComplete ? semantic.labelOnColor : semantic.labelAlt,
                      fontFamily: weightToFontFamily('700'),
                    },
                  ]}
                >
                  {verifying ? '인증 중…' : '인증'}
                </Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      <RecaptchaVerifierModal
        ref={recaptchaRef}
        firebaseConfig={firebaseConfig}
        languageCode="ko"
        title="reCAPTCHA 본인 확인"
        cancelLabel="취소"
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  body: {
    flexGrow: 1,
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingBottom: WANTED_TOKENS.spacing.s6,
  },
  stepCaption: {
    marginTop: WANTED_TOKENS.spacing.s3,
    ...typeStyle('caption2', '700'),
  },
  title: {
    ...typeStyle('title2'),
    marginTop: WANTED_TOKENS.spacing.s2,
  },
  subtitle: {
    marginTop: WANTED_TOKENS.spacing.s2,
    ...typeStyle('body2'),
    // design lead = 15/24 (off-scale) → body2 16/24
    fontSize: MIN_FONT_SIZE,
  },
  fieldHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: WANTED_TOKENS.spacing.s2,
  },
  fieldHint: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontWeight: '500',
    fontFamily: weightToFontFamily('500'),
  },
  inputRow: {
    height: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    borderWidth: 1,
    paddingHorizontal: WANTED_TOKENS.spacing.s4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s2,
  },
  inputInside: {
    flex: 1,
    fontSize: MIN_FONT_SIZE,
    fontFamily: weightToFontFamily('500'),
    paddingVertical: 0,
  },
  spacer: {
    flex: 1,
    minHeight: WANTED_TOKENS.spacing.s4,
  },
  consentBox: {
    marginTop: WANTED_TOKENS.spacing.s6,
    borderRadius: WANTED_TOKENS.radius.r8,
    borderWidth: 1,
    overflow: 'hidden',
  },
  consentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s3,
    minHeight: 56,
    paddingVertical: 14,
    paddingHorizontal: WANTED_TOKENS.spacing.s4,
  },
  consentHeaderLabel: {
    flex: 1,
    fontSize: MIN_FONT_SIZE,
    lineHeight: 22,
    fontFamily: weightToFontFamily('700'),
  },
  consentBody: {
    paddingTop: WANTED_TOKENS.spacing.s4,
    paddingBottom: WANTED_TOKENS.spacing.s1,
    paddingHorizontal: WANTED_TOKENS.spacing.s4,
    gap: WANTED_TOKENS.spacing.s2,
  },
  consentRow: {
    flexDirection: 'row',
    gap: WANTED_TOKENS.spacing.s2,
  },
  consentText: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 21,
    fontFamily: weightToFontFamily('500'),
  },
  consentRowLabel: {
    width: 56,
  },
  consentRowValue: {
    flex: 1,
  },
  consentLink: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  consentLinkLabel: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 21,
    fontFamily: weightToFontFamily('700'),
    textDecorationLine: 'underline',
  },
  primaryRow: {
    flexDirection: 'row',
    gap: WANTED_TOKENS.spacing.s2,
  },
  ctaLg: {
    height: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    marginTop: WANTED_TOKENS.spacing.s4,
  },
  field: {
    marginTop: WANTED_TOKENS.spacing.s5,
  },
  inputLabel: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
    marginBottom: WANTED_TOKENS.spacing.s2,
  },
  fieldHeaderLabel: {
    marginBottom: 0,
  },
  primaryLabel: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
  },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: WANTED_TOKENS.spacing.s8,
  },
  otpCellWrapper: {
    width: 48,
    height: 56,
    position: 'relative',
  },
  otpCell: {
    width: 48,
    height: 56,
    borderRadius: WANTED_TOKENS.radius.r6,
    borderWidth: 1.5,
    textAlign: 'center',
    fontSize: 24,
    fontWeight: '800',
    fontFamily: weightToFontFamily('800'),
  },
  otpCursor: {
    position: 'absolute',
    width: 2,
    height: 28,
    top: 14,
    left: 23,
    borderRadius: 1,
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: WANTED_TOKENS.spacing.s5,
  },
  timer: {
    fontSize: MIN_FONT_SIZE,
    fontWeight: '800',
    fontFamily: weightToFontFamily('800'),
  },
  resendLabel: {
    fontSize: MIN_FONT_SIZE,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
    textDecorationLine: 'underline',
  },
});

export default SignupStep1Screen;
