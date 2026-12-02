/**
 * Date Utility Functions
 * Helper functions for date and time operations
 */

/**
 * Format date for display
 */
export const formatDate = (date: Date, format: 'short' | 'long' | 'time' | 'datetime' = 'short'): string => {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);

  // Relative time for recent dates
  if (format === 'short') {
    if (diffMinutes < 1) return '방금 전';
    if (diffMinutes < 60) return `${diffMinutes}분 전`;
    if (diffHours < 24) return `${diffHours}시간 전`;
    if (diffDays < 7) return `${diffDays}일 전`;
  }

  const options: Intl.DateTimeFormatOptions = {
    timeZone: 'Asia/Seoul',
  };

  switch (format) {
    case 'time':
      options.hour = '2-digit';
      options.minute = '2-digit';
      break;
    case 'datetime':
      options.year = 'numeric';
      options.month = 'short';
      options.day = 'numeric';
      options.hour = '2-digit';
      options.minute = '2-digit';
      break;
    case 'long':
      options.year = 'numeric';
      options.month = 'long';
      options.day = 'numeric';
      options.weekday = 'long';
      break;
    default:
      options.year = 'numeric';
      options.month = 'short';
      options.day = 'numeric';
  }

  return date.toLocaleDateString('ko-KR', options);
};

/**
 * Truncate a minute value for display — drops the fractional part so floating
 * point accumulation never leaks into the UI.
 *
 * ML 출퇴근 예측의 평균/합산 연산은 "75.7999999999997" 같은 부동소수점 꼬리를
 * 만든다. 화면에 표시되는 모든 분(分) 값은 이 헬퍼로 절삭(버림)해 정수로 보여야
 * 한다. `Math.trunc`(0 방향 절삭)을 쓰므로 음수 delta("평소보다 -3분")도
 * 절댓값을 키우지 않고 안전하게 처리된다 (Math.floor(-3.7) === -4 회피).
 *
 * @param minutes raw minute value (may carry float noise or be non-finite)
 * @returns integer minutes; 0 for NaN/Infinity
 */
export const truncateMinutes = (minutes: number): number =>
  // `+ 0` normalizes negative zero (Math.trunc(-0.4) === -0) to a clean 0 so
  // callers never surface "-0분".
  Number.isFinite(minutes) ? Math.trunc(minutes) + 0 : 0;

/**
 * Format arrival time for trains
 */
export const formatArrivalTime = (arrivalTime: Date | number | null): string => {
  // 명시적 null/undefined 비교 — `!arrivalTime`는 number 0(잔여 0초 = 도착)을
  // falsy로 삼켜 "정보없음"으로 오표시 (seoul-api-limits.md BANNED 패턴).
  if (arrivalTime === null || arrivalTime === undefined) return '정보없음';

  const now = new Date();
  let targetTime: Date;

  if (typeof arrivalTime === 'number') {
    // If it's seconds until arrival
    targetTime = new Date(now.getTime() + arrivalTime * 1000);
  } else {
    targetTime = arrivalTime;
  }

  const diffSeconds = Math.floor((targetTime.getTime() - now.getTime()) / 1000);

  if (diffSeconds <= 0) return '도착';
  if (diffSeconds < 60) return '곧 도착';

  const minutes = Math.floor(diffSeconds / 60);
  if (minutes === 1) return '1분후';
  return `${minutes}분후`;
};

/**
 * Metadata-aware variant of formatArrivalTime. Returns the same string under
 * `text`, plus the parsed `minutes` and an `isImmediate` flag for UI styling
 * (imminent arrivals — within ~90s). Consumers that previously rolled their
 * own Math.ceil-based logic (TrainArrivalCard, StationCard) should call this
 * to stay aligned with the dateUtils SoT.
 */
