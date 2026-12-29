/**
 * useTrainSchedule Hook
 * 열차시간표 데이터 조회 훅
 *
 * 서울열린데이터광장 SearchSTNTimeTableByIDService API 사용
 */

import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { seoulSubwayApi, SeoulTimetableRow, TimetableUnsupportedOnWebError } from '@/services/api/seoulSubwayApi';
import { findStationCdByNameAndLine } from '@/services/data/stationsDataService';
import { operatingSecondsOfDate, toOperatingSeconds, toSecondsOfDay } from '@/utils/dateUtils';
import { isKoreanHoliday } from '@/utils/koreanHolidays';
import {
  fetchKricStationTimetable,
  findKricStationCode,
  getKricRailOprIsttCd,
  isKricApiKeyConfigured,
  toKricDayCdCandidates,
  KricTimetableRow,
} from '@/services/api/kricTimetableApi';
import { getKricTimetableLine, getTimetableProvider, KricTimetableLine } from '@/utils/timetableCoverage';

/**
 * 서울교통공사 시간표 데이터셋(1~9호선) 밖의 노선에 표시할 안내 문구.
 * 빈 시간표("시간표 정보가 없습니다")가 버그처럼 보이는 것을 막기 위한 정직한 메시지.
 */
const TIMETABLE_UNSUPPORTED_LINE_MESSAGE = '이 노선의 시간표는 제공되지 않습니다.';

/** 시간표 캐시 TTL: 24시간 (시간표는 일 단위 변경) */
const TIMETABLE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
/** v2: 500행에서 잘린 v1 캐시를 다시 쓰지 않는다. */
const TIMETABLE_CACHE_SCHEMA = 'full-day-v2';
/**
 * KRIC 캐시 스키마. 행 형태가 Seoul과 달라 별도 버전.
 * v2: stinCd가 노선 간에 겹치므로(수인분당·경의중앙 청량리 K209) 운영기관·노선 코드를 키에 포함.
 */
const KRIC_TIMETABLE_CACHE_SCHEMA = 'kric-v2';

interface TimetableCacheEntry<T> {
  data: T[];
  timestamp: number;
}

const getTimetableCacheKey = (stationCode: string, lineNumber: string, weekTag: string, direction: string): string =>
  `timetable:${TIMETABLE_CACHE_SCHEMA}:${stationCode}:${lineNumber}:${weekTag}:${direction}`;

const getKricTimetableCacheKey = (
  line: KricTimetableLine,
  stinCd: string,
  weekTag: string,
  direction: string
): string =>
  `timetable:${KRIC_TIMETABLE_CACHE_SCHEMA}:${getKricRailOprIsttCd(line, stinCd)}:${line.lnCd}:${stinCd}:${weekTag}:${direction}`;

const getCachedTimetable = async <T,>(cacheKey: string): Promise<T[] | null> => {
  try {
    const raw = await AsyncStorage.getItem(cacheKey);
    if (!raw) return null;

    const entry: TimetableCacheEntry<T> = JSON.parse(raw);
    if (Date.now() - entry.timestamp > TIMETABLE_CACHE_TTL_MS) {
      await AsyncStorage.removeItem(cacheKey);
      return null;
    }

    return entry.data;
  } catch {
    return null;
  }
};

const setCachedTimetable = async <T,>(cacheKey: string, data: T[]): Promise<void> => {
  try {
    const entry: TimetableCacheEntry<T> = { data, timestamp: Date.now() };
    await AsyncStorage.setItem(cacheKey, JSON.stringify(entry));
  } catch (err) {
    console.warn('Failed to cache timetable:', err);
  }
};

/** 상하행 방향 코드 */
type DirectionCode = '1' | '2';

/** 요일 구분 코드 */
type WeekTagCode = '1' | '2' | '3';

