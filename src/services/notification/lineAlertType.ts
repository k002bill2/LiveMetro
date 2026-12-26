/**
 * lineAlertType — the only place that maps a line status to a notification type.
 *
 * The settings gate and the payload must agree on the type; otherwise an alert
 * is checked against one setting and sent as another.
 */
import type { DelayStatus } from '@services/delay/officialDelayService';
import { NotificationType } from './notificationService';

export function lineAlertType(
  status: DelayStatus,
): NotificationType.EMERGENCY_ALERT | NotificationType.DELAY_ALERT {
  return status === 'suspended' ? NotificationType.EMERGENCY_ALERT : NotificationType.DELAY_ALERT;
}