export const formatArrivalDisplay = (
  arrivalTime: Date | number | null
): { text: string; minutes: number; isImmediate: boolean } => {
  const text = formatArrivalTime(arrivalTime);

  // 명시적 null/undefined 비교 — number 0이 sentinel 분기로 빠지지 않도록.
  if (arrivalTime === null || arrivalTime === undefined) {
    return { text, minutes: -1, isImmediate: false };
  }

  const now = new Date();
  const targetTime =
    typeof arrivalTime === 'number'
      ? new Date(now.getTime() + arrivalTime * 1000)
      : arrivalTime;
  const diffSeconds = Math.floor((targetTime.getTime() - now.getTime()) / 1000);

  if (diffSeconds <= 0) {
    return { text, minutes: 0, isImmediate: true };
  }

  const minutes = Math.floor(diffSeconds / 60);
  return { text, minutes, isImmediate: minutes <= 1 };
};

/**
 * Check if time is within business hours
 */
export const isBusinessHours = (date: Date = new Date()): boolean => {
  const hour = date.getHours();
  const day = date.getDay(); // 0 = Sunday, 6 = Saturday
  
  // Seoul subway typically runs 05:30 - 00:30 (next day)
  const isWeekend = day === 0 || day === 6;
  
  if (isWeekend) {
    // Weekend hours: 05:30 - 00:30
    return hour >= 6 || hour <= 0;
  } else {
    // Weekday hours: 05:30 - 00:30
    return hour >= 5 || hour <= 0;
  }
};

/**
 * Get commute time category
 */
export const getCommuteTimeCategory = (date: Date = new Date()): 'morning-rush' | 'evening-rush' | 'normal' => {
  const hour = date.getHours();
  const day = date.getDay();

  // Weekend has no rush hour
  if (day === 0 || day === 6) return 'normal';

  // Morning rush: 7:00 - 9:30
  if (hour >= 7 && hour < 10) {
    if (hour === 9 && date.getMinutes() > 30) return 'normal';
    return 'morning-rush';
  }

  // Evening rush: 18:00 - 20:00
  if (hour >= 18 && hour < 20) {
    return 'evening-rush';
  }

  return 'normal';
};

/**
 * Parse time string (HH:mm) to Date object for today
 */
export const parseTimeString = (timeString: string, baseDate?: Date): Date => {
  const [hours = 0, minutes = 0] = timeString.split(':').map(num => parseInt(num, 10));
  const date = baseDate ? new Date(baseDate) : new Date();
  
  date.setHours(hours, minutes, 0, 0);
  return date;
};

/**
 * Format time string from Date
 */
export const formatTimeString = (date: Date): string => {
  return date.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Seoul'
  });
};

/**
 * Check if current time is within quiet hours
 */
export const isWithinQuietHours = (
  startTime: string,
  endTime: string,
  currentDate: Date = new Date()
): boolean => {
  const start = parseTimeString(startTime, currentDate);
  const end = parseTimeString(endTime, currentDate);

  // Handle overnight quiet hours (e.g., 22:00 - 07:00)
  if (start.getTime() > end.getTime()) {
    end.setDate(end.getDate() + 1);
    
    // Check if current time is after start time today or before end time tomorrow
    const currentTime = currentDate.getTime();
    const startToday = start.getTime();
    const endTomorrow = end.getTime();
    
    return currentTime >= startToday || currentTime <= endTomorrow;
  }

  // Normal hours (e.g., 01:00 - 05:00)
  const currentTime = currentDate.getTime();
  return currentTime >= start.getTime() && currentTime <= end.getTime();
};

/**
 * Get next occurrence of a time
 */
export const getNextOccurrence = (timeString: string, baseDate: Date = new Date()): Date => {
  const targetTime = parseTimeString(timeString, baseDate);
  
  // If the time has already passed today, set it for tomorrow
  if (targetTime.getTime() <= baseDate.getTime()) {
    targetTime.setDate(targetTime.getDate() + 1);
  }
  
  return targetTime;
};

/**
 * Calculate time difference in human readable format
 */
export const getTimeDifference = (
  startTime: Date,
  endTime: Date,
  format: 'short' | 'long' = 'short'
): string => {
  const diffMs = Math.abs(endTime.getTime() - startTime.getTime());
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (format === 'short') {
    if (diffMinutes < 60) return `${diffMinutes}분`;
    if (diffHours < 24) return `${diffHours}시간 ${diffMinutes % 60}분`;
    return `${diffDays}일 ${diffHours % 24}시간`;
  } else {
    if (diffMinutes < 60) return `${diffMinutes}분`;
    if (diffHours < 24) {
      const remainingMinutes = diffMinutes % 60;
      return remainingMinutes > 0 ? `${diffHours}시간 ${remainingMinutes}분` : `${diffHours}시간`;
    }
    const remainingHours = diffHours % 24;
    const remainingMinutes = diffMinutes % 60;
    let result = `${diffDays}일`;
    if (remainingHours > 0) result += ` ${remainingHours}시간`;
    if (remainingMinutes > 0) result += ` ${remainingMinutes}분`;
    return result;
  }
};

