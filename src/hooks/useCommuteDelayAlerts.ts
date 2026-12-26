/**
 * useCommuteDelayAlerts — foreground monitor that fires a local notification
 * when one of the user's watched lines has an official delay.
 *
 * Source: officialDelayService (authoritative Seoul line status) — precision
 * over recall, so alerts don't cry wolf. Runs only while the app is in the
 * foreground (AppState 'active'); polls every 90s through the service cache
 * (one all-lines call, rate-limit friendly). Dedup prevents re-alerting an
 * ongoing delay, also after an app restart (delayAlertStore); the user's
 * notification settings gate every fire. An alert that was blocked or failed is
 * not recorded, so the next poll tries it again.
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
import {
  followStatus,
  recordAlert,
  shouldAlert,
  type AlertedState,
} from '@services/notification/delayAlertDedup';
import { loadSentAlerts, saveSentAlerts } from '@services/notification/delayAlertStore';

const POLL_MS = 90_000;

export function useCommuteDelayAlerts(watchedLineIds: readonly string[]): void {
  const { user } = useAuth();
  const watchedRef = useRef(watchedLineIds);
  watchedRef.current = watchedLineIds;
  const userRef = useRef(user);
  userRef.current = user;

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    let disposed = false;
    let checking = false;
    /** Delivered alerts; null until the stored record has been read. */
    let sent: ReadonlyMap<string, AlertedState> | null = null;
    let saved: ReadonlyMap<string, AlertedState> | null = null;

    /** Keeps `next` in memory and on disk; a failed write is retried by the next check. */
    const remember = async (next: ReadonlyMap<string, AlertedState>): Promise<void> => {
      sent = next;
      if (next !== saved && (await saveSentAlerts(next))) saved = next;
    };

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
      if (checking || watched.length === 0) return;
      checking = true;
      try {
        if (!sent) {
          sent = await loadSentAlerts(Date.now());
          saved = sent;
          if (!timer) return; // left the foreground while reading; the next start checks
        }
        const active = await officialDelayService.getActiveDelays();
        const watchedActive = active.filter((d) => watched.includes(d.lineId));
        for (const d of watchedActive) {
          if (disposed) return;
          if (shouldAlert(sent, d) && (await deliver(d))) {
            await remember(recordAlert(sent, d, Date.now()));
          }
        }
        await remember(followStatus(sent, watchedActive));
      } catch (error) {
        if (__DEV__) console.error('[useCommuteDelayAlerts] poll failed', error);
      } finally {
        checking = false;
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
      disposed = true;
      stop();
      subscription.remove();
    };
  }, []);
}

export default useCommuteDelayAlerts;
