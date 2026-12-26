/**
 * serviceNotice — 서울교통공사 공지(ntce)의 판정 규칙은 모두 이 파일에 둔다.
 *
 * 공지 문구 → 운행 중단·지연·종료 판정, 노선별 최신 상태 선택, 만료까지 맡는다.
 * noftSeCd·nonstopYn 은 중단 여부와 맞지 않아 쓰지 않는다(중단 공지의 절반이 '기타').
 * 지연 시간(분)은 문구에서 뽑지 않는다.
 */
import type { AlertRawData, SubwayAlert } from '@/models/publicData';

/** 'passing' = 조치가 끝나 열차가 무정차로 지나간다. 운행 중단만 끝내고 지연은 그대로 둔다. */
export type NoticeStatus = 'suspended' | 'delayed' | 'ended' | 'passing' | 'none';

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
  /(운행|열차|양방향|상행|하행|상선|하선)\s*(을|이|은|가)?\s*(일시\s*)?(운행\s*)?(중단|중지)\s*(중(?!\s*이(었|던))|되고\s*있|[이은는]?\s*계속)|운행\s*불가\s*상태/;
const DELAY = /지연|순연/;
const ENDED_TITLE = /재개|정상|완료|종료|복구|해제/;
const RUNNING_NORMALLY = /정상\s*운행\s*(중|하고|합니다|되고)/;
const RESUMED = /운행\s*재개/;
/** 조치는 끝났지만 "여파로" 아직 늦는 경우. */
const LINGERING_DELAY = /(되었으나|여파|영향|이로 인(해|하여)).*(지연|순연)/;

const FIXED = /(조치|복구)[가이]?\s*완료(?!\s*(예정|후|전|시|되면|될|하면|할))/;
const PASSING_NOW = /무정차\s*(통과\s*)?(운행\s*)?(중(?!\s*(단|지|이었|이던))|(하고|되고)\s*있)/;
/** 열차 운행 중단의 해소와 관계없는 무정차 통과. */
const UNRELATED_PASS = /시위|집회|에스컬레이터|엘리베이터|승강기/;
/** "중단되었던", "중단은 조치 완료" — 이미 끝난 중단을 가리킨다. */
const PAST_STOP = /(중단|중지)\s*((되었|됐|했)던|된|[은는]?\s*(조치|복구))/g;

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

/** 조치가 끝나 열차가 무정차로 지나가는 공지. 재개·정상운행이나 남은 지연이 적혀 있으면 그쪽이 먼저다. */
function isPassingAfterFix(title: string, body: string): boolean {
  if (!FIXED.test(body) || !PASSING_NOW.test(body)) return false;
  if (UNRELATED_PASS.test(`${title} ${body}`)) return false;
  if (/재개|정상/.test(title) || RUNNING_NORMALLY.test(body) || RESUMED.test(body)) return false;
  return !LINGERING_DELAY.test(body) && !STOP.test(body.replace(PAST_STOP, ' '));
}

