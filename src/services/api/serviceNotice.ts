/**
 * serviceNotice — 서울교통공사 공지(ntce)의 판정 규칙은 모두 이 파일에 둔다.
 *
 * 공지 문구 → 운행 중단·지연·종료 판정, 노선별 최신 상태 선택, 만료까지 맡는다.
 * noftSeCd·nonstopYn 은 중단 여부와 맞지 않아 쓰지 않는다(중단 공지의 절반이 '기타').
 * 지연 시간(분)은 문구에서 뽑지 않는다.
 */
import type { AlertRawData, SubwayAlert } from '@/models/publicData';

export type NoticeStatus = 'suspended' | 'delayed' | 'ended' | 'none';

const HOUR_MS = 60 * 60 * 1000;
/** 종료 공지가 없는 지연을 현재 상태로 보는 시간. */
export const DELAY_TTL_MS = 2 * HOUR_MS;
/** 종료 공지가 없는 운행 중단을 현재 상태로 보는 시간. */
export const SUSPENSION_TTL_MS = 12 * HOUR_MS;

// ---------------------------------------------------------------------------
// 문구 판정
// ---------------------------------------------------------------------------

/** 실제 중단·지연 공지에도 붙는 인사말. 미래 표현으로 오인하지 않게 먼저 지운다. */
const CLOSING_REMARK = /(신속히\s*)?정상(화|\s*운행)\s*될 수 있(도록|게)[^.]*\.?/g;
/** 승강기·버스의 중단은 열차 운행 중단이 아니다. */
const NON_TRAIN_STOP = /(에스컬레이터|엘리베이터|승강기|무빙워크|버스|앱)[^.]{0,20}?(중단|중지)/g;

const NOT_LIVE = /훈련|테스트|파업|사전\s*안내|사과의 말씀|사과문|예고/;
const HEDGED = /수\s*(도\s*)?있|예정|예상|오늘\s*밤|내일|명일(?!역)|익일/;

const STOP =
  /(운행|열차|양방향|상행|하행|상선|하선)\s*(을|이|은|가)?\s*(일시\s*)?(운행\s*)?(중단|중지)|운행\s*불가\s*(안내|상태)|운행\s*취소/;
/** "중단 중", "중지되고 있" — 재개 예정이나 일부 재개와 함께 적혀도 지금 멈춘 상태다. */
const STOP_ONGOING =
  /(운행|열차|양방향|상행|하행|상선|하선)\s*(을|이|은|가)?\s*(일시\s*)?(운행\s*)?(중단|중지)\s*(중(?!\s*이(었|던))|되고\s*있)|운행\s*불가\s*상태/;
const DELAY = /지연|순연/;
const ENDED_TITLE = /재개|정상|완료|종료|복구|해제/;
const RUNNING_NORMALLY = /정상\s*운행\s*(중|하고|합니다|되고)/;
const RESUMED = /운행\s*재개/;
/** 조치는 끝났지만 "여파로" 아직 늦는 경우. */
const LINGERING_DELAY = /(되었으나|여파|영향|이로 인(해|하여)).*(지연|순연)/;

const decodeEntities = (text: string): string =>
  text
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const normalizeText = (text: string): string => decodeEntities(text).replace(/\s+/g, ' ').trim();

const cleanText = (text: string): string =>
  normalizeText(text).replace(CLOSING_REMARK, ' ').replace(NON_TRAIN_STOP, ' ');

/** 공지 한 건을 판정한다. 애매하면 'none' 이며 운행 중단으로 올리지 않는다. */
export function classifyNotice(rawTitle: string, rawContent: string): NoticeStatus {
  const title = cleanText(rawTitle);
  const body = cleanText(rawContent);
  const text = `${title} ${body}`;

  if (NOT_LIVE.test(title) || (NOT_LIVE.test(body) && !ENDED_TITLE.test(title))) return 'none';
  if (STOP_ONGOING.test(body)) return 'suspended';

  if (ENDED_TITLE.test(title) && !HEDGED.test(title)) {
    if (LINGERING_DELAY.test(body) && !RUNNING_NORMALLY.test(body)) return 'delayed';
    return /무정차/.test(title) ? 'none' : 'ended';
  }
  if (HEDGED.test(text)) return 'none';
  if (STOP.test(text)) return 'suspended';
  if (DELAY.test(text)) return 'delayed';
  const running = RUNNING_NORMALLY.test(body) || RESUMED.test(body);
  return running && !/무정차/.test(text) ? 'ended' : 'none';
}

// ---------------------------------------------------------------------------
// 노선
// ---------------------------------------------------------------------------

