import {
  LEGAL_NOTICES,
  LegalNotice,
  activeNotices,
  findNoticeProblems,
  kstDateOf,
  recentlyExpiredNotices,
} from '../notices';
import { TERMS_VERSIONS, findTermsNoticeProblems } from '../termsVersions';

const notice = (over: Partial<LegalNotice> = {}): LegalNotice => ({
  id: 'terms-3-0',
  documentName: '이용약관',
  version: '3.0',
  publishedAt: '2027-03-01',
  effectiveDate: '2027-03-31',
  changes: ['유료 기능의 환불 기한이 7일로 줄어듭니다.'],
  url: 'https://example.com/terms',
  ...over,
});

describe('LEGAL_NOTICES', () => {
  it('has no invalid entry', () => {
    expect(findNoticeProblems(LEGAL_NOTICES)).toEqual([]);
  });
});

describe('findNoticeProblems', () => {
  it('accepts a notice published exactly 30 days ahead', () => {
    expect(findNoticeProblems([notice()])).toEqual([]);
  });

  it.each<[string, readonly LegalNotice[]]>([
    ['duplicate id', [notice(), notice({ version: '3.1' })]],
    ['id unsafe for a document id', [notice({ id: 'terms/3' })]],
    ['id with the uid separator', [notice({ id: 'terms_3' })]],
    ['bad publishedAt format', [notice({ publishedAt: '2027-3-1' })]],
    ['impossible date', [notice({ publishedAt: '2027-02-30', effectiveDate: '2027-06-01' })]],
    ['29 days', [notice({ effectiveDate: '2027-03-30' })]],
    ['no changes', [notice({ changes: [] })]],
    ['blank change', [notice({ changes: ['  '] })]],
    ['http link', [notice({ url: 'http://example.com' })]],
    ['not a link', [notice({ url: 'terms' })]],
    ['blank version', [notice({ version: '' })]],
    ['document name without a Hangul ending', [notice({ documentName: 'Terms' })]],
  ])('reports %s', (_name, notices) => {
    expect(findNoticeProblems(notices)).toHaveLength(1);
  });
});

describe('notice period (KST)', () => {
  it('uses the KST calendar date', () => {
    expect(kstDateOf(new Date('2027-02-28T14:59:59Z'))).toBe('2027-02-28');
    expect(kstDateOf(new Date('2027-02-28T15:00:00Z'))).toBe('2027-03-01');
  });

  it('is active from publishedAt until the day before effectiveDate', () => {
    const ids = (today: string) => activeNotices([notice()], today).map(({ id }) => id);
    expect(ids('2027-02-28')).toEqual([]);
    expect(ids('2027-03-01')).toEqual(['terms-3-0']);
    expect(ids('2027-03-30')).toEqual(['terms-3-0']);
    expect(ids('2027-03-31')).toEqual([]);
  });

  it('puts the notice that takes effect first at the front', () => {
    const late = notice({ id: 'late', effectiveDate: '2027-04-30' });
    expect(activeNotices([late, notice()], '2027-03-10').map(({ id }) => id)).toEqual([
      'terms-3-0',
      'late',
    ]);
  });

  it('is recently expired for 30 days from effectiveDate', () => {
    const count = (today: string) => recentlyExpiredNotices([notice()], today).length;
    expect(count('2027-03-30')).toBe(0);
    expect(count('2027-03-31')).toBe(1);
    expect(count('2027-04-29')).toBe(1);
    expect(count('2027-04-30')).toBe(0);
  });
});

describe('findTermsNoticeProblems', () => {
  it('knows 2.5, 2.6 and 2.7 as not adverse', () => {
    expect(TERMS_VERSIONS.map(({ version, isAdverse }) => [version, isAdverse])).toEqual([
      ['2.5', false],
      ['2.6', false],
      ['2.7', false],
    ]);
  });

  it('reports a current version missing from the table', () => {
    expect(findTermsNoticeProblems('9.9', TERMS_VERSIONS, [])).toHaveLength(1);
  });

  it('requires a notice of the same document and version for an adverse change', () => {
    const versions = [{ version: '3.0', isAdverse: true, reason: '환불 기한 단축' }];
    expect(findTermsNoticeProblems('3.0', versions, [])).toHaveLength(1);
    expect(findTermsNoticeProblems('3.0', versions, [notice({ version: '3.1' })])).toHaveLength(1);
    expect(
      findTermsNoticeProblems('3.0', versions, [notice({ documentName: '개인정보처리방침' })]),
    ).toHaveLength(1);
    expect(findTermsNoticeProblems('3.0', versions, [notice()])).toEqual([]);
  });
});
