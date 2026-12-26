/**
 * Public Data Portal API Service
 * 공공데이터포털 API 통합 서비스
 *
 * APIs:
 * 1. 서울교통공사_지하철혼잡도정보 (api.odcloud.kr - 15071311)
 * 2. 서울교통공사_교통약자이용정보 (apis.data.go.kr - B553766/wksn)
 * 3. 서울교통공사_지하철알림정보 (apis.data.go.kr - B553766/ntce)
 * 4. 국가철도공단_출구별주요장소 (api.odcloud.kr - 15073460)
 */

import {
  DataGoKrResponse,
  // CongestionRawData,
  // CongestionInfo,
  // CurrentCongestion,
  AccessibilityRawData,
  AccessibilityInfo,
  AlertRawData,
  SubwayAlert,
  ExitLandmark,
  ExitInfo,
  TrainSchedule,
  DayTypeCode,
  DirectionCode,
  // getCongestionLevel,
} from '@/models/publicData';
import { normalizeSeoulLineId } from '@/utils/formatUtils';
import { normalizeServiceKey } from './seoulMetroCongestionApi';
import { resolveLineAlerts } from './serviceNotice';
import { getStaticExitLandmarks } from './staticExitLandmarks';

// ============================================================================
// Constants
// ============================================================================

const API_KEY = process.env.EXPO_PUBLIC_DATA_PORTAL_API_KEY || '';
const API_TIMEOUT = 10000;

// NOTE: apis.data.go.kr endpoints don't support CORS (browser access blocked)
// These APIs work on native platforms (iOS/Android) but NOT on web
const ENDPOINTS = {
  // CONGESTION: 'https://api.odcloud.kr/api/15071311/v1/uddi:f5381f71-5c8a-4a78-9773-1327922dc657',
  ACCESSIBILITY: 'https://apis.data.go.kr/B553766/wksn/stnInfoList',
  ALERTS: 'https://apis.data.go.kr/B553766/ntce/getNtceList',
  // EXIT_LANDMARKS removed (Issue #173): odcloud REST 출구 API 는 존재하지 않았다.
  // 출구 데이터는 staticExitLandmarks(파일 기반 정적 JSON)로 제공한다.
  // SCHEDULE endpoint removed - use seoulSubwayApi.getStationTimetable instead
} as const;

/**
 * Check if running in web environment (CORS restrictions apply)
 */
const isWebPlatform = (): boolean => {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
};

// ============================================================================
// Rate Limiter (재사용)
// ============================================================================

class RateLimiter {
  private lastRequestTimes: Map<string, number> = new Map();
  private minIntervalMs: number;

  constructor(minIntervalMs: number = 1000) {
    this.minIntervalMs = minIntervalMs;
  }

  async throttle(key: string): Promise<void> {
    const lastRequest = this.lastRequestTimes.get(key) || 0;
    const elapsed = Date.now() - lastRequest;

    if (elapsed < this.minIntervalMs) {
      await new Promise((resolve) => setTimeout(resolve, this.minIntervalMs - elapsed));
    }

    this.lastRequestTimes.set(key, Date.now());
  }
}

// ============================================================================
// Retry 메커니즘
// ============================================================================

interface RetryOptions {
  maxAttempts: number;
  initialDelayMs: number;
  backoffMultiplier: number;
}

async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = { maxAttempts: 3, initialDelayMs: 1000, backoffMultiplier: 2 }
): Promise<T> {
  let lastError: Error | null = null;
  let delay = options.initialDelayMs;

  for (let attempt = 1; attempt <= options.maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (attempt < options.maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        delay *= options.backoffMultiplier;
      }
    }
  }

  throw lastError;
}

// ============================================================================
// 공지(ntce) 응답 해석
// ============================================================================

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

/** 공지 API 는 data.go.kr 서비스 키만 받는다. 시간표용 키로는 403 이 온다. */
function readNoticeServiceKey(): string {
  const key = process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY?.trim();
  if (!key) throw new Error('Notice API service key is not set');
  return normalizeServiceKey(key);
}

/**
 * getNtceList 응답에서 공지 행을 꺼낸다. 오류 코드는 HTTP 200 으로도 오므로 throw 한다.
 * item 은 배열, 객체 하나, 빈 값 중 하나다.
 */
