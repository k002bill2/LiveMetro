/**
 * sms-user-consent — 로컬 Expo 모듈(Android 전용, #378).
 * JS 소비 코드는 src/services/auth/smsUserConsent.ts 래퍼만 쓴다(모듈 부재 시 no-op 보장).
 */
export const SMS_USER_CONSENT_MODULE_NAME = 'SmsUserConsent';

export type SmsUserConsentEvents = {
  onSmsMessage: (event: { message: string }) => void;
  onConsentDenied: () => void;
  onTimeout: () => void;
  onError: (event: { code: string }) => void;
};
