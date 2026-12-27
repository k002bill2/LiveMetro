/**
 * SettingsScreen Test Suite
 * Tests settings screen rendering and user interactions
 */

// Mock modules BEFORE imports (Jest hoisting)
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { SettingsScreen } from '../SettingsScreen';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@/services/auth/AuthContext';
import { useTheme } from '@/services/theme';
import {
  loadDetectionEpisodes,
  clearDetectionMetrics,
} from '@/services/guidance/guidanceDetectionMetrics';
import { deleteCommuteSettings } from '@/services/commute/commuteService';
import { deleteAccountAndPurgeLocalData } from '@/services/account/accountDeletionService';
import { useOnboarding } from '@/contexts/OnboardingContext';

jest.mock('lucide-react-native', () => ({
  ChevronRight: 'ChevronRight',
  User: 'User',
  Pencil: 'Pencil',
  TrainFront: 'TrainFront',
  Bell: 'Bell',
  Clock: 'Clock',
  Volume2: 'Volume2',
  Globe: 'Globe',
  Moon: 'Moon',
  MapPin: 'MapPin',
  LogIn: 'LogIn',
  ScanFace: 'ScanFace',
  Fingerprint: 'Fingerprint',
  HelpCircle: 'HelpCircle',
  Shield: 'Shield',
  ShieldCheck: 'ShieldCheck',
  Info: 'Info',
  LogOut: 'LogOut',
  FileCheck: 'FileCheck',
  MessageSquare: 'MessageSquare',
  MessageCircle: 'MessageCircle',
  FileText: 'FileText',
  Send: 'Send',
  Wrench: 'Wrench',
  Trash2: 'Trash2',
  Activity: 'Activity',
}));

// Detection-metrics diagnostics — mock at the module boundary so the row never
// touches AsyncStorage; assert the Alert wiring.
jest.mock('@/services/guidance/guidanceDetectionMetrics', () => ({
  loadDetectionEpisodes: jest.fn(() => Promise.resolve([])),
  summarizeDetectionMetrics: jest.fn(() => ({
    total: 0,
    byResolution: { auto: 0, 'soft-accept': 0, manual: 0, 'train-select': 0 },
    softFiredCount: 0,
    softFiredRate: null,
    dismissedTotal: 0,
    avgWaitedSec: null,
    avgNearestEtaSec: null,
  })),
  formatDetectionSummary: jest.fn(() => '기록 없음'),
  clearDetectionMetrics: jest.fn(() => Promise.resolve()),
}));

// 계정 삭제 시 원격 출퇴근 설정 파기 — 서비스 경계에서 mock (factory 내부 inline).
jest.mock('@/services/commute/commuteService', () => ({
  deleteCommuteSettings: jest.fn(() => Promise.resolve({ success: true })),
}));

// 정식 계정 삭제(서버 전수 파기 + 로컬 파기)는 서비스 경계에서 mock —
// 화면은 2단계 확인·순서·실패 시 로그아웃 금지만 책임진다.
jest.mock('@/services/account/accountDeletionService', () => ({
  deleteAccountAndPurgeLocalData: jest.fn(() => Promise.resolve({ success: true })),
}));

// #418 실행 중 OTA 정보 — expo-updates 런타임 상수를 모듈 경계에서 고정.
jest.mock('expo-updates', () => ({
  isEnabled: true,
  isEmbeddedLaunch: false,
  updateId: '0195f2a1-7c3e-7b10-9d2a-4e5f6a7b8c9d',
  channel: 'preview',
  runtimeVersion: '1.1.0',
  createdAt: null,
}));

// #469 실제 앱 버전 — 네이티브 모듈 경계에서 고정.
jest.mock('expo-application', () => ({
  nativeApplicationVersion: '1.3.0',
  nativeBuildVersion: '12',
}));

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockRootStackNavigate = jest.fn();
const mockGetParent = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    getParent: mockGetParent,
  }),
}));

jest.mock('@react-navigation/native-stack', () => ({
  NativeStackScreenProps: {},
}));

jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: jest.fn(() => ({
    user: {
      uid: 'test-uid',
      displayName: 'Test User',
      email: 'test@example.com',
      isAnonymous: false,
      preferences: {
        favoriteStations: [],
        notificationSettings: {
          pushNotifications: true,
          quietHours: { enabled: false, startTime: '22:00', endTime: '07:00' },
        },
        commuteSchedule: {
          weekdays: { morningCommute: null, eveningCommute: null },
        },
      },
    },
    firebaseUser: null,
    loading: false,
    signInAnonymously: jest.fn(),
    signInWithEmail: jest.fn(),
    signUpWithEmail: jest.fn(),
    signOut: jest.fn(),
    updateUserProfile: jest.fn(),
    resetPassword: jest.fn(),
    changePassword: jest.fn(),
    deleteCurrentUser: jest.fn(() => Promise.resolve()),
  })),
}));

jest.mock('@/services/i18n', () => ({
  useI18n: jest.fn(() => ({
    language: 'ko',
    t: {
      common: { cancel: '취소', error: '오류' },
      settings: {
        title: '설정',
        profile: '프로필',
        anonymousUser: '익명 사용자',
        notificationSettings: '알림 설정',
        commuteSettings: '출퇴근 설정',
        commuteSettingsDesc: '출퇴근 경로 및 알림 설정',
        delayAlert: '지연 알림',
        delayAlertDesc: '열차 지연 시 알림 받기',
        notificationTime: '알림 시간대',
        notificationTimeDesc: '출퇴근 시간 설정',
        soundSettings: '소리 설정',
        soundSettingsDesc: '알림음 및 진동 설정',
        appSettings: '앱 설정',
        language: '언어',
        theme: '테마',
        themeSystem: '시스템 설정 따름',
        themeLight: '라이트 모드',
        themeDark: '다크 모드',
        locationPermission: '위치 권한',
        locationPermissionDesc: '주변 역 검색을 위해 필요',
        security: '보안',
        biometricLogin: '생체인증 로그인',
        biometricLoginDesc: '생체인증으로 빠르게 로그인',
        biometricUnavailable: '이 기기에서 사용할 수 없음',
        info: '정보',
        help: '도움말',
        helpDesc: '앱 사용법 및 FAQ',
        privacyPolicy: '개인정보처리방침',
        termsOfService: '서비스 이용약관',
        appInfo: '앱 정보',
        version: '버전',
        detectionDiagnostics: {
          title: '길안내 감지 진단',
          resetButton: '기록 초기화',
          closeButton: '닫기',
          loadError: '진단 정보를 불러오지 못했습니다.',
          empty: '기록 없음',
          total: '총 대기 횟수',
          detectionRate: '감지 발화율',
          auto: '자동 진행',
          manual: '수동 확인',
          softAccept: '프롬프트 수락',
          trainSelect: '열차 시트 선택',
          dismissed: '기각 횟수',
          avgWait: '평균 대기시간',
          avgNearestEta: '평균 최근접 ETA',
          countUnit: '회',
          minute: '분',
          second: '초',
        },
        signOut: '로그아웃',
        signOutConfirm: '정말 로그아웃하시겠습니까?',
      },
    },
  })),
}));

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
  useTheme: jest.fn(() => ({
    themeMode: 'system',
    colors: {
      primary: '#007AFF',
      background: '#FFFFFF',
      backgroundSecondary: '#F2F2F7',
      surface: '#FFFFFF',
      textPrimary: '#000000',
      textSecondary: '#8E8E93',
      textTertiary: '#C7C7CC',
      textDisabled: '#D1D1D6',
      textInverse: '#FFFFFF',
      borderLight: '#E5E5EA',
      borderMedium: '#D1D1D6',
      error: '#FF3B30',
      success: '#34C759',
      warning: '#FF9500',
      white: '#FFFFFF',
    },
  })),
}));

