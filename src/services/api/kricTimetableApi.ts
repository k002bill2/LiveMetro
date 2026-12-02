/**
 * kricTimetableApi — 레일포털(KRIC) 역사별 운행시각표(stationTimetable) provider.
 *
 * 서울교통공사 시간표 API가 커버하지 않는 광역·경전철 노선(수인분당선 + 1단계 12노선,
 * 목록은 timetableCoverage)의 역 시간표를 조회한다. 키(`EXPO_PUBLIC_KRIC_API_KEY`)가 없으면 호출하지 않는다.
 *
 * 응답 형식은 실키로 검증되지 않았다(2026-12-01). 그래서 파싱은 방어적이다:
 * 배열 위치(body / response.body.items.item / items / 최상위)가 달라도 견디고,
 * 시각은 HHMMSS·HH:MM:SS·HH:MM을 모두 HH:MM:SS로 정규화한다.
 *
 * 에러 계약(.claude/rules/error-handling.md): throw 하지 않고 빈 배열을 반환한다.
 */
import seoulStationsData from '@/data/seoulStations.json';
import kricStationCodesData from '@/data/kricStationCodes.json';
import type { KricTimetableLine } from '@/utils/timetableCoverage';

const KRIC_STATION_TIMETABLE_URL =
  'https://openapi.kric.go.kr/openapi/convenientInfo/stationTimetable';

/** seoul-api-limits: fetch 타임아웃 10초 */
const KRIC_TIMEOUT_MS = 10_000;

/** KRIC dayCd: 8=평일, 7=토요일, 9=휴일 */
export type KricDayCd = '7' | '8' | '9';

/**
 * 앱 direction: '1' = 상행, '2' = 하행.
 * 기본은 "종착역 seq < 조회역 seq → 상행"(1~9호선 fr_code 관례·수인분당선 청량리 방면).
 * 서울 실시간 updnLine 실측(2026-12-02)이 반대인 공항철도·우이신설경전철과,
 * 한국 관례(서울 도심 방향=상행)를 따른 김포도시철도(추정)는 seq 증가=상행으로 반전한다.
 * 근거: dev/active/feat-kric-more-lines/REPORT.md ## FIX1.
 */
export type KricDirection = '1' | '2';

/** seq 증가 방향이 상행인 노선(canonicalLineId). 목록에 없으면 seq 감소=상행 */
const UP_TOWARD_HIGHER_SEQ: ReadonlySet<string> = new Set([
  '공항철도',
  '우이신설경전철',
  '김포도시철도',
]);

/**
 * 지선이 있는 노선의 방향 그래프: 각 경로는 상행 끝 → 하행 끝 순서의 stinCd 목록이다.
 * 조회역과 종착역을 함께 담은 경로에서 종착역이 뒤에 있으면 하행, 앞에 있으면 상행.
 * 같은 경로에 둘이 없으면(예: 홍대입구 → 서울역) 판정 불가로 제외한다.
 * 코드 숫자·코드표 행 순서가 아니라 실제 노선 구조를 명시한다.
 * 방향 정의(서울 실시간 updnLine 실측, 2026-12-02 — dev/active/feat-kric-branch-lines/BRIEF.md):
 * - 경의중앙: 상행 = 문산 방면, 하행 = 용문·덕소 방면, 서울역 지선행 = 하행
 * - 경춘: 상행 = 서울(상봉·청량리·광운대) 방면, 하행 = 춘천 방면
 */
const GYEONGUI_WEST: readonly string[] = [
  'K338', 'K337', 'K336', 'K335', 'K334', 'K333', 'K331', 'K330', 'K329', 'K328',
  'K327', 'K326', 'K325', 'K324', 'K323', 'K322', 'K321', 'K320', 'K319', 'K318',
  'K317', 'K316', 'K315', // 도라산 … 문산 … 대곡 … 디지털미디어시티 – 가좌(지선 접속)
];
const GYEONGUI_CENTRAL_EAST: readonly string[] = [
  'K314', 'K313', 'K312', 'K311', // 홍대입구 – 서강대 – 공덕 – 효창공원앞
  'K110', 'K111', 'K112', 'K113', 'K114', 'K115', // 용산 – 이촌 … 응봉
  'K210', 'K209', 'K118', // 왕십리 – 청량리 – 회기
  'K119', 'K120', 'K121', 'K122', 'K123', 'K124', 'K125', 'K126', 'K127', 'K128',
  'K129', 'K130', 'K131', 'K132', 'K133', 'K134', 'K135', 'K136', 'K137', 'K138', // 중랑 … 덕소 … 용문 – 지평
];
const GYEONGUI_SEOUL_BRANCH: readonly string[] = ['P314', 'P313']; // 가좌 – 신촌 – 서울역
const GYEONGCHUN_TRUNK: readonly string[] = [
  'K120', 'K121', 'P122', 'P123', 'P124', 'P125', 'P126', 'P127', 'P128', 'P129',
  'P130', 'P131', 'P132', 'P133', 'P134', 'P135', 'P136', 'P137', 'P138', 'P139', 'P140', // 상봉 – 망우 … 마석 … 춘천
];

