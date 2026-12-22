/**
 * Settings Screen Component - Modern Design
 * User preferences and app configuration
 * Minimal grayscale design with black accent
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSemanticTokens } from '@/services/theme';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Switch,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronRight,
  TrainFront,
  Bell,
  Clock,
  Volume2,
  Globe,
  Moon,
  MapPin,
  LogIn,
  ScanFace,
  Fingerprint,
  HelpCircle,
  ShieldCheck,
  Info,
  LogOut,
  FileText,
  MessageCircle,
  Send,
  Wrench,
  Trash2,
  Activity,
} from 'lucide-react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useNavigation, NavigationProp } from '@react-navigation/native';

import { useAuth } from '../../services/auth/AuthContext';
import { useOnboarding } from '@/contexts/OnboardingContext';
import { AppStackParamList, ROOT_STACK_ID } from '@/navigation/types';
import { useI18n } from '../../services/i18n';
import { useTheme } from '../../services/theme';
import { WANTED_TOKENS, typeStyle, weightToFontFamily, type WantedSemanticTheme, MIN_FONT_SIZE } from '../../styles/modernTheme';
import { ScreenTitle } from '@/components/common/ScreenTitle';
import { SettingsStackParamList } from '@/navigation/types';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import {
  isBiometricAvailable,
  isBiometricLoginEnabled,
  getBiometricTypeName,
  reEnableBiometricLogin,
  disableBiometricLogin,
  hasStoredCredentials,
} from '../../services/auth/biometricService';
import { commuteLogService } from '@/services/pattern/commuteLogService';
import { deleteCommuteSettings } from '@/services/commute/commuteService';
import {
  loadDetectionEpisodes,
  summarizeDetectionMetrics,
  formatDetectionSummary,
  clearDetectionMetrics,
} from '@/services/guidance/guidanceDetectionMetrics';
import { deleteAccountAndPurgeLocalData } from '@/services/account/accountDeletionService';
import { getOtaInfo } from '@/utils/otaInfo';
import { getAppVersion } from '@/utils/appVersion';

/**
 * Phase 42 (SE1): pick the first grapheme of the user's display name as
 * the avatar initial. Falls back to '?' for anonymous / blank names.
 * Korean characters are single graphemes so a single Array.from is enough.
 */
const getAvatarInitial = (name?: string | null): string => {
  if (!name || name.trim().length === 0) return '?';
  const chars = Array.from(name.trim());
  return chars[0]!.toUpperCase();
};

// Storage keys
/** 디자인 리프레시(26 설정) 아이콘 칸 36×36 — OTA 행 들여쓰기도 이 값을 공유한다 (#418). */
const ICON_CONTAINER_SIZE = 36;

const AUTO_LOGIN_ENABLED_KEY = '@livemetro_auto_login_enabled';
const AUTO_LOGIN_EMAIL_KEY = 'livemetro_auto_login_email';

type Props = NativeStackScreenProps<SettingsStackParamList, 'SettingsHome'>;

