/**
 * useCommuteDelayAlerts — foreground monitor that fires a local notification
 * when one of the user's watched lines has an official delay.
 *
 * Source: officialDelayService (authoritative Seoul line status) — precision
 * over recall, so alerts don't cry wolf. Runs only while the app is in the
 * foreground (AppState 'active'); polls every 90s through the service cache
 * (one all-lines call, rate-limit friendly). Dedup prevents re-alerting an
 * ongoing delay; the user's notification settings gate every fire. An alert that
 * was blocked or failed is not recorded, so the next poll tries it again.
 *
 * Mutable inputs (watched lines, user) are held in refs so the long-lived
 * effect/interval is set up once and never tears down on prop/identity churn.
 */
import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { officialDelayService, type OfficialDelay } from '@services/delay/officialDelayService';
import { fireLineDelayAlert } from '@services/notification/lineDelayAlert';
import { lineAlertType } from '@services/notification/lineAlertType';
import { notificationService } from '@services/notification/notificationService';
import { useAuth } from '@services/auth/AuthContext';
import { shouldAlert, nextDedupState, type AlertedState } from '@services/notification/delayAlertDedup';

const POLL_MS = 90_000;

export function useCommuteDelayAlerts(watchedLineIds: readonly string[]): void {
  const { user } = useAuth();
  const watchedRef = useRef(watchedLineIds);
  watchedRef.current = watchedLineIds;
  const userRef = useRef(user);
  userRef.current = user;
  const dedupRef = useRef<Map<string, AlertedState>>(new Map());

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;

    /** Resolves true only when the notification was actually sent. */
    const deliver = async (delay: OfficialDelay): Promise<boolean> => {
      try {
        const settings = userRef.current?.preferences?.notificationSettings;
        const allowed = settings
          ? notificationService.shouldSendNotification(settings, lineAlertType(delay.status))
          : true;
        return allowed && (await fireLineDelayAlert(delay)) !== null;
      } catch (error) {
        if (__DEV__) console.error('[useCommuteDelayAlerts] alert failed', delay.lineId, error);
        return false;
      }
    };

    const check = async (): Promise<void> => {
      const watched = watchedRef.current;
      if (watched.length === 0) return;
      try {
        const active = await officialDelayService.getActiveDelays();
        const watchedActive = active.filter((d) => watched.includes(d.lineId));
        const undelivered = new Set<string>();
        for (const d of watchedActive) {
          if (!shouldAlert(dedupRef.current, d)) continue;
          if (!(await deliver(d))) undelivered.add(d.lineId);
        }
        dedupRef.current = nextDedupState(watchedActive, dedupRef.current, undelivered);
      } catch (error) {
        if (__DEV__) console.error('[useCommuteDelayAlerts] poll failed', error);
      }
    };

    const start = (): void => {
      if (timer) return;
      void check();
      timer = setInterval(() => void check(), POLL_MS);
    };
    const stop = (): void => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    if (AppState.currentState === 'active') start();
    const subscription = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'active') start();
      else stop();
    });

    return () => {
      stop();
      subscription.remove();
    };
  }, []);
}

export default useCommuteDelayAlerts;