/**
 * dayType 사용자 override.
 * - 'auto' (default): 현재 요일 자동 감지 (공휴일 → holiday, 토 → saturday, 일 → holiday, 평일 → weekday)
 * - 'weekday' / 'saturday' / 'holiday': 사용자가 선택한 요일별 시간표 강제 조회
 *
 * 이미지 디자인(2026-05-17)의 평일/토요일/일요일·공휴일 3-segment tab을
 * 지원하기 위함. UI tab 전환이 곧 fetch 재실행으로 이어진다.
 */
export type DayTypeOverride = 'auto' | 'weekday' | 'saturday' | 'holiday';

interface UseTrainScheduleOptions {
  /** 역명 (예: "강남") */
  stationName: string;
  /** 호선번호 (1-9) */
  lineNumber: string;
  /** 상하행 (1:상행/내선, 2:하행/외선) */
  direction?: DirectionCode;
  /** 자동 조회 여부 */
  enabled?: boolean;
  /** 향후 몇 분 이내 열차만 표시 */
  minutesAhead?: number;
  /** 요일 override. 미지정/`'auto'`이면 현재 요일 자동 감지 */
  dayType?: DayTypeOverride;
}

/** 시간표 항목 */
interface TrainScheduleItem {
  trainNumber: string;
  arrivalTime: string;
  departureTime: string;
  destinationName: string;
  originStationName: string;
  dayType: 'weekday' | 'saturday' | 'holiday';
  direction: 'up' | 'down';
}

interface UseTrainScheduleResult {
  /** 전체 시간표 */
  schedules: TrainScheduleItem[];
  /** 향후 도착 예정 열차 */
  upcomingTrains: TrainScheduleItem[];
  /** 로딩 상태 */
  loading: boolean;
  /** 에러 메시지 */
  error: string | null;
  /** 새로고침 */
  refresh: () => Promise<void>;
  /**
   * 현재 fetch된 시간표가 오늘 요일과 일치하는지 (dayType auto + 사용자
   * 전환 모두 반영). UI 컴포넌트가 "현재 시각 이전 strikethrough / 다음
   * 출발 highlight" 분기를 결정하는 신호. false면 사용자가 다른 요일
   * 시간표를 browsing 중이므로 시각 기반 분류 무의미.
   */
  isViewingToday: boolean;
}

/**
 * 현재 요일 코드 반환
 *
 * 우선순위:
 * 1. 한국 공휴일 → '3' (휴일/일요일 시간표)
 * 2. 토요일 → '2'
 * 3. 일요일 → '3'
 * 4. 평일 → '1'
 *
 * 공휴일이 평일에 떨어지는 경우(예: 어린이날 화요일)에도 휴일 시간표가 운행되므로
 * isKoreanHoliday 체크가 요일 분기보다 먼저 수행되어야 합니다.
 */
const getCurrentWeekTag = (now: Date = new Date()): WeekTagCode => {
  if (isKoreanHoliday(now)) return '3';
  const day = now.getDay();
  if (day === 0) return '3'; // 일요일
  if (day === 6) return '2'; // 토요일
  return '1'; // 평일
};

/**
 * DayType override(사용자 선택) → Seoul API weekTag 매핑.
 * Module-level constant — hook 호출마다 재생성 회피.
 */
const DAY_TYPE_TO_WEEK_TAG: Record<Exclude<DayTypeOverride, 'auto'>, WeekTagCode> = {
  weekday: '1',
  saturday: '2',
  holiday: '3',
};

/**
 * Convert "HH:MM:SS" arrival time to a sortable minute count anchored to the
 * **operating day** (which runs ~04:00 → next 03:59, not midnight → midnight).
 *
 * Why: late-night 막차 trains run past midnight (e.g. 강남 외선 막차 00:38).
 * A naive `string.localeCompare` or `parseInt(hour)*60` would rank "00:38" as
 * earliest of the day, mistaking the 막차 for the 첫차. Treating 00:00-03:59
 * as "previous operating day + 24h" makes `compareScheduleTime(a, b)` produce
 * the chronological order users expect.
 *
 * @returns minutes from 04:00 (e.g. "04:30" → 30, "00:30" → 1230, "23:59" → 1199).
 */