/** 제목의 "2호선", "2,3호선", "1~8호선" 을 노선 이름 집합으로 편다. "26호선" 은 잡지 않는다. */
function numberedLinesIn(title: string): ReadonlySet<string> {
  const lines = new Set<string>();
  for (const match of title.matchAll(/(?:^|[^\d])((?:[1-9]\s*[~,·ㆍ]\s*)*[1-9])호선/g)) {
    const numbers = (match[1] ?? '').replace(/\s/g, '');
    for (const part of numbers.split(/[,·ㆍ]/)) {
      const ends = part.split('~').map(Number);
      const first = ends[0] ?? 0;
      const last = ends[ends.length - 1] ?? first;
      for (let n = first; n <= last; n += 1) lines.add(`${n}호선`);
    }
  }
  return lines;
}

/** 공지가 적용되는 노선. 제목에 적힌 노선이 목록보다 먼저다. */
function affectedLines(title: string, lineList: string): readonly string[] {
  const numbered = numberedLinesIn(title);
  const listed = lineList
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');
  if (listed.length === 0) return [...numbered];
  const named = listed.filter((name) =>
    /^\d+호선$/.test(name) ? numbered.has(name) : title.includes(name)
  );
  return named.length > 0 ? named : listed;
}

// ---------------------------------------------------------------------------
// 시각
// ---------------------------------------------------------------------------

/** noftOcrnDt 는 시간대 표기가 없는 한국 시각이다. */
function parseKstLocal(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}+09:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** xcseSitn*Dt 는 시간대가 붙은 UTC 다. */
function parseInstant(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// ---------------------------------------------------------------------------
// 노선별 현재 상태
// ---------------------------------------------------------------------------

interface StatusNotice {
  readonly status: Exclude<NoticeStatus, 'none'>;
  readonly title: string;
  readonly content: string;
  readonly lines: readonly string[];
  readonly occurredAt: Date;
  readonly endTime: Date | null;
}

function toStatusNotice(raw: AlertRawData, now: Date): StatusNotice | null {
  const title = normalizeText(raw.noftTtl ?? '');
  const content = normalizeText(raw.noftCn ?? '');
  if (!/[가-힣]/.test(content)) return null; // 외국어 번역 행
  const occurredAt = parseKstLocal(raw.noftOcrnDt);
  if (!occurredAt || occurredAt > now) return null;
  const beginsAt = parseInstant(raw.xcseSitnBgngDt);
  if (beginsAt && beginsAt > now) return null;
  const status = classifyNotice(title, content);
  if (status === 'none') return null;
  const end = parseInstant(raw.xcseSitnEndDt);
  return {
    status,
    title,
    content,
    lines: affectedLines(title, raw.lineNmLst ?? ''),
    occurredAt,
    // 공지보다 이른 종료 일시는 사고 시각을 잘못 적은 값이다(2019-03-14 7호선 탈선).
    endTime: end && end > occurredAt ? end : null,
  };
}

function toAlert(notice: StatusNotice, lineName: string, now: Date): SubwayAlert | null {
  if (notice.status === 'ended') return null;
  const ttl = notice.status === 'suspended' ? SUSPENSION_TTL_MS : DELAY_TTL_MS;
  const expiresAt = notice.endTime ?? new Date(notice.occurredAt.getTime() + ttl);
  if (expiresAt <= now) return null;
  return {
    alertId: `${notice.occurredAt.toISOString()}-${lineName}`,
    title: notice.title,
    content: notice.content,
    lineName,
    alertType: notice.status === 'suspended' ? 'accident' : 'delay',
    serviceStatus: notice.status,
    startTime: notice.occurredAt,
    endTime: notice.endTime,
    expiresAt,
    isActive: true,
    affectedStations: [],
  };
}

/**
 * 공지 목록 → 지금 지연·중단인 노선의 알림(노선당 최대 1건).
 * 노선마다 가장 최근의 상태 공지가 현재 상태이며, 그 공지가 종료이거나 만료됐으면 정상이다.
 */
export function resolveLineAlerts(rows: readonly AlertRawData[], now: Date): SubwayAlert[] {
  const latest = new Map<string, StatusNotice>();
  for (const row of rows) {
    const notice = toStatusNotice(row, now);
    if (!notice) continue;
    for (const line of notice.lines) {
      const seen = latest.get(line);
      // 같은 시각이면 응답에서 앞선(더 최신) 행을 남긴다.
      if (!seen || notice.occurredAt > seen.occurredAt) latest.set(line, notice);
    }
  }
  return [...latest].flatMap(([line, notice]) => toAlert(notice, line, now) ?? []);
}
