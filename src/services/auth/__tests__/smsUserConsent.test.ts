/**
 * smsUserConsent 래퍼 (#378) — 코드 추출 + 네이티브 모듈 부재 시 no-op.
 */
import { Platform } from 'react-native';
import {
  extractOtpCode,
  isSmsUserConsentAvailable,
  startSmsUserConsent,
} from '@/services/auth/smsUserConsent';

const mockRequireOptionalNativeModule = jest.fn();
jest.mock('expo-modules-core', () => ({
  requireOptionalNativeModule: (name: string) => mockRequireOptionalNativeModule(name),
}));

describe('extractOtpCode', () => {
  it.each([
    ['이전 123456 새 인증번호 654321', '654321'],
    ['261129 인증번호 654321', '654321'],
    ['482913 is your verification code', '482913'],
    ['123456 CODE 654321', '654321'],
    ['123456 인증 번호 654321', '654321'],
    ['123456 코드 654321', '654321'],
    ['123456 blah 654321', '123456'],
    ['123456 code far away 654321', '123456'],
    ['123456 code 654321 code 987654', '654321'],
  ])('selects the nearest keyword candidate in %s', (message, expected) => {
    expect(extractOtpCode(message)).toBe(expected);
  });
  it('extracts the code from a Korean bracketed message', () => {
    expect(extractOtpCode('[Web발신] [LiveMetro] 인증번호 [123456]를 입력해주세요')).toBe('123456');
  });

  it('extracts the code from the Firebase default message', () => {
    expect(extractOtpCode('123456 is your verification code for livemetro.firebaseapp.com.')).toBe('123456');
  });

  it('skips longer digit runs such as phone numbers and takes the bounded 6-digit code', () => {
    expect(extractOtpCode('발신 15881234567 고객센터. 인증번호 654321 입니다')).toBe('654321');
  });

  it.each([
    ['123456 barcode 654321', '123456'],
    ['123456 encode 654321', '123456'],
    ['123456 https://example.com/code/654321', '123456'],
    ['123456 Code 654321', '654321'],
    ['123456 CODE 654321', '654321'],
  ])('applies keyword word boundary and ignores URLs: %s', (message, expected) => {
    expect(extractOtpCode(message)).toBe(expected);
  });

  it('returns null when there is no 6-digit code', () => {
    expect(extractOtpCode('[LiveMetro] 가입을 환영합니다 1234')).toBeNull();
  });

  it('honours a custom length', () => {
    expect(extractOtpCode('code 1234 here', 4)).toBe('1234');
  });
});

describe('native module absent (iOS / web / old binary via OTA)', () => {
  const originalOS = Platform.OS;
  beforeEach(() => {
    mockRequireOptionalNativeModule.mockReset();
    mockRequireOptionalNativeModule.mockReturnValue(null);
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
  });
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS });
  });

  it('reports unavailable', () => {
    expect(isSmsUserConsentAvailable()).toBe(false);
  });

  it('start is a no-op that returns a safe stop function', () => {
    const onMessage = jest.fn();
    let stop: () => void = () => undefined;
    expect(() => {
      stop = startSmsUserConsent({ onMessage });
    }).not.toThrow();
    expect(() => stop()).not.toThrow();
    expect(onMessage).not.toHaveBeenCalled();
  });
});

describe('native module present', () => {
  const originalOS = Platform.OS;
  const listeners = new Map<string, (e: unknown) => void>();
  const removes: jest.Mock[] = [];
  const native = {
    start: jest.fn(),
    stop: jest.fn(),
    addListener: jest.fn((name: string, cb: (e: unknown) => void) => {
      listeners.set(name, cb);
      const remove = jest.fn();
      removes.push(remove);
      return { remove };
    }),
  };
  beforeEach(() => {
    listeners.clear();
    removes.length = 0;
    native.start.mockReset();
    native.stop.mockReset();
    mockRequireOptionalNativeModule.mockReturnValue(native);
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
  });
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS });
  });

  it('starts native, forwards events, and stop removes listeners + stops native', () => {
    const onMessage = jest.fn();
    const onDenied = jest.fn();
    const onTimeout = jest.fn();
    const stop = startSmsUserConsent({ onMessage, onDenied, onTimeout });
    expect(native.start).toHaveBeenCalledTimes(1);
    listeners.get('onSmsMessage')?.({ message: 'hello 123456' });
    listeners.get('onConsentDenied')?.({});
    listeners.get('onTimeout')?.({});
    expect(onMessage).toHaveBeenCalledWith('hello 123456');
    expect(onDenied).toHaveBeenCalledTimes(1);
    expect(onTimeout).toHaveBeenCalledTimes(1);
    stop();
    expect(native.stop).toHaveBeenCalledTimes(1);
    removes.forEach((r) => expect(r).toHaveBeenCalledTimes(1));
  });

  it('does not throw when native start throws', () => {
    native.start.mockImplementation(() => {
      throw new Error('boom');
    });
    expect(() => startSmsUserConsent({ onMessage: jest.fn() })()).not.toThrow();
  });

  it('is unavailable on iOS even if a module object exists', () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
    expect(isSmsUserConsentAvailable()).toBe(false);
    startSmsUserConsent({ onMessage: jest.fn() });
    expect(native.start).not.toHaveBeenCalled();
  });
});
