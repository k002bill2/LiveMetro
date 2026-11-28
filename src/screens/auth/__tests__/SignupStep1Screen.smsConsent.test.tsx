/**
 * SignupStep1Screen — Android SMS User Consent 자동 입력 (#378).
 */
import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, waitFor, act } from '@testing-library/react-native';
import { SignupStep1Screen } from '@/screens/auth/SignupStep1Screen';
import type { SmsUserConsentHandlers } from '@/services/auth/smsUserConsent';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockRequestPhoneVerification = jest.fn();
const mockConfirmPhoneCode = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(() => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    canGoBack: jest.fn(() => true),
  })),
}));

jest.mock('@/services/theme/themeContext', () => ({
  useTheme: jest.fn(() => ({ isDark: false })),
}));

jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: jest.fn(() => ({
    requestPhoneVerification: mockRequestPhoneVerification,
    confirmPhoneCode: mockConfirmPhoneCode,
  })),
}));

jest.mock('@/services/firebase/config', () => ({
  firebaseConfig: {},
}));

// RecaptchaVerifierModal — forwardRef View 로 대체하고 verify() 스텁을 노출한다
// (signInWithPhoneNumber 자체가 mock 이라 verify 는 호출되지 않지만 화면은 ref 를 넘긴다).
jest.mock('@/components/auth/recaptcha/RecaptchaVerifierModal', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const RecaptchaVerifierModal = React.forwardRef(function MockRecaptchaVerifierModal(
    props: unknown,
    ref: React.Ref<unknown>,
  ) {
    React.useImperativeHandle(ref, () => ({
      type: 'recaptcha',
      verify: jest.fn(() => Promise.resolve('token')),
      _reset: jest.fn(),
    }));
    return <View {...(props as object)} />;
  });
  return { RecaptchaVerifierModal };
});

jest.mock('react-native-svg', () => {
  const { View } = jest.requireActual('react-native');
  const passthrough = ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
    <View testID={testID}>{children}</View>
  );
  return { __esModule: true, default: passthrough, Svg: passthrough, Path: passthrough };
});

jest.mock('lucide-react-native', () => {
  const { View } = jest.requireActual('react-native');
  const stub = () => <View />;
  return new Proxy(
    { __esModule: true },
    {
      get: (_target, prop) => {
        if (prop === '__esModule') return true;
        return stub;
      },
    },
  );
});


const mockStop = jest.fn();
const mockStart = jest.fn();
let mockHandlers: SmsUserConsentHandlers | null = null;
jest.mock('@/services/auth/smsUserConsent', () => ({
  ...jest.requireActual('@/services/auth/smsUserConsent'),
  isSmsUserConsentAvailable: jest.fn(() => true),
  startSmsUserConsent: jest.fn((handlers: SmsUserConsentHandlers) => {
    mockHandlers = handlers;
    mockStart();
    return mockStop;
  }),
}));

const originalOS = Platform.OS;
const setOS = (os: string): void => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
};

beforeEach(() => {
  mockRequestPhoneVerification.mockReset();
  mockConfirmPhoneCode.mockReset();
  mockStart.mockClear();
  mockStop.mockClear();
  mockHandlers = null;
  setOS('android');
});
afterEach(() => setOS(originalOS));

const enterOtpPhase = async (utils: ReturnType<typeof render>): Promise<void> => {
  mockRequestPhoneVerification.mockResolvedValue('vid-1');
  const { getByTestId } = utils;
  fireEvent.press(getByTestId('carrier-skt'));
  fireEvent.changeText(getByTestId('name-input'), '홍길동');
  fireEvent.changeText(getByTestId('phone-input'), '01012345678');
  fireEvent.changeText(getByTestId('birth-input'), '900101');
  await act(async () => {
    fireEvent.press(getByTestId('request-otp-button'));
  });
  await waitFor(() => expect(getByTestId('otp-row')).toBeTruthy());
};

const cellValues = (utils: ReturnType<typeof render>): string =>
  [0, 1, 2, 3, 4, 5].map((i) => utils.getByTestId(`otp-cell-${i}`).props.value as string).join('');

describe('SignupStep1Screen SMS User Consent (#378)', () => {
  it('does not start before the OTP phase, starts on entering it (Android)', async () => {
    const utils = render(<SignupStep1Screen />);
    expect(mockStart).not.toHaveBeenCalled();
    await enterOtpPhase(utils);
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  it('fills all 6 cells from the consented SMS without auto-submitting', async () => {
    const utils = render(<SignupStep1Screen />);
    await enterOtpPhase(utils);
    fireEvent.changeText(utils.getByTestId('otp-cell-0'), '9');
    act(() => {
      mockHandlers?.onMessage('[Web발신] [LiveMetro] 인증번호 [123456]를 입력해주세요');
    });
    expect(cellValues(utils)).toBe('123456');
    expect(mockConfirmPhoneCode).not.toHaveBeenCalled();
  });

  it('ignores a message without a code', async () => {
    const utils = render(<SignupStep1Screen />);
    await enterOtpPhase(utils);
    act(() => {
      mockHandlers?.onMessage('코드 없음');
    });
    expect(cellValues(utils)).toBe('');
  });

  it('keeps manual entry working after consent is denied', async () => {
    const utils = render(<SignupStep1Screen />);
    await enterOtpPhase(utils);
    act(() => {
      mockHandlers?.onDenied?.();
    });
    '654321'.split('').forEach((digit, i) => {
      fireEvent.changeText(utils.getByTestId(`otp-cell-${i}`), digit);
    });
    expect(cellValues(utils)).toBe('654321');
  });

  it('does not start on iOS', async () => {
    setOS('ios');
    const utils = render(<SignupStep1Screen />);
    await enterOtpPhase(utils);
    expect(mockStart).not.toHaveBeenCalled();
  });

  it('stops when leaving the OTP phase', async () => {
    const utils = render(<SignupStep1Screen />);
    await enterOtpPhase(utils);
    expect(mockStop).not.toHaveBeenCalled();
    fireEvent.press(utils.getByTestId('signup-header-back'));
    await waitFor(() => expect(mockStop).toHaveBeenCalledTimes(1));
  });

  it('stops on unmount', async () => {
    const utils = render(<SignupStep1Screen />);
    await enterOtpPhase(utils);
    utils.unmount();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('restarts listening after resend', async () => {
    jest.useFakeTimers();
    try {
      const utils = render(<SignupStep1Screen />);
      await enterOtpPhase(utils);
      // 재전송 버튼은 카운트다운(168초) 만료 후에만 활성화된다.
      act(() => {
        jest.advanceTimersByTime(170_000);
      });
      mockRequestPhoneVerification.mockResolvedValue('vid-2');
      await act(async () => {
        fireEvent.press(utils.getByTestId('resend-button'));
      });
      await waitFor(() => expect(mockStart).toHaveBeenCalledTimes(2));
      expect(mockStop).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
