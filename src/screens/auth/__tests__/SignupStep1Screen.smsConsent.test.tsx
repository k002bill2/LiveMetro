/**
 * SignupStep1Screen — Android SMS User Consent 자동 입력 (#378).
 */
import React from 'react';
import { Alert, Platform, TextInput } from 'react-native';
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
  const prepareRequest = (utils: ReturnType<typeof render>): void => {
    fireEvent.press(utils.getByTestId('carrier-skt'));
    fireEvent.changeText(utils.getByTestId('name-input'), '홍길동');
    fireEvent.changeText(utils.getByTestId('phone-input'), '01012345678');
    fireEvent.changeText(utils.getByTestId('birth-input'), '900101');
  };

  const deferred = <T,>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: Error) => void } => {
    let resolve!: (value: T) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  };

  it('starts before sending while the first request is unresolved, without restarting on success', async () => {
    const request = deferred<string>();
    mockRequestPhoneVerification.mockReturnValue(request.promise);
    const utils = render(<SignupStep1Screen />);
    prepareRequest(utils);
    await act(async () => { fireEvent.press(utils.getByTestId('request-otp-button')); });
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockRequestPhoneVerification).toHaveBeenCalledTimes(1);
    expect(mockStart.mock.invocationCallOrder[0]).toBeLessThan(mockRequestPhoneVerification.mock.invocationCallOrder[0] ?? 0);
    await act(async () => { request.resolve('vid-1'); });
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  it('keeps an SMS received before the request resolves and fills the OTP phase', async () => {
    const request = deferred<string>();
    mockRequestPhoneVerification.mockReturnValue(request.promise);
    const utils = render(<SignupStep1Screen />);
    prepareRequest(utils);
    await act(async () => { fireEvent.press(utils.getByTestId('request-otp-button')); });
    expect(mockHandlers).not.toBeNull();
    act(() => { mockHandlers?.onMessage('인증번호 654321'); });
    await act(async () => { request.resolve('vid-1'); });
    expect(cellValues(utils)).toBe('654321');
    expect(mockConfirmPhoneCode).not.toHaveBeenCalled();
  });

  it('stops listening when the request fails', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    try {
      const request = deferred<string>();
      mockRequestPhoneVerification.mockReturnValue(request.promise);
      const utils = render(<SignupStep1Screen />);
      prepareRequest(utils);
      await act(async () => { fireEvent.press(utils.getByTestId('request-otp-button')); });
      expect(mockStart).toHaveBeenCalledTimes(1);
      await act(async () => { request.reject(new Error('request failed')); });
      expect(mockStop).toHaveBeenCalledTimes(1);
      expect(utils.queryByTestId('otp-row')).toBeNull();
    } finally { alert.mockRestore(); }
  });

  it('cancels listening on back while a request is pending and ignores its late result', async () => {
    const request = deferred<string>();
    mockRequestPhoneVerification.mockReturnValue(request.promise);
    const utils = render(<SignupStep1Screen />);
    prepareRequest(utils);
    await act(async () => { fireEvent.press(utils.getByTestId('request-otp-button')); });
    const oldHandlers = mockHandlers;
    act(() => { fireEvent.press(utils.getByTestId('signup-header-back')); });
    expect(mockStop).toHaveBeenCalledTimes(1);
    act(() => { oldHandlers?.onMessage('인증번호 654321'); });
    await act(async () => { request.resolve('vid-old'); });
    expect(utils.queryByTestId('otp-row')).toBeNull();
  });

  it('stops on unmount while sending and ignores a late request resolution', async () => {
    const request = deferred<string>();
    mockRequestPhoneVerification.mockReturnValue(request.promise);
    const utils = render(<SignupStep1Screen />);
    prepareRequest(utils);
    await act(async () => { fireEvent.press(utils.getByTestId('request-otp-button')); });
    utils.unmount();
    expect(mockStop).toHaveBeenCalledTimes(1);
    await act(async () => { request.resolve('vid-old'); });
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  it('ignores SMS while code verification is in progress', async () => {
    const confirmation = deferred<void>();
    mockConfirmPhoneCode.mockReturnValue(confirmation.promise);
    const utils = render(<SignupStep1Screen />);
    await enterOtpPhase(utils);
    fireEvent.changeText(utils.getByTestId('otp-cell-0'), '123456');
    await act(async () => { fireEvent.press(utils.getByTestId('verify-button')); });
    expect(mockConfirmPhoneCode).toHaveBeenCalledTimes(1);
    act(() => { mockHandlers?.onMessage('인증번호 654321'); });
    expect(cellValues(utils)).toBe('123456');
    await act(async () => { confirmation.resolve(); });
    expect(cellValues(utils)).toBe('123456');
  });

  it('restarts before sending a resend and retains an early resend code', async () => {
    jest.useFakeTimers();
    try {
      const utils = render(<SignupStep1Screen />);
      await enterOtpPhase(utils);
      act(() => { jest.advanceTimersByTime(170_000); });
      const request = deferred<string>();
      mockRequestPhoneVerification.mockReturnValue(request.promise);
      await act(async () => { fireEvent.press(utils.getByTestId('resend-button')); });
      expect(mockStart.mock.invocationCallOrder[1]).toBeLessThan(mockRequestPhoneVerification.mock.invocationCallOrder[1] ?? 0);
      act(() => { mockHandlers?.onMessage('인증번호 482913'); });
      await act(async () => { request.resolve('vid-2'); });
      expect(cellValues(utils)).toBe('482913');
      expect(mockStart).toHaveBeenCalledTimes(2);
    } finally { jest.useRealTimers(); }
  });

  it('does not start while idle, starts once for an OTP request (Android)', async () => {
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

  describe('resend focus (#378)', () => {
    const resendWith = async (
      utils: ReturnType<typeof render>,
      request: { promise: Promise<string> },
    ): Promise<void> => {
      act(() => { jest.advanceTimersByTime(170_000); });
      mockRequestPhoneVerification.mockReturnValue(request.promise);
      await act(async () => { fireEvent.press(utils.getByTestId('resend-button')); });
    };

    it('focuses the first cell after a successful resend', async () => {
      jest.useFakeTimers();
      const focusSpy = jest.spyOn(TextInput.prototype, 'focus');
      try {
        const utils = render(<SignupStep1Screen />);
        await enterOtpPhase(utils);
        fireEvent.changeText(utils.getByTestId('otp-cell-1'), '5');
        focusSpy.mockClear();
        const request = deferred<string>();
        await resendWith(utils, request);
        await act(async () => { request.resolve('vid-2'); });
        expect(cellValues(utils)).toBe('');
        expect(focusSpy).toHaveBeenCalledTimes(1);
        expect((focusSpy.mock.instances[0] as unknown as { props?: { testID?: string } }).props?.testID).toBe('otp-cell-0');
      } finally { focusSpy.mockRestore(); jest.useRealTimers(); }
    });

    it('keeps last-cell focus when a code arrives during resend', async () => {
      jest.useFakeTimers();
      const focusSpy = jest.spyOn(TextInput.prototype, 'focus');
      try {
        const utils = render(<SignupStep1Screen />);
        await enterOtpPhase(utils);
        const request = deferred<string>();
        await resendWith(utils, request);
        act(() => { mockHandlers?.onMessage('인증번호 482913'); });
        focusSpy.mockClear();
        await act(async () => { request.resolve('vid-2'); });
        expect(cellValues(utils)).toBe('482913');
        expect(focusSpy.mock.instances.length).toBeGreaterThan(0);
        const last = focusSpy.mock.instances[focusSpy.mock.instances.length - 1];
        // 마지막 focus 호출은 마지막 칸(index 5)이어야 한다 — 첫 칸 focus가 덮어쓰면 안 됨.
        expect((last as unknown as { props?: { testID?: string } }).props?.testID).toBe('otp-cell-5');
      } finally { focusSpy.mockRestore(); jest.useRealTimers(); }
    });
  });
});