/** canonicalLineId → 상행 끝→하행 끝 경로 목록 (지선 노선만) */
export const KRIC_BRANCH_PATHS: Readonly<Record<string, readonly (readonly string[])[]>> = {
  '경의선': [
    [...GYEONGUI_WEST, ...GYEONGUI_CENTRAL_EAST],
    [...GYEONGUI_WEST, ...GYEONGUI_SEOUL_BRANCH],
  ],
  '경춘선': [
    ['K117', 'K118', 'K119', ...GYEONGCHUN_TRUNK], // 청량리 – 회기 – 중랑 – 상봉 …
    ['119', ...GYEONGCHUN_TRUNK], // 광운대 – 상봉 …
  ],
};

/** 지선 그래프 방향: '1' 상행 / '2' 하행 / 'self' 조회역 종착 / null 판정 불가 */
const branchDirectionOf = (
  paths: readonly (readonly string[])[],
  stinCd: string,
  terminalCode: string
): KricDirection | 'self' | null => {
  if (terminalCode === stinCd) return 'self';
  const verdicts = new Set<KricDirection>();
  for (const path of paths) {
    const from = path.indexOf(stinCd);
    const to = path.indexOf(terminalCode);
    if (from < 0 || to < 0) continue;
    verdicts.add(to > from ? '2' : '1');
  }
  if (verdicts.size !== 1) return null;
  return [...verdicts][0] ?? null;
};

/** 정규화된 KRIC 시간표 행 (훅이 TrainScheduleItem으로 변환) */
export interface KricTimetableRow {
  readonly trainNo: string;
  readonly arrivalTime: string;
  readonly departureTime: string;
  readonly originStationName: string;
  readonly destinationName: string;
  readonly direction: KricDirection;
}

interface StationJsonRow {
  readonly line_num: string;
  readonly station_cd: string;
  readonly station_nm: string;
  readonly fr_code?: string;
}

const STATION_ROWS: readonly StationJsonRow[] =
  (seoulStationsData as { DATA: readonly StationJsonRow[] }).DATA;

/** 앱 station_cd → KRIC 역 코드 (scripts/build-kric-station-codes.mjs 생성) */
interface KricStationCode {
  readonly railOprIsttCd: string;
  readonly lnCd: string;
  readonly stinCd: string;
  readonly seq: number;
}

interface IndexedKricStation extends KricStationCode {
  readonly stationName: string;
}

const KRIC_STATION_CODES: Readonly<Record<string, KricStationCode>> =
  (kricStationCodesData as { stations: Record<string, KricStationCode> }).stations;

/** "lnCd:stinCd" → 역 코드 + 앱 역명 */
const KRIC_STATION_INDEX: ReadonlyMap<string, IndexedKricStation> = new Map(
  STATION_ROWS.flatMap((row) => {
    const code = KRIC_STATION_CODES[row.station_cd];
    return code
      ? [[`${code.lnCd}:${code.stinCd}`, { ...code, stationName: row.station_nm }] as const]
      : [];
  })
);

const MAPPED_LN_CDS: ReadonlySet<string> = new Set(
  Object.values(KRIC_STATION_CODES).map((code) => code.lnCd)
);

/** 역 코드 매핑 번들을 쓰는 노선인지 (아니면 수인분당선처럼 fr_code 경로) */
const usesStationCodeBundle = (line: KricTimetableLine): boolean => MAPPED_LN_CDS.has(line.lnCd);

const lookupMapped = (line: KricTimetableLine, stinCd: string): IndexedKricStation | null =>
  KRIC_STATION_INDEX.get(`${line.lnCd}:${stinCd}`) ?? null;

const readApiKey = (): string => (process.env.EXPO_PUBLIC_KRIC_API_KEY ?? '').trim();

