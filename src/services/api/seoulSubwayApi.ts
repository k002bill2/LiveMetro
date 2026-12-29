/**
 * Seoul Subway API Integration Service
 * Real-time subway data from Seoul Open API
 */

import { Platform } from 'react-native';
import { createSeoulApiKeyManager, createPublicDataApiKeyManager, ApiKeyManager } from './apiKeyManager';
import { DailyCallCounter, type DailyCallStats } from '@/services/api/dailyCallCounter';
import { formatStationName } from '../../utils/formatUtils';
import type { TrainType } from '@/models/train';
import type { TrainPosition, TrainPositionStatus } from '@/models/trainPosition';

/**
 * Rate Limiter for Seoul API (30-second minimum interval per endpoint)
 * Required by CLAUDE.md: "Seoul API - 30s minimum polling interval"
 */
/** Seoul Open API daily call cap exceeded (1,000 calls/key/day). */
const DAILY_QUOTA_ERROR_CODE = 'ERROR-337';
const DAILY_QUOTA_EXHAUSTED_MESSAGE =
  '오늘 실시간 조회 한도를 모두 사용했습니다 (자정에 초기화)';

class RateLimiter {
  private lastRequestTime: Map<string, number> = new Map();
  private readonly minInterval: number;

  constructor(minIntervalMs: number = 30000) {
    this.minInterval = minIntervalMs;
  }

  /**
   * Throttle requests to ensure minimum interval between calls
   * @param key Unique key for the endpoint (e.g., 'realtime:강남')
   * @returns Time waited in ms (0 if no wait needed)
   */
  async throttle(key: string): Promise<number> {
    const lastTime = this.lastRequestTime.get(key) || 0;
    const elapsed = Date.now() - lastTime;

    if (elapsed < this.minInterval) {
      const waitTime = this.minInterval - elapsed;
      await new Promise(resolve => setTimeout(resolve, waitTime));
      this.lastRequestTime.set(key, Date.now());
      return waitTime;
    }

    this.lastRequestTime.set(key, Date.now());
    return 0;
  }

  /**
   * Check if a request can be made without waiting
   */
  canRequest(key: string): boolean {
    const lastTime = this.lastRequestTime.get(key) || 0;
    return Date.now() - lastTime >= this.minInterval;
  }

  /**
   * Get remaining cooldown time in ms
   */
  getRemainingCooldown(key: string): number {
    const lastTime = this.lastRequestTime.get(key) || 0;
    const remaining = this.minInterval - (Date.now() - lastTime);
    return Math.max(0, remaining);
  }

  /**
   * Clear rate limit for a specific key (for testing)
   */
  clear(key?: string): void {
    if (key) {
      this.lastRequestTime.delete(key);
    } else {
      this.lastRequestTime.clear();
    }
  }
}

/**
 * Retry decision. A structured {@link SeoulApiError} carries its own
 * `retryable` flag (quota / transient). Generic errors (network, HTTP status,
 * timeout) are retryable, except stations/timetable which wrap a
 * SeoulApiError into a generic Error — those keep the legacy no-retry rule
 * via the message marker so their call count does not grow.
 */
function isRetryableError(error: Error): boolean {
  if (error instanceof SeoulApiError) {
    return error.retryable;
  }
  return !error.message.includes('Seoul API Error');
}

/**
 * Retry with exponential backoff.
 *
 * Call budget: at most `maxAttempts` calls in total, and a retryable Seoul
 * API error (quota / transient) is retried at most `maxApiErrorRetries` times
 * — the server already answered, so hammering it only burns the daily quota.
 *
 * This is the only retry layer for realtime arrivals: arrivalService makes a
 * single call per logical request, so `maxAttempts` is the whole network
 * budget of one poll (network, timeout, quota fallback and auth key swap).
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  options: {
    maxAttempts?: number;
    initialDelayMs?: number;
    maxDelayMs?: number;
    backoffMultiplier?: number;
    maxApiErrorRetries?: number;
  } = {}
): Promise<T> {
  const {
    maxAttempts = 3,
    initialDelayMs = 1000,
    maxDelayMs = 5000,
    backoffMultiplier = 2,
    maxApiErrorRetries = 1,
  } = options;

  let lastError: Error | undefined;
  let delay = initialDelayMs;
  let apiErrorRetries = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (!isRetryableError(lastError)) {
        throw lastError;
      }
      // An auth swap moves to a different key and the failed key stays out
      // for the auth TTL, so it cannot loop — only maxAttempts bounds it.
      if (lastError instanceof SeoulApiError && lastError.category !== 'auth') {
        if (apiErrorRetries >= maxApiErrorRetries) {
          throw lastError;
        }
        apiErrorRetries++;
      }

      if (attempt < maxAttempts) {
        console.warn(`API call failed (attempt ${attempt}/${maxAttempts}), retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        delay = Math.min(delay * backoffMultiplier, maxDelayMs);
      }
    }
  }

  throw lastError || new Error('All retry attempts failed');
}

/**
 * Parse Seoul API `recptnDt` timestamp into UTC ms.
 *
 * Seoul API returns the response generation time in KST (UTC+9). Two formats
 * are observed in live responses and test fixtures:
 *   - "YYYY-MM-DD HH:MM:SS" (space separator)
 *   - "YYYYMMDDHHMMSS"      (compact, no separators)
 *
 * Explicit `+09:00` offset is appended to avoid local-TZ parsing surprises
 * (jest TZ=Asia/Seoul vs CI UTC — see memory `[TZ-naive Date.getHours CI 회귀]`).
 *
 * @returns UTC ms (number), or null when the input is empty or unrecognized.
 */
export function parseRecptnDtToMs(recptnDt: string): number | null {
  if (!recptnDt) return null;

  let isoLike: string | null = null;
  if (/^\d{14}$/.test(recptnDt)) {
    isoLike = `${recptnDt.slice(0, 4)}-${recptnDt.slice(4, 6)}-${recptnDt.slice(6, 8)}T${recptnDt.slice(8, 10)}:${recptnDt.slice(10, 12)}:${recptnDt.slice(12, 14)}`;
  } else if (/^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}:\d{2}$/.test(recptnDt)) {
    isoLike = recptnDt.replace(' ', 'T');
  }
  if (!isoLike) return null;

  const ms = Date.parse(`${isoLike}+09:00`);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Maximum response-age (seconds) treated as a real latency. Above this the
 * gap is interpreted as clock skew / fixture stub and the correction is skipped
 * to avoid silently inflating `arrivalTime`.
 */
const RECPTN_DT_MAX_AGE_SECONDS = 600;

