/**
 * SignupStep1 → PrivacyPolicy → back, on a real native-stack: the phone number
 * and consent the user entered must survive the round trip.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SignupStep1Screen } from '@/screens/auth/SignupStep1Screen';
import { PrivacyPolicyScreen } from '@/screens/settings/PrivacyPolicyScreen';

jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: jest.fn(() => ({ requestPhoneVerification: jest.fn(), confirmPhoneCode: jest.fn() })),
}));
jest.mock('@/services/theme', () => ({
  useSemanticTokens: () => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light,
  useTheme: jest.fn(() => ({ isDark: false })),
}));
jest.mock('@/services/theme/themeContext', () => ({ useTheme: jest.fn(() => ({ isDark: false })) }));
jest.mock('@/services/firebase/config', () => ({ firebaseConfig: {} }));
jest.mock('@/components/auth/recaptcha/RecaptchaVerifierModal', () => ({ RecaptchaVerifierModal: () => null }));

const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef();

it('keeps the number and consent after reading the privacy policy', async () => {
  render(
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator>
        <Stack.Screen name="SignupStep1" component={SignupStep1Screen} />
        <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  fireEvent.changeText(screen.getByTestId('phone-input'), '01012345678');
  fireEvent.press(screen.getByTestId('phone-consent-checkbox'));

  await act(async () => { fireEvent.press(screen.getByTestId('phone-consent-policy-link')); });
  expect(screen.getByTestId('legal-meta-card')).toBeTruthy();

  await act(async () => { navigationRef.goBack(); });
  expect(screen.queryByTestId('legal-meta-card')).toBeNull();
  expect(screen.getByTestId('phone-input').props.value).toBe('01012345678');
  expect(screen.getByTestId('phone-consent-checkbox').props.accessibilityState).toEqual({ checked: true, disabled: false });
});