jest.mock('@/contexts/OnboardingContext', () => ({
  useOnboarding: jest.fn(() => ({
    hasCompletedOnboarding: true,
    hasSeenSignupCelebration: true,
    hasAgreedToTerms: true,
    isCheckingStatus: false,
    completeOnboarding: jest.fn(() => Promise.resolve()),
    skipOnboarding: jest.fn(() => Promise.resolve()),
    resetOnboarding: jest.fn(() => Promise.resolve()),
    resetSignupFlow: jest.fn(() => Promise.resolve()),
    markCelebrationSeen: jest.fn(() => Promise.resolve()),
    markTermsAgreed: jest.fn(() => Promise.resolve()),
  })),
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
  clear: jest.fn(),
}));

jest.mock('@/services/auth/biometricService', () => ({
  isBiometricAvailable: jest.fn(),
  isBiometricLoginEnabled: jest.fn(),
  getBiometricTypeName: jest.fn(),
  disableBiometricLogin: jest.fn(),
  hasStoredCredentials: jest.fn(),
}));

const defaultProps = {
  navigation: {
    navigate: mockNavigate,
    goBack: mockGoBack,
    setOptions: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
    reset: jest.fn(),
    isFocused: jest.fn(),
    canGoBack: jest.fn(),
    getParent: jest.fn(),
    getState: jest.fn(),
    dispatch: jest.fn(),
    getId: jest.fn(),
  } as unknown as Parameters<typeof SettingsScreen>[0]['navigation'],
  route: {
    key: 'SettingsHome',
    name: 'SettingsHome' as const,
    params: undefined,
  },
};

