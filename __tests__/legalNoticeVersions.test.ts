/**
 * 약관 버전을 올릴 때 "불리한 변경이면 이메일로 알린다"(약관 제3조)는 판단을 빠뜨리지
 * 않게 한다. 실패하면 functions/src/legalNotices/termsVersions.ts에 현재 버전을 추가한다.
 */
import { TERMS_OF_SERVICE_META } from '@/screens/settings/legalContent';
import { LEGAL_NOTICES } from '../functions/src/legalNotices/notices';
import {
  TERMS_VERSIONS,
  findTermsNoticeProblems,
} from '../functions/src/legalNotices/termsVersions';

describe('약관 버전과 이메일 통지', () => {
  it('현재 약관 버전의 불리한 변경 여부와 통지가 기록돼 있다', () => {
    expect(
      findTermsNoticeProblems(TERMS_OF_SERVICE_META.version, TERMS_VERSIONS, LEGAL_NOTICES),
    ).toEqual([]);
  });

  it('현재 버전이 표에 없으면 실패한다', () => {
    const others = TERMS_VERSIONS.filter(
      ({ version }) => version !== TERMS_OF_SERVICE_META.version,
    );
    expect(
      findTermsNoticeProblems(TERMS_OF_SERVICE_META.version, others, LEGAL_NOTICES),
    ).toHaveLength(1);
  });

  it('현재 버전이 불리한 변경인데 통지가 없으면 실패한다', () => {
    const adverse = [
      { version: TERMS_OF_SERVICE_META.version, isAdverse: true, reason: '시험용' },
    ];
    expect(findTermsNoticeProblems(TERMS_OF_SERVICE_META.version, adverse, [])).toHaveLength(1);
  });
});