/** 공지 한 건을 판정한다. 애매하면 'none' 이며 운행 중단으로 올리지 않는다. */
export function classifyNotice(rawTitle: string, rawContent: string): NoticeStatus {
  const title = cleanText(rawTitle);
  const body = cleanText(rawContent);
  const text = `${title} ${body}`;

  if (NOT_LIVE.test(title) || (NOT_LIVE.test(body) && !ENDED_TITLE.test(title))) return 'none';
  if (STOP_ONGOING.test(body)) return 'suspended';
  if (isPassingAfterFix(title, body)) return 'passing';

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

/** 인천 1·2호선은 서울 1·2호선이 아니다. "동인천 1호선", "부평~인천 1호선" 은 역 이름이라 남긴다. */
const INCHEON_LINE = /(동|~\s*)?인천\s*(도시철도\s*)?[12](\s*[~,·ㆍ]\s*[12])*호선/g;

const removeIncheonLines = (title: string): string =>
  title.replace(INCHEON_LINE, (match: string, station?: string) => (station ? match : ' '));

/** 코레일 구간 이름 → 직결 운행하는 호선. 1호선 쪽 이름은 다른 열차도 다녀 넣지 않는다. */
const KORAIL_SECTIONS: readonly (readonly [RegExp, string])[] = [
  [/과천선|안산선/, '4호선'],
  [/일산선/, '3호선'],
];

const sectionLinesIn = (text: string): readonly string[] =>
  KORAIL_SECTIONS.filter(([section]) => section.test(text)).map(([, line]) => line);

/**
 * 공지가 적용되는 노선. 제목에 적힌 노선이 목록보다 먼저다.
 * 둘 다 없을 때만 제목·본문의 코레일 구간 이름을 쓴다.
 */
function affectedLines(title: string, content: string, lineList: string): readonly string[] {
  const seoulTitle = removeIncheonLines(title);
  const namesIncheon = seoulTitle !== title;
  const numbered = numberedLinesIn(seoulTitle);
  const listed = lineList
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');
  if (listed.length === 0) {
    return numbered.size > 0 || namesIncheon
      ? [...numbered]
      : sectionLinesIn(`${title} ${content}`);
  }
  const compactTitle = title.replace(/\s/g, '');
  const named = listed.filter((name) =>
    /^\d+호선$/.test(name) ? numbered.has(name) : compactTitle.includes(name.replace(/\s/g, ''))
  );
  if (named.length > 0) return named;
  return namesIncheon ? listed.filter((name) => !/^[12]호선$/.test(name)) : listed;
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
    lines: affectedLines(title, content, raw.lineNmLst ?? ''),
    occurredAt,
    // 공지보다 이른 종료 일시는 사고 시각을 잘못 적은 값이다(2019-03-14 7호선 탈선).
    endTime: end && end > occurredAt ? end : null,
  };
}

interface Disruption extends StatusNotice {
  readonly status: 'suspended' | 'delayed';
}

const isDisruption = (notice: StatusNotice): notice is Disruption =>
  notice.status === 'suspended' || notice.status === 'delayed';

function expiryOf(notice: Disruption): Date {
  const ttl = notice.status === 'suspended' ? SUSPENSION_TTL_MS : DELAY_TTL_MS;
  return notice.endTime ?? new Date(notice.occurredAt.getTime() + ttl);
}

interface LineIncident {
  readonly notice: Disruption;
  readonly startedAt: Date;
}

/** 진행 중인 장애에 이어진 공지면 시작 시각을 물려받고, 만료 뒤에 온 공지면 새 장애로 본다. */
function continueIncident(previous: LineIncident | undefined, notice: Disruption): LineIncident {
  const ongoing = previous && expiryOf(previous.notice) > notice.occurredAt;
  return { notice, startedAt: ongoing ? previous.startedAt : notice.occurredAt };
}

function toAlert(incident: LineIncident, lineName: string, now: Date): SubwayAlert | null {
  const { notice, startedAt } = incident;
  const expiresAt = expiryOf(notice);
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
    incidentStartedAt: startedAt,
    isActive: true,
    affectedStations: [],
  };
}

/**
 * 공지 목록 → 지금 지연·중단인 노선의 알림(노선당 최대 1건).
 * 노선마다 오래된 공지부터 적용한다. 마지막 상태 공지가 종료이거나 만료됐으면 정상이다.
 */
export function resolveLineAlerts(rows: readonly AlertRawData[], now: Date): SubwayAlert[] {
  // 응답은 최신순이므로 뒤집어 정렬해, 같은 시각이면 응답에서 앞선 행을 나중에 적용한다.
  const oldestFirst = rows
    .flatMap((row) => toStatusNotice(row, now) ?? [])
    .reverse()
    .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  const current = new Map<string, LineIncident>();
  for (const notice of oldestFirst) {
    for (const line of notice.lines) {
      const previous = current.get(line);
      if (isDisruption(notice)) current.set(line, continueIncident(previous, notice));
      else if (notice.status === 'ended' || previous?.notice.status === 'suspended') {
        current.delete(line);
      }
    }
  }
  return [...current].flatMap(([line, incident]) => toAlert(incident, line, now) ?? []);
}