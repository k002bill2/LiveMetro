/**
 * 회원에게 이메일로 알릴 약관·방침 변경 목록.
 *
 * 항목을 추가해 병합하면 sendLegalNotices가 게시일부터 시행일 전날까지 발송한다.
 * 추가 방법은 docs/claude/legal-notice-email.md. 보낸 항목은 지우지 않는다.
 */

export interface LegalNotice {
  /** 발송 기록 문서 id의 앞부분. 소문자·숫자·하이픈만 쓰고, 게시 후에는 바꾸지 않는다. */
  readonly id: string;
  /** 문서 이름. 제목의 조사를 정하므로 한글로 끝나야 한다. */
  readonly documentName: string;
  readonly version: string;
  /** KST 날짜(YYYY-MM-DD). */
  readonly publishedAt: string;
  /** KST 날짜(YYYY-MM-DD). publishedAt보다 30일 이상 뒤. */
  readonly effectiveDate: string;
  /** 바뀌는 내용 요약. 한 항목이 한 줄이다. */
  readonly changes: readonly string[];
  /** 전체 문서 링크(https). */
  readonly url: string;
}

export const LEGAL_NOTICES: readonly LegalNotice[] = [];

const DAY_MS = 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const MIN_NOTICE_DAYS = 30;
/** 시행일이 지난 통지의 누락을 이 기간 동안 매일 보고한다. */
const OVERDUE_REPORT_DAYS = 30;

export function kstDateOf(instant: Date): string {
  return new Date(instant.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 실제로 있는 YYYY-MM-DD면 UTC 자정의 시각, 아니면 null. */
function parseDate(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(time)) return null;
  return new Date(time).toISOString().slice(0, 10) === value ? time : null;
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 게시 중이고 아직 시행 전인 통지. 시행일이 이른 것부터. */
export function activeNotices(notices: readonly LegalNotice[], today: string): LegalNotice[] {
  return notices
    .filter(({ publishedAt, effectiveDate }) => publishedAt <= today && today < effectiveDate)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
}

/** 시행일이 지난 지 30일이 안 된 통지. */
export function recentlyExpiredNotices(
  notices: readonly LegalNotice[],
  today: string,
): LegalNotice[] {
  return notices.filter(
    ({ effectiveDate }) =>
      effectiveDate <= today && today < addDays(effectiveDate, OVERDUE_REPORT_DAYS),
  );
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function problemsOf(notice: LegalNotice): string[] {
  const published = parseDate(notice.publishedAt);
  const effective = parseDate(notice.effectiveDate);
  const checks: [boolean, string][] = [
    [/^[a-z0-9]+(-[a-z0-9]+)*$/.test(notice.id), 'id는 소문자·숫자·하이픈만 쓴다'],
    [/[가-힣]$/.test(notice.documentName), '문서 이름은 한글로 끝나야 한다'],
    [notice.version.trim() !== '', '버전이 비어 있다'],
    [published !== null && effective !== null, '날짜는 실제로 있는 YYYY-MM-DD여야 한다'],
    [
      published === null || effective === null || effective - published >= MIN_NOTICE_DAYS * DAY_MS,
      `시행일은 게시일보다 ${MIN_NOTICE_DAYS}일 이상 뒤여야 한다`,
    ],
    [
      notice.changes.length > 0 && notice.changes.every((change) => change.trim() !== ''),
      '바뀌는 내용이 비어 있다',
    ],
    [isHttpsUrl(notice.url), '링크는 https 주소여야 한다'],
  ];
  return checks.filter(([ok]) => !ok).map(([, problem]) => `${notice.id}: ${problem}`);
}

/** 목록의 잘못된 항목을 설명한다. 비어 있으면 정상이다(테스트가 강제한다). */
export function findNoticeProblems(notices: readonly LegalNotice[]): string[] {
  const ids = notices.map(({ id }) => id);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  return [
    ...duplicates.map((id) => `${id}: id가 중복된다`),
    ...notices.flatMap(problemsOf),
  ];
}