/**
 * Check if date is today
 */
export const isToday = (date: Date): boolean => {
  const today = new Date();
  return date.toDateString() === today.toDateString();
};

/**
 * Check if date is yesterday
 */
export const isYesterday = (date: Date): boolean => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return date.toDateString() === yesterday.toDateString();
};

/**
 * Get Korean day of week
 */
export const getKoreanDayOfWeek = (date: Date = new Date()): string => {
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  return days[date.getDay()] ?? '';
};

/**
 * Format countdown timer
 */
export const formatCountdown = (seconds: number): string => {
  if (seconds <= 0) return '00:00';

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  return `${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
};

/**
 * Parse "HH:mm:ss" or "H:mm:ss" time string to seconds-of-day.
 *
 * Seoul Subway timetable API returns times in non-zero-padded format
 * (e.g., "9:35:00") which breaks lexicographic string comparison —
 * "9:35:00" > "14:30:00" evaluates true because '9' > '1'.
 * Always normalize via this helper before comparing schedule times.
 *
 * @param time time string in "H:mm:ss", "HH:mm:ss", or "HH:mm" form
 * @returns seconds since 00:00:00, or -1 for invalid input
 */
export const toSecondsOfDay = (time: string): number => {
  if (!time || typeof time !== 'string') return -1;
  const parts = time.split(':');
  if (parts.length === 0 || parts[0] === '') return -1;
  const hours = parseInt(parts[0] ?? '', 10);
  const minutes = parseInt(parts[1] ?? '0', 10);
  const seconds = parseInt(parts[2] ?? '0', 10);
  if (Number.isNaN(hours) || Number.isNaN(minutes) || Number.isNaN(seconds)) return -1;
  if (hours < 0 || minutes < 0 || seconds < 0) return -1;
  return hours * 3600 + minutes * 60 + seconds;
};

/** 운행일 경계 시(hour): 이 시각 미만의 시각은 "전날 운행일의 연장(+24h)"으로 본다. */
export const OPERATING_DAY_START_HOUR = 4;

/**
 * 시간표 시각 문자열을 운행일 기준 초로 환산한다 (04:00 시작).
 * 시 < 4 → +24h (00:xx = 24:xx), 시 ≥ 24 는 확장 표기 그대로. 잘못된 입력은 -1.
 * 달력 초(toSecondsOfDay)와 달리 막차(00:10·24:10)가 22시대보다 뒤에 온다.
 */
export const toOperatingSeconds = (time: string): number => {
  const sec = toSecondsOfDay(time);
  if (sec < 0) return -1;
  return sec < OPERATING_DAY_START_HOUR * 3600 ? sec + 86400 : sec;
};

/** Date 를 운행일 기준 초로 환산 (01:24 → 25:24). */
export const operatingSecondsOfDate = (d: Date): number => {
  const sec = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
  return sec < OPERATING_DAY_START_HOUR * 3600 ? sec + 86400 : sec;
};

/**
 * 사용자 표시용 "HH:MM" — 24시 이상 확장 표기(24:32, 25:00)를 00:32, 01:00 으로 정규화.
 * 초는 버린다. 파싱 불가 입력은 원문 그대로 반환.
 */
export const formatClockHHMM = (time: string): string => {
  if (!time) return time;
  const parts = time.split(':');
  const h = parseInt(parts[0] ?? '', 10);
  const m = parseInt(parts[1] ?? '', 10);
  if (parts.length < 2 || Number.isNaN(h) || Number.isNaN(m)) return time;
  const hh = h % 24;
  return `${hh < 10 ? '0' : ''}${hh}:${m < 10 ? '0' : ''}${m}`;
};
