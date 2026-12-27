/**
 * EmailLogin → SignUp → legal document → back, on a real native-stack: the
 * documents open before sign-in and everything the user entered survives.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import {
  NavigationContainer,
  createNavigationContainerRef,
  type ParamListBase,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { EmailLoginScreen } from '@/screens/auth/EmailLoginScreen';
import { SignUpScreen } from '@/screens/auth/SignUpScreen';
import { PrivacyPolicyScreen } from '@/screens/settings/PrivacyPolicyScreen';
import { TermsOfServiceScreen } from '@/screens/settings/TermsOfServiceScreen';

jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: jest.fn(() => ({
    signInWithEmail: jest.fn(),
    resetPassword: jest.fn(),
    signUpWithEmail: jest.fn(),
    linkEmailToCurrentUser: jest.fn(),
  })),
}));
jest.mock('@/services/auth/biometricService', () => ({
  isBiometricAvailable: jest.fn().mockResolvedValue(false),
  isBiometricLoginEnabled: jest.fn().mockResolvedValue(false),
  getBiometricTypeName: jest.fn().mockResolvedValue('Face ID'),
  enableBiometricLogin: jest.fn(),
}));
jest.mock('@/utils/firebaseDebug', () => ({
  analyzeAuthError: jest.fn(),
  printFirebaseDebugInfo: jest.fn(),
}));
jest.mock('@/services/theme', () => ({
  useSemanticTokens: () => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light,
  useTheme: jest.fn(() => ({ isDark: false })),
}));
jest.mock('@/services/theme/themeContext', () => ({ useTheme: jest.fn(() => ({ isDark: false })) }));

const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef<ParamListBase>();
const currentRoute = (): string | undefined => navigationRef.getCurrentRoute()?.name;

beforeEach(async () => {
  render(
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="EmailLogin" component={EmailLoginScreen} />
        <Stack.Screen name="SignUp" component={SignUpScreen} />
        <Stack.Screen name="TermsOfService" component={TermsOfServiceScreen} />
        <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await act(async () => { fireEvent.press(screen.getByTestId('goto-signup')); });
  expect(currentRoute()).toBe('SignUp');
});

it('the signup back button returns to the email login screen', async () => {
  await act(async () => { fireEvent.press(screen.getByTestId('signup-step2-header-back')); });

  expect(currentRoute()).toBe('EmailLogin');
});

it.each([
  ['agreement-terms-detail', 'TermsOfService'],
  ['agreement-privacy-detail', 'PrivacyPolicy'],
])('%s opens %s and keeps the entered values and consent on return', async (detailId, routeName) => {
  fireEvent.changeText(screen.getByTestId('nickname-input'), '지수');
  fireEvent.changeText(screen.getByTestId('password-confirm-input'), 'typed-value');
  fireEvent.press(screen.getByTestId('agreement-age'));

  await act(async () => { fireEvent.press(screen.getByTestId(detailId)); });
  expect(currentRoute()).toBe(routeName);
  expect(screen.getByTestId('legal-meta-card')).toBeTruthy();

  await act(async () => { navigationRef.goBack(); });
  expect(currentRoute()).toBe('SignUp');
  expect(screen.getByTestId('nickname-input').props.value).toBe('지수');
  expect(screen.getByTestId('password-confirm-input').props.value).toBe('typed-value');
  expect(screen.getByTestId('agreement-age').props.accessibilityState).toEqual({ checked: true });
});
