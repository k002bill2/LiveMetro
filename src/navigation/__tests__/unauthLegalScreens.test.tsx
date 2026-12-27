/**
 * Logged-out stack → legal documents, and the first signup screen after
 * sign-in, against the REAL RootNavigator and native-stack. Only the unrelated screens are stubbed.
 */
import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';import { useOnboarding } from '@/contexts/OnboardingContext';
import { RootNavigator } from '@/navigation/RootNavigator';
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
jest.mock('@/services/i18n', () => ({ useTranslation: jest.fn(() => ({})) }));
jest.mock('@/hooks/useAppleAuthAvailability', () => ({ useAppleAuthAvailability: jest.fn(() => false) }));
jest.mock('@/services/auth/biometricService', () => ({
  isBiometricAvailable: jest.fn().mockResolvedValue(false),
  isBiometricLoginEnabled: jest.fn().mockResolvedValue(false),
  getBiometricTypeName: jest.fn().mockResolvedValue('Face ID'),
  performBiometricLogin: jest.fn(),
}));
jest.mock('@/screens/auth/EmailLoginScreen', () => ({ __esModule: true, default: () => null, EmailLoginScreen: () => null }));
jest.mock('@/screens/auth/SignUpScreen', () => ({ __esModule: true, default: () => null, SignUpScreen: () => null }));
jest.mock('@/screens/auth/TermsConsentScreen', () => ({ TermsConsentScreen: () => 'TERMS' }));
jest.mock('@/screens/auth/SignupStep2Screen', () => ({ __esModule: true, default: () => null, SignupStep2Screen: () => 'STEP2' }));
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

// No SafeAreaProvider here on purpose: App.tsx has none, so RootNavigator must
// not read insets outside a navigator (which provides its own).
const renderLoggedOut = async (): Promise<void> => {
  render(
    <NavigationContainer>
      <RootNavigator />
    </NavigationContainer>,
  );
  await screen.findByTestId('auth-terms');
};

describe('logged-out stack legal documents', () => {
  it.each([
    ['auth-terms-tos', '서비스이용약관'],
    ['auth-terms-privacy', '개인정보처리방침'],
  ])('%s opens the document with title %s and a working back button', async (linkId, title) => {
    await renderLoggedOut();

    await act(async () => {
      fireEvent.press(screen.getByTestId(linkId));
    });

    expect(screen.getByTestId('legal-meta-card')).toBeTruthy();
    expect(screen.UNSAFE_getAllByProps({ title, hidden: false }).length).toBeGreaterThan(0);

    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: '뒤로' }));
    });
    expect(screen.queryByTestId('legal-meta-card')).toBeNull();
    expect(screen.getByTestId('auth-terms')).toBeTruthy();
  });

  it('footer link opens mailto because the stack has no Help route', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await renderLoggedOut();
    await act(async () => {
      fireEvent.press(screen.getByTestId('auth-terms-privacy'));
    });

    fireEvent.press(screen.getByTestId('legal-help-link'));

    expect(openURL.mock.calls).toEqual([['mailto:k002bill2@gmail.com']]);
    openURL.mockRestore();
  });
});

describe('first signup screen after sign-in', () => {
  it.each([
    ['Kakao account without an email', '', 'STEP2'],
    ['email account', 'a@test.com', 'TERMS'],
  ])('%s starts at the right screen', async (_label, email, marker) => {
    (useAuth as jest.Mock).mockReturnValue({ user: { id: 'u1', isAnonymous: false, email }, loading: false });
    (useOnboarding as jest.Mock).mockReturnValue({
      hasCompletedOnboarding: false,
      hasSeenSignupCelebration: false,
      hasAgreedToTerms: false,
      isCheckingStatus: false,
    });

    render(
      <NavigationContainer>
        <RootNavigator />
      </NavigationContainer>,
    );
    await act(async () => undefined);

    expect(JSON.stringify(screen.toJSON())).toContain(marker);
  });
});
