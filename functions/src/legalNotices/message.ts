import { escapeHtml, stripControlChars } from '../services/htmlEscape';
import type { LegalNotice } from './notices';

export interface NoticeMail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

const CONTACT_EMAIL = 'k002bill2@gmail.com';
const FOOTER = 'LiveMetro에 이메일이 등록된 회원에게 보내는 필수 안내입니다. 광고가 아닙니다.';

/** 통지 목록이 비어 있을 때 test 모드가 보내는 예시. 회원에게는 가지 않는다. */
export const SAMPLE_NOTICE: LegalNotice = {
  id: 'sample',
  documentName: '이용약관',
  version: '예시',
  publishedAt: '2027-01-01',
  effectiveDate: '2027-02-01',
  changes: ['발송 설정을 확인하는 예시입니다. 실제로 바뀌는 내용은 없습니다.'],
  url: 'https://github.com/k002bill2/LiveMetro',
};

/** 마지막 글자의 받침에 맞는 주격 조사. */
function subjectParticle(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (Number.isNaN(code) || code < 0 || code > 11171) return '이(가)';
  return code % 28 === 0 ? '가' : '이';
}

function formatDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${year}년 ${month}월 ${day}일`;
}

export function buildNoticeMail(notice: LegalNotice, subjectPrefix = ''): NoticeMail {
  const name = stripControlChars(notice.documentName);
  const particle = subjectParticle(name);
  const effective = formatDate(notice.effectiveDate);
  const changes = notice.changes.map(stripControlChars);

  const subject = stripControlChars(
    [subjectPrefix, `[LiveMetro] ${name}${particle} ${effective}부터 바뀝니다`]
      .filter((part) => part !== '')
      .join(' '),
  );
  const lead = `LiveMetro ${name}(버전 ${stripControlChars(notice.version)})${particle} ${effective}부터 바뀝니다.`;
  const leave =
    '바뀌는 내용에 동의하지 않으면 시행일 전에 앱 설정의 "계정 삭제"로 탈퇴할 수 있습니다.';

  const text = [
    lead,
    ['바뀌는 내용', ...changes.map((change) => `- ${change}`)].join('\n'),
    `전체 문서: ${notice.url}`,
    leave,
    `문의: ${CONTACT_EMAIL}`,
    FOOTER,
  ].join('\n\n');

  const html = [
    '<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body>',
    `<p>${escapeHtml(lead)}</p>`,
    '<p>바뀌는 내용</p>',
    `<ul>${changes.map((change) => `<li>${escapeHtml(change)}</li>`).join('')}</ul>`,
    `<p>전체 문서: <a href="${escapeHtml(notice.url)}">${escapeHtml(notice.url)}</a></p>`,
    `<p>${escapeHtml(leave)}</p>`,
    `<p>문의: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></p>`,
    `<p>${escapeHtml(FOOTER)}</p>`,
    '</body></html>',
  ].join('\n');

  return { subject, text, html };
}