/**
 * Normalized train service tier derived from Seoul API `btrainSttus`.
 *
 * - `normal`: 일반 (default, all-stops)
 * - `express`: 급행 (skips select stations, e.g. 9호선 급행)
 * - `rapid`: 특급 / ITX (express-of-express, e.g. 경춘선 ITX-청춘, 공항철도 직통)
 *
 * Guide (2026-05-16) item #8 mandates color/icon differentiation for service
 * tier. This normalization lets UI branch once on the enum value rather than
 * regex'ing the raw Korean string at every render site.
 *
 * Re-exported from `@/models/train` so consumers can keep importing from
 * either layer; canonical definition lives with the `Train` interface.
 */
export type { TrainType } from '@/models/train';

/**
 * Map Seoul API `btrainSttus` Korean string to normalized {@link TrainType}.
 *
 * Empty / unknown / unparseable inputs default to `'normal'` — safest fallback
 * since misclassifying a true rapid train as normal only loses a visual badge,
 * whereas misclassifying normal as rapid would mislead users about stops.
 */
export function parseTrainType(btrainSttus: string): TrainType {
  if (!btrainSttus) return 'normal';
  const s = btrainSttus.trim();
  if (s === '특급' || s.includes('ITX') || s.includes('직통')) return 'rapid';
  if (s === '급행') return 'express';
  return 'normal';
}

/**
 * Thrown by getStationTimetable when called on a web platform.
 *
 * Seoul Open Data Portal's timetable endpoint is HTTP-only (port 8088, no HTTPS).
 * Browsers block mixed-content fetch from HTTPS pages, so the call cannot succeed.
 * Native (iOS/Android) clients are unaffected. Callers should translate this
 * into a user-facing message rather than treating it as a generic failure.
 */
export class TimetableUnsupportedOnWebError extends Error {
  constructor() {
    super('Timetable API is not supported on web (HTTP-only endpoint)');
    this.name = 'TimetableUnsupportedOnWebError';
  }
}

/** API 1회 요청 상한. 성수 평일은 한 방향이 591·593행이라 500이면 오후 시간표가 잘린다. */
const TIMETABLE_FULL_DAY_END_INDEX = 1000;

/**
 * Seoul Open Data Portal error categories.
 *
 * Maps observed Seoul API error codes to action-relevant buckets so UI
 * callers can branch (retry vs auth-fix vs offline fallback) without
 * hardcoding individual codes. Guide (2026-05-16) item #6 mandates fallback
 * handling for ERROR-500/336 + 등 (etc.) — categorization scales to "등".
 *
 * Code references compiled from prior incidents (memory: `[Seoul API HTML
 * 응답 진단]`, `seoul-api-limits.md` BANNED rows) and Seoul Open Data Portal
 * conventions. ERROR-336 specifically lacks official documentation but is
 * widely treated as a transient/dispatcher hiccup in community usage.
 */
export type SeoulApiErrorCategory =
  | 'auth'        // INFO-100, ERROR-331, ERROR-332 — key invalid/expired
  | 'quota'       // INFO-300, ERROR-334, ERROR-337, ERROR-500, ERROR-501 — rate limit / server overload
  | 'transient'   // ERROR-335, ERROR-336 — partial / dispatcher hiccup, retry-friendly
  | 'client'      // ERROR-300, ERROR-301, ERROR-310, ERROR-333 — bad request / unauthorized
  | 'no-data'     // INFO-200 — empty result for this query right now; NOT an error
  | 'unknown';

function categorizeSeoulApiError(errorCode: string): SeoulApiErrorCategory {
  if (errorCode === 'INFO-200') {
    return 'no-data';
  }
  if (errorCode === 'INFO-100' || errorCode === 'ERROR-331' || errorCode === 'ERROR-332') {
    return 'auth';
  }
  if (
    errorCode === 'INFO-300' ||
    errorCode === 'ERROR-334' ||
    errorCode === 'ERROR-337' ||
    errorCode === 'ERROR-500' ||
    errorCode === 'ERROR-501'
  ) {
    return 'quota';
  }
  if (errorCode === 'ERROR-335' || errorCode === 'ERROR-336') {
    return 'transient';
  }
  if (
    errorCode === 'ERROR-300' ||
    errorCode === 'ERROR-301' ||
    errorCode === 'ERROR-310' ||
    errorCode === 'ERROR-333'
  ) {
    return 'client';
  }
  return 'unknown';
}

/**
 * Structured Seoul API error. Carries the raw code so callers can branch
 * (cached fallback for `transient`, key-swap UI for `auth`, etc.) without
 * regex'ing the message string.
 */
export class SeoulApiError extends Error {
  readonly errorCode: string;
  readonly category: SeoulApiErrorCategory;
  /** True for categories where retry without user action is meaningful. */
  readonly retryable: boolean;
  /**
   * True only when every realtime key has hit its daily cap (ERROR-337), so no
   * call can succeed until KST midnight. A single key's ERROR-337 while other
   * keys are merely cooling down stays false.
   */
  readonly dailyQuotaExhausted: boolean;

  /**
   * @param options.retryable Override the category default — e.g. a quota
   *   error with no healthy backup key is not worth an immediate retry.
   * @param options.dailyQuotaExhausted See {@link dailyQuotaExhausted}.
   */
  constructor(
    errorCode: string,
    message: string,
    options: { retryable?: boolean; dailyQuotaExhausted?: boolean } = {}
  ) {
    super(`Seoul API Error: ${message} (Code: ${errorCode})`);
    this.name = 'SeoulApiError';
    this.errorCode = errorCode;
    this.category = categorizeSeoulApiError(errorCode);
    this.retryable =
      options.retryable ?? (this.category === 'transient' || this.category === 'quota');
    this.dailyQuotaExhausted = options.dailyQuotaExhausted ?? false;
  }
}

interface SeoulApiResponse<T> {
  errorMessage?: {
    status: number;
    code: string;
    message: string;
    link?: string;
    developerMessage?: string;
    total?: number;
  };
  realtimeArrivalList?: T[];
  realtimePositionList?: T[];
  SearchInfoBySubwayNameService?: {
    list_total_count: number;
    RESULT: {
      CODE: string;
      MESSAGE: string;
    };
    row?: T[];
  };
  /**
   * Top-level error fields. Seoul Open API returns failures (auth INFO-100,
   * unmatched-query INFO-200, quota/dispatcher ERROR-3xx) over HTTP 200 in a
   * flat `{ status, code, message }` shape — no `errorMessage` wrapper and no
   * payload list. See {@link extractSeoulApiErrorCode}.
   */
  status?: number;
  code?: string;
  message?: string;
}