function arrivalTimeToOperatingMinutes(arrivalTime: string): number {
  const parts = arrivalTime.split(':');
  const h = Number(parts[0] ?? 0);
  const m = Number(parts[1] ?? 0);
  if (Number.isNaN(h) || Number.isNaN(m)) return Number.POSITIVE_INFINITY;
  if (h < 4) return (h + 24) * 60 + m;
  return h * 60 + m;
}

/** 도착→출발 정차 허용 상한(초) — 이를 넘거나 역전되면 출발 값을 데이터 이상으로 본다. */
const MAX_DWELL_SEC = 600;

/**
 * 시간표에 표시·판정할 시각 — 출발 시각 우선, 없거나 비정상이면 도착 시각.
 *
 * Why: 공식 시간표는 출발 기준인데 KRIC는 도착이 출발보다 ~30초 빨라
 * 도착 시각을 쓰면 1분 이르게 보였다 (2026-12-02 실기기: 홍대입구 경의중앙
 * 첫차 arv 05:31:30·dpt 05:32:00 → 공식 05:32). 서울 API 종착 행은 LEFTTIME이
 * 비었거나 '00:00:00' 자리표시일 수 있어 도착 시각으로 폴백한다.
 * 출발이 도착보다 이르거나 10분 넘게 늦으면(24h 순환 차이 기준) 데이터 이상으로 보고 도착을 쓴다.
 */
export function displayTimeOf(
  item: Pick<TrainScheduleItem, 'arrivalTime' | 'departureTime'>,
): string {
  const { arrivalTime, departureTime } = item;
  const depSec = toSecondsOfDay(departureTime);
  if (depSec < 0) return arrivalTime;
  const arrSec = toSecondsOfDay(arrivalTime);
  if (arrSec < 0) return departureTime;
  if (arrSec === 0 && depSec !== 0) return departureTime;
  // 초 단위 24h 순환 차이: 정상 출발은 도착 직후 0~10분 안. 자정(23:59:30→00:00:00)·
  // 04시 운행일 경계(03:59:30→04:00:00)도 같은 규칙으로 통과하고, 출발 < 도착이거나
  // 10분 넘게 벌어진 값(서울 '00:00:00' 자리표시 등)은 도착으로 폴백한다.
  const diff = (((depSec - arrSec) % 86400) + 86400) % 86400;
  if (diff > MAX_DWELL_SEC) return arrivalTime;
  return departureTime;
}

/**
 * Return the earliest-departing train of an operating day (첫차).
 *
 * Guide (2026-05-16) item #7 mandates separate 첫차/막차 surfacing in the
 * timetable UI. Implemented as a pure helper so screens or sub-tabs can
 * filter without re-implementing the late-night arithmetic.
 */
export function getFirstTrain(
  schedules: readonly TrainScheduleItem[],
): TrainScheduleItem | null {
  if (schedules.length === 0) return null;
  let earliest = schedules[0]!;
  let earliestMin = arrivalTimeToOperatingMinutes(displayTimeOf(earliest));
  for (let i = 1; i < schedules.length; i++) {
    const candidate = schedules[i]!;
    const candidateMin = arrivalTimeToOperatingMinutes(displayTimeOf(candidate));
    if (candidateMin < earliestMin) {
      earliest = candidate;
      earliestMin = candidateMin;
    }
  }
  return earliest;
}

/**
 * Return the latest-departing train of an operating day (막차).
 * See {@link getFirstTrain} for the operating-day rationale.
 */
export function getLastTrain(
  schedules: readonly TrainScheduleItem[],
): TrainScheduleItem | null {
  if (schedules.length === 0) return null;
  let latest = schedules[0]!;
  let latestMin = arrivalTimeToOperatingMinutes(displayTimeOf(latest));
  for (let i = 1; i < schedules.length; i++) {
    const candidate = schedules[i]!;
    const candidateMin = arrivalTimeToOperatingMinutes(displayTimeOf(candidate));
    if (candidateMin > latestMin) {
      latest = candidate;
      latestMin = candidateMin;
    }
  }
  return latest;
}

