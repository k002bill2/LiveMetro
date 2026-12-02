/**
 * Starts native background location while route guidance is active.
 *
 * This hook intentionally does not request new background permission on its
 * own. Android 11+ may send users to Settings, so permission education belongs
 * in a foreground UX. If permission is already granted, the native task starts.
 */
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useGuidanceSession } from '@/hooks/useGuidanceSession';
import {
  expireStaleGuidanceSession,
  GUIDANCE_SESSION_TTL_MS,
  isActiveGuidanceSession,
} from '@/services/guidance/guidanceSessionStore';
import {
  startGuidanceBackgroundLocation,
  stopGuidanceBackgroundLocation,
} from '@/services/guidance/guidanceBackgroundLocationTask';

export const useGuidanceBackgroundLocationSync = (): void => {
  const session = useGuidanceSession();
  // 활성 정의 SSOT(W1) — 로컬 완주(localCompletedAt) 세션은 재시작 후에도 비활성이라
  // 추적을 재시작하지 않는다.
  const activeSessionKey = session && isActiveGuidanceSession(session)
    ? String(session.startedAt)
    : null;
  const startedForKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!activeSessionKey) {
      startedForKeyRef.current = null;
      void stopGuidanceBackgroundLocation();
      return;
    }

    if (startedForKeyRef.current === activeSessionKey) return;
    startedForKeyRef.current = activeSessionKey;

    startGuidanceBackgroundLocation()
      .then((started) => {
        if (!started && startedForKeyRef.current === activeSessionKey) {
          startedForKeyRef.current = null;
        }
      })
      .catch(() => {
        startedForKeyRef.current = null;
      });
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