/** KRIC 키가 설정돼 있는지 (공백만 있으면 미설정) */
export const isKricApiKeyConfigured = (): boolean => readApiKey().length > 0;

/** 앱 weekTag('1' 평일 / '2' 토 / '3' 휴일) → KRIC dayCd */
export const toKricDayCd = (weekTag: '1' | '2' | '3'): KricDayCd => {
  if (weekTag === '2') return '7';
  if (weekTag === '3') return '9';
  return '8';
};

/**
 * 앱 weekTag → 조회할 dayCd 후보(앞에서부터, 0행이면 다음 후보).
 * 실키 검증(2026-12-02): KRIC는 8(평일)·9(휴일)만 제공하고 7(토)은 "03 데이터 없음".
 * 토요일은 7을 먼저 시도해 제공되는 날이 오면 자동으로 7을 쓰고, 없으면 9로 대체한다.
 */
export const toKricDayCdCandidates = (weekTag: '1' | '2' | '3'): readonly KricDayCd[] =>
  weekTag === '2' ? ['7', '9'] : [toKricDayCd(weekTag)];

/** 조회역의 KRIC 운영기관 코드 (역 단위 매핑 우선, 없으면 노선 기본값). 캐시 키에도 쓴다 */
export const getKricRailOprIsttCd = (line: KricTimetableLine, stinCd: string): string =>
  lookupMapped(line, stinCd)?.railOprIsttCd ?? line.railOprIsttCd;

export const buildKricTimetableUrl = (
  apiKey: string,
  line: KricTimetableLine,
  stinCd: string,
  dayCd: KricDayCd
): string => {
  const params = new URLSearchParams({
    serviceKey: apiKey,
    format: 'json',
    // 서해선(KR/SW)·GTX-A(GX/SR)는 역마다 운영기관 코드가 다르다
    railOprIsttCd: getKricRailOprIsttCd(line, stinCd),
    lnCd: line.lnCd,
    stinCd,
    dayCd,
  });
  return `${KRIC_STATION_TIMETABLE_URL}?${params.toString()}`;
};

const stationRowsOf = (line: KricTimetableLine): readonly StationJsonRow[] =>
  STATION_ROWS.filter((row) => row.line_num === line.canonicalLineId);

/** 역명 정규화: 괄호 부기·공백 제거, 끝 '역' 제거 ('서울역' ↔ '서울', '양원(서울시북부병원)' ↔ '양원') */
const normalizeStationName = (name: string): string => {
  const base = name.replace(/\(.*?\)/g, '').replace(/\s+/g, '');
  return base.length > 1 && base.endsWith('역') ? base.slice(0, -1) : base;
};

/**
 * 역명 → KRIC stinCd (번들 노선은 kricStationCodes, 수인분당선은 fr_code). 못 찾으면 null.
 * 정확 일치(입력 그대로 → 끝 '역' 제거)를 먼저 찾고, 없으면 정규화 일치가 그 노선 안에서
 * 유일할 때만 쓴다(서로 다른 역이 같은 정규화 이름이면 null).
 */
export const findKricStationCode = (
  stationName: string,
  line: KricTimetableLine
): string | null => {
  const trimmed = stationName.trim();
  const candidates = trimmed.endsWith('역') && trimmed.length > 1
    ? [trimmed, trimmed.slice(0, -1)]
    : [trimmed];
  const bundle = usesStationCodeBundle(line);
  const codeOf = (row: StationJsonRow): string | null =>
    bundle ? KRIC_STATION_CODES[row.station_cd]?.stinCd ?? null : row.fr_code ?? null;
  const rows = stationRowsOf(line).filter((row) => codeOf(row) !== null);
  for (const name of candidates) {
    const hit = rows.find((row) => row.station_nm === name);
    if (hit) return codeOf(hit);
  }
  const normalized = normalizeStationName(trimmed);
  const codes = new Set(
    rows.filter((row) => normalizeStationName(row.station_nm) === normalized).map(codeOf)
  );
  return codes.size === 1 ? [...codes][0] ?? null : null;
};

/** fr_code → 역명. 못 찾으면 빈 문자열(코드를 그대로 노출하지 않는다) */
const stationNameByCode = (code: string, line: KricTimetableLine): string =>
  usesStationCodeBundle(line)
    ? lookupMapped(line, code)?.stationName ?? ''
    : stationRowsOf(line).find((row) => row.fr_code === code)?.station_nm ?? '';

const pad2 = (n: number): string => String(n).padStart(2, '0');

