import { buildNoticeMail, SAMPLE_NOTICE } from '../message';
import { LegalNotice } from '../notices';

const notice: LegalNotice = {
  id: 'terms-3-0',
  documentName: '이용약관',
  version: '3.0',
  publishedAt: '2027-03-01',
  effectiveDate: '2027-04-05',
  changes: ['환불 기한이 <7일>로 줄어듭니다.', '게시글을 & 삭제할 수 있습니다.'],
  url: 'https://example.com/terms?a=1&b=2',
};

describe('buildNoticeMail', () => {
  const mail = buildNoticeMail(notice);

  it('writes the subject with the effective date', () => {
    expect(mail.subject).toBe('[LiveMetro] 이용약관이 2027년 4월 5일부터 바뀝니다');
  });

  it.each([
    ['개인정보처리방침', '개인정보처리방침이'],
    ['위치정보 이용약관', '위치정보 이용약관이'],
    ['이용 안내서', '이용 안내서가'],
  ])('uses the right particle for %s', (documentName, expected) => {
    const other = buildNoticeMail({ ...notice, documentName });
    expect(other.subject).toBe(`[LiveMetro] ${expected} 2027년 4월 5일부터 바뀝니다`);
    expect(other.text).toContain(`${documentName}(버전 3.0)${expected.slice(-1)} 2027년 4월 5일부터`);
  });

  it('keeps the required order in both bodies', () => {
    const order = [
      '2027년 4월 5일부터 바뀝니다',
      '환불 기한이',
      '게시글을',
      'https://example.com/terms',
      '시행일 전에 앱 설정의',
      'k002bill2@gmail.com',
      'LiveMetro에 이메일이 등록된 회원에게 보내는 필수 안내입니다. 광고가 아닙니다.',
    ];
    for (const body of [mail.text, mail.html]) {
      const positions = order.map((part) => body.indexOf(part));
      expect(positions.every((position) => position >= 0)).toBe(true);
      expect([...positions].sort((a, b) => a - b)).toEqual(positions);
      expect(body).toContain('계정 삭제');
    }
  });

  it('escapes notice text in HTML and loads nothing from outside', () => {
    expect(mail.html).toContain('환불 기한이 &lt;7일&gt;로');
    expect(mail.html).toContain('href="https://example.com/terms?a=1&amp;b=2"');
    expect(mail.html).not.toMatch(/<(img|script|link|iframe|style)|src=|url\(/i);
  });

  it('removes line breaks from the subject', () => {
    const injected = buildNoticeMail({ ...notice, documentName: '이용\r\nBcc: x@example.com\r\n약관' });
    expect(injected.subject).not.toMatch(/[\r\n]/);
  });

  it('marks the sample as a test', () => {
    expect(buildNoticeMail(SAMPLE_NOTICE, '[테스트]').subject).toMatch(/^\[테스트\] \[LiveMetro\] /);
  });
});
