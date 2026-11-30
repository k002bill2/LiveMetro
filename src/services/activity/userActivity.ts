/**
 * User activity tracker — idle auto-pause for realtime polling.
 *
 * The root view records a timestamp on every touch (non-invasive responder
 * capture). Pollers ask `isUserIdle()` before hitting the network and
 * subscribe to "wake" (first touch after being idle) to refresh once.
 * An app left open untouched therefore stops burning the Seoul API daily quota.
 */

/** No touch for this long → realtime polling pauses. */
export const IDLE_PAUSE_MS = 10 * 60_000;

type ActivityListener = () => void;

let lastActivityAt = Date.now();
const listeners = new Set<ActivityListener>();

export function isUserIdle(now: number = Date.now()): boolean {
  return now - lastActivityAt >= IDLE_PAUSE_MS;
}

/** Record a touch. Fires wake listeners when the user was idle. */
export function recordUserActivity(now: number = Date.now()): void {
  const wasIdle = isUserIdle(now);
  lastActivityAt = now;
  if (!wasIdle) return;
  Array.from(listeners).forEach((listener) => {
    try {
      listener();
    } catch (error) {
      console.warn('[userActivity] wake listener failed:', error);
    }
  });
}

/** Listen for wake (activity after idle). Returns an unsubscribe function. */
export function subscribeUserActivity(listener: ActivityListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function __resetUserActivityForTests(now: number = Date.now()): void {
  lastActivityAt = now;
  listeners.clear();
}
