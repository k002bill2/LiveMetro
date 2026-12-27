/**
 * Signup routes against the REAL RootNavigator, AuthScreen, EmailLoginScreen,
 * SignUpScreen and SignupStep2Screen. Only unrelated screens are stubbed.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { useOnboarding } from '@/contexts/OnboardingContext';
import { RootNavigator, type RootStackParamList } from '@/navigation/RootNavigator';
import { useAuth } from '@/services/auth/AuthContext';

jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: jest.fn(() => ({ user: null, loading: false })),
}));
jest.mock('@/services/theme', () => ({
  // Stateful like the real hook, so calling it outside a component is caught.
  useSemanticTokens: () => {
    jest.requireActual('react').useState(0);
    return jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light;
  },
  useTheme: jest.fn(() => ({ isDark: false })),
}));
jest.mock('@/contexts/OnboardingContext', () => ({
  OnboardingProvider: ({ children }: { children: React.ReactNode }) => children,
  useOnboarding: jest.fn(() => ({})),
}));
jest.mock('@/services/i18n', () => ({
  useTranslation: jest.fn(() => jest.requireActual('@/services/i18n/translations').translations.ko),
}));
jest.mock('@/hooks/useAppleAuthAvailability', () => ({ useAppleAuthAvailability: jest.fn(() => false) }));
jest.mock('@/services/auth/biometricService', () => ({
  isBiometricAvailable: jest.fn().mockResolvedValue(false),
  isBiometricLoginEnabled: jest.fn().mockResolvedValue(false),
  getBiometricTypeName: jest.fn().mockResolvedValue('Face ID'),
  performBiometricLogin: jest.fn(),
}));
jest.mock('@/screens/auth/SignupStep3Screen', () => ({ __esModule: true, default: () => null, SignupStep3Screen: () => 'STEP3' }));
jest.mock('@/screens/home/HomeScreen', () => ({ __esModule: true, default: () => null, HomeScreen: () => null }));
jest.mock('@/screens/map/SubwayMapScreen', () => ({ __esModule: true, default: () => null, SubwayMapScreen: () => null }));
jest.mock('@/screens/map/CurrentLocationMapScreen', () => ({ __esModule: true, default: () => null, CurrentLocationMapScreen: () => null }));
jest.mock('@/screens/favorites/FavoritesScreen', () => ({ __esModule: true, default: () => null, FavoritesScreen: () => null }));
jest.mock('@/screens/alerts/AlertsScreen', () => ({ __esModule: true, default: () => null, AlertsScreen: () => null }));
jest.mock('@/screens/station/StationNavigatorScreen', () => ({ __esModule: true, default: () => null, StationNavigatorScreen: () => null }));
jest.mock('@/screens/station/StationDetailScreen', () => ({ __esModule: true, default: () => null, StationDetailScreen: () => null }));
jest.mock('@/screens/station/TrainSelectionScreen', () => ({ __esModule: true, default: () => null, TrainSelectionScreen: () => null }));
jest.mock('@/screens/station/TrainPositionScreen', () => ({ __esModule: true, default: () => null, TrainPositionScreen: () => null }));
jest.mock('@/screens/delays/DelayCertificateScreen', () => ({ __esModule: true, default: () => null, DelayCertificateScreen: () => null }));
jest.mock('@/screens/delays/DelayFeedScreen', () => ({ __esModule: true, default: () => null, DelayFeedScreen: () => null }));
jest.mock('@/screens/delays/ReportDetailScreenAdapter', () => ({ __esModule: true, default: () => null, ReportDetailScreenAdapter: () => null }));
jest.mock('@/screens/delays/ReportFeedbackScreenAdapter', () => ({ __esModule: true, default: () => null, ReportFeedbackScreenAdapter: () => null }));
jest.mock('@/screens/route/AlternativeRoutesScreen', () => ({ __esModule: true, default: () => null, AlternativeRoutesScreen: () => null }));
jest.mock('@/screens/guidance/RouteGuidanceScreen', () => ({ __esModule: true, default: () => null, RouteGuidanceScreen: () => null }));
jest.mock('@/screens/route/RoutesTabScreen', () => ({ __esModule: true, default: () => null, RoutesTabScreen: () => null }));
jest.mock('@/screens/prediction', () => ({ __esModule: true, default: () => null, WeeklyPredictionScreen: () => null }));
jest.mock('@/navigation/SettingsNavigator', () => ({ SettingsNavigator: () => null }));
jest.mock('@/navigation/OnboardingNavigator', () => ({ OnboardingNavigator: () => null }));

const navigationRef = createNavigationContainerRef<RootStackParamList>();
const routeName = (): string | undefined => navigationRef.getCurrentRoute()?.name;
const start = async (): Promise<void> => {
  render(
    <NavigationContainer ref={navigationRef}>
      <RootNavigator />
    </NavigationContainer>,
  );
  await act(async () => undefined);
};
const press = async (testID: string): Promise<void> =>
  act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });

it('logged-out "가입하기" reaches the registered SignUp route', async () => {
  await start();
  await press('email-cta');
  expect(routeName()).toBe('EmailLogin');
  await press('goto-signup');

  expect(routeName()).toBe('SignUp');
  expect(screen.getByTestId('nickname-input')).toBeTruthy();
});

describe('terms screen after a Kakao sign-in', () => {
  const typed = `Aa1!${Date.now()}`;
  const form = {
    'email-input': 'k@test.com',
    'nickname-input': '지수',
    'password-input': typed,
    'password-confirm-input': typed,
  };

  beforeEach(async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'k1', isAnonymous: false, email: '' },
      firebaseUser: { email: null, displayName: null },
      loading: false,
    });
    (useOnboarding as jest.Mock).mockReturnValue({
      hasCompletedOnboarding: false,
      hasSeenSignupCelebration: false,
      hasAgreedToTerms: false,
      isCheckingStatus: false,
    });
    await start();
  });

  it.each([
    ['agreement-terms-detail', 'TermsOfService', '서비스이용약관'],
    ['agreement-privacy-detail', 'PrivacyPolicy', '개인정보처리방침'],
  ])('%s opens %s and going back keeps the form', async (detailId, route, title) => {
    Object.entries(form).forEach(([id, value]) => fireEvent.changeText(screen.getByTestId(id), value));
    await press('agreement-terms');

    await press(detailId);
    expect(routeName()).toBe(route);
    expect(screen.getByTestId('legal-meta-card')).toBeTruthy();
    expect(screen.UNSAFE_getAllByProps({ title, hidden: false }).length).toBeGreaterThan(0);

    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: '뒤로' }));
    });
    expect(routeName()).toBe('SignupStep2');
    Object.entries(form).forEach(([id, value]) => expect(screen.getByTestId(id).props.value).toBe(value));
    expect(screen.getByTestId('agreement-terms').props.accessibilityState.checked).toBe(true);
    expect(screen.getByTestId('agreement-privacy').props.accessibilityState.checked).toBe(false);
  });

  it.each(['agreement-age-detail', 'agreement-marketing-detail'])('%s has no document and stays', async (detailId) => {
    await press(detailId);
    expect(routeName()).toBe('SignupStep2');
  });
});