/**
 * Extract a Seoul API error code + message from either response shape.
 *
 * Seoul Open API replies over HTTP 200 in two shapes:
 *   - wrapped:   `{ errorMessage: { code, message }, <payloadList> }`
 *   - top-level: `{ status, code, message }` — auth / unmatched-query / quota
 *
 * The wrapped shape is the documented one; the top-level shape is what the
 * gateway emits when the request never reaches the dataset (bad key, unknown
 * station name, rate limit). A caller that only checks `errorMessage` treats
 * every top-level failure as an empty payload. Returns `null` when the
 * response carries no error code at all.
 *
 * A successful wrapped response still has `errorMessage.code === 'INFO-000'`,
 * so callers must compare the returned code against `'INFO-000'`.
 */
function extractSeoulApiErrorCode(
  data: SeoulApiResponse<unknown>,
): { code: string; message: string } | null {
  if (data.errorMessage?.code) {
    return { code: data.errorMessage.code, message: data.errorMessage.message };
  }
  if (typeof data.code === 'string') {
    return {
      code: data.code,
      message: typeof data.message === 'string' ? data.message : '',
    };
  }
  return null;
}

interface SeoulRealtimeArrival {
  rowNum: string;
  selectedCount: string;
  totalCount: string;
  subwayId: string;
  updnLine: string;
  trainLineNm: string;
  subwayHeading: string;
  statnFid: string;
  statnTid: string;
  statnId: string;
  statnNm: string;
  trainCo: string;
  ordkey: string;
  subwayList: string;
  statnList: string;
  btrainSttus: string;
  barvlDt: string;
  btrainNo: string;
  bstatnId: string;
  bstatnNm: string;
  recptnDt: string;
  arvlMsg2: string;
  arvlMsg3: string;
  arvlCd: string;
}

/**
 * Row of the `realtimePosition` endpoint (실시간 열차 위치).
 *
 * CAUTION: unlike the arrival API, `updnLine` here is a CODE value —
 * '0' = 상행/내선, '1' = 하행/외선 — not the Korean words.
 */
interface SeoulRealtimePosition {
  subwayId: string;
  subwayNm: string;
  /** Current station id */
  statnId: string;
  /** Current station name */
  statnNm: string;
  trainNo: string;
  /** Server snapshot timestamp */
  recptnDt: string;
  /** Direction code: '0' 상행/내선, '1' 하행/외선 */
  updnLine: string;
  /** Terminal station id */
  statnTid: string;
  /** Terminal station name */
  statnTnm: string;
  /** Train status: '0' 진입, '1' 도착, '2' 출발, '3' 전역출발 */
  trainSttus: string;
  /** Express flag: '1' = 급행 */
  directAt: string;
  /** Last-train flag: '1' = 막차 */
  lstcarAt: string;
}

interface SeoulStationInfo {
  STATION_CD: string;
  STATION_NM: string;
  LINE_NUM: string;
  FR_CODE: string;
  XPOS: string;
  YPOS: string;
}

/** SearchSTNTimeTableByIDService 행 — 실제 응답 키 그대로 (2026-12-30 1~9호선 실측) */
interface SeoulTimetableRow {
  LINE_NUM: string;
  FR_CODE: string;
  STATION_CD: string;
  STATION_NM: string;
  TRAIN_NO: string;
  /** 도착 시각. 이 역에서 출발하는 열차는 '00:00:00' */
  ARRIVETIME: string;
  /** 출발 시각. 이 역에서 끝나는 열차는 '00:00:00', 자정 이후 출발은 '24:xx:xx' */
  LEFTTIME: string;
  /** 출발역 코드 */
  ORIGINSTATION: string;
  /** 도착역 코드 */
  DESTSTATION: string;
  /** 출발역 이름 */
  SUBWAYSNAME: string;
  /** 도착역 이름 (영문명이 아니다) */
  SUBWAYENAME: string;
  WEEK_TAG: string;
  INOUT_TAG: string;
  FL_FLAG: string;
  DESTSTATION2: string;
  EXPRESS_YN: string;
  BRANCH_LINE: string;
}

interface SeoulTimetableResponse {
  SearchSTNTimeTableByIDService?: {
    list_total_count: number;
    RESULT: {
      CODE: string;
      MESSAGE: string;
    };
    row: SeoulTimetableRow[];
  };
  /**
   * Gateway-level error shapes (no service wrapper). The 8088 portal returns
   * timetable failures as a top-level `{ RESULT: { CODE, MESSAGE } }`; some
   * errors arrive as a flat `{ status, code, message }`. See
   * {@link SeoulSubwayApiService.getStationTimetable}.
   */
  RESULT?: {
    CODE: string;
    MESSAGE: string;
  };
  status?: number;
  code?: string;
  message?: string;
}

const REALTIME_STATION_NAME_ALIASES: Record<string, string> = {
  // Seoul realtime arrival API uses the parenthesized official name here.
  // Querying the plain local display names returns INFO-200 even while trains are running.
  오목교: '오목교(목동운동장앞)',
  신정: '신정(은행정)',
  군자: '군자(능동)',
};

const resolveRealtimeStationQueryName = (stationName: string): string => {
  const trimmed = stationName.trim();
  const withoutStationSuffix = trimmed.replace(/역$/, '');
  return REALTIME_STATION_NAME_ALIASES[withoutStationSuffix] ?? trimmed;
};

const maskApiKey = (text: string, apiKey: string): string =>
  apiKey ? text.split(apiKey).join('***') : text;

class SeoulSubwayApiService {
  private readonly baseUrl: string;
  private readonly timeout: number = 10000;
  private readonly rateLimiter: RateLimiter;
  private readonly keyManager: ApiKeyManager;
  private readonly timetableKeyManager: ApiKeyManager;
  /** In-flight request cache for deduplication */
  private readonly inflightRequests: Map<string, Promise<SeoulRealtimeArrival[]>> = new Map();
  /** In-flight cache for realtime position requests (per line) */
  private readonly inflightPositionRequests: Map<string, Promise<SeoulRealtimePosition[]>> = new Map();

  /**
   * Clear in-flight request cache (for testing)
   */
  clearInflightRequests(): void {
    this.inflightRequests.clear();
    this.inflightPositionRequests.clear();
  }

  /**
   * Reset key-manager health state (for testing)
   */
  resetKeyStates(): void {
    this.keyManager.resetKeyStates();
    this.timetableKeyManager.resetKeyStates();
  }

  constructor() {
    this.baseUrl = process.env.SEOUL_SUBWAY_API_BASE_URL || 'http://swopenapi.seoul.go.kr/api/subway';
    this.rateLimiter = new RateLimiter(30000); // 30-second minimum interval
    this.keyManager = createSeoulApiKeyManager({
      disableDurationMs: 60000, // 1분간 비활성화
      errorThreshold: 3, // 연속 3회 에러 시 비활성화
    });
    this.timetableKeyManager = createPublicDataApiKeyManager({
      disableDurationMs: 60000,
      errorThreshold: 3,
    });

    if (this.keyManager.keyCount === 0) {
      console.warn('Seoul Subway API key not found. Please set EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY environment variable.');
    }

    if (this.timetableKeyManager.keyCount === 0) {
      console.warn('Data Portal API key not found. Please set EXPO_PUBLIC_DATA_PORTAL_API_KEY environment variable.');
    }
  }