export const SettingsScreen: React.FC<Props> = ({ navigation }) => {
  const { user, firebaseUser, signOut, deleteCurrentUser } = useAuth();
  const { resetSignupFlow } = useOnboarding();
  const { language, t } = useI18n();
  const { themeMode } = useTheme();
  const semantic = useSemanticTokens();
  // Root navigation for screens outside SettingsNavigator
  const rootNavigation =
    useNavigation<NavigationProp<AppStackParamList, keyof AppStackParamList, typeof ROOT_STACK_ID>>();

  // Get display values for language and theme
  const languageDisplayName = language === 'ko' ? '한국어' : 'English';
  const themeDisplayName =
    themeMode === 'system'
      ? t.settings.themeSystem
      : themeMode === 'dark'
      ? t.settings.themeDark
      : t.settings.themeLight;

  // Biometric state
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricTypeName, setBiometricTypeName] = useState('생체인증');

  // Phase 42 (SE1): commute log count for the profile card meta line
  // ("누적 N회"). null = not yet loaded; failure leaves it null so the
  // meta line silently omits the trailing fragment.
  const [commuteCount, setCommuteCount] = useState<number | null>(null);

  // Check biometric status on mount
  useEffect(() => {
    const checkSettings = async (): Promise<void> => {
      try {
        // Check biometric status
        const available = await isBiometricAvailable();
        setBiometricAvailable(available);

        if (available) {
          const enabled = await isBiometricLoginEnabled();
          setBiometricEnabled(enabled);

          const typeName = await getBiometricTypeName();
          setBiometricTypeName(typeName);
        }
      } catch {
        // Error checking settings status
      }
    };

    checkSettings();
  }, []);

  // Phase 42 (SE1): load commute log count once when the user becomes
  // available. Cancelled flag prevents setState after unmount.
  useEffect(() => {
    if (!user?.id) {
      setCommuteCount(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const logs = await commuteLogService.getCommuteLogs(user.id);
        if (!cancelled) setCommuteCount(logs.length);
      } catch {
        // Failure leaves commuteCount null — meta line gracefully omits "누적 N회".
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  // Handle biometric toggle
  const handleBiometricToggle = useCallback(async (value: boolean): Promise<void> => {
    if (value) {
      // Check if credentials are stored (set during login)
      const hasCredentials = await hasStoredCredentials();
      if (!hasCredentials) {
        Alert.alert(
          '설정 필요',
          `${biometricTypeName} 로그인을 사용하려면 먼저 로그아웃 후 이메일/비밀번호로 다시 로그인해주세요.\n\n로그인 시 ${biometricTypeName} 설정 안내가 표시됩니다.`,
          [{ text: '확인' }]
        );
        return;
      }
      // Enable biometric login via service SoT (credentials already stored)
      const success = await reEnableBiometricLogin();
      if (success) {
        setBiometricEnabled(true);
        Alert.alert('완료', `${biometricTypeName} 로그인이 활성화되었습니다.`);
      } else {
        Alert.alert('오류', '설정 변경에 실패했습니다.');
      }
    } else {
      // Confirm disable
      Alert.alert(
        `${biometricTypeName} 비활성화`,
        `${biometricTypeName} 로그인을 비활성화하시겠습니까?`,
        [
          { text: '취소', style: 'cancel' },
          {
            text: '비활성화',
            style: 'destructive',
            onPress: async () => {
              const success = await disableBiometricLogin();
              if (success) {
                setBiometricEnabled(false);
              } else {
                Alert.alert('오류', '설정 변경에 실패했습니다.');
              }
            },
          },
        ]
      );
    }
  }, [biometricTypeName]);

  /**
   * 계정 삭제 실행 — 서버 전수 파기(deleteAccount) → 로컬 파기 → 온보딩
   * 상태 리셋 → 로그아웃.
   *
   * `resetSignupFlow()`는 반드시 `signOut()` **전에** 호출한다:
   * OnboardingContext의 userId가 사라지면 early-return 하므로(그 함수는
   * in-memory 플래그도 함께 되돌린다) 순서가 뒤집히면 다음 로그인에서
   * 온보딩이 완료된 것처럼 보인다.
   *
   * 서버가 Auth 레코드까지 지우므로 여기서 deleteCurrentUser()는 호출하지
   * 않는다. 실패는 친화 메시지만 노출하고 로그아웃하지 않는다 — 계정이
   * 아직 살아 있으므로 그대로 재시도할 수 있다.
   */
  const deletionInFlight = useRef(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const runAccountDeletion = useCallback(async (): Promise<void> => {
    // 중복 탭 가드 — state는 렌더용, 실제 게이트는 ref(동기 반영).
    if (deletionInFlight.current) return;
    deletionInFlight.current = true;
    setIsDeletingAccount(true);
    try {
      const result = await deleteAccountAndPurgeLocalData();
      if (!result.success) {
        Alert.alert(
          '계정 삭제 실패',
          result.error ?? '계정 삭제에 실패했습니다. 잠시 후 다시 시도해 주세요.',
        );
        return;
      }

      try {
        await resetSignupFlow();
      } catch {
        // 비치명: 다음 실행에서 온보딩이 한 번 더 뜰 뿐이다.
      }
      try {
        await signOut();
      } catch {
        // 계정은 이미 서버에서 삭제됐다 — 로컬 세션 해제 실패는 비치명.
      }
      Alert.alert(
        '삭제 완료',
        '계정과 모든 개인 데이터가 삭제되었습니다.\n이용해 주셔서 감사합니다.',
      );
    } finally {
      deletionInFlight.current = false;
      setIsDeletingAccount(false);
    }
  }, [resetSignupFlow, signOut]);

  /** 2단계 확인 — 1차 경고(무엇이 지워지는지) → 2차 최종 확인. */
  const handleDeleteAccount = useCallback((): void => {
    Alert.alert(
      '계정 삭제',
      [
        '계정을 삭제하면 다음 정보가 영구 삭제됩니다:',
        '',
        '• 계정 및 프로필 정보',
        '• 즐겨찾는 역, 출퇴근 경로 설정',
        '• 이동 기록과 패턴 분석 데이터',
        '• 알림 설정 및 푸시 토큰',
        '• 작성한 지연·혼잡도 제보와 댓글',
        '',
        '작성하신 제보에 달린 다른 이용자의 댓글도 함께 삭제됩니다.',
        '',
        '이 작업은 되돌릴 수 없습니다.',
      ].join('\n'),
      [
        { text: '취소', style: 'cancel' },
        {
          text: '계속',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              '정말 삭제하시겠습니까?',
              '마지막 확인입니다. 삭제된 데이터는 복구할 수 없습니다.',
              [
                { text: '취소', style: 'cancel' },
                {
                  text: '영구 삭제',
                  style: 'destructive',
                  onPress: () => {
                    void runAccountDeletion();
                  },
                },
              ],
            );
          },
        },
      ],
    );
  }, [runAccountDeletion]);

  const handleNukeAccount = useCallback((): void => {
    Alert.alert(
      '⚠️ 회원 정보 모두 삭제',
      [
        '다음 데이터를 영구 삭제합니다 (개발용):',
        '',
        '• Firebase 계정 (휴대폰 인증 기록 포함)',
        '• 출퇴근 경로 설정 (종점행 선호 포함)',
        '• 생체 인증 자격증명 (SecureStore)',
        '• 자동 로그인 정보',
        '• 온보딩 / 가입 축하 표시 플래그',
        '',
        '이 작업은 되돌릴 수 없습니다.',
      ].join('\n'),
      [
        { text: '취소', style: 'cancel' },
        {
          text: '모두 삭제',
          style: 'destructive',
          onPress: async () => {
            // 원격 개인 데이터(commuteSettings/<uid> = 출퇴근 경로 + 종점행
            // 선호)는 Auth 계정 삭제 **전에** 파기한다. firestore.rules가
            // `request.auth.uid == userId`를 요구하므로 deleteUser 이후에는
            // 토큰이 없어 permission-denied로 조용히 실패하고, 계정이 사라진
            // 뒤의 문서는 어떤 클라이언트로도 도달할 수 없는 고아가 된다.
            // 실패해도 계정 삭제는 계속한다 — 일시적 Firestore 오류가 계정
            // 삭제 자체를 막는 쪽이 더 나쁜 실패 모드다(로그만 남긴다).
            //
            // uid는 `user?.id`를 우선하되 `firebaseUser?.uid`로 폴백한다:
            // `user`는 users/<uid> 문서 리스너가 채우므로 그 읽기가 아직/영영
            // 실패한 상태에서도 deleteCurrentUser(auth.currentUser 기준)는
            // 성공한다. 그 창에서 `user?.id`만 보면 파기를 건너뛴 채 계정이
            // 사라져 고아 문서가 남는다. 두 값은 같은 도메인이다
            // (AuthContext.tsx:175 — `id: firebaseUser.uid`).
            const purgeUid = user?.id ?? firebaseUser?.uid;
            if (purgeUid) {
              const purge = await deleteCommuteSettings(purgeUid);
              if (!purge.success) {
                console.error('Commute settings purge failed (non-fatal):', purge.error);
              }
            }
            // Order matters: Firebase user deletion FIRST, then local
            // cleanup only on success. If Firebase delete fails (e.g.
            // `auth/requires-recent-login`) we abort with local data
            // intact — otherwise the user would be stuck signed in but
            // forced through the entire signup/onboarding flow again.
            try {
              await deleteCurrentUser();
            } catch (err) {
              const message = err instanceof Error ? err.message : '계정 삭제에 실패했습니다.';
              Alert.alert('계정 삭제 오류', message);
              return;
            }
            // Firebase delete succeeded → wipe local in parallel. Each
            // step is non-fatal (logged, never thrown) so a single
            // SecureStore hiccup can't strand the user with a deleted
            // Firebase account but lingering local credentials.
            try {
              await disableBiometricLogin();
            } catch (e) {
              console.error('Biometric cleanup failed (non-fatal):', e);
            }
            try {
              await AsyncStorage.removeItem(AUTO_LOGIN_ENABLED_KEY);
              await SecureStore.deleteItemAsync(AUTO_LOGIN_EMAIL_KEY);
            } catch (e) {
              console.error('Auto-login cleanup failed (non-fatal):', e);
            }
            try {
              await resetSignupFlow();
            } catch (e) {
              console.error('Onboarding reset failed (non-fatal):', e);
            }
            // 길안내 감지 진단 이력(역명·노선ID·타임스탬프 = 위치 이력)도 파기 —
            // 전역 device-local 키라 계정 삭제 시 남으면 개인정보처리방침의 즉시 파기
            // 약속과 상충하고 다음 계정 요약에 혼입될 수 있다. fire-and-forget(no-throw).
            void clearDetectionMetrics();
            Alert.alert(
              '삭제 완료',
              '모든 데이터가 삭제되었습니다.\n앱을 재시작하면 처음부터 가입 흐름이 시작됩니다.',
            );
          },
        },
      ],
    );
  }, [deleteCurrentUser, resetSignupFlow, user?.id, firebaseUser?.uid]);

  const handleResetSignupFlow = useCallback((): void => {
    Alert.alert(
      '온보딩 상태 리셋',
      '저장된 온보딩 완료 / 가입 축하 표시 플래그를 모두 지웁니다.\n\n다음 앱 실행 시 가입 축하 → 온보딩 흐름이 처음부터 다시 표시돼요. (개발용)',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '리셋',
          style: 'destructive',
          onPress: async () => {
            await resetSignupFlow();
            Alert.alert(
              '리셋 완료',
              '앱을 재시작하면 가입 축하 화면이 다시 표시됩니다.',
            );
          },
        },
      ],
    );
  }, [resetSignupFlow]);

  // 길안내 감지(soft-confirm) 적중률 진단 — 저장된 에피소드를 집계해 Alert로 보여준다.
  // 라벨/버튼/요약은 i18n(t.settings.detectionDiagnostics)에서 주입 → 서비스는 순수 유지.
  // 로드 실패는 친화 메시지로 폴백, 초기화는 fire-and-forget.
  const handleDetectionDiagnostics = useCallback(async (): Promise<void> => {
    const labels = t.settings.detectionDiagnostics;
    try {
      const episodes = await loadDetectionEpisodes();
      // null = 저장소 읽기 실패(빈 이력과 구분) → "기록 없음" 요약이 아니라 로드 에러 표시.
      if (episodes === null) {
        Alert.alert(t.common.error, labels.loadError);
        return;
      }
      const summary = summarizeDetectionMetrics(episodes);
      Alert.alert(labels.title, formatDetectionSummary(summary, labels), [
        { text: labels.resetButton, style: 'destructive', onPress: () => void clearDetectionMetrics() },
        { text: labels.closeButton, style: 'cancel' },
      ]);
    } catch {
      Alert.alert(t.common.error, labels.loadError);
    }
  }, [t]);

  const handleSignOut = async (): Promise<void> => {
    Alert.alert(
      t.settings.signOut,
      t.settings.signOutConfirm,
      [
        {
          text: t.common.cancel,
          style: 'cancel',
        },
        {
          text: t.settings.signOut,
          style: 'destructive',
          onPress: async () => {
            try {
              await signOut();
              // 로그아웃 시에도 길안내 감지 진단 이력을 파기 — 기기-로컬 측정이라
              // 세션 종료 시 정리가 정직하고, 같은 기기에서 다음 계정으로 로그인해도
              // 이전 사용자의 위치성 이력이 혼입되지 않는다. fire-and-forget(no-throw).
              void clearDetectionMetrics();
            } catch {
              Alert.alert(t.common.error, language === 'ko' ? '로그아웃에 실패했습니다.' : 'Failed to sign out.');
            }
          },
        },
      ],
    );
  };

  const styles = useMemo(() => createStyles(semantic), [semantic]);
  // #418: 실행 중 번들 정보는 런치 동안 불변 — 언어 변경 시에만 재계산.
  const otaInfo = useMemo(() => getOtaInfo(language), [language]);
  // 앱 정보 행·하단 캡션이 같은 값을 쓴다 (#469, QA r2 W2)
  const appVersion = useMemo(() => getAppVersion(), []);

  const SettingItem: React.FC<{
    Icon: React.ElementType;
    title: string;
    subtitle?: string;
    onPress?: () => void;
    showChevron?: boolean;
    accessibilityLabel?: string;
    testID?: string;
    /** 오른쪽 정렬 값 텍스트(언어·테마 등) — subtitle 대신 행 끝에 표시. */
    value?: string;
    /** 카드의 마지막 행 — 하단 구분선을 그리지 않는다. */
    isLast?: boolean;
    /** 위험 톤(로그아웃) — 아이콘·제목을 statusNegative로. */
    destructive?: boolean;
  }> = ({
    Icon,
    title,
    subtitle,
    onPress,
    showChevron = true,
    accessibilityLabel,
    testID,
    value,
    isLast = false,
    destructive = false,
  }) => (
    <TouchableOpacity
      style={[styles.settingItem, isLast && styles.settingItemLast]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      <View style={styles.settingItemLeft}>
        <View style={styles.iconContainer}>
          <Icon
            size={16}
            color={destructive ? semantic.statusNegative : semantic.labelNeutral}
            strokeWidth={2}
          />
        </View>
        <View style={styles.textContainer}>
          <Text style={[styles.settingTitle, destructive && styles.settingTitleDestructive]}>
            {title}
          </Text>
          {subtitle && <Text style={styles.settingSubtitle}>{subtitle}</Text>}
        </View>
      </View>
      {value !== undefined && <Text style={styles.settingValue}>{value}</Text>}
      {showChevron && (
        <ChevronRight size={16} color={semantic.labelAlt} strokeWidth={2} />
      )}
    </TouchableOpacity>
  );

  return (
    <SafeAreaView edges={['top']} style={styles.container}>
      <ScrollView style={styles.content} testID="settings-screen">
        <ScreenTitle style={styles.screenTitle}>{t.settings.title}</ScreenTitle>
        {/* User Profile Section — Phase 42 (SE1): gradient avatar + 이니셜
            + 누적 횟수. 카드 전체 onPress가 EditProfile로 이동하므로
            별도 Pencil 버튼 대신 chevron-right만 표시 (번들 매칭). */}
        <View style={styles.section}>
          <TouchableOpacity
            style={styles.profileCard}
            onPress={() => navigation.navigate('EditProfile')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="프로필 편집"
          >
            <View style={styles.profileAvatar}>
              <Text style={styles.profileAvatarInitial}>
                {getAvatarInitial(user?.displayName)}
              </Text>
            </View>
            <View style={styles.profileInfo}>
              <Text style={styles.profileName}>
                {user?.displayName || t.settings.anonymousUser}
              </Text>
              <Text style={styles.profileEmail} numberOfLines={1} ellipsizeMode="tail">
                {user?.email || 'anonymous@livemetro.app'}
                {commuteCount !== null && ` · 누적 ${commuteCount}회`}
              </Text>
            </View>
            <ChevronRight size={16} color={semantic.labelAlt} strokeWidth={2} />
          </TouchableOpacity>
        </View>

        {/* Notification Settings */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t.settings.notificationSettings}</Text>
          <View style={styles.settingGroup}>
            <SettingItem
              Icon={TrainFront}
              title={t.settings.commuteSettings}
              subtitle={t.settings.commuteSettingsDesc}
              onPress={() => navigation.navigate('CommuteSettings')}
            />
            <SettingItem
              Icon={Bell}
              title={t.settings.delayAlert}
              subtitle={t.settings.delayAlertDesc}
              onPress={() => navigation.navigate('DelayNotification')}
            />
            <SettingItem
              Icon={Clock}
              title={t.settings.notificationTime}
              subtitle={t.settings.notificationTimeDesc}
              onPress={() => navigation.navigate('NotificationTime')}
            />
            <SettingItem
              Icon={Volume2}
              title={t.settings.soundSettings}
              subtitle={t.settings.soundSettingsDesc}
              onPress={() => navigation.navigate('SoundSettings')}
              isLast
            />
          </View>
        </View>

        {/* Delay Information */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {language === 'ko' ? '지연 정보' : 'DELAY INFO'}
          </Text>
          <View style={styles.settingGroup}>
            <SettingItem
              Icon={MessageCircle}
              title={language === 'ko' ? '실시간 제보' : 'Live Reports'}
              subtitle={language === 'ko' ? '승객들의 실시간 지연 제보' : 'Real-time delay reports from passengers'}
              // Push the root-stack DelayFeed (native back button) instead of
              // letting navigate() bubble to the 제보 tab of the same name.
              onPress={() =>
                (rootNavigation.getParent<NavigationProp<AppStackParamList>>(ROOT_STACK_ID) ??
                  rootNavigation
                ).navigate('DelayFeed')
              }
            />
            <SettingItem
              Icon={FileText}
              title={language === 'ko' ? '지연증명서' : 'Delay Certificate'}
              subtitle={language === 'ko' ? '지연 이력 및 증명서 발급' : 'Delay history and certificate issuance'}
              onPress={() => rootNavigation.navigate('DelayCertificate')}
              isLast
            />
          </View>
        </View>

        {/* App Preferences */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t.settings.appSettings}</Text>
          <View style={styles.settingGroup}>
            <SettingItem
              Icon={Globe}
              title={t.settings.language}
              value={languageDisplayName}
              onPress={() => navigation.navigate('LanguageSettings')}
            />
            <SettingItem
              Icon={Moon}
              title={t.settings.theme}
              value={themeDisplayName}
              onPress={() => navigation.navigate('ThemeSettings')}
            />
            <SettingItem
              Icon={MapPin}
              title={t.settings.locationPermission}
              subtitle={t.settings.locationPermissionDesc}
              onPress={() => navigation.navigate('LocationPermission')}
            />
            <SettingItem
              Icon={ShieldCheck}
              title={t.settings.privacyPolicy}
              subtitle={language === 'ko' ? '데이터 사용 및 권한 관리' : 'Data usage and permissions'}
              onPress={() => navigation.navigate('PrivacyPolicy')}
              isLast
            />
          </View>
        </View>

        {/* Security Settings */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t.settings.security}</Text>
          <View style={styles.settingGroup}>
            {/* Session persistence — informational. Firebase Auth keeps the
                user signed in, so there is no auto-login switch to offer. */}
            <View style={styles.settingItem}>
              <View style={styles.settingItemLeft}>
                <View style={styles.iconContainer}>
                  <LogIn size={16} color={semantic.labelNeutral} strokeWidth={2} />
                </View>
                <View style={styles.textContainer}>
                  <Text style={styles.settingTitle}>
                    {language === 'ko' ? '로그인 상태 유지' : 'Stay signed in'}
                  </Text>
                  <Text style={styles.settingSubtitle}>
                    {language === 'ko'
                      ? '로그아웃하기 전까지 로그인 상태가 유지됩니다'
                      : 'You stay signed in until you sign out'}
                  </Text>
                </View>
              </View>
            </View>
            {/* Biometric Login Toggle */}
            <View style={[styles.settingItem, styles.settingItemLast]}>
              <View style={styles.settingItemLeft}>
                <View style={styles.iconContainer}>
                  {biometricTypeName === 'Face ID' ? (
                    <ScanFace
                      size={16}
                      strokeWidth={2}
                      color={biometricAvailable ? semantic.labelNeutral : semantic.labelDisabled}
                    />
                  ) : (
                    <Fingerprint
                      size={16}
                      strokeWidth={2}
                      color={biometricAvailable ? semantic.labelNeutral : semantic.labelDisabled}
                    />
                  )}
                </View>
                <View style={styles.textContainer}>
                  <Text style={[
                    styles.settingTitle,
                    !biometricAvailable && { color: semantic.labelDisabled }
                  ]}>
                    {biometricTypeName} {language === 'ko' ? '로그인' : 'Login'}
                  </Text>
                  <Text style={styles.settingSubtitle}>
                    {biometricAvailable
                      ? (language === 'ko' ? `${biometricTypeName}로 빠르게 로그인` : `Quick login with ${biometricTypeName}`)
                      : t.settings.biometricUnavailable}
                  </Text>
                </View>
              </View>
              <Switch
                value={biometricEnabled}
                onValueChange={handleBiometricToggle}
                trackColor={{ false: semantic.lineNormal, true: semantic.primaryNormal }}
                thumbColor={'#FFFFFF'}
                disabled={!biometricAvailable}
              />
            </View>
          </View>
        </View>

        {/* About */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t.settings.info}</Text>
          <View style={styles.settingGroup}>
            <SettingItem
              Icon={HelpCircle}
              title={t.settings.help}
              subtitle={t.settings.helpDesc}
              onPress={() => navigation.navigate('Help')}
            />
            <SettingItem
              Icon={Send}
              title={t.settings.feedback}
              subtitle={t.settings.feedbackDesc}
              onPress={() => navigation.navigate('Feedback')}
            />
            <SettingItem
              Icon={ShieldCheck}
              title={t.settings.termsOfService}
              onPress={() => navigation.navigate('TermsOfService')}
            />
            <SettingItem
              Icon={Activity}
              title={language === 'ko' ? '길안내 감지 진단' : 'Guidance Detection Diagnostics'}
              subtitle={
                language === 'ko'
                  ? '탑승 감지 적중률 및 대기 기록 보기'
                  : 'Boarding-detection hit rate and wait log'
              }
              onPress={handleDetectionDiagnostics}
              accessibilityLabel={language === 'ko' ? '길안내 감지 진단 보기' : 'View guidance detection diagnostics'}
              testID="settings-detection-diagnostics"
            />
            <SettingItem
              Icon={Info}
              title={t.settings.appInfo}
              // 26 .val: 「v1.3.0 (12)」. chevron은 onPress가 no-op이라 넣지 않음(이동 착시 방지).
              value={appVersion.value}
              onPress={() => {}}
              showChevron={false}
            />
            <View
              style={styles.settingItem}
              testID="settings-ota-info"
              accessible
              accessibilityLabel={otaInfo.accessibilityLabel}
            >
              <View style={styles.otaTextContainer}>
                <Text style={styles.settingSubtitle} selectable>
                  {otaInfo.text}
                </Text>
              </View>
            </View>
            {/* Sign Out — 디자인(26 설정)대로 정보 카드의 마지막 행. 핸들러 동일. */}
            <SettingItem
              Icon={LogOut}
              title={t.settings.signOut}
              onPress={handleSignOut}
              showChevron={false}
              destructive
              isLast
            />
          </View>
        </View>

        {/* 26 하단 캡션 .cap — 버전 표기(장식 텍스트, 동작 없음). */}
        <Text style={styles.versionCaption} testID="settings-version-caption">
          {appVersion.caption}
        </Text>

        {/* Dev Tools — visible only in __DEV__ builds. Reset onboarding +
            celebration flags so the next launch re-runs the post-auth
            wizard for testing. Excluded from production binaries entirely
            because Metro inlines `__DEV__` as a literal `false` then. */}
        {__DEV__ ? (
          <View style={styles.section} testID="dev-tools-section">
            <Text style={styles.devSectionLabel}>개발자 도구</Text>
            <TouchableOpacity
              style={styles.devButton}
              onPress={handleResetSignupFlow}
              testID="dev-reset-signup-flow"
              accessibilityRole="button"
              accessibilityLabel="온보딩 상태 리셋"
            >
              <Wrench size={20} color={semantic.labelAlt} />
              <Text style={styles.devButtonText}>온보딩 상태 리셋</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.devButton, styles.devButtonDanger]}
              onPress={handleNukeAccount}
              testID="dev-nuke-account"
              accessibilityRole="button"
              accessibilityLabel="회원 정보 모두 삭제"
            >
              <Trash2 size={20} color="#E04A3F" />
              <Text style={[styles.devButtonText, styles.devButtonTextDanger]}>
                회원 정보 모두 삭제
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* 계정 삭제 — 되돌릴 수 없는 위험 액션이라 로그아웃 아래에 분리 배치.
            2단계 확인 후 서버 전수 파기 → 로컬 파기 → 로그아웃한다. */}
        <View style={styles.section}>
          <TouchableOpacity
            style={styles.deleteAccountButton}
            onPress={handleDeleteAccount}
            disabled={isDeletingAccount}
            accessibilityRole="button"
            accessibilityState={{ disabled: isDeletingAccount }}
            accessibilityLabel={
              language === 'ko'
                ? '계정 삭제, 모든 개인 데이터가 영구 삭제됩니다'
                : 'Delete account, all personal data will be permanently erased'
            }
            testID="settings-delete-account"
          >
            <Trash2 size={20} color={semantic.statusNegative} />
            <Text style={styles.deleteAccountText}>
              {isDeletingAccount
                ? language === 'ko'
                  ? '삭제 중...'
                  : 'Deleting...'
                : language === 'ko'
                ? '계정 삭제'
                : 'Delete Account'}
            </Text>
          </TouchableOpacity>
          <Text style={styles.deleteAccountHint}>
            {language === 'ko'
              ? '계정과 개인 데이터, 작성한 제보와 댓글이 영구 삭제됩니다.'
              : 'Your account, personal data, and the reports and comments you posted are erased permanently.'}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      // Phase 5 alignment: bgSubtlePage gives Settings its own quiet shade
      // distinct from card surfaces. Theme-reactive via isDark.
      backgroundColor: semantic.bgSubtlePage,
    },
    content: {
      flex: 1,
    },
    screenTitle: {
      // 디자인(26 설정) .big 28/700 — title2 토큰. 상단 16 · 좌우 20 · 하단 16.
      ...typeStyle('title2', '700'),
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingTop: WANTED_TOKENS.spacing.s4,
      paddingBottom: WANTED_TOKENS.spacing.s4,
    },
    section: {},
    sectionTitle: {
      // 디자인(26 설정) .gl h2: 13/700 labelAlt, 대문자 변환 없음. 위 24 · 아래 8 · 좌우 20.
      ...typeStyle('caption1', '700'),
      color: semantic.labelAlt,
      paddingTop: WANTED_TOKENS.spacing.s6,
      paddingBottom: WANTED_TOKENS.spacing.s2,
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
    },
    profileCard: {
      backgroundColor: semantic.bgBase,
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: WANTED_TOKENS.spacing.s3,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      minHeight: 56,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
    },
    profileIcon: {
      width: 56,
      height: 56,
      backgroundColor: semantic.bgSubtle,
      borderRadius: WANTED_TOKENS.radius.pill,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: WANTED_TOKENS.spacing.s4,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
    },
    // 디자인(26 설정) .av 48×48: 단색 primaryNormal 원형 아바타(그라디언트·그림자 없음).
    profileAvatar: {
      width: 48,
      height: 48,
      borderRadius: WANTED_TOKENS.radius.pill,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: WANTED_TOKENS.spacing.s3,
      backgroundColor: semantic.primaryNormal,
    },
    profileAvatarInitial: {
      ...typeStyle('headline1', '700'),
      color: semantic.labelOnColor,
    },
    profileInfo: {
      flex: 1,
    },
    profileName: {
      // 디자인(26 설정) 프로필 이름 17/700 labelStrong.
      ...typeStyle('headline2', '700'),
      color: semantic.labelStrong,
    },
    profileEmail: {
      // 디자인 .rs 13/500 labelAlt → 가장 가까운 caption1 토큰.
      ...typeStyle('caption1', '500'),
      color: semantic.labelAlt,
    },
    editButton: {
      width: 36,
      height: 36,
      borderRadius: WANTED_TOKENS.radius.pill,
      backgroundColor: semantic.bgSubtle,
      justifyContent: 'center',
      alignItems: 'center',
      marginLeft: WANTED_TOKENS.spacing.s2,
    },
    settingGroup: {
      backgroundColor: semantic.bgBase,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      overflow: 'hidden',
    },
    settingItem: {
      // 디자인(26 설정) .row: 14/16 패딩(14→s3 토큰) · 최소 높이 56 · 행 사이 1px lineSubtle.
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: WANTED_TOKENS.spacing.s3,
      minHeight: 56,
      borderBottomWidth: 1,
      borderBottomColor: semantic.lineSubtle,
    },
    settingItemLast: {
      borderBottomWidth: 0,
    },
    settingValue: {
      // 디자인 .val 13/600 labelAlt → caption1.
      ...typeStyle('caption1', '600'),
      color: semantic.labelAlt,
      marginHorizontal: WANTED_TOKENS.spacing.s2,
    },
    settingItemLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
    },
    iconContainer: {
      // 디자인(26 설정) .ico: 36×36 · radius 10(r5) · bgSubtle, 16px 아이콘(labelNeutral).
      width: ICON_CONTAINER_SIZE,
      height: ICON_CONTAINER_SIZE,
      backgroundColor: semantic.bgSubtle,
      borderRadius: WANTED_TOKENS.radius.r5,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    textContainer: {
      flex: 1,
    },
    otaTextContainer: {
      // #418 OTA 행 텍스트를 위 "앱 정보" 제목과 같은 열에 맞춘다 = 아이콘 칸 폭 + 아이콘 오른쪽 간격.
      flex: 1,
      marginLeft: ICON_CONTAINER_SIZE + WANTED_TOKENS.spacing.s3,
    },
    settingTitle: {
      // 디자인 .rt 15/700 labelStrong → label2(16/22) 토큰.
      ...typeStyle('label2', '700'),
      color: semantic.labelStrong,
    },
    settingTitleDestructive: {
      color: semantic.statusNegative,
    },
    settingSubtitle: {
      // 디자인 .rs 13/500 labelAlt → caption1 토큰.
      ...typeStyle('caption1', '500'),
      color: semantic.labelAlt,
    },
    deleteAccountButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: semantic.bgBase,
      marginTop: WANTED_TOKENS.spacing.s6,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      // 최소 44x44pt 터치 영역 확보 (아이콘 20 + 상하 패딩).
      paddingVertical: WANTED_TOKENS.spacing.s4,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.statusNegative,
    },
    deleteAccountText: {
      fontSize: WANTED_TOKENS.type.body1.size,
      fontWeight: '600',
      fontFamily: weightToFontFamily('600'),
      color: semantic.statusNegative,
      marginLeft: WANTED_TOKENS.spacing.s2,
    },
    deleteAccountHint: {
      fontSize: WANTED_TOKENS.type.caption1.size,
      fontWeight: '400',
      fontFamily: weightToFontFamily('400'),
      color: semantic.labelAlt,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      marginTop: WANTED_TOKENS.spacing.s2,
      marginBottom: WANTED_TOKENS.spacing.s6,
      textAlign: 'center',
    },
    devSectionLabel: {
      // 섹션 간격은 이제 헤더 상단 패딩(s6)이 맡는다 — 정보 카드 아래 간격 유지.
      paddingTop: WANTED_TOKENS.spacing.s6,
      fontSize: MIN_FONT_SIZE,
      letterSpacing: 0.44,
      textTransform: 'uppercase',
      fontWeight: '800',
      fontFamily: weightToFontFamily('800'),
      color: semantic.labelAlt,
      marginHorizontal: WANTED_TOKENS.spacing.s4,
      marginBottom: WANTED_TOKENS.spacing.s2,
    },
    versionCaption: {
      // 26 .cap: 12/600 labelAlt, 가운데, padding 24 20.
      ...typeStyle('caption2', '600'),
      color: semantic.labelAlt,
      textAlign: 'center',
      paddingVertical: WANTED_TOKENS.spacing.s6,
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
    },
    devButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: semantic.bgBase,
      marginHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: WANTED_TOKENS.spacing.s4,
      borderRadius: WANTED_TOKENS.radius.r6,
      borderWidth: 1,
      // iOS can't draw dashed borders with a borderRadius (renders solid +
      // warns "Unsupported dashed / dotted border style"); keep dashed on Android.
      borderStyle: Platform.OS === 'ios' ? 'solid' : 'dashed',
      borderColor: semantic.lineNormal,
    },
    devButtonDanger: {
      marginTop: WANTED_TOKENS.spacing.s2,
      borderColor: 'rgba(224,74,63,0.55)',
    },
    devButtonText: {
      fontSize: WANTED_TOKENS.type.body1.size,
      fontWeight: '600',
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelAlt,
      marginLeft: WANTED_TOKENS.spacing.s2,
    },
    devButtonTextDanger: {
      color: '#E04A3F',
    },
  });

export default SettingsScreen;