/**
 * KRIC 시각 → "HH:MM:SS". HHMMSS / HHMM / HH:MM:SS / HH:MM 지원.
 * 24~27시 표기(24:30, 250500)는 0~3시로 접는다 — 훅의 자정 롤오버 로직
 * (00~03시는 같은 운행일의 막차)과 같은 표기 규칙이다. 형식 이상은 null.
 */
export const normalizeKricTime = (raw: unknown): string | null => {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const trimmed = String(raw).trim();
  // 숫자형(53000)이나 앞자리 0이 빠진 문자열('930')도 HHMMSS/HHMM로 복원
  const text = /^\d{3}$|^\d{5}$/.test(trimmed) ? `0${trimmed}` : trimmed;
  const match =
    text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/) ?? text.match(/^(\d{2})(\d{2})(\d{2})?$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3] ?? 0);
  // 24~27시만 0~3시로 접는다 — 28시 이상을 접으면 04시대가 되어 첫차로 오인된다
  if (h >= 28 || m >= 60 || s >= 60) return null;
  return `${pad2(h % 24)}:${pad2(m)}:${pad2(s)}`;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const CONTAINER_KEYS = ['response', 'body', 'items', 'item', 'data'] as const;

/** 응답에서 시간표 행 배열을 찾는다 (위치 미검증 → 알려진 컨테이너 키를 따라 탐색) */
const extractItems = (json: unknown): unknown[] => {
  if (Array.isArray(json)) return json;
  if (!isRecord(json)) return [];
  if ('trnNo' in json) return [json];
  for (const key of CONTAINER_KEYS) {
    if (key in json) {
      const found = extractItems(json[key]);
      if (found.length > 0) return found;
    }
  }
  return [];
};

const parseStationNumber = (code: unknown): number | null => {
  if (typeof code !== 'string') return null;
  const match = code.trim().match(/^K(\d+)$/i);
  return match ? Number(match[1]) : null;
};

/**
 * 노선 안 역 순서. 번들 노선은 코드표 행 순서(seq), 수인분당선은 K번호.
 * 둘 다 "값이 작은 쪽 = 상행 방면"이다. 비교 불가면 null.
 */
const stationSeqOf = (code: string, line: KricTimetableLine): number | null =>
  usesStationCodeBundle(line) ? lookupMapped(line, code)?.seq ?? null : parseStationNumber(code);

/** 단일 노선(지선 없음) 방향: seq 비교 + 노선별 반전. 비교 불가 null, 같은 역 'self' */
const linearDirectionOf = (
  stationNo: number | null,
  terminalNo: number | null,
  line: KricTimetableLine
): KricDirection | 'self' | null => {
  if (stationNo === null || terminalNo === null) return null;
  if (terminalNo === stationNo) return 'self';
  const towardLower = terminalNo < stationNo;
  return towardLower !== UP_TOWARD_HIGHER_SEQ.has(line.canonicalLineId) ? '1' : '2';
};

const asText = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';

/** 원시 응답 → 정규화된 행 (요청 방향만). 비교 불가 코드 수는 warn 1회 */
export const parseKricTimetable = (
  json: unknown,
  stinCd: string,
  line: KricTimetableLine,
  direction: KricDirection
): KricTimetableRow[] => {
  const stationNo = stationSeqOf(stinCd, line);
  const branchPaths = KRIC_BRANCH_PATHS[line.canonicalLineId];
  const rows: KricTimetableRow[] = [];
  const seenTrains = new Set<string>();
  let uncomparable = 0;

  for (const item of extractItems(json)) {
    if (!isRecord(item)) continue;
    const departureTime = normalizeKricTime(item.dptTm);
    const arrivalTime = normalizeKricTime(item.arvTm) ?? departureTime;
    if (!arrivalTime) continue;

    // KRIC 가 같은 열차를 필드까지 동일한 행으로 중복 응답하는 경우(경춘 평일 K8301·K8303) — 첫 행만 유지
    const trainKey = [asText(item.trnNo), arrivalTime, departureTime ?? ''].join('|');
    if (seenTrains.has(trainKey)) continue;
    seenTrains.add(trainKey);

    const terminalCode = asText(item.tmnStinCd);
    const rowDirection = branchPaths
      ? branchDirectionOf(branchPaths, stinCd, terminalCode)
      : linearDirectionOf(stationNo, stationSeqOf(terminalCode, line), line);
    if (rowDirection === null) {
      uncomparable += 1;
      continue;
    }
    if (rowDirection === 'self') continue; // 이 역 종착 — 탑승 불가
    if (rowDirection !== direction) continue;

    rows.push({
      trainNo: asText(item.trnNo),
      arrivalTime,
      departureTime: departureTime ?? arrivalTime,
      originStationName: stationNameByCode(asText(item.orgStinCd), line),
      destinationName: stationNameByCode(terminalCode, line),
      direction: rowDirection,
    });
  }

  if (uncomparable > 0) {
    console.warn(`[kricTimetable] 방향 비교 불가 행 제외: ${uncomparable}건 (stinCd=${stinCd})`);
  }
  return rows;
};