  /**
   * API 키 상태 조회 (디버깅/모니터링용)
   */
  getKeyStats(): { realtime: ReturnType<ApiKeyManager['getKeyStats']>; timetable: ReturnType<ApiKeyManager['getKeyStats']> } {
    return {
      realtime: this.keyManager.getKeyStats(),
      timetable: this.timetableKeyManager.getKeyStats(),
    };
  }

  /**
   * Get the rate limiter instance (for testing or status checks)
   */
  getRateLimiter(): RateLimiter {
    return this.rateLimiter;
  }

  /**
   * Get real-time arrival information for a station
   * Rate limited to 30-second minimum interval per station
   * Uses ApiKeyManager for automatic key rotation and failover
   */
  async getRealtimeArrival(stationName: string): Promise<SeoulRealtimeArrival[]> {
    const queryStationName = resolveRealtimeStationQueryName(stationName);

    // Request deduplication: reuse in-flight request for same station
    const dedupKey = `arrival:${queryStationName}`;
    const inflight = this.inflightRequests.get(dedupKey);
    if (inflight) {
      return inflight;
    }

    const promise = this.fetchRealtimeArrival(queryStationName);

    this.inflightRequests.set(dedupKey, promise);
    // Use .then with both handlers to avoid unhandled rejection from .finally()
    promise.then(
      () => { this.inflightRequests.delete(dedupKey); },
      () => { this.inflightRequests.delete(dedupKey); }
    );

    return promise;
  }

  /**
   * Internal: actual fetch logic for realtime arrival (separated for dedup)
   */
  private async fetchRealtimeArrival(stationName: string): Promise<SeoulRealtimeArrival[]> {
    const rateLimitKey = `realtime:${stationName}`;

    // Daily cap (ERROR-337) exhausted on every key: fail fast with no network
    // call and no 30s throttle wait — retrying cannot succeed before KST midnight.
    this.assertDailyQuotaAvailable();

    // Apply rate limiting (30-second minimum interval)
    await this.rateLimiter.throttle(rateLimitKey);

    // Backup key handed over by reportRateLimit for the next attempt (A2).
    let nextKey: string | null = null;
    // An auth key swap is a fresh call to the same station, so it goes through
    // the 30s limiter like the next poll would (keeps pre-retry-budget timing).
    let throttleNextAttempt = false;

    return withRetry(async () => {
      if (throttleNextAttempt) {
        throttleNextAttempt = false;
        await this.rateLimiter.throttle(rateLimitKey);
      }
      const apiKey = this.claimReservedKey(nextKey) ?? this.keyManager.getNextKey();
      nextKey = null;
      if (!apiKey) {
        throw new Error('사용 가능한 API 키가 없습니다. 잠시 후 다시 시도해주세요.');
      }

      try {
        const url = `${this.baseUrl}/${apiKey}/json/realtimeStationArrival/0/10/${encodeURIComponent(stationName)}`;

        dailyCallCounter.record('realtimeStationArrival');
        const data = await this.fetchJsonWithTimeout<SeoulApiResponse<SeoulRealtimeArrival>>(url);

        // Seoul API delivers both success and failure over HTTP 200, in two
        // response shapes (see extractSeoulApiErrorCode). Normalize them so a
        // single branch handles auth / unmatched-query / quota failures.
        // Without this, the top-level `{status,code,message}` error shape
        // skips a naive `data.errorMessage` check and `realtimeArrivalList ||
        // []` silently yields [] — a persistent, misleading "no trains" empty
        // state instead of an error the UI can surface or retry.
        const apiError = extractSeoulApiErrorCode(data);

        if (apiError && apiError.code !== 'INFO-000') {
          const { code: errorCode, message } = apiError;

          // Categorize error so caller can branch UI (transient → cached
          // fallback, auth → key swap prompt, etc.). See SeoulApiError JSDoc.
          const category = categorizeSeoulApiError(errorCode);

          // INFO-200: no realtime row for this station right now (out of
          // service hours, between dispatches, turnaround). Normal no-data,
          // not a key failure — must NOT route through reportError or the
          // off-hours/empty-station case will disable every key in sequence.
          // Matches `getStationTimetable` INFO-200 handling elsewhere in this file.
          if (category === 'no-data') {
            this.keyManager.reportSuccess(apiKey);
            return [];
          }

          let retryable: boolean | undefined;
          if (category === 'quota') {
            // Rate limit / server overload — retry once on a healthy backup key.
            // ERROR-337 (daily cap) keeps the key out until KST midnight instead
            // of the generic 60s cooldown.
            nextKey =
              errorCode === DAILY_QUOTA_ERROR_CODE
                ? this.takeDailyQuotaFallbackKey(this.keyManager, apiKey)
                : this.takeFallbackKey(this.keyManager, apiKey);
            retryable = nextKey !== null;
            console.warn(
              nextKey
                ? `Rate limit hit on ${errorCode}, switching to backup key`
                : `Rate limit hit on ${errorCode}, no healthy backup key — not retrying`
            );
          } else if (category === 'transient') {
            // Dispatcher hiccup (ERROR-335/336). Same key is still valid;
            // retry handled by `withRetry` wrapper. No key rotation.
            console.warn(`Transient Seoul API error ${errorCode}, will retry`);
          } else if (category === 'auth') {
            // Invalid key — keep it out of rotation for the long auth TTL (A1)
            // and retry on a healthy backup key, if any, within this request.
            this.keyManager.reportAuthError(apiKey);
            nextKey = this.takeHealthyNextKey(this.keyManager, apiKey);
            retryable = nextKey !== null;
            throttleNextAttempt = retryable;
          } else {
            this.keyManager.reportError(apiKey);
          }

          // Diagnostic: the top-level error shape was historically swallowed
          // as []. Log the resolved code so empty-arrival reports can be
          // traced to the real cause (auth vs unmatched name vs quota).
          console.warn(
            `[SeoulSubwayApi] Realtime arrival error for "${stationName}": ` +
            `code=${errorCode} category=${category} message=${message}`
          );

          throw new SeoulApiError(errorCode, message, {
            retryable,
            dailyQuotaExhausted:
              errorCode === DAILY_QUOTA_ERROR_CODE && this.keyManager.isDailyQuotaExhausted(),
          });
        }

        // Success - report to key manager
        this.keyManager.reportSuccess(apiKey);
        return data.realtimeArrivalList || [];
      } catch (error) {
        // Preserve SeoulApiError's errorCode/category so callers can branch
        // on category (transient → cached fallback, auth → key swap, etc.).
        // Wrapping into a generic Error stripped that info historically.
        if (error instanceof SeoulApiError) {
          throw error;
        }
        throw new Error(`실시간 도착정보를 가져오는데 실패했습니다: ${error instanceof Error ? error.message : '알 수 없는 오류'}`);
      }
    });
  }

