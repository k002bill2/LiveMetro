/**
 * Korean Holidays Tests
 */

import { getOperatingDayType, isKoreanHoliday, __toLocalIsoDate } from '../koreanHolidays';

describe('koreanHolidays', () => {
  describe('isKoreanHoliday', () => {
    it('detects fixed-date holidays', () => {
      expect(isKoreanHoliday(new Date(2026, 0, 1))).toBe(true);   // 신정
      expect(isKoreanHoliday(new Date(2026, 4, 5))).toBe(true);   // 어린이날
      expect(isKoreanHoliday(new Date(2026, 11, 25))).toBe(true); // 성탄절
    });

    it('detects lunar-based holidays (설날, 추석)', () => {
      // 2026 설날 = 2026-02-17 (음력 1/1)
      expect(isKoreanHoliday(new Date(2026, 1, 16))).toBe(true);
      expect(isKoreanHoliday(new Date(2026, 1, 17))).toBe(true);
      expect(isKoreanHoliday(new Date(2026, 1, 18))).toBe(true);

      // 2026 추석 = 2026-09-25 (음력 8/15)
      expect(isKoreanHoliday(new Date(2026, 8, 24))).toBe(true);
      expect(isKoreanHoliday(new Date(2026, 8, 25))).toBe(true);
      expect(isKoreanHoliday(new Date(2026, 8, 26))).toBe(true);
    });

    it('detects substitute holidays (대체공휴일)', () => {
      // 2026 삼일절 (일요일) → 3/2 대체공휴일
      expect(isKoreanHoliday(new Date(2026, 2, 2))).toBe(true);
      // 2026 광복절 (토요일) → 8/17 대체공휴일
      expect(isKoreanHoliday(new Date(2026, 7, 17))).toBe(true);
    });

    it('returns false for ordinary weekdays', () => {
      // 2026-04-27 평일 (월)
      expect(isKoreanHoliday(new Date(2026, 3, 27))).toBe(false);
      // 2026-06-15 평일 (월)
      expect(isKoreanHoliday(new Date(2026, 5, 15))).toBe(false);
    });

    it('returns false for ordinary weekends that are not holidays', () => {
      // 2026-04-25 토요일 (보통 토)
      expect(isKoreanHoliday(new Date(2026, 3, 25))).toBe(false);
    });

    it('handles year boundary correctly', () => {
      expect(isKoreanHoliday(new Date(2025, 11, 31))).toBe(false); // not a holiday
      expect(isKoreanHoliday(new Date(2026, 0, 1))).toBe(true);    // 신정
    });

    it('uses local-date keys (no UTC offset bug)', () => {
      // Construct date for 2026-05-05 in local time. Should match holiday list
      // regardless of timezone — KST device, EST CI, UTC test runner.
      const childrensDay = new Date(2026, 4, 5); // local
      expect(isKoreanHoliday(childrensDay)).toBe(true);
    });

    it('defaults to current date when no argument given', () => {
      // Just ensure it doesn't throw and returns a boolean
      expect(typeof isKoreanHoliday()).toBe('boolean');
    });
  });

  // 근거: 관공서의 공휴일에 관한 규정(2026-05-11 시행)과 2027년 월력요항
  describe('연간 공휴일 전체 목록', () => {
    const holidaysInYear = (year: number): string[] => {
      const dates: string[] = [];
      for (let d = new Date(year, 0, 1); d.getFullYear() === year; d = new Date(year, d.getMonth(), d.getDate() + 1)) {
        if (isKoreanHoliday(d)) dates.push(__toLocalIsoDate(d));
      }
      return dates;
    };

    it('2026년 22일', () => {
      expect(holidaysInYear(2026)).toEqual([
      '2026-01-01',
      '2026-02-16',
      '2026-02-17',
      '2026-02-18',
      '2026-03-01',
      '2026-03-02',
      '2026-05-01',
      '2026-05-05',
      '2026-05-24',
      '2026-05-25',
      '2026-06-03',
      '2026-06-06',
      '2026-07-17',
      '2026-08-15',
      '2026-08-17',
      '2026-09-24',
      '2026-09-25',
      '2026-09-26',
      '2026-10-03',
      '2026-10-05',
      '2026-10-09',
      '2026-12-25',
      ]);
    });

    it('2027년 24일', () => {
      expect(holidaysInYear(2027)).toEqual([
      '2027-01-01',
      '2027-02-06',
      '2027-02-07',
      '2027-02-08',
      '2027-02-09',
      '2027-03-01',
      '2027-05-01',
      '2027-05-03',
      '2027-05-05',
      '2027-05-13',
      '2027-06-06',
      '2027-07-17',
      '2027-07-19',
      '2027-08-15',
      '2027-08-16',
      '2027-09-14',
      '2027-09-15',
      '2027-09-16',
      '2027-10-03',
      '2027-10-04',
      '2027-10-09',
      '2027-10-11',
      '2027-12-25',
      '2027-12-27',
      ]);
    });
  });

  describe('getOperatingDayType', () => {
    it.each([
      ['2027-01-01T14:00:00+09:00', 'holiday', '신정(금) 낮'],
      ['2027-01-01T00:20:00+09:00', 'weekday', '신정 새벽 → 전년도 12/31(목) 운행일'],
      ['2027-01-09T00:20:00+09:00', 'weekday', '토 새벽 → 금 운행일'],
      ['2027-01-02T00:20:00+09:00', 'holiday', '토 새벽 → 신정 운행일'],
      ['2027-01-11T00:20:00+09:00', 'holiday', '월 새벽 → 일 운행일'],
      ['2027-01-09T03:59:59+09:00', 'weekday', '토 03:59 → 아직 금 운행일'],
      ['2027-01-09T04:00:00+09:00', 'saturday', '토 04:00 → 토 운행일 시작'],
      ['2027-01-10T03:59:59+09:00', 'saturday', '일 03:59 → 아직 토 운행일'],
      ['2027-01-10T04:00:00+09:00', 'holiday', '일 04:00 → 일 운행일 시작'],
      ['2027-02-01T00:20:00+09:00', 'holiday', '월 경계: 2/1(월) 새벽 → 1/31(일)'],
      ['2026-08-15T14:00:00+09:00', 'holiday', '공휴일인 토요일은 휴일'],
      ['2027-01-04T14:00:00+09:00', 'weekday', '평범한 월요일'],
      ['2027-10-11T14:00:00+09:00', 'holiday', '한글날 대체공휴일(월) 낮'],
      ['2027-10-12T00:20:00+09:00', 'holiday', '화 새벽 → 대체공휴일 운행일'],
      ['2027-06-07T14:00:00+09:00', 'weekday', '현충일은 대체공휴일 없음'],
      ['2027-06-07T00:20:00+09:00', 'holiday', '월 새벽 → 일(현충일) 운행일'],
    ] as const)('%s → %s (%s)', (iso, expected, _reason) => {
      expect(getOperatingDayType(new Date(iso))).toBe(expected);
    });

    it('입력 Date를 변경하지 않는다', () => {
      const now = new Date('2027-01-01T00:20:00+09:00');
      const before = now.getTime();
      getOperatingDayType(now);
      expect(now.getTime()).toBe(before);
    });
  });

  describe('__toLocalIsoDate', () => {
    it('formats as YYYY-MM-DD', () => {
      expect(__toLocalIsoDate(new Date(2026, 0, 1))).toBe('2026-01-01');
      expect(__toLocalIsoDate(new Date(2026, 11, 25))).toBe('2026-12-25');
    });

    it('zero-pads single-digit months and days', () => {
      expect(__toLocalIsoDate(new Date(2026, 4, 5))).toBe('2026-05-05');
      expect(__toLocalIsoDate(new Date(2026, 8, 9))).toBe('2026-09-09');
    });
  });
});
