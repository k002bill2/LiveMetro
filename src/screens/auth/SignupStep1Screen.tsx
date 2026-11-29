/**
 * SignupStep1Screen — 회원가입 1/3 (NICE 본인 인증, UI mock).
 *
 * Two internal phases driven by `phase` state:
 *   - 'input': carrier (3×2 grid) + name + phone + birth → "인증 요청" CTA
 *   - 'otp':   6-digit OTP entry with countdown + resend → "인증" → SignUp
 *
 * Pure UI mock — no NICE SDK integration. The backend stub remains a
 * follow-up phase (decision in plan: src/services/auth/niceAuth.ts deferred).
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
import { ArrowRight, Calendar, ShieldCheck, Smartphone, User } from 'lucide-react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';

import { WANTED_TOKENS, weightToFontFamily } from '@/styles/modernTheme';
import { useTheme } from '@/services/theme/themeContext';
import { useShouldReduceMotion } from '@/contexts/AccessibilityContext';
import { SignupHeader } from '@/components/auth/SignupHeader';
import { RootStackParamList } from '@/navigation/RootNavigator';
import { useAuth } from '@/services/auth/AuthContext';
import { firebaseConfig } from '@/services/firebase/config';
import { toE164KR } from '@/utils/phoneFormat';
import { distributeOtpDigits, extractInsertedDigits, OtpCellSelection } from '@/screens/auth/otpInput';
import { useSmsUserConsent } from '@/hooks/useSmsUserConsent';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Phase = 'input' | 'otp';

interface Carrier {
  id: string;
  label: string;
  isMvno: boolean;
}

const CARRIERS: readonly Carrier[] = [
  { id: 'skt', label: 'SKT', isMvno: false },
  { id: 'kt', label: 'KT', isMvno: false },
  { id: 'lgu', label: 'LG U+', isMvno: false },
  { id: 'mvno-skt', label: 'SKT 알뜰폰', isMvno: true },
  { id: 'mvno-kt', label: 'KT 알뜰폰', isMvno: true },
  { id: 'mvno-lgu', label: 'LG 알뜰폰', isMvno: true },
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

export const SignupStep1Screen: React.FC = () => {
  const { isDark } = useTheme();
  const semantic = useSemanticTokens();
  const navigation = useNavigation<Nav>();
  const { requestPhoneVerification, confirmPhoneCode } = useAuth();

  const [phase, setPhase] = useState<Phase>('input');
  const [requesting, setRequesting] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const [carrierId, setCarrierId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [birth, setBirth] = useState('');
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

  const isInputComplete = useMemo(
    () => Boolean(carrierId) && name.trim().length > 0 && phone.length === 11 && birth.length === 6,
    [carrierId, name, phone, birth],
  );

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
    if (!isInputComplete || requesting) return;
    if (!recaptchaRef.current) {
      Alert.alert('오류', '인증 모듈을 초기화하지 못했습니다. 잠시 후 다시 시도해주세요.');
      return;
    }
    beginOtpRequest('initial');
  }, [isInputComplete, requesting, beginOtpRequest]);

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
                style={[styles.stepCaption, { color: semantic.primaryNormal, fontFamily: weightToFontFamily('800') }]}
                testID="signup-step1-step-caption"
              >
                STEP 1 / 3
              </Text>
              <Text
                style={[styles.title, { color: semantic.labelStrong, fontFamily: weightToFontFamily('800') }]}
                testID="signup-step1-title"
              >
                본인 인증
              </Text>
              <Text style={[styles.subtitle, { color: semantic.labelAlt, fontFamily: weightToFontFamily('500') }]}>
                휴대폰 번호로 인증을 진행해요.{'\n'}입력하신 번호는 본인 확인 외 사용되지 않아요.
              </Text>

              <Text
                style={[styles.sectionLabel, { color: semantic.labelNormal, fontFamily: weightToFontFamily('700') }]}
              >
                통신사
              </Text>
              <View style={styles.carrierGrid} testID="carrier-grid">
                {CARRIERS.map((c) => {
                  const selected = carrierId === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      testID={`carrier-${c.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${c.label} 선택`}
                      onPress={() => setCarrierId(c.id)}
                      style={styles.carrierColumn}
                    >
                      <View
                        style={[
                          styles.carrierBox,
                          {
                            borderColor: selected ? semantic.primaryNormal : semantic.lineSubtle,
                            borderWidth: selected ? 2 : 1,
                            backgroundColor: selected
                              ? (isDark ? 'rgba(51,133,255,0.14)' : 'rgba(0,102,255,0.06)')
                              : semantic.bgSubtle,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.carrierLabel,
                            {
                              color: selected ? semantic.primaryNormal : semantic.labelStrong,
                              fontFamily: weightToFontFamily(selected ? '700' : '600'),
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {c.label}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.field}>
                <Text style={[styles.inputLabel, { color: semantic.labelNormal, fontFamily: weightToFontFamily('700') }]}>
                  이름
                </Text>
                <View
                  style={[
                    styles.inputRow,
                    { borderColor: semantic.lineSubtle, backgroundColor: semantic.bgBase },
                  ]}
                >
                  <User size={18} color={semantic.labelAlt} strokeWidth={2} />
                  <TextInput
                    testID="name-input"
                    value={name}
                    onChangeText={setName}
                    placeholder="이지수"
                    placeholderTextColor={semantic.labelAlt}
                    style={[styles.inputInside, { color: semantic.labelStrong }]}
                    autoCapitalize="words"
                  />
                </View>
              </View>

              <View style={styles.field}>
                <View style={styles.fieldHeader}>
                  <Text style={[styles.inputLabel, { color: semantic.labelNormal, fontFamily: weightToFontFamily('700') }]}>
                    휴대폰 번호
                  </Text>
                  <Text style={[styles.fieldHint, { color: semantic.labelAlt, fontFamily: weightToFontFamily('500') }]}>
                    {"' - ' 없이 입력"}
                  </Text>
                </View>
                <View
                  style={[
                    styles.inputRow,
                    { borderColor: semantic.lineSubtle, backgroundColor: semantic.bgBase },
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
                    style={[styles.inputInside, { color: semantic.labelStrong }]}
                  />
                  <TouchableOpacity
                    testID="phone-inline-request"
                    onPress={handleRequestOtp}
                    disabled={!isInputComplete || requesting}
                    accessibilityRole="button"
                    accessibilityLabel="인증 요청 (인라인)"
                    style={[
                      styles.inlineButton,
                      {
                        backgroundColor: isInputComplete && !requesting
                          ? semantic.primaryNormal
                          : semantic.lineSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.inlineButtonLabel,
                        {
                          color: isInputComplete && !requesting ? semantic.labelOnColor : semantic.labelAlt,
                          fontFamily: weightToFontFamily('700'),
                        },
                      ]}
                    >
                      인증 요청
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.field}>
                <Text style={[styles.inputLabel, { color: semantic.labelNormal, fontFamily: weightToFontFamily('700') }]}>
                  생년월일
                </Text>
                <View
                  style={[
                    styles.inputRow,
                    { borderColor: semantic.lineSubtle, backgroundColor: semantic.bgBase },
                  ]}
                >
                  <Calendar size={18} color={semantic.labelAlt} strokeWidth={2} />
                  <TextInput
                    testID="birth-input"
                    value={birth}
                    onChangeText={(v) => setBirth(v.replace(/[^0-9]/g, '').slice(0, 6))}
                    placeholder="950813"
                    placeholderTextColor={semantic.labelAlt}
                    keyboardType="number-pad"
                    maxLength={6}
                    style={[styles.inputInside, { color: semantic.labelStrong }]}
                  />
                </View>
              </View>

              <View
                style={[
                  styles.infoCard,
                  { backgroundColor: semantic.bgSubtle, borderColor: semantic.lineSubtle },
                ]}
                testID="signup-step1-info-card"
              >
                <ShieldCheck size={16} color={semantic.labelAlt} strokeWidth={2} />
                <Text
                  style={[styles.infoText, { color: semantic.labelAlt, fontFamily: weightToFontFamily('500') }]}
                >
                  본인 인증은 NICE 평가정보를 통해 처리되며,{'\n'}입력하신 정보는 LiveMetro에 저장되지 않아요.
                </Text>
              </View>

              <TouchableOpacity
                testID="request-otp-button"
                style={[styles.primaryRow, primaryStyle(isInputComplete && !requesting)]}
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
                      fontFamily: weightToFontFamily('800'),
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
                style={[styles.title, { color: semantic.labelStrong, fontFamily: weightToFontFamily('800') }]}
                testID="otp-title"
              >
                인증번호 입력
              </Text>
              <Text style={[styles.subtitle, { color: semantic.labelAlt, fontFamily: weightToFontFamily('500') }]}>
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
                            borderColor: digit ? semantic.primaryNormal : semantic.lineSubtle,
                            backgroundColor: semantic.bgBase,
                            fontFamily: weightToFontFamily('700'),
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
                <Text style={[styles.timer, { color: semantic.primaryNormal, fontFamily: weightToFontFamily('700') }]}>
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
                        fontFamily: weightToFontFamily('600'),
                      },
                    ]}
                  >
                    재전송
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                testID="verify-button"
                style={primaryStyle(isOtpComplete && !verifying)}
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
                      fontFamily: weightToFontFamily('800'),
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
    paddingHorizontal: WANTED_TOKENS.spacing.s6,
    paddingBottom: WANTED_TOKENS.spacing.s8,
  },
  stepCaption: {
    marginTop: WANTED_TOKENS.spacing.s4,
    fontSize: 12,
    letterSpacing: 0.44,
    textTransform: 'uppercase',
    fontWeight: '800',
    fontFamily: weightToFontFamily('800'),
  },
  title: {
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.6,
    fontWeight: '800',
    fontFamily: weightToFontFamily('800'),
    marginTop: WANTED_TOKENS.spacing.s2,
  },
  subtitle: {
    marginTop: WANTED_TOKENS.spacing.s2,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '500',
    fontFamily: weightToFontFamily('500'),
  },
  fieldHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: WANTED_TOKENS.spacing.s2,
  },
  fieldHint: {
    fontSize: 12,
    fontWeight: '500',
    fontFamily: weightToFontFamily('500'),
  },
  inputRow: {
    height: 52,
    borderRadius: WANTED_TOKENS.radius.r6,
    borderWidth: 1,
    paddingHorizontal: WANTED_TOKENS.spacing.s4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s2,
  },
  inputInside: {
    flex: 1,
    fontSize: WANTED_TOKENS.type.body1.size,
    paddingVertical: 0,
  },
  inlineButton: {
    height: 32,
    paddingHorizontal: WANTED_TOKENS.spacing.s3,
    borderRadius: WANTED_TOKENS.radius.r4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineButtonLabel: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: WANTED_TOKENS.spacing.s2,
    marginTop: WANTED_TOKENS.spacing.s5,
    paddingVertical: WANTED_TOKENS.spacing.s3,
    paddingHorizontal: WANTED_TOKENS.spacing.s4,
    borderRadius: WANTED_TOKENS.radius.r6,
    borderWidth: 1,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
    fontFamily: weightToFontFamily('500'),
  },
  primaryRow: {
    flexDirection: 'row',
    gap: WANTED_TOKENS.spacing.s2,
  },
  sectionLabel: {
    marginTop: WANTED_TOKENS.spacing.s6,
    marginBottom: WANTED_TOKENS.spacing.s3,
    fontSize: WANTED_TOKENS.type.label1.size,
    fontWeight: '600',
    fontFamily: weightToFontFamily('600'),
  },
  carrierGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -WANTED_TOKENS.spacing.s1,
    marginVertical: -WANTED_TOKENS.spacing.s1,
  },
  carrierColumn: {
    width: '33.33%',
    padding: WANTED_TOKENS.spacing.s1,
  },
  carrierBox: {
    height: 56,
    borderRadius: WANTED_TOKENS.radius.r6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  carrierLabel: {
    fontSize: WANTED_TOKENS.type.label1.size,
    fontWeight: '600',
    fontFamily: weightToFontFamily('600'),
  },
  field: {
    marginTop: WANTED_TOKENS.spacing.s5,
  },
  inputLabel: {
    fontSize: WANTED_TOKENS.type.label1.size,
    fontWeight: '600',
    fontFamily: weightToFontFamily('600'),
    marginBottom: WANTED_TOKENS.spacing.s2,
  },
  primaryLabel: {
    fontSize: 16,
    fontWeight: '800',
    fontFamily: weightToFontFamily('800'),
  },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: WANTED_TOKENS.spacing.s8,
  },
  otpCellWrapper: {
    width: 48,
    height: 60,
    position: 'relative',
  },
  otpCell: {
    width: 48,
    height: 60,
    borderRadius: WANTED_TOKENS.radius.r6,
    borderWidth: 1.5,
    textAlign: 'center',
    fontSize: 24,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
  },
  otpCursor: {
    position: 'absolute',
    width: 2,
    height: 28,
    top: 16,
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
    fontSize: WANTED_TOKENS.type.body2.size,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
  },
  resendLabel: {
    fontSize: WANTED_TOKENS.type.label1.size,
    fontWeight: '600',
    fontFamily: weightToFontFamily('600'),
  },
});

export default SignupStep1Screen;