/**
 * 이 역에서 운행이 끝나 탈 수 없는 행인지.
 * 2호선 성수처럼 도착역이 현재 역이어도 출발 시각이 있으면 정상 출발이다.
 */
const isTerminatingRow = (row: SeoulTimetableRow): boolean =>
  row.DESTSTATION === row.STATION_CD && (!row.LEFTTIME || row.LEFTTIME === '00:00:00');

/**
 * SeoulTimetableRow를 TrainScheduleItem으로 변환
 */
const convertToScheduleItem = (
  row: SeoulTimetableRow,
  weekTag: WeekTagCode,
  inoutTag: DirectionCode
): TrainScheduleItem => {
  const dayTypeMap: Record<WeekTagCode, 'weekday' | 'saturday' | 'holiday'> = {
    '1': 'weekday',
    '2': 'saturday',
    '3': 'holiday',
  };

  return {
    trainNumber: row.TRAIN_NO,
    arrivalTime: row.ARRIVETIME,
    departureTime: row.LEFTTIME,
    destinationName: row.SUBWAYENAME,
    originStationName: row.SUBWAYSNAME,
    dayType: dayTypeMap[weekTag],
    direction: inoutTag === '1' ? 'up' : 'down',
  };
};

const WEEK_TAG_TO_DAY_TYPE: Record<WeekTagCode, 'weekday' | 'saturday' | 'holiday'> = {
  '1': 'weekday',
  '2': 'saturday',
  '3': 'holiday',
};

/** KricTimetableRow → TrainScheduleItem (Seoul 변환과 동일 필드) */
const convertKricToScheduleItem = (
  row: KricTimetableRow,
  weekTag: WeekTagCode
): TrainScheduleItem => ({
  trainNumber: row.trainNo,
  arrivalTime: row.arrivalTime,
  departureTime: row.departureTime,
  destinationName: row.destinationName,
  originStationName: row.originStationName,
  dayType: WEEK_TAG_TO_DAY_TYPE[weekTag],
  direction: row.direction === '1' ? 'up' : 'down',
});

/** provider별 로더 결과: 변환된 시간표 또는 사용자 안내 문구 */
type ScheduleLoadResult =
  | { readonly kind: 'ok'; readonly items: TrainScheduleItem[] }
  | { readonly kind: 'error'; readonly message: string };

/** 서울교통공사(1~9호선) 경로 — 캐시에는 원본 행을 두고, 종착 행은 화면에 넘기기 전에 뺀다. */
const loadSeoulSchedule = async (
  stationName: string,
  lineNumber: string,
  weekTag: WeekTagCode,
  direction: DirectionCode
): Promise<ScheduleLoadResult> => {
  const stationCode = findStationCdByNameAndLine(stationName, lineNumber);
  if (!stationCode) {
    return { kind: 'error', message: `역 정보를 찾을 수 없습니다: ${stationName} ${lineNumber}호선` };
  }
  const cacheKey = getTimetableCacheKey(stationCode, lineNumber, weekTag, direction);
  const cached = await getCachedTimetable<SeoulTimetableRow>(cacheKey);
  let data: SeoulTimetableRow[];
  if (cached) {
    data = cached;
  } else {
    data = await seoulSubwayApi.getStationTimetable(stationCode, weekTag, direction);
    if (data.length > 0) {
      await setCachedTimetable(cacheKey, data);
    }
  }
  const items = data
    .filter((row) => !isTerminatingRow(row))
    .map((row) => convertToScheduleItem(row, weekTag, direction));
  return { kind: 'ok', items };
};

/**
 * KRIC 경로 — 빈 결과·오류는 캐시하지 않는다.
 * 토요일은 dayCd 7 → ok 가 아니면 9로 1회 더 조회하고, 결과는 토요일(weekTag) 키에 저장한다.
 * 판정: 하나라도 ok → 시간표 / 아니고 no-data 가 하나라도 → 빈 시간표 / 전부 error → 오류 문구.
 */
