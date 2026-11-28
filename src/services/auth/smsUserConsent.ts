/**
 * Android SMS User Consent 래퍼 (#378).
 *
 * 네이티브 모듈(modules/sms-user-consent)이 없으면 — iOS·웹·이 모듈이 없는 기존 바이너리에
 * OTA 로 JS 만 내려간 경우 — 모든 API 가 no-op 이고 isSmsUserConsentAvailable() 은 false 다.
 * 서비스 규칙대로 throw 하지 않는다. 개인정보: SMS 원문·코드를 로그로 남기지 않는다.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

interface Subscription {
  remove(): void;
}

interface SmsUserConsentNativeModule {
  start(): void;
  stop(): void;
  addListener(eventName: string, listener: (event: unknown) => void): Subscription;
}

export interface SmsUserConsentHandlers {
  readonly onMessage: (message: string) => void;
  readonly onDenied?: () => void;
  readonly onTimeout?: () => void;
  readonly onError?: (code: string) => void;
}

const noop = (): void => undefined;

const getNativeModule = (): SmsUserConsentNativeModule | null => {
  if (Platform.OS !== 'android') return null;
  try {
    return requireOptionalNativeModule<SmsUserConsentNativeModule>('SmsUserConsent');
  } catch {
    return null;
  }
};

const readString = (event: unknown, key: string): string | null => {
  if (typeof event !== 'object' || event === null) return null;
  const value = (event as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : null;
};

/** 앞뒤가 숫자가 아닌 length 자리 숫자의 첫 매치. 없으면 null. */
export const extractOtpCode = (message: string, length = 6): string | null => {
  const match = new RegExp(`(?<!\\d)\\d{${length}}(?!\\d)`).exec(message);
  return match ? match[0] : null;
};

export const isSmsUserConsentAvailable = (): boolean => getNativeModule() !== null;

/**
 * SMS 1건 수신 대기를 시작하고, 정리 함수(리스너 해제 + 네이티브 stop)를 돌려준다.
 * 네이티브 쪽 start() 는 멱등(이전 리시버 정리 후 재시작)이다.
 */
export const startSmsUserConsent = (handlers: SmsUserConsentHandlers): (() => void) => {
  const native = getNativeModule();
  if (!native) return noop;
  let subscriptions: Subscription[] = [];
  try {
    subscriptions = [
      native.addListener('onSmsMessage', (e) => {
        const message = readString(e, 'message');
        if (message !== null) handlers.onMessage(message);
      }),
      native.addListener('onConsentDenied', () => handlers.onDenied?.()),
      native.addListener('onTimeout', () => handlers.onTimeout?.()),
      native.addListener('onError', (e) => handlers.onError?.(readString(e, 'code') ?? 'UNKNOWN')),
    ];
    native.start();
  } catch {
    // 네이티브 오류는 수동 입력으로 조용히 폴백한다.
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    subscriptions.forEach((s) => {
      try {
        s.remove();
      } catch {
        // 이미 해제됨
      }
    });
    try {
      native.stop();
    } catch {
      // 이미 정지됨
    }
  };
};