function parseNoticeRows(payload: unknown): AlertRawData[] {
  const response = isRecord(payload) ? payload.response : null;
  const header = isRecord(response) ? response.header : null;
  if (!isRecord(response) || !isRecord(header) || header.resultCode !== '00') {
    throw new Error('Notice API returned an error response');
  }
  const items = isRecord(response.body) ? response.body.items : null;
  const item = isRecord(items) ? items.item : null;
  const rows: readonly unknown[] = Array.isArray(item) ? item : [item];
  return rows.filter(isRecord).map((row) => ({
    noftTtl: textOrNull(row.noftTtl),
    noftCn: textOrNull(row.noftCn),
    noftOcrnDt: textOrNull(row.noftOcrnDt),
    lineNmLst: textOrNull(row.lineNmLst),
    xcseSitnBgngDt: textOrNull(row.xcseSitnBgngDt),
    xcseSitnEndDt: textOrNull(row.xcseSitnEndDt),
  }));
}

// ============================================================================
// Service
// ============================================================================

class PublicDataApiService {
  private rateLimiter = new RateLimiter(1000);

  // ==========================================================================
  // 1. 혼잡도 정보 — 비활성 (DISABLED)
  // ==========================================================================
  // TODO(혼잡도): 실시간 혼잡도 소스 전면 비활성. 서울시 제공 데이터는 30분 단위
  //   통계(비실시간)이고, SK/TMAP PUZZLE 실시간 API는 비용 부담이 큼. 서울시가
  //   개발 중인 AI 기반 실시간 승강장 혼잡도 소스가 공개되면 아래 블록 주석 해제.
  //   관련 화면 비활성: StationDetailScreen / TrainSelectionScreen.
  //   getCongestionInfo / getCurrentCongestion 및 전용 헬퍼
  //   (convertCongestionData / parseDayType / getCurrentTimeSlot / getDayType)
  //   + CONGESTION 엔드포인트 + 관련 import 가 함께 주석 처리됨.

  // /**
   // * 역별 혼잡도 정보 조회
   // */
  // async getCongestionInfo(stationName: string): Promise<CongestionInfo[]> {
    // return withRetry(async () => {
      // await this.rateLimiter.throttle('congestion');
//
      // const controller = new AbortController();
      // const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT);
//
      // try {
        // const url = new URL(ENDPOINTS.CONGESTION);
        // url.searchParams.append('serviceKey', decodeURIComponent(API_KEY));
        // url.searchParams.append('page', '1');
        // url.searchParams.append('perPage', '100');
        // url.searchParams.append('cond[역명::EQ]', stationName);
//
        // const response = await fetch(url.toString(), {
          // signal: controller.signal,
          // headers: { 'Accept': 'application/json' },
        // });
//
        // if (!response.ok) {
          // throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        // }
//
        // const data: PublicDataResponse<CongestionRawData> = await response.json();
        // return this.convertCongestionData(data.data);
      // } finally {
        // clearTimeout(timeoutId);
      // }
    // });
  // }

  // /**
   // * 현재 시간대 혼잡도 조회
   // */
  // async getCurrentCongestion(stationName: string, direction: 'up' | 'down'): Promise<CurrentCongestion | null> {
    // try {
      // const congestionList = await this.getCongestionInfo(stationName);
      // const now = new Date();
      // const currentTimeSlot = this.getCurrentTimeSlot(now);
      // const dayType = this.getDayType(now);
//
      // const matching = congestionList.find(
        // (c) => c.direction === direction && c.dayType === dayType
      // );
//
      // if (!matching) {
        // return null;
      // }
//
      // const percentage = matching.timeSlots.get(currentTimeSlot) || 0;
//
      // return {
        // stationName,
        // lineNum: matching.lineNum,
        // direction,
        // level: getCongestionLevel(percentage),
        // percentage,
        // updatedAt: now,
      // };
    // } catch (error) {
      // console.error('Error getting current congestion:', error);
      // return null;
    // }
  // }

  // ==========================================================================
  // 2. 교통약자 이용 정보
  // ==========================================================================

