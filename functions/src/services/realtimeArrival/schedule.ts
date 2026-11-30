/**
 * Fetch plan per scheduler tick (KST wall clock, UTC+9, no DST).
 *  - peak [07:00,09:00) and [18:00,20:00): offsets [0, 30] (2 calls/min)
 *  - off-peak [05:30,07:00), [09:00,18:00), [20:00,01:00): [0] on even minutes only
 *  - night [01:00,05:30): none
 * One full day = 480 (peak) + 465 (off-peak) = 945 calls, under the 1,000/day key limit.
 */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

interface KstClock {
  readonly minuteOfDay: number;
  readonly minute: number;
}

function kstClock(date: Date): KstClock {
  const k = new Date(date.getTime() + KST_OFFSET_MS);
  const hour = k.getUTCHours();
  const minute = k.getUTCMinutes();
  return { minuteOfDay: hour * 60 + minute, minute };
}

const at = (h: number, m: number): number => h * 60 + m;

function isPeak(mod: number): boolean {
  return (mod >= at(7, 0) && mod < at(9, 0)) || (mod >= at(18, 0) && mod < at(20, 0));
}

function isNight(mod: number): boolean {
  return mod >= at(1, 0) && mod < at(5, 30);
}

export function planFetchOffsetsSec(date: Date): number[] {
  const { minuteOfDay, minute } = kstClock(date);
  if (isNight(minuteOfDay)) return [];
  if (isPeak(minuteOfDay)) return [0, 30];
  return minute % 2 === 0 ? [0] : [];
}

/** KST calendar date as 'YYYYMMDD' (budget document key). */
export function kstDateKey(date: Date): string {
  const k = new Date(date.getTime() + KST_OFFSET_MS);
  const y = k.getUTCFullYear();
  const m = String(k.getUTCMonth() + 1).padStart(2, '0');
  const d = String(k.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}
