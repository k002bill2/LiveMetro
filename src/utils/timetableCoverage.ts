/**
 * timetableCoverage
 *
 * Issue #173: 서울열린데이터광장 SearchSTNTimeTableByIDService API(서울교통공사
 * 시간표 데이터셋)는 숫자 1~9호선만 보유한다. Korail/사철이 운영하는 광역·경전철
 * 노선(경의중앙선·수인분당선·공항철도·신분당선·경춘선·GTX·인천1·2호선·신림선·
 * 우이신설·용인·의정부경전철 등)은 역코드를 어떻게 넣어도 INFO-200("해당하는
 * 데이터가 없습니다")을 반환한다.
 *
 * → 라이브 API probe(2026-06-04, 노선별 대표역 1개씩 조회)로 직접 검증한 결과,
 *   커버리지 경계가 운영사가 아니라 "노선 번호 브랜딩"과 정확히 일치했다.
 *   (예: 1호선 평택지제는 Korail 운영 외곽 구간이지만 `01호선`으로 브랜딩되어
 *    87건의 시간표를 반환한다.)
 *
 * 따라서 이 predicate는 **whitelist(숫자 1~9만 true)**로 구현한다. 알 수 없는
 * 표기/신설 광역 노선은 자동으로 false가 되어 정직한 "미제공" 안내를 받는다 —
 * blacklist보다 안전하다(미래에 새 광역 노선이 추가돼도 버그 오인 없음).
 */

import { normalizeSeoulLineId } from '@/utils/formatUtils';

/**
 * 허용 표기: "1".."9", "1호선".."9호선", "01호선".."09호선".
 * - 선두 0 1개 optional (zero-padded seoulStations.json line_num 대응)
 * - "호선" suffix optional (lineId가 "2"로 들어오는 StationDetailScreen 대응)
 * - "10"+, "0", 역코드("1251"), 광역 노선명("경의선")은 모두 불일치 → false
 */
const SEOUL_METRO_TIMETABLE_LINE = /^0?[1-9](호선)?$/;

/**
 * 주어진 노선 식별자가 서울교통공사 시간표 API가 커버하는 숫자 1~9호선인지 여부.
 *
 * @param line StationDetailScreen의 lineId / useTrainSchedule의 lineNumber
 *             (예: "2", "2호선", "경의선"). 앞뒤 공백은 무시한다.
 * @returns 시간표 API 호출이 의미 있는 노선이면 true, 그 외(광역·경전철·미상)는 false.
 */
export function isSeoulMetroTimetableLine(line: string): boolean {
  return SEOUL_METRO_TIMETABLE_LINE.test(line.trim());
}

/**
 * KRIC(레일포털) 역사별 운행시각표(stationTimetable) 호출에 필요한 노선 식별자.
 * - railOprIsttCd: 철도운영기관 코드 (KR = 한국철도공사)
 * - lnCd: KRIC 노선 코드 (K1 = 수인분당선)
 * - canonicalLineId: 앱 canonical 노선 id = seoulStations.json `line_num`
 */
export interface KricTimetableLine {
  readonly canonicalLineId: string;
  readonly railOprIsttCd: string;
  readonly lnCd: string;
}

const kricLine = (
  canonicalLineId: string,
  railOprIsttCd: string,
  lnCd: string
): KricTimetableLine => Object.freeze({ canonicalLineId, railOprIsttCd, lnCd });

/**
 * normalizeSeoulLineId 결과 → KRIC 노선 식별자.
 * - 수인분당선: seoulStations.json fr_code(K번호)를 stinCd로 쓰는 기존 경로.
 * - 그 외 12노선(2026-12-02 실키 검증, resultCode 00): 역 코드는 src/data/kricStationCodes.json
 *   (역 단위 railOprIsttCd — 서해선 KR/SW, GTX-A GX/SR). 여기 railOprIsttCd는 매핑에 없을 때의 기본값.
 * - 경의선(경의중앙)·경춘선: 지선(서울역·광운대)은 kricTimetableApi의 지선 그래프로 방향 판정
 *   (2026-12-02 서울 실시간 updnLine 실측 기준).
 * - canonicalLineId는 seoulStations.json line_num ('인천2' → '인천2호선').
 */
const KRIC_TIMETABLE_LINES: Readonly<Record<string, KricTimetableLine>> = Object.freeze({
  '수인분당선': kricLine('수인분당선', 'KR', 'K1'),
  'GTX-A': kricLine('GTX-A', 'GX', 'A'),
  '경강선': kricLine('경강선', 'KR', 'K5'),
  '공항철도': kricLine('공항철도', 'AR', 'A1'),
  '김포도시철도': kricLine('김포도시철도', 'GM', 'G1'),
  '서해선': kricLine('서해선', 'KR', 'WS'),
  '신림선': kricLine('신림선', 'SL', 'L1'),
  '신분당선': kricLine('신분당선', 'DX', 'D1'),
  '용인경전철': kricLine('용인경전철', 'EV', 'E1'),
  '우이신설경전철': kricLine('우이신설경전철', 'UI', 'UI'),
  '의정부경전철': kricLine('의정부경전철', 'UL', 'U1'),
  '인천2': kricLine('인천2호선', 'IC', 'I2'),
  '인천선': kricLine('인천선', 'IC', 'I1'),
  '경의선': kricLine('경의선', 'KR', 'K4'),
  '경춘선': kricLine('경춘선', 'KR', 'K2'),
});

/**
 * 노선 식별자('수인분당선'·'분당선'·'bundang'·subwayId '1075' 등)를 정규화해
 * KRIC 시간표 대상 노선이면 식별자를, 아니면 null을 반환한다.
 */
export function getKricTimetableLine(line: string): KricTimetableLine | null {
  if (!line.trim()) return null;
  const canonical = normalizeSeoulLineId(line);
  return Object.prototype.hasOwnProperty.call(KRIC_TIMETABLE_LINES, canonical)
    ? KRIC_TIMETABLE_LINES[canonical] ?? null
    : null;
}

export type TimetableProvider = 'seoul-metro' | 'kric' | 'none';

/**
 * 노선별 시간표 provider 판정 (키 유무와 무관한 순수 노선 판정).
 * 1~9호선은 기존 서울교통공사 경로가 항상 우선한다.
 */
export function getTimetableProvider(line: string): TimetableProvider {
  if (isSeoulMetroTimetableLine(line)) return 'seoul-metro';
  if (getKricTimetableLine(line)) return 'kric';
  return 'none';
}
