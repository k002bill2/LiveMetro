/**
 * serviceEndWindow — 역 상세 빈 상태의 운행 종료 판정 (KST 고정, 기기 TZ 무관).
 */
import { isServiceEndWindow } from '@/utils/serviceEndWindow';

/** KST 2026-12-02 hh:mm → epoch ms (KST = UTC+9, so UTC is the previous day 15:00+). */
const kst = (h: number, m: number): number => Date.UTC(2026, 11, 1, 15 + h, m);

describe('isServiceEndWindow', () => {
  it('server mode follows the collector pause window [01:00, 05:30) KST', () => {
    expect(isServiceEndWindow(kst(0, 59), 'server')).toBe(false);
    expect(isServiceEndWindow(kst(1, 0), 'server')).toBe(true);
    expect(isServiceEndWindow(kst(5, 29), 'server')).toBe(true);
    expect(isServiceEndWindow(kst(5, 30), 'server')).toBe(false);
  });

  it('direct mode keeps the [02:00, 05:00) KST heuristic', () => {
    expect(isServiceEndWindow(kst(0, 59), 'direct')).toBe(false);
    expect(isServiceEndWindow(kst(1, 0), 'direct')).toBe(false);
    expect(isServiceEndWindow(kst(1, 59), 'direct')).toBe(false);
    expect(isServiceEndWindow(kst(2, 0), 'direct')).toBe(true);
    expect(isServiceEndWindow(kst(4, 59), 'direct')).toBe(true);
    expect(isServiceEndWindow(kst(5, 0), 'direct')).toBe(false);
    expect(isServiceEndWindow(kst(5, 29), 'direct')).toBe(false);
  });
});