  /**
   * Get real-time train positions for a whole line (실시간 열차 위치).
   * Rate limited to 30-second minimum interval per line.
   *
   * @param lineName Korean line name as the API expects it (e.g. '2호선',
   *                 '신분당선') — use `toSeoulApiLineName(lineId)` to derive
   *                 it (returns null for lines the API does not provide).
   */
  async getRealtimePosition(lineName: string): Promise<SeoulRealtimePosition[]> {
    const dedupKey = `position:${lineName}`;
    const inflight = this.inflightPositionRequests.get(dedupKey);
    if (inflight) {
      return inflight;
    }

    const promise = this.fetchRealtimePosition(lineName);

    this.inflightPositionRequests.set(dedupKey, promise);
    promise.then(
      () => { this.inflightPositionRequests.delete(dedupKey); },
      () => { this.inflightPositionRequests.delete(dedupKey); }
    );

    return promise;
  }

  /**
   * Internal: actual fetch logic for realtime position (separated for dedup).
   * Mirrors `fetchRealtimeArrival` — same key rotation, rate limiting,
   * INFO-200 no-data handling and error categorization.
   */
  private async fetchRealtimePosition(lineName: string): Promise<SeoulRealtimePosition[]> {
    const rateLimitKey = `position:${lineName}`;

    // Daily cap (ERROR-337) exhausted on every key: fail fast with no network
    // call and no 30s throttle wait — retrying cannot succeed before KST midnight.
    this.assertDailyQuotaAvailable();

    await this.rateLimiter.throttle(rateLimitKey);

    let nextKey: string | null = null;

    return withRetry(async () => {
      const apiKey = this.claimReservedKey(nextKey) ?? this.keyManager.getNextKey();
      nextKey = null;
      if (!apiKey) {
        throw new Error('사용 가능한 API 키가 없습니다. 잠시 후 다시 시도해주세요.');
      }

      try {
        const url = `${this.baseUrl}/${apiKey}/json/realtimePosition/0/100/${encodeURIComponent(lineName)}`;

        dailyCallCounter.record('realtimePosition');
        const data = await this.fetchJsonWithTimeout<SeoulApiResponse<SeoulRealtimePosition>>(url);

        const apiError = extractSeoulApiErrorCode(data);

        if (apiError && apiError.code !== 'INFO-000') {
          const { code: errorCode, message } = apiError;
          const category = categorizeSeoulApiError(errorCode);

          // INFO-200: no train currently running on this line (off-hours).
          // Normal no-data — must not burn the key (see fetchRealtimeArrival).
          if (category === 'no-data') {
            this.keyManager.reportSuccess(apiKey);
            return [];
          }

          let retryable: boolean | undefined;
          if (category === 'quota') {
            nextKey =
              errorCode === DAILY_QUOTA_ERROR_CODE
                ? this.takeDailyQuotaFallbackKey(this.keyManager, apiKey)
                : this.takeFallbackKey(this.keyManager, apiKey);
            retryable = nextKey !== null;
            console.warn(
              nextKey
                ? `Rate limit hit on ${errorCode}, switching to backup key`
                : `Rate limit hit on ${errorCode}, no healthy backup key — not retrying`
            );
          } else if (category === 'transient') {
            console.warn(`Transient Seoul API error ${errorCode}, will retry`);
          } else if (category === 'auth') {
            this.keyManager.reportAuthError(apiKey);
          } else {
            this.keyManager.reportError(apiKey);
          }

          console.warn(
            `[SeoulSubwayApi] Realtime position error for "${lineName}": ` +
            `code=${errorCode} category=${category} message=${message}`
          );

          throw new SeoulApiError(errorCode, message, {
            retryable,
            dailyQuotaExhausted:
              errorCode === DAILY_QUOTA_ERROR_CODE && this.keyManager.isDailyQuotaExhausted(),
          });
        }

        this.keyManager.reportSuccess(apiKey);
        return data.realtimePositionList || [];
      } catch (error) {
        if (error instanceof SeoulApiError) {
          throw error;
        }
        throw new Error(`실시간 열차 위치를 가져오는데 실패했습니다: ${error instanceof Error ? error.message : '알 수 없는 오류'}`);
      }
    });
  }

  /**
   * Convert a raw realtime-position row to the app {@link TrainPosition}.
   *
   * CAUTION: the position API's `updnLine` is a code ('0' = 상행/내선 → up,
   * '1' = 하행/외선 → down) — NOT the Korean words used by the arrival API.
   * Keep this converter separate from `convertToAppTrain` to avoid mixing
   * the two encodings.
   */
  convertToTrainPosition(row: SeoulRealtimePosition): TrainPosition {
    const statusMap: Record<string, TrainPositionStatus> = {
      '0': 'entering',
      '1': 'arrived',
      '2': 'departed',
      '3': 'departed_prev',
    };

    return {
      trainNo: row.trainNo || '',
      subwayId: row.subwayId || '',
      stationId: row.statnId || '',
      stationName: formatStationName(row.statnNm || ''),
      direction: row.updnLine === '0' ? 'up' : 'down',
      terminalName: formatStationName(row.statnTnm || ''),
      status: statusMap[row.trainSttus] ?? 'unknown',
      isExpress: row.directAt === '1',
      isLastTrain: row.lstcarAt === '1',
      receivedAt: parseRecptnDtToMs(row.recptnDt || ''),
    };
  }