  /**
   * 교통약자 편의시설 정보 조회
   * NOTE: apis.data.go.kr doesn't support CORS - returns null on web platform
   */
  async getAccessibilityInfo(stationName: string): Promise<AccessibilityInfo | null> {
    // Skip API call on web platform (CORS not supported)
    if (isWebPlatform()) {
      return null;
    }

    return withRetry(async () => {
      await this.rateLimiter.throttle('accessibility');

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT);

      try {
        const url = new URL(ENDPOINTS.ACCESSIBILITY);
        url.searchParams.append('serviceKey', decodeURIComponent(API_KEY));
        url.searchParams.append('numOfRows', '10');
        url.searchParams.append('pageNo', '1');
        url.searchParams.append('stinNm', stationName);
        url.searchParams.append('type', 'json');

        const response = await fetch(url.toString(), {
          signal: controller.signal,
          headers: { 'Accept': 'application/json' },
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data: DataGoKrResponse<AccessibilityRawData> = await response.json();
        const firstItem = data.response.body.items[0];

        if (!firstItem) {
          return null;
        }

        return this.convertAccessibilityData(firstItem);
      } finally {
        clearTimeout(timeoutId);
      }
    });
  }

  // ==========================================================================
  // 3. 지하철 알림 정보
  // ==========================================================================

  /**
   * 공식 공지 기준으로 지금 지연·중단인 노선의 알림 조회 (노선당 최대 1건)
   * 키가 없거나 응답이 오류이면 throw 한다 — "공지 없음"과 구분하기 위해서다.
   * NOTE: apis.data.go.kr doesn't support CORS - returns empty array on web platform
   */
  async getAlerts(): Promise<SubwayAlert[]> {
    // Skip API call on web platform (CORS not supported)
    if (isWebPlatform()) {
      return [];
    }

    const serviceKey = readNoticeServiceKey();

    return withRetry(async () => {
      await this.rateLimiter.throttle('alerts');

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT);

      try {
        const query = [
          `serviceKey=${encodeURIComponent(serviceKey)}`,
          'numOfRows=50',
          'pageNo=1',
          'dataType=JSON',
        ].join('&');
        const response = await fetch(`${ENDPOINTS.ALERTS}?${query}`, {
          signal: controller.signal,
          headers: { 'Accept': 'application/json' },
        }).catch((error: unknown) => {
          // fetch 오류 메시지에는 키가 든 URL 이 섞일 수 있어 종류만 남긴다.
          const timedOut = error instanceof Error && error.name === 'AbortError';
          throw new Error(`Notice API request failed (${timedOut ? 'timeout' : 'network'})`);
        });

        if (!response.ok) {
          throw new Error(`Notice API HTTP ${response.status}`);
        }

        return resolveLineAlerts(parseNoticeRows(await response.json()), new Date());
      } finally {
        clearTimeout(timeoutId);
      }
    });
  }

  /**
   * 활성 알림만 조회
   */
  async getActiveAlerts(): Promise<SubwayAlert[]> {
    const alerts = await this.getAlerts();
    return alerts.filter((alert) => alert.isActive);
  }

  /**
   * 특정 노선 알림 조회. 이름이 같은 노선만 준다("1호선" ≠ "인천1호선").
   */
  async getAlertsByLine(lineName: string): Promise<SubwayAlert[]> {
    const lineId = normalizeSeoulLineId(lineName);
    const alerts = await this.getActiveAlerts();
    return alerts.filter((alert) => normalizeSeoulLineId(alert.lineName) === lineId);
  }

  // ==========================================================================
  // 4. 출구별 주요 장소
  // ==========================================================================

  /**
   * 역 출구별 주요 장소 조회
   * NOTE: api.odcloud.kr may have CORS issues - returns empty array on web platform
   */
  async getExitLandmarks(stationName: string): Promise<ExitLandmark[]> {
    // Issue #173: 출구 데이터는 정적 테이블(src/data/exitLandmarks.json,
    // scripts/fetchExitLandmarks.ts 산출)을 SoT 로 사용한다. 라이브 odcloud
    // REST 출구 API 는 실제로 존재하지 않았고(원 코드의 15073460 은 죽은 전제),
    // 실데이터는 data.go.kr "서울교통공사 출구별 주요 장소" 파일데이터(CSV)로만
    // 제공된다. stationAccessibility 와 동일한 정적-JSON 패턴 — 데이터 갱신은
    // 스크립트 재실행으로 한다.
    return getStaticExitLandmarks(stationName);
  }

  /**
   * 출구별로 그룹화된 장소 정보 조회
   */
  async getExitInfoGrouped(stationName: string): Promise<ExitInfo[]> {
    const landmarks = await this.getExitLandmarks(stationName);

    const grouped = new Map<string, ExitLandmark[]>();
    for (const landmark of landmarks) {
      const existing = grouped.get(landmark.exitNumber) || [];
      existing.push(landmark);
      grouped.set(landmark.exitNumber, existing);
    }

    return Array.from(grouped.entries())
      .map(([exitNumber, landmarks]) => ({ exitNumber, landmarks }))
      .sort((a, b) => {
        const numA = parseInt(a.exitNumber.replace(/\D/g, '')) || 0;
        const numB = parseInt(b.exitNumber.replace(/\D/g, '')) || 0;
        return numA - numB;
      });
  }

