/**
 * User activity tracker — idle auto-pause for realtime polling.
 *
 * The root view records a timestamp on every touch (non-invasive responder
 * capture). Pollers ask `isUserIdle()` before hitting the network and
 * subscribe to "wake" (first touch after being idle) to refresh once.
 * An app left open untouched therefore stops burning the Seoul API daily quota.
 * Returning to the foreground (background → active) also counts as activity.
 */

import { AppState, Keyboard, type AppStateStatus } from 'react-native';

/** No touch for this long → realtime polling pauses. */
export const IDLE_PAUSE_MS = 10 * 60_000;

type ActivityListener = () => void;

let lastActivityAt = Date.now();
const listeners = new Set<ActivityListener>();

export function isUserIdle(now: number = Date.now()): boolean {
  return now - lastActivityAt >= IDLE_PAUSE_MS;
}

export interface RecordActivityOptions {
  /** Fire wake listeners when the user was idle (default true). */
  readonly notify?: boolean;
}

/** Record a touch. Fires wake listeners when the user was idle. */
export function recordUserActivity(
  now: number = Date.now(),
  options: RecordActivityOptions = {}
): void {
  const wasIdle = isUserIdle(now);
  lastActivityAt = now;
  if (!wasIdle || options.notify === false) return;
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

/**
 * Count a real foreground return (background → active) as activity so that
 * pollers keep ticking while the user just watches the screen. Wake listeners
 * are NOT notified: pollers already refresh once on their own AppState
 * 'active' handler, so a wake here would duplicate that fetch.
 * 'inactive' → 'active' (iOS control center, app switcher peek) is ignored.
 * Call once at the app root; returns the cleanup.
 */
export function startUserActivityTracking(): () => void {
  let previous: AppStateStatus = AppState.currentState;
  const subscription = AppState.addEventListener('change', (next: AppStateStatus) => {
    if (previous === 'background' && next === 'active') {
      recordUserActivity(Date.now(), { notify: false });
    }
    previous = next;
  });
  // Typing counts as activity: a user filling a search box never touches the
  // root responder after the first tap. keyboardDidShow fires once per keyboard
  // open (not per keystroke), so there is no notify storm and no throttle is
  // needed; it wakes idle pollers like a touch would. Holding the keyboard open
  // for >10 min without touching anything still goes idle — acceptable, the
  // root responder records the next tap.
  const keyboardSubscription = Keyboard.addListener('keyboardDidShow', () => {
    recordUserActivity(Date.now());
  });
  return () => {
    subscription.remove();
    keyboardSubscription.remove();
  };
}

/**
 * Tick guard for periodic Seoul API pollers (#451 follow-up): skip the network
 * call while the app is in background or the user is idle. Only 'background'
 * skips — 'inactive' (iOS transient: control center, notification center,
 * incoming call) and 'unknown' still run, the same rule as arrivalService and
 * useDelayDetection. Timers stay registered (same as useDelayDetection /
 * useTrainPositions); only the tick is a no-op, so resuming needs no
 * re-subscription.
 */
export function shouldSkipBackgroundPoll(now: number = Date.now()): boolean {
  return AppState.currentState === 'background' || isUserIdle(now);
}

export function __resetUserActivityForTests(now: number = Date.now()): void {
  lastActivityAt = now;
  listeners.clear();
}
