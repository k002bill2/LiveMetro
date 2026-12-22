/**
 * App-level STOP-ONLY safety net for the guidance location session.
 *
 * Starting is owned by the guidance screen (useGuidanceKeepAlive), which keeps
 * the session to platform-wait steps only. This hook never starts it: it stops
 * the native task whenever no session is active (completed / expired / none —
 * also covers a task expo-task-manager restored on launch) and enforces the
 * session TTL at runtime while the process stays alive.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useGuidanceSession } from '@/hooks/useGuidanceSession';
import {
  expireStaleGuidanceSession,
  GUIDANCE_SESSION_TTL_MS,
  isActiveGuidanceSession,
} from '@/services/guidance/guidanceSessionStore';
import {
  removeLegacyGuidanceLocationSnapshot,
  stopGuidanceBackgroundLocation,
} from '@/services/guidance/guidanceBackgroundLocationTask';

export const useGuidanceBackgroundLocationSync = (): void => {
  const session = useGuidanceSession();
  // 활성 정의 SSOT(W1) — 로컬 완주(localCompletedAt) 세션은 비활성이라 정지 대상이다.
  const activeSessionKey = session && isActiveGuidanceSession(session)
    ? String(session.startedAt)
    : null;

  // 이전 버전이 기기에 남긴 좌표 스냅샷을 앱 실행당 한 번 지운다.
  useEffect(() => {
    void removeLegacyGuidanceLocationSnapshot();
  }, []);

  // 콜드부트: 하이드레이션 전 첫 렌더는 session=null이라 여기서 이전 실행에서 복원된
  // 네이티브 태스크를 끈다. 하이드레이션을 동기로 바꾸면 이 정리가 사라지니 주의(회귀 테스트로 고정).
  useEffect(() => {
    if (!activeSessionKey) void stopGuidanceBackgroundLocation();
  }, [activeSessionKey]);

  // Runtime TTL: the foreground service keeps the process alive, so cold-boot
  // hydration never drops a stale session. Expire it when the remaining TTL
  // elapses and re-check on foreground return (timers may be throttled while
  // backgrounded; the native task callback is the screen-off backstop).
  useEffect(() => {
    if (!activeSessionKey) return undefined;
    const remainingMs = Number(activeSessionKey) + GUIDANCE_SESSION_TTL_MS - Date.now();
    const timer = setTimeout(() => {
      expireStaleGuidanceSession();
    }, Math.max(0, remainingMs) + 1);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') expireStaleGuidanceSession();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [activeSessionKey]);
};

export default useGuidanceBackgroundLocationSync;