  // ==========================================================================
  // 5. 열차시간표 정보 (DEPRECATED)
  // ==========================================================================
  // NOTE: 이 API들은 더 이상 사용되지 않습니다.
  // 대신 seoulSubwayApi.getStationTimetable() 또는 useTrainSchedule 훅을 사용하세요.
  // ==========================================================================

  /**
   * @deprecated Use seoulSubwayApi.getStationTimetable() or useTrainSchedule hook instead
   */
  async getTrainSchedule(
    _stationName: string,
    _lineNumber: string,
    _dayType?: DayTypeCode,
    _direction?: DirectionCode
  ): Promise<TrainSchedule[]> {
    console.warn(
      '[PublicDataApi] getTrainSchedule is deprecated. ' +
      'Use seoulSubwayApi.getStationTimetable() or useTrainSchedule hook instead.'
    );
    return [];
  }

  /**
   * @deprecated Use seoulSubwayApi.getStationTimetable() or useTrainSchedule hook instead
   */
  async getTodaySchedule(
    _stationName: string,
    _lineNumber: string,
    _direction?: DirectionCode
  ): Promise<TrainSchedule[]> {
    console.warn(
      '[PublicDataApi] getTodaySchedule is deprecated. ' +
      'Use seoulSubwayApi.getStationTimetable() or useTrainSchedule hook instead.'
    );
    return [];
  }

  /**
   * @deprecated Use seoulSubwayApi.getStationTimetable() or useTrainSchedule hook instead
   */
  async getUpcomingTrains(
    _stationName: string,
    _lineNumber: string,
    _direction: DirectionCode,
    _minutesAhead: number = 30
  ): Promise<TrainSchedule[]> {
    console.warn(
      '[PublicDataApi] getUpcomingTrains is deprecated. ' +
      'Use seoulSubwayApi.getStationTimetable() or useTrainSchedule hook instead.'
    );
    return [];
  }

  // ==========================================================================
  // Private Helper Methods
  // ==========================================================================

  // private convertCongestionData(rawData: readonly CongestionRawData[]): CongestionInfo[] {
    // return rawData.map((raw) => {
      // const timeSlots = new Map<string, number>();
//
      // 시간대별 혼잡도 매핑
      // const rawRecord = raw as unknown as Record<string, string>;
      // const timeKeys = Object.keys(rawRecord).filter((key) => key.includes('시'));
      // for (const key of timeKeys) {
        // const value = parseFloat(rawRecord[key] || '0');
        // timeSlots.set(key, value);
      // }
//
      // return {
        // lineNum: raw.호선,
        // stationName: raw.역명,
        // direction: raw.상하구분 === '상선' ? 'up' : 'down',
        // dayType: this.parseDayType(raw.요일구분),
        // timeSlots,
      // };
    // });
  // }

  private convertAccessibilityData(raw: AccessibilityRawData): AccessibilityInfo {
    return {
      stationCode: raw.stinCd,
      stationName: raw.stinNm,
      lineName: raw.routNm,
      elevator: {
        available: raw.elvtrSttus !== '0' && raw.elvtrSttus !== '',
        count: parseInt(raw.elvtrSttus) || 0,
        status: 'normal',
      },
      escalator: {
        available: raw.esltrSttus !== '0' && raw.esltrSttus !== '',
        count: parseInt(raw.esltrSttus) || 0,
        status: 'normal',
      },
      wheelchairLift: raw.wlchUseYn === 'Y',
      tactilePaving: raw.tctlPvmtYn === 'Y',
      accessibleRestroom: raw.bndFreeYn === 'Y',
    };
  }

  // private parseDayType(dayStr: string): 'weekday' | 'saturday' | 'holiday' {
    // if (dayStr.includes('토')) return 'saturday';
    // if (dayStr.includes('일') || dayStr.includes('공휴')) return 'holiday';
    // return 'weekday';
  // }

  // private getCurrentTimeSlot(date: Date): string {
    // const hours = date.getHours();
    // const minutes = date.getMinutes();
    // const slot = minutes < 30 ? '00분' : '30분';
    // return `${hours}시${slot}`;
  // }

  // private getDayType(date: Date): 'weekday' | 'saturday' | 'holiday' {
    // const day = date.getDay();
    // if (day === 0) return 'holiday';
    // if (day === 6) return 'saturday';
    // return 'weekday';
  // }

  // Removed deprecated train schedule helper methods
  // Use seoulSubwayApi.getStationTimetable() or useTrainSchedule hook instead
}

// ============================================================================
// Export
// ============================================================================

export const publicDataApi = new PublicDataApiService();
export default publicDataApi;