  /**
   * Get station information by subway line
   * Rate limited to 30-second minimum interval per line
   */
  async getStationsByLine(lineNumber: string): Promise<SeoulStationInfo[]> {
    const rateLimitKey = `stations:line:${lineNumber}`;

    // Apply rate limiting
    await this.rateLimiter.throttle(rateLimitKey);

    return withRetry(async () => {
      const apiKey = this.keyManager.getNextKey();
      if (!apiKey) {
        throw new Error('사용 가능한 API 키가 없습니다.');
      }

      try {
        const url = `${this.baseUrl}/${apiKey}/json/SearchInfoBySubwayNameService/1/1000/${encodeURIComponent(lineNumber)}호선`;

        const data = await this.fetchJsonWithTimeout<SeoulApiResponse<SeoulStationInfo>>(url);

        // Seoul API delivers failures over HTTP 200 in two shapes — the
        // wrapped `errorMessage` and the top-level `{status,code,message}`
        // (auth/quota/no-match). The legacy `RESULT.CODE` check threw a
        // useless "API Error: undefined" for the top-level shape and never
        // informed the key manager. See extractSeoulApiErrorCode.
        const apiError = extractSeoulApiErrorCode(data);
        if (apiError && apiError.code !== 'INFO-000') {
          const category = categorizeSeoulApiError(apiError.code);
          // INFO-200: empty station list for this line right now. Normal,
          // not a key failure. Same rationale as `getRealtimeArrival`.
          if (category === 'no-data') {
            this.keyManager.reportSuccess(apiKey);
            return [];
          }
          if (category === 'quota') {
            this.keyManager.reportRateLimit(apiKey);
          } else if (category === 'auth') {
            this.keyManager.reportAuthError(apiKey);
          } else if (category !== 'transient') {
            this.keyManager.reportError(apiKey);
          }
          throw new SeoulApiError(apiError.code, apiError.message);
        }

        // Wrapped success still carries a service-level RESULT code.
        const result = data.SearchInfoBySubwayNameService?.RESULT;
        if (!result || result.CODE !== 'INFO-000') {
          this.keyManager.reportError(apiKey);
          throw new SeoulApiError(
            result?.CODE ?? 'unknown',
            result?.MESSAGE ?? '역 정보 응답 형식이 올바르지 않습니다.'
          );
        }

        this.keyManager.reportSuccess(apiKey);
        return data.SearchInfoBySubwayNameService?.row || [];
      } catch (error) {
        console.error('Error fetching stations by line:', error);
        throw new Error(`역 정보를 가져오는데 실패했습니다: ${error instanceof Error ? error.message : '알 수 없는 오류'}`);
      }
    });
  }

