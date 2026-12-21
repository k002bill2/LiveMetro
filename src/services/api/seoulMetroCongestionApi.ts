/**
 * 서울교통공사 실시간 지하철 혼잡도 (공공데이터포털 B553766/congestion)
 * Lines 2·4·5·7 only. Per-line snapshot of every running train's per-car
 * congestion grade (1..4) and rate (%).
 *
 * Contract (project rules): never throws — returns null on error; 10s timeout;
 * a line is fetched at most once per 30s and failures fall back to the last
 * successful snapshot. The service key must never reach logs.
 */

import { DailyCallCounter, type DailyCallStats } from '@/services/api/dailyCallCounter';
import {
  CongestionLevel,
  RealtimeCarCongestion,
  RealtimeTrainCongestion,
} from '@/models/congestion';

export const CONGESTION_DAILY_CALL_STORAGE_KEY = '@livemetro/congestionApiDailyCalls';
/** Network-request counter kept apart from the Seoul realtime one. Observability only. */
const dailyCallCounter = new DailyCallCounter({ storageKey: CONGESTION_DAILY_CALL_STORAGE_KEY });
void dailyCallCounter.hydrate();

export function getCongestionDailyCallStats(): DailyCallStats {
  return dailyCallCounter.getStats();
}

/** Error names that are safe to log; anything else (a name can embed the request URL) → UnknownError. */
const SAFE_ERROR_NAMES: readonly string[] = ['AbortError', 'TypeError', 'Error', 'SyntaxError'];

const BASE_URL = 'https://apis.data.go.kr/B553766/congestion';
const REQUEST_TIMEOUT_MS = 10_000;
const MIN_FETCH_INTERVAL_MS = 30_000;
const MAX_CARS = 10;
/** Realtime congestion older than this is not served (occrDt age, fallback age). */
export const REALTIME_CONGESTION_MAX_AGE_MS = 5 * 60_000;

/** data.go.kr returnReasonCode → fixed category (logged instead of the server errMsg). */
const REASON_CATEGORIES: Readonly<Record<string, string>> = {
  '1': 'APPLICATION_ERROR',
  '10': 'INVALID_REQUEST_PARAMETER_ERROR',
  '12': 'NO_OPENAPI_SERVICE_ERROR',
  '20': 'SERVICE_ACCESS_DENIED_ERROR',
  '22': 'LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR',
  '30': 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR',
  '31': 'DEADLINE_HAS_EXPIRED_ERROR',
  '32': 'UNREGISTERED_IP_ERROR',
  '99': 'UNKNOWN_ERROR',
};

const CONGESTION_API_LINES = ['2', '4', '5', '7'] as const;
export type CongestionApiLine = (typeof CONGESTION_API_LINES)[number];

export const isCongestionApiLine = (value: string): value is CongestionApiLine =>
  (CONGESTION_API_LINES as readonly string[]).includes(value);

/**
 * 혼잡률(%) → 4단계. 서울교통공사 칸별 혼잡도 기준: 여유 ≤80 / 보통 80~130 / 주의 130~150 / 혼잡 ≥150.
 * 출처: https://news.seoul.go.kr/traffic/archives/508221 (서울시 교통 누리집).
 * congGradScar 코드는 실측상 국토부 기준(≤150/170/190)이라 사용자 대면 분류에 쓰지 않는다.
 */
export function levelFromRate(rate: number): CongestionLevel {
  if (rate <= 80) return CongestionLevel.LOW;
  if (rate <= 130) return CongestionLevel.MODERATE;
  if (rate < 150) return CongestionLevel.HIGH;
  return CongestionLevel.CROWDED;
}

/** Digit part of a train number without leading zeros ("S7392" → "7392"). */
export function normalizeTrainNo(raw: string): string {
  return raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
}

/**
 * Train-number key shared by the congestion trainNo and the arrival btrainNo.
 * Line 2: last 3 digits — congestion numbers always start with 2 while
 * arrival/position numbers start with 2·3·8 (main) or 1·5 (branches) for the
 * same train. Line 4: a leading 6 maps to 4 (congestion 6xxx = arrival 4xxx).
 * Lines 5·7: digit part. Evidence: dev/active/congestion-trainno-prefix/REPORT.md.
 */
export function congestionMatchKey(line: string, trainNo: string): string {
  const digits = normalizeTrainNo(trainNo);
  if (line === '2') return digits.slice(-3);
  if (line === '4' && /^6\d{3}$/.test(digits)) return `4${digits.slice(1)}`;
  return digits;
}

type JsonRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const asString = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

const asRate = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

/**
 * Direction. Verified against fixture station-number deltas (REPORT.md):
 * line 2 inOutSe "0" = 내선(up, numbers ascending), "1" = 외선(down);
 * other lines upbdnbCd "0" = 상행(up), "1" = 하행(down).
 */
function mapDirection(line: CongestionApiLine, item: JsonRecord): 'up' | 'down' | null {
  const code = asString(line === '2' ? item.inOutSe : item.upbdnbCd);
  if (code === '0') return 'up';
  if (code === '1') return 'down';
  return null;
}

/** "YYYY-MM-DD HH:mm:ss" (KST) → Date, null when malformed. */
function parseKstDateTime(value: unknown): Date | null {
  const text = asString(value);
  const match = text?.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/);
  if (!match) return null;
  const date = new Date(`${match[1]}T${match[2]}+09:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseCars(item: JsonRecord): RealtimeCarCongestion[] {
  const cars = Array.from({ length: MAX_CARS }, (_, index): RealtimeCarCongestion => {
    const rate = asRate(item[`congRateScar${index + 1}`]);
    return {
      carNumber: index + 1,
      rate,
      level: rate !== null ? levelFromRate(rate) : null,
      rawGrade: asString(item[`congGradScar${index + 1}`]),
    };
  });
  let length = cars.length;
  while (length > 0 && cars[length - 1]?.rate === null && cars[length - 1]?.level === null) {
    length -= 1;
  }
  return cars.slice(0, length);
}

function parseItem(line: CongestionApiLine, item: JsonRecord): RealtimeTrainCongestion | null {
  const rawTrainNo = asString(item.trainNo);
  const observedAt = parseKstDateTime(item.occrDt);
  if (!rawTrainNo || !observedAt) return null;
  const trainNo = normalizeTrainNo(rawTrainNo);
  const cars = parseCars(item);
  if (!trainNo || cars.length === 0) return null;
  return {
    lineId: line,
    trainNo,
    rawTrainNo,
    direction: mapDirection(line, item),
    nowStationName: asString(item.nowStnNm) ?? '',
    nowStationCode: asString(item.nowStnCd) ?? '',
    nextStationName: asString(item.nextStnNm),
    cars,
    observedAt,
  };
}

/**
 * Parse a getLine{n} JSON payload. Returns null for error envelopes
 * (non-"00" resultCode, OpenAPI_ServiceResponse) and [] for empty items.
 * `items.item` may be an array or a single object.
 */
export function parseCongestionResponse(
  payload: unknown,
  line: CongestionApiLine
): RealtimeTrainCongestion[] | null {
  if (!isRecord(payload) || !isRecord(payload.response)) return null;
  const { header, body } = payload.response;
  if (!isRecord(header) || asString(header.resultCode) !== '00') return null;
  if (!isRecord(body) || !isRecord(body.items)) return [];
  const rawItems = body.items.item;
  const items = Array.isArray(rawItems) ? rawItems : rawItems === undefined ? [] : [rawItems];
  return items.flatMap((item) => {
    const parsed = isRecord(item) ? parseItem(line, item) : null;
    return parsed ? [parsed] : [];
  });
}

/** Server codes are logged only when they are short digit strings (no echoed input). */
const asCode = (value: unknown): string => {
  const code = asString(value);
  return code !== null && /^\d{1,3}$/.test(code) ? code : '?';
};

const describeReason = (value: unknown): string => {
  const code = asCode(value);
  return `reason=${code} ${REASON_CATEGORIES[code] ?? 'UNCLASSIFIED'}`;
};

/**
 * Error code + fixed category for logging. The server errMsg is never logged:
 * it is free text that could echo request input such as the service key.
 */
function describeErrorBody(text: string): string {
  try {
    const json: unknown = JSON.parse(text);
    if (isRecord(json) && isRecord(json.OpenAPI_ServiceResponse)) {
      const header = json.OpenAPI_ServiceResponse.cmmMsgHeader;
      if (isRecord(header)) return describeReason(header.returnReasonCode);
    }
    if (isRecord(json) && isRecord(json.response) && isRecord(json.response.header)) {
      return `resultCode=${asCode(json.response.header.resultCode)}`;
    }
  } catch {
    const reason = text.match(/<returnReasonCode>([^<]*)<\/returnReasonCode>/);
    if (reason) return describeReason(reason[1]);
  }
  return 'unparseable body';
}

/** live = this poll's own data; fallback = last success served after a failed/skipped poll. */
export type LineCongestionSource = 'live' | 'fallback';

export interface LineCongestionResult {
  readonly trains: RealtimeTrainCongestion[];
  readonly source: LineCongestionSource;
}

interface LineCacheEntry {
  readonly data: RealtimeTrainCongestion[] | null;
  /** Request start time — the 30s interval is measured from here, not from the response. */
  readonly attemptedAt: number;
}

interface SuccessEntry {
  readonly data: RealtimeTrainCongestion[];
  readonly receivedAt: number;
}

const lineCache = new Map<CongestionApiLine, LineCacheEntry>();
const lastSuccess = new Map<CongestionApiLine, SuccessEntry>();

/** Last successful snapshot as a fallback result, or null once it is older than the max age. */
function freshLastSuccess(line: CongestionApiLine): LineCongestionResult | null {
  const entry = lastSuccess.get(line);
  if (!entry || Date.now() - entry.receivedAt > REALTIME_CONGESTION_MAX_AGE_MS) return null;
  return { trains: entry.data, source: 'fallback' };
}
const inFlight = new Map<CongestionApiLine, Promise<LineCongestionResult | null>>();
let missingKeyWarned = false;

// data.go.kr Encoding/Decoding 키 모두 허용: Decoding 형태로 정규화 후 URL 조립 시 1회만 인코딩.
export function normalizeServiceKey(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function readServiceKey(): string | null {
  // Literal access so Expo inlines EXPO_PUBLIC_* at bundle time.
  const key = process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;
  return typeof key === 'string' && key.trim() !== '' ? normalizeServiceKey(key.trim()) : null;
}

async function requestLine(
  line: CongestionApiLine,
  serviceKey: string
): Promise<RealtimeTrainCongestion[] | null> {
  const query = [
    `serviceKey=${encodeURIComponent(serviceKey)}`,
    'pageNo=1',
    'numOfRows=1000',
    'dataType=JSON',
  ].join('&');
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  dailyCallCounter.record(`getLine${line}`);
  try {
    const response = await fetch(`${BASE_URL}/getLine${line}?${query}`, {
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) {
      console.warn(`[congestionApi] line ${line} HTTP ${response.status} (${describeErrorBody(text)})`);
      return null;
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      console.warn(`[congestionApi] line ${line} non-JSON response (${describeErrorBody(text)})`);
      return null;
    }
    const parsed = parseCongestionResponse(json, line);
    if (parsed === null) {
      console.warn(`[congestionApi] line ${line} error response (${describeErrorBody(text)})`);
    }
    return parsed;
  } catch (error) {
    // Only an allow-listed error name: fetch errors can embed the request URL (with key).
    const name = error instanceof Error && SAFE_ERROR_NAMES.includes(error.name) ? error.name : 'UnknownError';
    console.warn(`[congestionApi] line ${line} request failed (${name})`);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Realtime congestion snapshot of every train on a line, or null when it is
 * unavailable (no key, error with no previous success). A snapshot served
 * after a failed poll is marked source 'fallback': trains missing from it are
 * unknown, not unmeasured. Never throws.
 */
export async function fetchLineCongestion(
  line: CongestionApiLine
): Promise<LineCongestionResult | null> {
  const serviceKey = readServiceKey();
  if (!serviceKey) {
    if (!missingKeyWarned) {
      missingKeyWarned = true;
      console.warn('[congestionApi] EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY is not set; realtime congestion disabled');
    }
    return null;
  }

  const cached = lineCache.get(line);
  if (cached && Date.now() - cached.attemptedAt < MIN_FETCH_INTERVAL_MS) {
    return cached.data ? { trains: cached.data, source: 'live' as const } : freshLastSuccess(line);
  }

  const pending = inFlight.get(line);
  if (pending) return pending;

  const attemptedAt = Date.now();
  const request = requestLine(line, serviceKey)
    .then((data) => {
      lineCache.set(line, { data, attemptedAt });
      if (data) lastSuccess.set(line, { data, receivedAt: Date.now() });
      return data ? { trains: data, source: 'live' as const } : freshLastSuccess(line);
    })
    .finally(() => {
      inFlight.delete(line);
    });
  inFlight.set(line, request);
  return request;
}

/** Test-only: clear caches, in-flight requests and the missing-key latch. */
export function __resetCongestionApiStateForTests(): void {
  lineCache.clear();
  lastSuccess.clear();
  inFlight.clear();
  missingKeyWarned = false;
}