const KRIC_FETCH_FAILED_MESSAGE = '시간표를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';

const loadKricSchedule = async (
  stationName: string,
  kricLine: KricTimetableLine,
  weekTag: WeekTagCode,
  direction: DirectionCode
): Promise<ScheduleLoadResult> => {
  const stinCd = findKricStationCode(stationName, kricLine);
  if (!stinCd) {
    return {
      kind: 'error',
      message: `역 정보를 찾을 수 없습니다: ${stationName} ${kricLine.canonicalLineId}`,
    };
  }
  const cacheKey = getKricTimetableCacheKey(kricLine, stinCd, weekTag, direction);
  const cached = await getCachedTimetable<KricTimetableRow>(cacheKey);
  let data: KricTimetableRow[];
  if (cached) {
    data = cached;
  } else {
    data = [];
    let sawNoData = false;
    for (const dayCd of toKricDayCdCandidates(weekTag)) {
      const result = await fetchKricStationTimetable(stinCd, kricLine, dayCd, direction);
      if (result.status === 'ok') {
        data = result.rows;
        break;
      }
      if (result.status === 'no-data') sawNoData = true;
    }
    if (data.length > 0) {
      await setCachedTimetable(cacheKey, data);
    } else if (!sawNoData) {
      // 후보 전부 오류 — '데이터 없음'과 구분해 재시도 안내 (캐시 안 함)
      return { kind: 'error', message: KRIC_FETCH_FAILED_MESSAGE };
    }
  }
  return { kind: 'ok', items: data.map((row) => convertKricToScheduleItem(row, weekTag)) };
};

/**
 * 열차시간표 조회 훅
 * 서울열린데이터광장 SearchSTNTimeTableByIDService API 사용
 * (수인분당선은 KRIC stationTimetable — EXPO_PUBLIC_KRIC_API_KEY 설정 시에만)
 */