  /**
   * Get all Seoul subway stations with coordinates
   */
  async getAllStations(): Promise<SeoulStationInfo[]> {
    const allStations: SeoulStationInfo[] = [];
    const lines = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

    try {
      const stationPromises = lines.map(line => this.getStationsByLine(line));
      const results = await Promise.allSettled(stationPromises);

      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          allStations.push(...result.value);
        } else {
          console.warn(`Failed to fetch stations for line ${lines[index]}:`, result.reason);
        }
      });

      // Remove duplicates (transfer stations appear in multiple lines)
      const uniqueStations = allStations.filter((station, index, self) => 
        index === self.findIndex(s => s.STATION_NM === station.STATION_NM)
      );

      return uniqueStations;
    } catch (error) {
      console.error('Error fetching all stations:', error);
      throw new Error(`전체 역 정보를 가져오는데 실패했습니다: ${error instanceof Error ? error.message : '알 수 없는 오류'}`);
    }
  }

  /**
   * Check service status and API connectivity
   */
  async checkServiceStatus(): Promise<boolean> {
    try {
      // Test with a common station like '강남역'
      await this.getRealtimeArrival('강남');
      return true;
    } catch (error) {
      console.error('Seoul Subway API service check failed:', error);
      return false;
    }
  }

  /**
   * Get station timetable (schedule)
   * Rate limited to 30-second minimum interval per station/weekTag/inoutTag combo
   * NOTE: Uses HTTP API (openapi.seoul.go.kr) - may not work on web due to mixed content
   * @param stationCode Station code (e.g., '0222' for Gangnam)
   * @param weekTag '1': Weekday, '2': Saturday, '3': Holiday/Sunday
   * @param inoutTag '1': Up/Inner, '2': Down/Outer
   */
  async getStationTimetable(
    stationCode: string,
    weekTag: '1' | '2' | '3' = '1',
    inoutTag: '1' | '2' = '1'
  ): Promise<SeoulTimetableRow[]> {
    // Skip API call on web platform — HTTP-only endpoint is blocked by mixed-content
    // policy. Throw a typed error so callers can render an informative message
    // instead of an empty schedule that looks like a bug.
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      throw new TimetableUnsupportedOnWebError();
    }

    const rateLimitKey = `timetable:${stationCode}:${weekTag}:${inoutTag}`;

    // Apply rate limiting
    await this.rateLimiter.throttle(rateLimitKey);

    return withRetry(async () => {
      const apiKey = this.timetableKeyManager.getNextKey();
      if (!apiKey) {
        throw new Error('사용 가능한 Data Portal API 키가 없습니다. EXPO_PUBLIC_DATA_PORTAL_API_KEY를 설정해주세요.');
      }

      try {
        // Note: Timetable API uses HTTP (not HTTPS) - only works on native platforms
        const generalBaseUrl = process.env.SEOUL_OPEN_API_BASE_URL || 'http://openapi.seoul.go.kr:8088';
        const url = `${generalBaseUrl}/${apiKey}/json/SearchSTNTimeTableByIDService/1/${TIMETABLE_FULL_DAY_END_INDEX}/${stationCode}/${weekTag}/${inoutTag}/`;

        // DIAGNOSTIC: clone response so we can capture body preview when the
        // server returns XML/HTML (e.g. invalid key) instead of JSON. Success
        // path is unchanged; the clone is only consumed on JSON parse failure.
        // Both reads run inside the request timeout (A3).
        const body = await this.fetchWithTimeout(url, async (response): Promise<
          { ok: true; data: SeoulTimetableResponse } | { ok: false; contentType: string; bodyPreview: string }
        > => {
          const responseClone = typeof response.clone === 'function' ? response.clone() : null;
          try {
            return { ok: true, data: await response.json() };
          } catch {
            const contentType = response.headers?.get?.('content-type') ?? 'unknown';
            let bodyPreview = '<unavailable>';
            if (responseClone) {
              try {
                bodyPreview = (await responseClone.text()).slice(0, 300);
              } catch {
                // ignore — preview is best-effort
              }
            }
            return { ok: false, contentType, bodyPreview };
          }
        });

        if (!body.ok) {
          // Gateways echo the request (key included) in error bodies — mask it (A5).
          console.error(
            `[SeoulSubwayApi] Timetable response is not JSON. ` +
            `url=${maskApiKey(url, apiKey)} ` +
            `content-type=${body.contentType} ` +
            `body[0..300]=${maskApiKey(body.bodyPreview, apiKey)}`
          );
          this.timetableKeyManager.reportError(apiKey);
          throw new Error(
            `시간표 응답이 JSON이 아닙니다 (content-type=${body.contentType}). ` +
            `API 키 또는 엔드포인트 상태를 확인하세요.`
          );
        }
        const data = body.data;

        // Handle empty or invalid response structure. The 8088 portal
        // returns gateway-level failures (invalid key, quota) with no
        // SearchSTNTimeTableByIDService wrapper — only a top-level
        // { RESULT: { CODE, MESSAGE } } (or flat { status, code, message }).
        // Swallowing those as [] hides the cause AND falsely reports the key
        // as healthy. Distinguish a real gateway error from a genuinely
        // empty result.
        if (!data || !data.SearchSTNTimeTableByIDService) {
          const gatewayCode =
            data?.RESULT?.CODE ??
            (typeof data?.code === 'string' ? data.code : null);
          if (gatewayCode && gatewayCode !== 'INFO-000' && gatewayCode !== 'INFO-200') {
            const gatewayMessage =
              data?.RESULT?.MESSAGE ??
              (typeof data?.message === 'string' ? data.message : '');
            const category = categorizeSeoulApiError(gatewayCode);
            if (category === 'quota') {
              this.timetableKeyManager.reportRateLimit(apiKey);
            } else if (category === 'auth') {
              this.timetableKeyManager.reportAuthError(apiKey);
            } else if (category !== 'transient') {
              this.timetableKeyManager.reportError(apiKey);
            }
            console.warn(
              `[SeoulSubwayApi] Timetable gateway error: ` +
              `code=${gatewayCode} category=${category} message=${gatewayMessage}`
            );
            throw new SeoulApiError(gatewayCode, gatewayMessage);
          }
          // INFO-200 or structurally-empty body → genuine "no timetable".
          console.warn('[SeoulSubwayApi] Empty or invalid timetable response');
          this.timetableKeyManager.reportSuccess(apiKey);
          return [];
        }

        const resultCode = data.SearchSTNTimeTableByIDService.RESULT?.CODE;
        const resultMessage = data.SearchSTNTimeTableByIDService.RESULT?.MESSAGE || 'Unknown error';

        if (resultCode !== 'INFO-000') {
          // INFO-200 means no data found, which is valid for empty schedules
          if (resultCode === 'INFO-200') {
            this.timetableKeyManager.reportSuccess(apiKey);
            return [];
          }
          this.timetableKeyManager.reportError(apiKey);
          throw new Error(`API Error: ${resultMessage}`);
        }

        this.timetableKeyManager.reportSuccess(apiKey);
        return data.SearchSTNTimeTableByIDService.row || [];
      } catch (error) {
        console.error('Error fetching station timetable:', error);
        throw new Error(`시간표 정보를 가져오는데 실패했습니다: ${error instanceof Error ? error.message : '알 수 없는 오류'}`);
      }
    });
  }

  /**
   * Take the backup key returned by `reportRateLimit` only if it is a
   * different, currently-enabled key. When every key is disabled the manager
   * hands back the earliest-recovering (still rate-limited) key — retrying on
   * it would just burn another call.
   */
  /**
   * Throws a non-retryable ERROR-337 when every realtime key has hit the daily
   * cap. Called before throttling so polling callers get an immediate,
   * network-free rejection until the keys re-enable at KST midnight.
   */
  private assertDailyQuotaAvailable(): void {
    if (this.keyManager.isDailyQuotaExhausted()) {
      throw new SeoulApiError(DAILY_QUOTA_ERROR_CODE, DAILY_QUOTA_EXHAUSTED_MESSAGE, {
        retryable: false,
        dailyQuotaExhausted: true,
      });
    }
  }

  /** ERROR-337 variant of {@link takeFallbackKey}: disables until KST midnight. */
  private takeDailyQuotaFallbackKey(manager: ApiKeyManager, failedKey: string): string | null {
    manager.reportDailyQuotaExceeded(failedKey);
    return this.takeHealthyNextKey(manager, failedKey);
  }

  /** Next enabled key other than `failedKey`, or null when none is healthy. */
  private takeHealthyNextKey(manager: ApiKeyManager, failedKey: string): string | null {
    const fallbackKey = manager.getNextKey();
    return fallbackKey && fallbackKey !== failedKey && manager.isKeyAvailable(fallbackKey)
      ? fallbackKey
      : null;
  }

  private takeFallbackKey(manager: ApiKeyManager, failedKey: string): string | null {
    const fallbackKey = manager.reportRateLimit(failedKey);
    if (fallbackKey && fallbackKey !== failedKey && manager.isKeyAvailable(fallbackKey)) {
      return fallbackKey;
    }
    return null;
  }

  /**
   * A reserved backup key can be disabled by a concurrent request during the
   * retry backoff — only reuse it if it is still enabled.
   */
  private claimReservedKey(reservedKey: string | null): string | null {
    return reservedKey && this.keyManager.isKeyAvailable(reservedKey) ? reservedKey : null;
  }

  private fetchJsonWithTimeout<T>(url: string): Promise<T> {
    return this.fetchWithTimeout(url, (response): Promise<T> => response.json());
  }

  /**
   * Fetch with a single 10s deadline covering headers AND body (`readBody`).
   *
   * Clearing the timer when headers arrive left `response.json()` unbounded —
   * a stalled body hung forever. The deadline is raced rather than relying on
   * abort alone, because not every fetch implementation propagates abort into
   * an in-progress body read.
   */
  private async fetchWithTimeout<T>(
    url: string,
    readBody: (response: Response) => Promise<T>
  ): Promise<T> {
    const controller = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        controller.abort();
        reject(new Error('API 요청 시간이 초과되었습니다.'));
      }, this.timeout);
    });

    const exchange = (async (): Promise<T> => {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          // `User-Agent` is a forbidden header in browsers (Fetch spec): setting
          // it forces a CORS preflight that the Seoul API rejects (its
          // `Access-Control-Allow-Headers` omits `User-Agent`), blocking every
          // realtime request on Expo Web. Native has no such restriction, so the
          // custom UA is kept there only.
          ...(Platform.OS === 'web' ? {} : { 'User-Agent': 'LiveMetro/1.0' }),
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP Error: ${response.status} ${response.statusText}`);
      }

      return readBody(response);
    })();

    try {
      return await Promise.race([exchange, deadline]);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('API 요청 시간이 초과되었습니다.');
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Convert Seoul API arrival data to app Train model.
   *
   * `trainType` derives from `btrainSttus` per guide (2026-05-16) item #8.
   * Values observed in live responses: "일반", "급행", "특급", "ITX". The
   * helper normalizes synonyms (special + ITX → 'rapid') so UI can branch
   * once.
   *
   * `asOfMs` is the moment the returned `arrivalTime` is relative to: the
   * recptnDt latency correction subtracts (asOfMs − recptnDt). Direct calls
   * keep the default (now); server-cache rows pass the bucket fetchedAt so
   * re-converting the same snapshot later never subtracts the age twice.
   */
  convertToAppTrain(seoulData: SeoulRealtimeArrival, asOfMs: number = Date.now()): {
    lineId: string;
    stationId: string;
    stationName: string;
    direction: string;
    arrivalMessage: string;
    arrivalTime: number | null;
    trainNumber: string;
    destinationStation: string;
    trainType: TrainType;
    lastUpdated: Date;
  } {
    // Primary: use barvlDt (exact remaining seconds from Seoul API)
    let arrivalTime: number | null = null;

    // barvlDt '0' means "remaining seconds unknown", not "arriving now": live
    // responses send '0' for trains still a station or more away (e.g. 수인분당
    // at 선릉 with arvlCd 4 '전역 진입' / 99 '[6]번째 전역'), which rendered as
    // "0분". Only a positive value is authoritative; 0 falls through to the
    // message/arvlCd fallbacks, which still yield 0s for a genuinely arrived
    // train (arvlCd 1 / "도착").
    if (seoulData.barvlDt) {
      const seconds = parseInt(seoulData.barvlDt, 10);
      if (!isNaN(seconds) && seconds > 0) {
        arrivalTime = seconds;
      }
    }

    // Fallback: parse arrival message text when barvlDt is unavailable.
    // Skip text parsing for previous-station ("전역") messages — arvlCd is
    // the authoritative signal there, otherwise "전역진입" gets misread as
    // "진입" (30s) and "전역출발" as "출발" (0s).
    const arrivalMsg = seoulData.arvlMsg2 || seoulData.arvlMsg3 || '';
    const isPrevStation = arrivalMsg.includes('전역');

    if (arrivalTime === null && !isPrevStation) {
      // "X분 Y초후" pattern (e.g., "3분 20초후")
      const minSecMatch = arrivalMsg.match(/(\d+)분\s*(\d+)초/);
      if (minSecMatch?.[1] && minSecMatch[2]) {
        arrivalTime = parseInt(minSecMatch[1], 10) * 60 + parseInt(minSecMatch[2], 10);
      }

      // "X분후" / "X분 후" pattern (e.g., "2분후[1번째전]", live "5분 후")
      if (arrivalTime === null) {
        const minuteMatch = arrivalMsg.match(/(\d+)분\s*후/);
        if (minuteMatch?.[1]) {
          arrivalTime = parseInt(minuteMatch[1], 10) * 60;
        }
      }

      // Station proximity patterns. The lone '출발' match was removed —
      // a departing train must be filtered via arvlCd '2', not rendered as 0s.
      if (arrivalTime === null) {
        if (arrivalMsg.includes('곧 도착') || arrivalMsg.includes('진입')) {
          arrivalTime = 30;
        } else if (arrivalMsg.includes('도착')) {
          arrivalTime = 0;
        }
      }
    }

    // arvlCd fallback: 0=진입, 1=도착, 2=출발, 3=전역출발, 4=전역진입, 5=전역도착, 99=운행중
    // 전역(前驛) = 이전 역. 순서: 전역진입→전역도착→전역출발→당역진입→당역도착→당역출발
    // 99 (운행중) = 도착 임박 단계가 아닌 평상 운행. 잔여 시간 정보가 없으므로
    // 부정확한 추정값 대신 null로 두어 UI에서 표시 제외 (code 2와 동일 패턴).
    // 가이드 (2026-05-16) 7개 코드 매핑 100% 준수.
    if (arrivalTime === null && seoulData.arvlCd) {
      const code = seoulData.arvlCd;
      if (code === '0') {
        arrivalTime = 30;  // 당역 진입 → 곧 도착
      } else if (code === '1') {
        arrivalTime = 0;   // 당역 도착
      } else if (code === '2') {
        arrivalTime = null; // 당역 출발 → 이미 지남, 표시 제외
      } else if (code === '3') {
        arrivalTime = 120; // 전역 출발 → 약 2분 (이동 중)
      } else if (code === '4') {
        arrivalTime = 180; // 전역 진입 → 약 3분 (가장 먼 상태)
      } else if (code === '5') {
        arrivalTime = 150; // 전역 도착 → 약 2.5분 (정차 중)
      } else if (code === '99') {
        arrivalTime = null; // 운행중 → 잔여 시간 불명, 표시 제외
      }
    }

    // Defensive override: arvlCd '2' (당역 출발) is authoritative — even when
    // text/barvlDt fallbacks produced a value, a departed train must not be
    // displayed as arriving.
    if (seoulData.arvlCd === '2') {
      arrivalTime = null;
    }

    // Latency compensation: Seoul API tags responses with `recptnDt` (the
    // moment the server generated the snapshot). Network + parsing add 1-3s
    // before the UI renders, so the raw `arrivalTime` is chronically late
    // by that gap. Subtract the elapsed seconds so the displayed value
    // reflects real-world remaining time at render. Guide (2026-05-16)
    // mandates this correction; see `train-info-gap-analysis/GAP_REPORT.md`
    // item #2.
    //
    // Guards:
    //   - skip when arrivalTime is null/0 (correction not meaningful)
    //   - skip on parse failure or empty recptnDt (legacy fixtures)
    //   - skip when elapsed <= 0 (clock skew toward future)
    //   - skip when elapsed > RECPTN_DT_MAX_AGE_SECONDS (stale fixture / huge skew)
    //   - clip result to 0 (negative would mean train already passed)
    if (arrivalTime !== null && arrivalTime > 0) {
      const recptnMs = parseRecptnDtToMs(seoulData.recptnDt);
      if (recptnMs !== null) {
        const elapsedSeconds = Math.floor((asOfMs - recptnMs) / 1000);
        if (elapsedSeconds > 0 && elapsedSeconds <= RECPTN_DT_MAX_AGE_SECONDS) {
          arrivalTime = Math.max(0, arrivalTime - elapsedSeconds);
        }
      }
    }

    // Direction: handle Line 2 circular (내선/외선)
    const updnLine = seoulData.updnLine;
    const direction = (updnLine === '상행' || updnLine === '내선') ? 'up' : 'down';

    // Normalize trailing "역" suffix so downstream UI can safely append "역"
    // (e.g., `${stationName}역`) without producing "강남역역". Seoul API
    // typically returns "강남" but defensive normalization tolerates either form.
    return {
      lineId: seoulData.subwayId || seoulData.trainLineNm,
      stationId: seoulData.statnId,
      stationName: formatStationName(seoulData.statnNm),
      direction,
      arrivalMessage: seoulData.arvlMsg2 || seoulData.arvlMsg3 || '',
      arrivalTime,
      trainNumber: seoulData.btrainNo || '',
      destinationStation: formatStationName(seoulData.bstatnNm || seoulData.subwayHeading || ''),
      trainType: parseTrainType(seoulData.btrainSttus),
      lastUpdated: new Date(asOfMs)
    };
  }
}

// Export singleton instance
export const seoulSubwayApi = new SeoulSubwayApiService();

/** Realtime (arrival·position) requests that went to the network, per KST day. */
const dailyCallCounter = new DailyCallCounter();
void dailyCallCounter.hydrate();

export function getDailyCallStats(): DailyCallStats {
  return dailyCallCounter.getStats();
}

// Export utilities for external use
export { RateLimiter, withRetry };
export type { SeoulRealtimeArrival, SeoulRealtimePosition, SeoulStationInfo, SeoulTimetableRow, SeoulTimetableResponse };
