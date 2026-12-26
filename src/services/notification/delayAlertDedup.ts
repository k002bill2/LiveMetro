/**
 * delayAlertDedup — pure dedup logic for the foreground official-delay monitor.
 *
 * A delay can persist across many polls; without dedup the monitor would fire
 * the same alert every 90s. Rule: alert when a watched line is newly delayed or
 * when its status *escalates* (e.g. delayed → suspended). When a line clears
 * (drops out of the active set), its dedup entry is pruned so a later
 * recurrence alerts again. Only delivered alerts count: a blocked or failed one
 * leaves the line's previous entry as it was, so the next poll tries again.
 */
import type { OfficialDelay, DelayStatus } from '@services/delay/officialDelayService';

export interface AlertedState {
  readonly status: DelayStatus;
}

/** Higher = more severe. Drives "alert only on escalation". */
const SEVERITY: Record<DelayStatus, number> = {
  normal: 0,
  modified: 1,
  delayed: 2,
  suspended: 3,
};

/** True when this line has not been alerted, or its status escalated since last alert. */
export function shouldAlert(
  prev: ReadonlyMap<string, AlertedState>,
  delay: OfficialDelay,
): boolean {
  const seen = prev.get(delay.lineId);
  return !seen || SEVERITY[delay.status] > SEVERITY[seen.status];
}

/**
 * Rebuild dedup state from the current active set. Lines absent from `active`
 * are pruned (cleared), so a future recurrence re-alerts. Lines in `undelivered`
 * needed an alert that was not sent: they keep their `prev` entry, if any.
 */
export function nextDedupState(
  active: readonly OfficialDelay[],
  prev: ReadonlyMap<string, AlertedState> = new Map(),
  undelivered: ReadonlySet<string> = new Set(),
): Map<string, AlertedState> {
  const next = new Map<string, AlertedState>();
  for (const { lineId, status } of active) {
    const entry = undelivered.has(lineId) ? prev.get(lineId) : { status };
    if (entry) next.set(lineId, entry);
  }
  return next;
}
