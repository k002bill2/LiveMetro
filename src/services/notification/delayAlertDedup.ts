/**
 * delayAlertDedup — pure dedup logic for the foreground official-delay monitor.
 *
 * A delay can persist across many polls and app restarts; without dedup the
 * monitor would fire the same alert every 90s. Rule: alert when a watched line
 * has no record, when its status *escalates* (e.g. delayed → suspended), or when
 * its current incident started after the last alert. Records are not dropped when
 * a line leaves the active set: a failed fetch looks the same as "no delay", so
 * the incident start time decides what is new. Only delivered alerts are
 * recorded, so the next poll retries a blocked or failed one.
 */
import type { OfficialDelay, DelayStatus } from '@services/delay/officialDelayService';

export interface AlertedState {
  readonly status: DelayStatus;
  /** When the last alert for this line was sent (epoch ms). */
  readonly alertedAt: number;
}

/** Higher = more severe. Drives "alert only on escalation". */
const SEVERITY: Record<DelayStatus, number> = {
  normal: 0,
  modified: 1,
  delayed: 2,
  suspended: 3,
};

/** True when this delay is a new incident for the line, or worse than what was last alerted. */
export function shouldAlert(
  prev: ReadonlyMap<string, AlertedState>,
  delay: OfficialDelay,
): boolean {
  const seen = prev.get(delay.lineId);
  if (!seen || SEVERITY[delay.status] > SEVERITY[seen.status]) return true;
  return delay.incidentStartedAt !== undefined && delay.incidentStartedAt.getTime() > seen.alertedAt;
}

/** State after an alert for `delay` was delivered at `alertedAt`. */
export function recordAlert(
  prev: ReadonlyMap<string, AlertedState>,
  delay: OfficialDelay,
  alertedAt: number,
): ReadonlyMap<string, AlertedState> {
  return new Map(prev).set(delay.lineId, { status: delay.status, alertedAt });
}

/**
 * Follow already-alerted incidents that eased (suspended → delayed), so a later
 * escalation alerts again. Returns `prev` itself when nothing changed.
 */
export function followStatus(
  prev: ReadonlyMap<string, AlertedState>,
  active: readonly OfficialDelay[],
): ReadonlyMap<string, AlertedState> {
  const next = new Map(prev);
  let changed = false;
  for (const delay of active) {
    const seen = prev.get(delay.lineId);
    if (!seen || seen.status === delay.status || shouldAlert(prev, delay)) continue;
    next.set(delay.lineId, { ...seen, status: delay.status });
    changed = true;
  }
  return changed ? next : prev;
}
