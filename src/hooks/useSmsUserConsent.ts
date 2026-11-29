/**
 * useSmsUserConsent — Android SMS User Consent 로 OTP 코드를 받는다 (#378).
 *
 * Android + 네이티브 모듈 있음 + active 일 때만 수신 대기를 시작한다.
 * active 가 false 가 되거나 언마운트되면 정지하고, sessionKey 가 바뀌면(재전송) 다시 시작한다.
 * 거부·타임아웃·오류는 조용히 무시한다(수동 입력 유지). 원문·코드는 로그로 남기지 않는다.
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import {
  extractOtpCode,
  isSmsUserConsentAvailable,
  startSmsUserConsent,
} from '@/services/auth/smsUserConsent';

export const useSmsUserConsent = (
  active: boolean,
  onCode: (code: string) => void,
  sessionKey: number | string = 0,
  codeLength = 6,
): void => {
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;

  useEffect(() => {
    if (!active || Platform.OS !== 'android' || !isSmsUserConsentAvailable()) return undefined;
    let listening = true;
    const stop = startSmsUserConsent({
      onMessage: (message) => {
        if (!listening) return;
        const code = extractOtpCode(message, codeLength);
        if (code !== null) onCodeRef.current(code);
      },
    });
    return () => {
      listening = false;
      stop();
    };
  }, [active, sessionKey, codeLength]);
};