/** 조회 결과 상태 — 오류(재시도 대상)와 데이터 없음(운행 종료·해당 요일 없음)을 구분 */
export type KricFetchStatus = 'ok' | 'no-data' | 'error';

export interface KricFetchResult {
  readonly status: KricFetchStatus;
  readonly rows: KricTimetableRow[];
}

const KRIC_RESULT_OK = '00';
const KRIC_RESULT_NO_DATA = '03';

/**
 * resultCode 위치: header.resultCode 우선, 최상위 resultCode 허용. 없으면 null.
 * 숫자형(3)·한 자리 문자열('3')도 2자리('03')로 정규화한다.
 */
const readResultCode = (json: unknown): string | null => {
  if (!isRecord(json)) return null;
  const header = isRecord(json.header) ? json.header : null;
  const code = header?.resultCode ?? json.resultCode;
  if (typeof code !== 'string' && typeof code !== 'number') return null;
  const text = String(code).trim();
  return /^\d$/.test(text) ? text.padStart(2, '0') : text;
};

/**
 * KRIC 역 시간표 조회 (상태 포함). throw 하지 않는다.
 * - ok: 00 + 방향 행 ≥1 / no-data: 03, 또는 00(또는 코드 없이 행만 있음) 인데 방향 행 0
 * - error: HTTP≠2xx · 타임아웃/네트워크 throw · JSON 파싱 실패 · 그 밖의 resultCode · 코드·행 모두 없음
 * 키가 없으면 호출하지 않고 { status: 'no-data', rows: [] } (호출부는 키 게이트를 먼저 확인).
 */
export const fetchKricStationTimetable = async (
  stinCd: string,
  line: KricTimetableLine,
  dayCd: KricDayCd,
  direction: KricDirection
): Promise<KricFetchResult> => {
  const apiKey = readApiKey();
  if (!apiKey) return { status: 'no-data', rows: [] };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), KRIC_TIMEOUT_MS);
  try {
    const response = await fetch(buildKricTimetableUrl(apiKey, line, stinCd, dayCd), {
      signal: controller.signal,
    });
    if (!response.ok) {
      console.warn(`[kricTimetable] HTTP ${response.status} (stinCd=${stinCd})`);
      return { status: 'error', rows: [] };
    }
    const json: unknown = await response.json();
    const code = readResultCode(json);
    if (code === KRIC_RESULT_NO_DATA) return { status: 'no-data', rows: [] };
    if (code !== null && code !== KRIC_RESULT_OK) {
      console.warn(`[kricTimetable] resultCode ${code} (stinCd=${stinCd})`);
      return { status: 'error', rows: [] };
    }
    // resultCode 도 행도 없는 200 응답(스키마 변경·게이트웨이 오류 래퍼 등)은
    // '데이터 없음'으로 숨기지 않고 오류로 본다.
    if (code === null && extractItems(json).length === 0) {
      console.warn(`[kricTimetable] 비표준 응답(resultCode·행 없음) (stinCd=${stinCd})`);
      return { status: 'error', rows: [] };
    }
    const rows = parseKricTimetable(json, stinCd, line, direction);
    return { status: rows.length > 0 ? 'ok' : 'no-data', rows };
  } catch (err) {
    console.warn('[kricTimetable] 조회 실패:', err instanceof Error ? err.message : 'unknown');
    return { status: 'error', rows: [] };
  } finally {
    clearTimeout(timeoutId);
  }
};

/**
 * KRIC 역 시간표 조회 (호환 래퍼). 키 없음·HTTP 오류·타임아웃·파싱 실패는 모두 [].
 */
export const getKricStationTimetable = async (
  stinCd: string,
  line: KricTimetableLine,
  dayCd: KricDayCd,
  direction: KricDirection
): Promise<KricTimetableRow[]> => (await fetchKricStationTimetable(stinCd, line, dayCd, direction)).rows;
