/**
 * WelcomeOnboardingScreen — RTL smoke tests covering value-prop render +
 * "시작하기" CTA navigation.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { WelcomeOnboardingScreen } from '../WelcomeOnboardingScreen';

const mockNavigate = jest.fn();

jest.mock('@/services/theme/themeContext', () => ({
  useTheme: jest.fn(() => ({ isDark: false })),
}));

jest.mock('lucide-react-native', () => ({
  ArrowRight: 'ArrowRight',
  BellRing: 'BellRing',
  ChevronLeft: 'ChevronLeft',
  MapPin: 'MapPin',
  ShieldCheck: 'ShieldCheck',
  Sparkles: 'Sparkles',
  TramFront: 'TramFront',
}));

// WelcomeHero uses react-native-svg for the abstract weave graphic; the
// SVG primitives are mocked to plain Views so RNTL doesn't try to render
// the native module under the test renderer.
jest.mock('react-native-svg', () => {
  const React = require('react');
  const { View } = require('react-native');
  const passthrough = ({ children, ...rest }: { children?: React.ReactNode }) =>
    React.createElement(View, rest, children);
  return {
    __esModule: true,
    default: passthrough,
    Path: passthrough,
  };
});

const baseNavigation = {
  navigate: mockNavigate,
  goBack: jest.fn(),
  canGoBack: jest.fn(() => false),
} as unknown as React.ComponentProps<typeof WelcomeOnboardingScreen>['navigation'];

const baseRoute = {
  key: 'welcome',
  name: 'WelcomeOnboarding',
  params: undefined,
} as unknown as React.ComponentProps<typeof WelcomeOnboardingScreen>['route'];

beforeEach(() => {
  mockNavigate.mockClear();
});

describe('WelcomeOnboardingScreen', () => {
  it('renders the brand hero, title, subtitle, and 3 value-prop cards', () => {
    const { getByTestId } = render(
      <WelcomeOnboardingScreen navigation={baseNavigation} route={baseRoute} />,
    );
    expect(getByTestId('welcome-onboarding')).toBeTruthy();
    expect(getByTestId('welcome-hero')).toBeTruthy();
    expect(getByTestId('welcome-title')).toBeTruthy();
    expect(getByTestId('welcome-card-nearby')).toBeTruthy();
    expect(getByTestId('welcome-card-ml')).toBeTruthy();
    expect(getByTestId('welcome-card-alerts')).toBeTruthy();
  });

  it('describes the prediction card by what it actually does', () => {
    const { getByText } = render(
      <WelcomeOnboardingScreen navigation={baseNavigation} route={baseRoute} />,
    );
    expect(getByText('출퇴근 예측')).toBeTruthy();
    expect(getByText('내 출퇴근 기록으로 소요 시간 예측')).toBeTruthy();
  });

  it('계정·설정·출퇴근 경로가 서버에 저장된다고 안내한다', () => {
    const { getByText, queryByText } = render(
      <WelcomeOnboardingScreen navigation={baseNavigation} route={baseRoute} />,
    );
    expect(getByText(/계정, 설정, 출퇴근 경로는 서버에 저장되며/)).toBeTruthy();
    expect(queryByText(/기기에만 저장/)).toBeNull();
  });

  it('navigates to CommuteRoute when "시작하기" is pressed', () => {
    const { getByTestId } = render(
      <WelcomeOnboardingScreen navigation={baseNavigation} route={baseRoute} />,
    );
    fireEvent.press(getByTestId('welcome-cta'));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate.mock.calls[0][0]).toBe('CommuteRoute');
  });
});