export const useTrainSchedule = (
  options: UseTrainScheduleOptions
): UseTrainScheduleResult => {
  const {
    stationName,
    lineNumber,
    direction = '1',
    enabled = true,
    dayType = 'auto',
  } = options;

  const [schedules, setSchedules] = useState<TrainScheduleItem[]>([]);
  const [upcomingTrains, setUpcomingTrains] = useState<TrainScheduleItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  // 마지막 성공 fetch가 오늘 요일이었는지. setSchedules와 동기 업데이트.
  const [isViewingToday, setIsViewingToday] = useState<boolean>(true);

  const fetchSchedule = useCallback(async () => {
    if (!stationName || !lineNumber || !enabled) {
      return;
    }

    // Issue #173: 서울교통공사 시간표 데이터셋(SearchSTNTimeTableByIDService)은
    // 숫자 1~9호선만 보유한다. Korail/사철 광역·경전철 노선(경의중앙선·수인분당선·
    // 공항철도 등)은 역코드와 무관하게 INFO-200(빈 응답)을 반환하므로, API를
    // 호출하기 전에 차단하고 정직한 "미제공" 안내를 표시한다 — 빈 화면이 버그처럼
    // 보이는 것 방지 + 불필요한 rate-limit 소모 제거.
    //
    // 수인분당선은 KRIC(레일포털) provider로 조회하되, 키가 없으면 기존 「미제공」
    // 안내를 그대로 낸다(키 게이트 — 키 미설정 시 동작 100% 보존).
    const provider = getTimetableProvider(lineNumber);
    const kricLine = provider === 'kric' ? getKricTimetableLine(lineNumber) : null;
    const providerAvailable =
      provider === 'seoul-metro' || (kricLine !== null && isKricApiKeyConfigured());
    if (!providerAvailable) {
      setError(TIMETABLE_UNSUPPORTED_LINE_MESSAGE);
      setSchedules([]);
      setUpcomingTrains([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // dayType override가 'auto'면 현재 요일 자동 감지, 아니면 사용자 선택 매핑.
      // weekday → '1' / saturday → '2' / holiday → '3' (Seoul API weekTag 규격).
      const todayWeekTag = getCurrentWeekTag();
      const weekTag: WeekTagCode =
        dayType === 'auto' ? todayWeekTag : DAY_TYPE_TO_WEEK_TAG[dayType];

      // provider별 조회 + 변환 (역 조회 실패는 안내 문구로)
      const result = kricLine
        ? await loadKricSchedule(stationName, kricLine, weekTag, direction)
        : await loadSeoulSchedule(stationName, lineNumber, weekTag, direction);
      if (result.kind === 'error') {
        setError(result.message);
        setSchedules([]);
        setUpcomingTrains([]);
        return;
      }
      const convertedData = result.items;
      setSchedules(convertedData);

      // 현재 시각 이후 열차만 필터링 — 사용자가 오늘 시간표를 보는 경우만.
      // 사용자가 dayType tab으로 다른 요일(예: 금요일에 토요일 시간표 조회)을
      // 선택했으면 "현재 시각" 기준 필터는 의미 없음 → 전체를 upcoming으로
      // 노출해야 토요일 첫 출발들을 사용자가 둘러볼 수 있다.
      //
      // Seoul API는 "9:35:00" 같은 비패딩 형식을 반환할 수 있어 lexicographic 비교가
      // 무너집니다 ('9' > '1'). toSecondsOfDay로 정수 비교해야 정확합니다.
      //
      // 자정 롤오버 처리: 서울 지하철은 ~01:00까지 운행하므로 23:55에 있는 사용자는
      // 00:05·00:30 막차를 "다음 열차"로 봐야 합니다. 시간표 행은 같은 운행일 안에
      // 인코딩되므로(00:05도 같은 row), 늦은 시간대(LATE_NIGHT_THRESHOLD 이후)에는
      // 새벽 시간대(EARLY_MORNING_LIMIT 이전) 행을 carry-over로 포함시킵니다.
      const matchesToday = weekTag === todayWeekTag;
      setIsViewingToday(matchesToday);
      if (!matchesToday) {
        // 다른 요일 시간표 — 전체를 upcoming으로 (browsing 모드)
        setUpcomingTrains(convertedData);
      } else {
        // 운행일(04:00 시작) 초로 통일 — 23:55의 00:05는 24:05(미래), 01:24의 23:xx는
        // 23:xx < 25:24(과거). 별도 carry-over 분기 없이 비교 하나로 충분하다.
        const currentOperating = operatingSecondsOfDate(new Date());
        const upcoming = convertedData.filter((item) => {
          const itemSec = toOperatingSeconds(displayTimeOf(item));
          return itemSec >= 0 && itemSec >= currentOperating;
        });
        setUpcomingTrains(upcoming);
      }
    } catch (err) {
      // Web platform limitation is expected behavior, not a real error —
      // log at debug level to avoid red console noise. Genuine fetch failures
      // still surface as console.error.
      if (err instanceof TimetableUnsupportedOnWebError) {
        setError('시간표는 모바일 앱에서 확인할 수 있습니다.');
      } else {
        console.error('Error fetching train schedule:', err);
        setError('시간표를 불러오는데 실패했습니다.');
      }
      setSchedules([]);
      setUpcomingTrains([]);
    } finally {
      setLoading(false);
    }
  }, [stationName, lineNumber, direction, enabled, dayType]);

  const refresh = useCallback(async () => {
    await fetchSchedule();
  }, [fetchSchedule]);

  useEffect(() => {
    fetchSchedule();
  }, [fetchSchedule]);

  return {
    schedules,
    upcomingTrains,
    loading,
    error,
    refresh,
    isViewingToday,
  };
};

export default useTrainSchedule;
export type { TrainScheduleItem, UseTrainScheduleOptions, UseTrainScheduleResult };
