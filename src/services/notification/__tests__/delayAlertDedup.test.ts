/**
 * delayAlertDedup tests — pure dedup logic for foreground official-delay alerts.
 * Prevents re-alerting an ongoing delay every poll; re-alerts on escalation or
 * after a delay clears and recurs.
 */
import type { OfficialDelay } from '@services/delay/officialDelayService';
import { shouldAlert, followStatus, recordAlert, type AlertedState } from '../delayAlertDedup';

const d = (lineId: string, status: OfficialDelay['status'], startedAt = 1_000): OfficialDelay => ({
  lineId,
  lineName: `${lineId}호선`,
  status,
  incidentStartedAt: new Date(startedAt),
  updatedAt: new Date(0),
  source: 'seoul_metro',
});

const alerted = (status: AlertedState['status'], alertedAt = 2_000): Map<string, AlertedState> =>
  new Map([['2', { status, alertedAt }]]);

describe('delayAlertDedup', () => {
  describe('shouldAlert', () => {
    it('alerts when the line was not previously alerted', () => {
      expect(shouldAlert(new Map(), d('2', 'delayed'))).toBe(true);
    });

    it('does not re-alert the same line+status', () => {
      expect(shouldAlert(alerted('delayed'), d('2', 'delayed'))).toBe(false);
    });

    it('re-alerts when status escalates (delayed -> suspended)', () => {
      expect(shouldAlert(alerted('delayed'), d('2', 'suspended'))).toBe(true);
    });

    it('does not re-alert on de-escalation (suspended -> delayed)', () => {
      expect(shouldAlert(alerted('suspended'), d('2', 'delayed'))).toBe(false);
    });

    it('re-alerts an incident that started after the last alert, even a milder one', () => {
      expect(shouldAlert(alerted('suspended', 2_000), d('2', 'delayed', 2_001))).toBe(true);
      expect(shouldAlert(alerted('suspended', 2_000), d('2', 'delayed', 2_000))).toBe(false);
    });
  });

  it('recordAlert stores status and time without touching other lines or the input', () => {
    const prev = alerted('delayed');
    const next = recordAlert(prev, d('4', 'suspended'), 5_000);
    expect([...next]).toEqual([
      ['2', { status: 'delayed', alertedAt: 2_000 }],
      ['4', { status: 'suspended', alertedAt: 5_000 }],
    ]);
    expect(prev.has('4')).toBe(false);
  });

  describe('followStatus', () => {
    it('lowers an eased status so a later escalation alerts again', () => {
      const next = followStatus(alerted('suspended'), [d('2', 'delayed')]);
      expect(next.get('2')).toEqual({ status: 'delayed', alertedAt: 2_000 });
    });

    it('returns the same map when nothing was alerted or eased', () => {
      const prev = alerted('delayed');
      expect(followStatus(prev, [d('2', 'suspended'), d('4', 'delayed')])).toBe(prev);
      expect(followStatus(prev, [])).toBe(prev);
    });
  });
});