describe('SettingsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    // Default biometric mock values
    const { isBiometricAvailable, isBiometricLoginEnabled, getBiometricTypeName, disableBiometricLogin, hasStoredCredentials } = require('@/services/auth/biometricService');
    isBiometricAvailable.mockResolvedValue(false);
    isBiometricLoginEnabled.mockResolvedValue(false);
    getBiometricTypeName.mockResolvedValue('생체인증');
    disableBiometricLogin.mockResolvedValue(true);
    hasStoredCredentials.mockResolvedValue(false);

    // Default AsyncStorage mock values
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
  });

  it('renders correctly with user information', () => {
    const { getByText } = render(<SettingsScreen {...defaultProps} />);

    expect(getByText('Test User')).toBeTruthy();
    expect(getByText('test@example.com')).toBeTruthy();
  });

  it('renders anonymous user when no displayName', () => {
    (useAuth as jest.Mock).mockReturnValueOnce({
      user: {
        uid: 'anon-uid',
        displayName: null,
        email: null,
        isAnonymous: true,
        preferences: {
          favoriteStations: [],
          notificationSettings: { pushNotifications: true, quietHours: { enabled: false } },
          commuteSchedule: { weekdays: { morningCommute: null, eveningCommute: null } },
        },
      },
      firebaseUser: null,
      loading: false,
      signInAnonymously: jest.fn(),
      signInWithEmail: jest.fn(),
      signUpWithEmail: jest.fn(),
      signOut: jest.fn(),
      updateUserProfile: jest.fn(),
      resetPassword: jest.fn(),
      changePassword: jest.fn(),
    });

    const { getByText } = render(<SettingsScreen {...defaultProps} />);
    expect(getByText('익명 사용자')).toBeTruthy();
    expect(getByText('anonymous@livemetro.app')).toBeTruthy();
  });

  it('renders all settings sections', () => {
    const { getByText } = render(<SettingsScreen {...defaultProps} />);

    expect(getByText('알림 설정')).toBeTruthy();
    expect(getByText('앱 설정')).toBeTruthy();
    expect(getByText('보안')).toBeTruthy();
    expect(getByText('정보')).toBeTruthy();
  });

  it('renders notification setting items', () => {
    const { getByText } = render(<SettingsScreen {...defaultProps} />);

    expect(getByText('출퇴근 설정')).toBeTruthy();
    expect(getByText('지연 알림')).toBeTruthy();
    expect(getByText('알림 시간대')).toBeTruthy();
    expect(getByText('소리 설정')).toBeTruthy();
  });

  it('navigates to EditProfile when profile card is pressed', () => {
    const { getByText } = render(<SettingsScreen {...defaultProps} />);

    fireEvent.press(getByText('Test User'));
    expect(mockNavigate).toHaveBeenCalledWith('EditProfile');
  });

  it('navigates to CommuteSettings when pressed', () => {
    const { getByText } = render(<SettingsScreen {...defaultProps} />);

    fireEvent.press(getByText('출퇴근 설정'));
    expect(mockNavigate).toHaveBeenCalledWith('CommuteSettings');
  });

  it('shows sign out confirmation alert', () => {
    const { getByText } = render(<SettingsScreen {...defaultProps} />);

    fireEvent.press(getByText('로그아웃'));
    expect(Alert.alert).toHaveBeenCalledWith(
      '로그아웃',
      '정말 로그아웃하시겠습니까?',
      expect.any(Array),
    );
  });

  it('displays language and theme values', () => {
    const { getByText } = render(<SettingsScreen {...defaultProps} />);

    expect(getByText('한국어')).toBeTruthy();
    expect(getByText('시스템 설정 따름')).toBeTruthy();
  });

  // QA r2 17: 26 HTML .ico — 실시간 제보 i-msg(둥근 말풍선), 지연증명서 i-file(줄 있는 문서),
  // 의견 보내기 i-send, 개인정보 i-shield(체크 있는 방패).
  it('uses the 26 design icons for 제보·증명서·의견·개인정보 rows', () => {
    const { UNSAFE_queryAllByType } = render(<SettingsScreen {...defaultProps} />);
    expect(UNSAFE_queryAllByType('MessageCircle' as never)).toHaveLength(1);
    expect(UNSAFE_queryAllByType('FileText' as never)).toHaveLength(1);
    expect(UNSAFE_queryAllByType('Send' as never)).toHaveLength(1);
    expect(UNSAFE_queryAllByType('MessageSquare' as never)).toHaveLength(0);
    expect(UNSAFE_queryAllByType('FileCheck' as never)).toHaveLength(0);
    expect(UNSAFE_queryAllByType('Shield' as never)).toHaveLength(0);
  });

  it('renders version info', () => {
    const { getByText } = render(<SettingsScreen {...defaultProps} />);

    expect(getByText('v1.3.0 (12)')).toBeTruthy();
    expect(getByText('LiveMetro 1.3.0 (12)')).toBeTruthy();
  });

  it('renders running OTA update info with full update ID (#418)', () => {
    const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

    const row = getByTestId('settings-ota-info');
    expect(row.props.accessibilityLabel).toBe(
      'OTA 업데이트 ID 0195f2a1-7c3e-7b10-9d2a-4e5f6a7b8c9d, 채널 preview, 런타임 1.1.0',
    );
    expect(row).toHaveTextContent('OTA preview · 1.1.0 · 0195f2a1-7c3e-7b10-9d2a-4e5f6a7b8c9d');
  });

  describe('Navigation', () => {
    it('navigates to edit profile when edit button is pressed', () => {
      const { getAllByText } = render(<SettingsScreen {...defaultProps} />);
      const editButtons = getAllByText('Test User');

      fireEvent.press(editButtons[0]);
      expect(mockNavigate).toHaveBeenCalledWith('EditProfile');
    });

    it('navigates to CommuteSettings', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      fireEvent.press(getByText('출퇴근 설정'));
      expect(mockNavigate).toHaveBeenCalledWith('CommuteSettings');
    });

    it('navigates to DelayNotification', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      fireEvent.press(getByText('지연 알림'));
      expect(mockNavigate).toHaveBeenCalledWith('DelayNotification');
    });

    it('navigates to NotificationTime', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      fireEvent.press(getByText('알림 시간대'));
      expect(mockNavigate).toHaveBeenCalledWith('NotificationTime');
    });

    it('navigates to SoundSettings', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      fireEvent.press(getByText('소리 설정'));
      expect(mockNavigate).toHaveBeenCalledWith('SoundSettings');
    });

    it('navigates to LanguageSettings', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      fireEvent.press(getByText('언어'));
      expect(mockNavigate).toHaveBeenCalledWith('LanguageSettings');
    });

    it('navigates to ThemeSettings', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      fireEvent.press(getByText('테마'));
      expect(mockNavigate).toHaveBeenCalledWith('ThemeSettings');
    });

    it('navigates to LocationPermission', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      fireEvent.press(getByText('위치 권한'));
      expect(mockNavigate).toHaveBeenCalledWith('LocationPermission');
    });

    it('navigates to Help', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      fireEvent.press(getByText('도움말'));
      expect(mockNavigate).toHaveBeenCalledWith('Help');
    });

    it('navigates to PrivacyPolicy', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      fireEvent.press(getByText('개인정보처리방침'));
      expect(mockNavigate).toHaveBeenCalledWith('PrivacyPolicy');
    });

    it('navigates to TermsOfService', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      fireEvent.press(getByText('서비스 이용약관'));
      expect(mockNavigate).toHaveBeenCalledWith('TermsOfService');
    });

    it('pushes DelayFeed on the root stack (not the same-named tab) so it gets a back button', () => {
      mockGetParent.mockReturnValue({ navigate: mockRootStackNavigate });
      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      fireEvent.press(getByText('실시간 제보'));
      expect(mockGetParent).toHaveBeenCalledWith('RootStack');
      expect(mockRootStackNavigate).toHaveBeenCalledWith('DelayFeed');
      expect(mockNavigate).not.toHaveBeenCalledWith('DelayFeed');
    });

    it('falls back to bubbling navigate when the root stack is not found', () => {
      mockGetParent.mockReturnValue(undefined);
      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      fireEvent.press(getByText('실시간 제보'));
      expect(mockNavigate).toHaveBeenCalledWith('DelayFeed');
    });

    it('navigates to DelayCertificate via root navigation', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      fireEvent.press(getByText('지연증명서'));
      expect(mockNavigate).toHaveBeenCalledWith('DelayCertificate');
    });
  });

  describe('Session persistence (replaces the auto-login toggle)', () => {
    it('explains that sign-in persists instead of offering an inert toggle', async () => {
      const { getByText, queryByText } = render(<SettingsScreen {...defaultProps} />);

      await waitFor(() => expect(getByText('로그인 상태 유지')).toBeTruthy());
      expect(getByText('로그아웃하기 전까지 로그인 상태가 유지됩니다')).toBeTruthy();
      expect(queryByText('자동로그인')).toBeNull();
    });

    it('no longer reads the legacy auto-login flag', async () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      await waitFor(() => expect(getByText('로그인 상태 유지')).toBeTruthy());
      expect(AsyncStorage.getItem).not.toHaveBeenCalledWith('@livemetro_auto_login_enabled');
    });
  });

  describe('Biometric Toggle', () => {
    it('shows unavailable message when biometric is not available', async () => {
      const { isBiometricAvailable } = require('@/services/auth/biometricService');
      isBiometricAvailable.mockResolvedValue(false);

      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      await waitFor(() => {
        expect(isBiometricAvailable).toHaveBeenCalled();
      });

      // Should render biometric unavailable message
      expect(getByText('이 기기에서 사용할 수 없음')).toBeTruthy();
    });

    it('checks biometric availability on mount', async () => {
      const { isBiometricAvailable, isBiometricLoginEnabled, getBiometricTypeName } = require('@/services/auth/biometricService');
      isBiometricAvailable.mockResolvedValue(true);
      isBiometricLoginEnabled.mockResolvedValue(false);
      getBiometricTypeName.mockResolvedValue('Face ID');

      render(<SettingsScreen {...defaultProps} />);

      await waitFor(() => {
        expect(isBiometricAvailable).toHaveBeenCalled();
        expect(isBiometricLoginEnabled).toHaveBeenCalled();
        expect(getBiometricTypeName).toHaveBeenCalled();
      });
    });

    it('renders Face ID when biometric type is Face ID', async () => {
      const { isBiometricAvailable, isBiometricLoginEnabled, getBiometricTypeName } = require('@/services/auth/biometricService');
      isBiometricAvailable.mockResolvedValue(true);
      isBiometricLoginEnabled.mockResolvedValue(false);
      getBiometricTypeName.mockResolvedValue('Face ID');

      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      await waitFor(() => {
        expect(getByText('Face ID 로그인')).toBeTruthy();
      });
    });

    it('renders Fingerprint when biometric type is Fingerprint', async () => {
      const { isBiometricAvailable, isBiometricLoginEnabled, getBiometricTypeName } = require('@/services/auth/biometricService');
      isBiometricAvailable.mockResolvedValue(true);
      isBiometricLoginEnabled.mockResolvedValue(false);
      getBiometricTypeName.mockResolvedValue('Fingerprint');

      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      await waitFor(() => {
        expect(getByText('Fingerprint 로그인')).toBeTruthy();
      });
    });
  });

  describe('Sign Out', () => {
    it('calls signOut when confirmed', async () => {
      const { useAuth } = require('@/services/auth/AuthContext');
      const mockSignOut = jest.fn().mockResolvedValue(undefined);
      useAuth.mockReturnValue({
        user: {
          uid: 'test-uid',
          displayName: 'Test User',
          email: 'test@example.com',
          isAnonymous: false,
        },
        firebaseUser: null,
        loading: false,
        signInAnonymously: jest.fn(),
        signInWithEmail: jest.fn(),
        signUpWithEmail: jest.fn(),
        signOut: mockSignOut,
        updateUserProfile: jest.fn(),
        resetPassword: jest.fn(),
        changePassword: jest.fn(),
      });

      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByText('로그아웃'));

      const callArgs = (Alert.alert as jest.Mock).mock.calls[0];
      const buttons = callArgs[2];
      const signOutButton = buttons.find((btn: any) => btn.style === 'destructive');

      await waitFor(() => {
        signOutButton.onPress();
      });

      expect(mockSignOut).toHaveBeenCalled();
    });

    it('handles sign out error', async () => {
      const { useAuth } = require('@/services/auth/AuthContext');
      const mockSignOut = jest.fn().mockRejectedValue(new Error('Sign out failed'));
      useAuth.mockReturnValue({
        user: {
          uid: 'test-uid',
          displayName: 'Test User',
          email: 'test@example.com',
          isAnonymous: false,
        },
        firebaseUser: null,
        loading: false,
        signInAnonymously: jest.fn(),
        signInWithEmail: jest.fn(),
        signUpWithEmail: jest.fn(),
        signOut: mockSignOut,
        updateUserProfile: jest.fn(),
        resetPassword: jest.fn(),
        changePassword: jest.fn(),
      });

      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByText('로그아웃'));

      const callArgs = (Alert.alert as jest.Mock).mock.calls[0];
      const buttons = callArgs[2];
      const signOutButton = buttons.find((btn: any) => btn.style === 'destructive');

      await waitFor(() => {
        signOutButton.onPress();
      });

      expect(Alert.alert).toHaveBeenCalledWith('오류', '로그아웃에 실패했습니다.');
    });

    it('shows sign out alert with cancel option', async () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByText('로그아웃'));

      expect(Alert.alert).toHaveBeenCalledWith(
        '로그아웃',
        expect.stringContaining('정말'),
        expect.any(Array)
      );
    });
  });

  describe('Language Support', () => {
    it('displays language setting value from i18n', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      // Should display the current language setting
      expect(getByText('한국어')).toBeTruthy();
      expect(getByText('언어')).toBeTruthy();
    });
  });

  describe('Theme Support', () => {
    it('renders dark theme values', () => {
      (useTheme as jest.Mock).mockReturnValueOnce({
        themeMode: 'dark',
        colors: {
          primary: '#007AFF',
          background: '#000000',
          backgroundSecondary: '#1C1C1E',
          surface: '#2C2C2E',
          textPrimary: '#FFFFFF',
          textSecondary: '#8E8E93',
          textTertiary: '#C7C7CC',
          textDisabled: '#D1D1D6',
          textInverse: '#000000',
          borderLight: '#E5E5EA',
          borderMedium: '#D1D1D6',
          error: '#FF3B30',
          success: '#34C759',
          warning: '#FF9500',
          white: '#FFFFFF',
        },
      });

      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      expect(getByText('다크 모드')).toBeTruthy();
    });

    it('renders light theme values', () => {
      (useTheme as jest.Mock).mockReturnValueOnce({
        themeMode: 'light',
        colors: {
          primary: '#007AFF',
          background: '#FFFFFF',
          backgroundSecondary: '#F2F2F7',
          surface: '#FFFFFF',
          textPrimary: '#000000',
          textSecondary: '#8E8E93',
          textTertiary: '#C7C7CC',
          textDisabled: '#D1D1D6',
          textInverse: '#FFFFFF',
          borderLight: '#E5E5EA',
          borderMedium: '#D1D1D6',
          error: '#FF3B30',
          success: '#34C759',
          warning: '#FF9500',
          white: '#FFFFFF',
        },
      });

      const { getByText } = render(<SettingsScreen {...defaultProps} />);
      expect(getByText('라이트 모드')).toBeTruthy();
    });
  });

  describe('Edge Cases', () => {
    it('handles biometric initialization error gracefully', async () => {
      const { isBiometricAvailable } = require('@/services/auth/biometricService');
      isBiometricAvailable.mockRejectedValue(new Error('Biometric check failed'));

      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      await waitFor(() => {
        expect(isBiometricAvailable).toHaveBeenCalled();
      });

      // Should still render without crashing
      expect(getByText('Test User')).toBeTruthy();
    });

    it('handles a status lookup error on mount gracefully', async () => {
      const { isBiometricAvailable } = require('@/services/auth/biometricService');
      (isBiometricAvailable as jest.Mock).mockRejectedValueOnce(new Error('Storage error'));

      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      await waitFor(() => {
        expect(isBiometricAvailable).toHaveBeenCalled();
      });

      // Should still render without crashing
      expect(getByText('Test User')).toBeTruthy();
    });

    it('handles biometric status update', async () => {
      const { isBiometricAvailable, isBiometricLoginEnabled, getBiometricTypeName } = require('@/services/auth/biometricService');
      isBiometricAvailable.mockResolvedValue(true);
      isBiometricLoginEnabled.mockResolvedValue(false);
      getBiometricTypeName.mockResolvedValue('생체인증');

      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      await waitFor(() => {
        expect(isBiometricAvailable).toHaveBeenCalled();
      });

      expect(getByText('생체인증 로그인')).toBeTruthy();
    });

    it('renders all section titles', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByText('알림 설정')).toBeTruthy();
      expect(getByText('지연 정보')).toBeTruthy();
      expect(getByText('앱 설정')).toBeTruthy();
      expect(getByText('보안')).toBeTruthy();
      expect(getByText('정보')).toBeTruthy();
    });

    it('renders delay info section with Live Reports and Delay Certificate', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByText('실시간 제보')).toBeTruthy();
      expect(getByText('지연증명서')).toBeTruthy();
    });
  });

  describe('Settings Items Rendering', () => {
    it('renders help icon and text', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByText('도움말')).toBeTruthy();
      expect(getByText('앱 사용법 및 FAQ')).toBeTruthy();
    });

    it('renders privacy policy item', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByText('개인정보처리방침')).toBeTruthy();
    });

    it('renders terms of service item', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByText('서비스 이용약관')).toBeTruthy();
    });

    it('renders location permission item', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByText('위치 권한')).toBeTruthy();
      expect(getByText('주변 역 검색을 위해 필요')).toBeTruthy();
    });
  });

  describe('Profile Section', () => {
    it('displays user profile with name and email', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByText('Test User')).toBeTruthy();
      expect(getByText('test@example.com')).toBeTruthy();
    });

    it('renders user profile section with correct structure', () => {
      const { getAllByText } = render(<SettingsScreen {...defaultProps} />);

      // Should have profile card
      const profileNames = getAllByText('Test User');
      expect(profileNames.length).toBeGreaterThan(0);
    });
  });

  describe('Sign Out Button', () => {
    it('displays sign out button', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByText('로그아웃')).toBeTruthy();
    });

    it('sign out button is pressable', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      const signOutButtons = getByText('로그아웃');
      expect(signOutButtons).toBeTruthy();
    });
  });

  describe('Settings Navigation Items', () => {
    it('navigates to all notification settings', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      const commuteItem = getByText('출퇴근 설정');
      fireEvent.press(commuteItem);
      expect(mockNavigate).toHaveBeenCalledWith('CommuteSettings');

      mockNavigate.mockClear();

      const delayAlertItem = getByText('지연 알림');
      fireEvent.press(delayAlertItem);
      expect(mockNavigate).toHaveBeenCalledWith('DelayNotification');
    });

    it('navigates to all app preference settings', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      const languageItem = getByText('언어');
      fireEvent.press(languageItem);
      expect(mockNavigate).toHaveBeenCalledWith('LanguageSettings');

      mockNavigate.mockClear();

      const themeItem = getByText('테마');
      fireEvent.press(themeItem);
      expect(mockNavigate).toHaveBeenCalledWith('ThemeSettings');
    });

    it('renders app info items (terms row now navigates, version stays static)', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByText('서비스 이용약관')).toHaveTextContent('서비스 이용약관');
      expect(getByText('v1.3.0 (12)')).toHaveTextContent('v1.3.0 (12)');
    });
  });

  describe('Biometric Rendering', () => {
    it('displays biometric setting with correct type', async () => {
      const { isBiometricAvailable, isBiometricLoginEnabled, getBiometricTypeName } = require('@/services/auth/biometricService');
      isBiometricAvailable.mockResolvedValue(true);
      isBiometricLoginEnabled.mockResolvedValue(false);
      getBiometricTypeName.mockResolvedValue('Face ID');

      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      await waitFor(() => {
        expect(getByText('Face ID 로그인')).toBeTruthy();
      });
    });

    it('renders biometric description when available', async () => {
      const { isBiometricAvailable, isBiometricLoginEnabled, getBiometricTypeName } = require('@/services/auth/biometricService');
      isBiometricAvailable.mockResolvedValue(true);
      isBiometricLoginEnabled.mockResolvedValue(false);
      getBiometricTypeName.mockResolvedValue('Fingerprint');

      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      await waitFor(() => {
        expect(getByText('Fingerprint 로그인')).toBeTruthy();
      });
    });
  });

  describe('i18n Integration', () => {
    it('displays localized text from i18n', () => {
      const { getByText, queryByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByText('알림 설정')).toBeTruthy();
      expect(queryByText('취소')).toBeFalsy(); // Only in alerts
    });

    it('handles Korean language content correctly', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByText('출퇴근 설정')).toBeTruthy();
      expect(getByText('지연 알림')).toBeTruthy();
      expect(getByText('소리 설정')).toBeTruthy();
    });
  });

  describe('Theme Application', () => {
    it('applies colors from theme correctly', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      // Just verify rendering works with theme colors
      expect(getByText('Test User')).toBeTruthy();
    });

    it('renders with system theme mode', () => {
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByText('시스템 설정 따름')).toBeTruthy();
    });
  });

  describe('Dev Tools (__DEV__ only)', () => {
    // jest sets __DEV__ to true by default via the jest-react-native setup,
    // so the dev section must render. We assert presence + Alert wiring;
    // the actual delete chain is exercised in AuthContext + OnboardingContext
    // unit tests separately.
    it('renders the dev tools section with both reset and nuke buttons', () => {
      const { getByTestId, getByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByTestId('dev-tools-section')).toBeTruthy();
      expect(getByTestId('dev-reset-signup-flow')).toBeTruthy();
      expect(getByTestId('dev-nuke-account')).toBeTruthy();
      expect(getByText('온보딩 상태 리셋')).toBeTruthy();
      expect(getByText('회원 정보 모두 삭제')).toBeTruthy();
    });

    it('opens a destructive confirmation Alert when "회원 정보 모두 삭제" is pressed', () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('dev-nuke-account'));

      expect(alertSpy).toHaveBeenCalledWith(
        expect.stringContaining('회원 정보 모두 삭제'),
        expect.stringContaining('• Firebase 계정 (로그인 정보 포함)'),
        expect.arrayContaining([
          expect.objectContaining({ text: '취소' }),
          expect.objectContaining({ text: '모두 삭제', style: 'destructive' }),
        ]),
      );
      alertSpy.mockRestore();
    });
  });

  describe('길안내 감지 진단 (detection diagnostics)', () => {
    it('renders the diagnostics row', () => {
      const { getByTestId, getByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByTestId('settings-detection-diagnostics')).toBeTruthy();
      expect(getByText('길안내 감지 진단')).toBeTruthy();
    });

    it('loads the metrics and opens the summary Alert when pressed', async () => {
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('settings-detection-diagnostics'));

      await waitFor(() => {
        expect(loadDetectionEpisodes).toHaveBeenCalled();
        expect(Alert.alert).toHaveBeenCalledWith(
          '길안내 감지 진단',
          '기록 없음',
          expect.arrayContaining([
            expect.objectContaining({ text: '기록 초기화', style: 'destructive' }),
            expect.objectContaining({ text: '닫기', style: 'cancel' }),
          ]),
        );
      });
    });

    it('clears the metrics when the 기록 초기화 action is invoked', async () => {
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('settings-detection-diagnostics'));

      await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
      const call = (Alert.alert as jest.Mock).mock.calls.find(
        (c) => c[0] === '길안내 감지 진단',
      );
      const resetButton = call![2].find((b: { style?: string }) => b.style === 'destructive');
      resetButton.onPress();

      expect(clearDetectionMetrics).toHaveBeenCalled();
    });

    it('shows a friendly Alert when loading the metrics fails', async () => {
      (loadDetectionEpisodes as jest.Mock).mockRejectedValueOnce(new Error('load failed'));
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('settings-detection-diagnostics'));

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith('오류', '진단 정보를 불러오지 못했습니다.');
      });
    });

    it('shows the loadError Alert (not the summary) when the read returns null (R4)', async () => {
      // null = transient storage read failure → surface the load error, never the
      // "기록 없음" summary (which would misrepresent a failure as empty history).
      (loadDetectionEpisodes as jest.Mock).mockResolvedValueOnce(null);
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('settings-detection-diagnostics'));

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith('오류', '진단 정보를 불러오지 못했습니다.');
      });
      // The summary Alert must NOT have been shown.
      expect(Alert.alert).not.toHaveBeenCalledWith(
        '길안내 감지 진단',
        expect.anything(),
        expect.anything(),
      );
    });
  });

  describe('계정 삭제·로그아웃 시 감지 이력 파기 (R5, privacy)', () => {
    const authWith = (overrides: Record<string, unknown>) => ({
      user: {
        id: 'test-uid',
        displayName: 'Test User',
        email: 'test@example.com',
        isAnonymous: false,
      },
      firebaseUser: null,
      loading: false,
      signInAnonymously: jest.fn(),
      signInWithEmail: jest.fn(),
      signUpWithEmail: jest.fn(),
      signOut: jest.fn().mockResolvedValue(undefined),
      updateUserProfile: jest.fn(),
      resetPassword: jest.fn(),
      changePassword: jest.fn(),
      deleteCurrentUser: jest.fn().mockResolvedValue(undefined),
      ...overrides,
    });

    it('purges detection metrics after a successful account deletion', async () => {
      (useAuth as jest.Mock).mockReturnValue(authWith({}));
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('dev-nuke-account'));
      const nukeCall = (Alert.alert as jest.Mock).mock.calls.find(
        (c) => typeof c[0] === 'string' && c[0].includes('회원 정보 모두 삭제'),
      );
      const deleteButton = nukeCall![2].find(
        (b: { style?: string }) => b.style === 'destructive',
      );
      await deleteButton.onPress();

      expect(clearDetectionMetrics).toHaveBeenCalled();
    });

    // commuteSettings/<uid>는 출퇴근 경로 + 종점행 선호를 담은 원격 개인 데이터다.
    // 계정이 사라진 뒤 남으면 어떤 클라이언트로도 도달할 수 없는 고아 문서가 된다.
    it('deletes the remote commuteSettings document during account deletion', async () => {
      (useAuth as jest.Mock).mockReturnValue(authWith({}));
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('dev-nuke-account'));
      const nukeCall = (Alert.alert as jest.Mock).mock.calls.find(
        (c) => typeof c[0] === 'string' && c[0].includes('회원 정보 모두 삭제'),
      );
      const deleteButton = nukeCall![2].find(
        (b: { style?: string }) => b.style === 'destructive',
      );
      await deleteButton.onPress();

      expect(deleteCommuteSettings).toHaveBeenCalledWith('test-uid');
    });

    // 순서가 곧 수정이다: firestore.rules는 `request.auth.uid == userId`를 요구하므로
    // deleteUser 이후의 삭제는 permission-denied로 조용히 실패한다(테스트는 "호출됨"만
    // 보고 통과하지만 프로덕션 문서는 영원히 남는다). 호출 순서를 못 박는다.
    it('purges commuteSettings BEFORE deleting the auth account (rules need a token)', async () => {
      const mockDeleteCurrentUser = jest.fn().mockResolvedValue(undefined);
      (useAuth as jest.Mock).mockReturnValue(
        authWith({ deleteCurrentUser: mockDeleteCurrentUser }),
      );
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('dev-nuke-account'));
      const nukeCall = (Alert.alert as jest.Mock).mock.calls.find(
        (c) => typeof c[0] === 'string' && c[0].includes('회원 정보 모두 삭제'),
      );
      const deleteButton = nukeCall![2].find(
        (b: { style?: string }) => b.style === 'destructive',
      );
      await deleteButton.onPress();

      const purgeOrder = (deleteCommuteSettings as jest.Mock).mock.invocationCallOrder[0]!;
      const deleteUserOrder = mockDeleteCurrentUser.mock.invocationCallOrder[0]!;
      expect(purgeOrder).toBeLessThan(deleteUserOrder);
    });

    // `user`는 users/<uid> 문서 리스너가 채우므로 그 읽기가 실패/지연된 상태에서도
    // deleteCurrentUser(auth.currentUser 기준)는 성공한다. 그 창에서 파기를 건너뛰면
    // 계정만 사라지고 commuteSettings 문서가 고아로 남는다 — firebaseUser로 폴백.
    it('falls back to firebaseUser.uid when the user doc has not loaded', async () => {
      const mockDeleteCurrentUser = jest.fn().mockResolvedValue(undefined);
      (useAuth as jest.Mock).mockReturnValue(
        authWith({
          user: null,
          firebaseUser: { uid: 'test-uid' },
          deleteCurrentUser: mockDeleteCurrentUser,
        }),
      );
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('dev-nuke-account'));
      const nukeCall = (Alert.alert as jest.Mock).mock.calls.find(
        (c) => typeof c[0] === 'string' && c[0].includes('회원 정보 모두 삭제'),
      );
      const deleteButton = nukeCall![2].find(
        (b: { style?: string }) => b.style === 'destructive',
      );
      await deleteButton.onPress();

      expect(deleteCommuteSettings).toHaveBeenCalledWith('test-uid');
      expect(mockDeleteCurrentUser).toHaveBeenCalled();
    });

    // 일시적 Firestore 오류가 계정 삭제 자체를 막는 쪽이 더 나쁜 실패 모드다.
    it('still deletes the account when the commuteSettings purge fails (non-fatal)', async () => {
      (deleteCommuteSettings as jest.Mock).mockResolvedValueOnce({
        success: false,
        error: 'permission-denied',
      });
      const mockDeleteCurrentUser = jest.fn().mockResolvedValue(undefined);
      (useAuth as jest.Mock).mockReturnValue(
        authWith({ deleteCurrentUser: mockDeleteCurrentUser }),
      );
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('dev-nuke-account'));
      const nukeCall = (Alert.alert as jest.Mock).mock.calls.find(
        (c) => typeof c[0] === 'string' && c[0].includes('회원 정보 모두 삭제'),
      );
      const deleteButton = nukeCall![2].find(
        (b: { style?: string }) => b.style === 'destructive',
      );
      await deleteButton.onPress();

      expect(mockDeleteCurrentUser).toHaveBeenCalled();
      expect(clearDetectionMetrics).toHaveBeenCalled();
    });

    it('purges detection metrics after a successful sign out', async () => {
      const mockSignOut = jest.fn().mockResolvedValue(undefined);
      (useAuth as jest.Mock).mockReturnValue(authWith({ signOut: mockSignOut }));
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByText('로그아웃'));
      const callArgs = (Alert.alert as jest.Mock).mock.calls[0];
      const signOutButton = callArgs[2].find(
        (b: { style?: string }) => b.style === 'destructive',
      );
      await signOutButton.onPress();

      expect(mockSignOut).toHaveBeenCalled();
      expect(clearDetectionMetrics).toHaveBeenCalled();
    });

    it('does NOT purge detection metrics when sign out fails', async () => {
      const mockSignOut = jest.fn().mockRejectedValue(new Error('offline'));
      (useAuth as jest.Mock).mockReturnValue(authWith({ signOut: mockSignOut }));
      const { getByText } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByText('로그아웃'));
      const callArgs = (Alert.alert as jest.Mock).mock.calls[0];
      const signOutButton = callArgs[2].find(
        (b: { style?: string }) => b.style === 'destructive',
      );
      await signOutButton.onPress();

      // Sign out rejected → the purge (after the await) must not run.
      expect(clearDetectionMetrics).not.toHaveBeenCalled();
    });
  });

  // 정식 계정 삭제 경로(dev 전용 nuke와 별개). 서버 전수 파기 → 로컬 파기 →
  // 온보딩 리셋 → 로그아웃. 2단계 확인을 거치지 않으면 아무것도 실행되지 않는다.
  describe('계정 삭제 (정식 경로)', () => {
    const authWithDeletion = (overrides: Record<string, unknown>) => ({
      user: {
        id: 'test-uid',
        displayName: 'Test User',
        email: 'test@example.com',
        isAnonymous: false,
      },
      firebaseUser: null,
      loading: false,
      signInAnonymously: jest.fn(),
      signInWithEmail: jest.fn(),
      signUpWithEmail: jest.fn(),
      signOut: jest.fn().mockResolvedValue(undefined),
      updateUserProfile: jest.fn(),
      resetPassword: jest.fn(),
      changePassword: jest.fn(),
      deleteCurrentUser: jest.fn().mockResolvedValue(undefined),
      ...overrides,
    });

    /** 1차 Alert에서 '계속'을 눌러 2차 확인 Alert를 띄운다. */
    const openFinalConfirm = (): void => {
      const firstCall = (Alert.alert as jest.Mock).mock.calls.find(
        (c) => c[0] === '계정 삭제',
      );
      const continueButton = firstCall![2].find(
        (b: { style?: string }) => b.style === 'destructive',
      );
      continueButton.onPress();
    };

    /** 2차 Alert의 '영구 삭제'를 눌러 실제 삭제를 실행한다. */
    const pressFinalDelete = async (): Promise<void> => {
      const finalCall = (Alert.alert as jest.Mock).mock.calls.find(
        (c) => c[0] === '정말 삭제하시겠습니까?',
      );
      const deleteButton = finalCall![2].find(
        (b: { text?: string }) => b.text === '영구 삭제',
      );
      await deleteButton.onPress();
    };

    it('설정 화면에 정식 계정 삭제 항목이 노출된다', () => {
      (useAuth as jest.Mock).mockReturnValue(authWithDeletion({}));
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      expect(getByTestId('settings-delete-account')).toBeTruthy();
    });

    it('1차 경고에 작성물 삭제와 되돌릴 수 없음을 명시한다', () => {
      (useAuth as jest.Mock).mockReturnValue(authWithDeletion({}));
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('settings-delete-account'));

      const firstCall = (Alert.alert as jest.Mock).mock.calls.find(
        (c) => c[0] === '계정 삭제',
      );
      expect(firstCall![1]).toContain('작성한 지연·혼잡도 제보와 댓글');
      expect(firstCall![1]).toContain('다른 이용자의 댓글도 함께 삭제됩니다');
      expect(firstCall![1]).not.toContain('익명');
      expect(firstCall![1]).toContain('되돌릴 수 없습니다');
    });

    it('버튼 아래 안내가 작성물 보존을 약속하지 않는다', () => {
      (useAuth as jest.Mock).mockReturnValue(authWithDeletion({}));
      const { getByText, queryByText } = render(<SettingsScreen {...defaultProps} />);

      expect(getByText('계정과 개인 데이터, 작성한 제보와 댓글이 영구 삭제됩니다.')).toBeTruthy();
      expect(queryByText(/익명 처리/)).toBeNull();
    });

    it('1차 확인만으로는 삭제하지 않는다 (2단계 확인)', () => {
      (useAuth as jest.Mock).mockReturnValue(authWithDeletion({}));
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('settings-delete-account'));
      openFinalConfirm();

      // 2차 Alert만 떴을 뿐 서비스는 아직 호출되지 않아야 한다.
      expect(
        (Alert.alert as jest.Mock).mock.calls.some(
          (c) => c[0] === '정말 삭제하시겠습니까?',
        ),
      ).toBe(true);
      expect(deleteAccountAndPurgeLocalData).not.toHaveBeenCalled();
    });

    it('1차에서 취소하면 2차 확인도 삭제도 일어나지 않는다', () => {
      (useAuth as jest.Mock).mockReturnValue(authWithDeletion({}));
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('settings-delete-account'));
      const firstCall = (Alert.alert as jest.Mock).mock.calls.find(
        (c) => c[0] === '계정 삭제',
      );
      const cancelButton = firstCall![2].find(
        (b: { style?: string }) => b.style === 'cancel',
      );
      cancelButton.onPress?.();

      expect(
        (Alert.alert as jest.Mock).mock.calls.some(
          (c) => c[0] === '정말 삭제하시겠습니까?',
        ),
      ).toBe(false);
      expect(deleteAccountAndPurgeLocalData).not.toHaveBeenCalled();
    });

    it('2단계 확인을 모두 거치면 서버 파기 후 로그아웃한다', async () => {
      const mockSignOut = jest.fn().mockResolvedValue(undefined);
      (useAuth as jest.Mock).mockReturnValue(
        authWithDeletion({ signOut: mockSignOut }),
      );
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('settings-delete-account'));
      openFinalConfirm();
      await pressFinalDelete();

      expect(deleteAccountAndPurgeLocalData).toHaveBeenCalledTimes(1);
      expect(mockSignOut).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith(
          '삭제 완료',
          expect.stringContaining('삭제되었습니다'),
        );
      });
    });

    // 로그인된 채로 기록을 지우면 로그아웃이 끝날 때까지 약관 화면이 보인다.
    it.each([
      ['성공하면', () => Promise.resolve()],
      ['실패해도', () => Promise.reject(new Error('offline'))],
    ])('로그아웃이 %s 그 뒤에 가입 기록을 지우고 완료를 안내한다', async (_name, signOutResult) => {
      const mockSignOut = jest.fn(signOutResult);
      const mockResetSignupFlow = jest.fn().mockResolvedValue(undefined);
      (useAuth as jest.Mock).mockReturnValue(
        authWithDeletion({ signOut: mockSignOut }),
      );
      (useOnboarding as jest.Mock).mockReturnValue({
        hasCompletedOnboarding: true,
        hasSeenSignupCelebration: true,
        hasAgreedToTerms: true,
        isCheckingStatus: false,
        completeOnboarding: jest.fn(),
        skipOnboarding: jest.fn(),
        resetOnboarding: jest.fn(),
        resetSignupFlow: mockResetSignupFlow,
        markCelebrationSeen: jest.fn(),
        markTermsAgreed: jest.fn(),
      });
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('settings-delete-account'));
      openFinalConfirm();
      await pressFinalDelete();

      const resetOrder = mockResetSignupFlow.mock.invocationCallOrder[0]!;
      const signOutOrder = mockSignOut.mock.invocationCallOrder[0]!;
      expect(resetOrder).toBeGreaterThan(signOutOrder);
      await waitFor(() =>
        expect(Alert.alert).toHaveBeenLastCalledWith('삭제 완료', expect.any(String)),
      );
    });

    it('삭제 실패 시 로그아웃하지 않고 친화 메시지를 보여준다', async () => {
      (deleteAccountAndPurgeLocalData as jest.Mock).mockResolvedValueOnce({
        success: false,
        error: '네트워크가 불안정합니다. 잠시 후 다시 시도해 주세요.',
      });
      const mockSignOut = jest.fn().mockResolvedValue(undefined);
      (useAuth as jest.Mock).mockReturnValue(
        authWithDeletion({ signOut: mockSignOut }),
      );
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('settings-delete-account'));
      openFinalConfirm();
      await pressFinalDelete();

      expect(mockSignOut).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenCalledWith(
        '계정 삭제 실패',
        '네트워크가 불안정합니다. 잠시 후 다시 시도해 주세요.',
      );
    });

    it('삭제 실패해도 계정은 살아 있으므로 재시도할 수 있다', async () => {
      (deleteAccountAndPurgeLocalData as jest.Mock)
        .mockResolvedValueOnce({ success: false, error: '일시적 오류' })
        .mockResolvedValueOnce({ success: true });
      const mockSignOut = jest.fn().mockResolvedValue(undefined);
      (useAuth as jest.Mock).mockReturnValue(
        authWithDeletion({ signOut: mockSignOut }),
      );
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('settings-delete-account'));
      openFinalConfirm();
      await pressFinalDelete();
      expect(mockSignOut).not.toHaveBeenCalled();

      (Alert.alert as jest.Mock).mockClear();
      fireEvent.press(getByTestId('settings-delete-account'));
      openFinalConfirm();
      await pressFinalDelete();

      expect(deleteAccountAndPurgeLocalData).toHaveBeenCalledTimes(2);
      expect(mockSignOut).toHaveBeenCalledTimes(1);
    });

    // 서버가 Auth 레코드까지 지우므로 클라이언트 deleteUser는 토큰 무효 상태에서
    // 실패할 뿐이다. 호출하지 않는 것이 계약이다.
    it('클라이언트 deleteCurrentUser는 호출하지 않는다', async () => {
      const mockDeleteCurrentUser = jest.fn().mockResolvedValue(undefined);
      (useAuth as jest.Mock).mockReturnValue(
        authWithDeletion({ deleteCurrentUser: mockDeleteCurrentUser }),
      );
      const { getByTestId } = render(<SettingsScreen {...defaultProps} />);

      fireEvent.press(getByTestId('settings-delete-account'));
      openFinalConfirm();
      await pressFinalDelete();

      expect(mockDeleteCurrentUser).not.toHaveBeenCalled();
    });
  });
});
