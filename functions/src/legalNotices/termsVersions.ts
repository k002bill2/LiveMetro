/**
 * 이용약관 버전마다 이용자에게 불리한 변경인지 남기는 표.
 *
 * 약관 버전을 올리면 여기에 한 줄을 추가해야 루트 테스트
 * (__tests__/legalNoticeVersions.test.ts)가 통과한다. 불리한 변경이면 같은 버전의
 * 통지를 notices.ts에도 추가한다(약관 제3조의 이메일 통지 약속).
 */
import type { LegalNotice } from './notices';

export interface TermsVersionRecord {
  readonly version: string;
  /** 이용자에게 불리한 변경이면 true. */
  readonly isAdverse: boolean;
  /** 그렇게 판단한 근거. */
  readonly reason: string;
}

export const TERMS_DOCUMENT_NAME = '이용약관';

export const TERMS_VERSIONS: readonly TermsVersionRecord[] = [
  {
    version: '2.5',
    isAdverse: false,
    reason: '아직 출시 전이라 회원 대상 통지가 필요 없다는 운영자 판단.',
  },
  {
    version: '2.6',
    isAdverse: false,
    reason:
      '휴대전화 가입 삭제와 이메일 개별 통지 약속 추가. 아직 출시 전이라 회원 대상 통지가 필요 없다는 운영자 판단.',
  },
  {
    version: '2.7',
    isAdverse: false,
    reason:
      '소개문의 Google·Apple 가입 동의 설명을 실제 화면(직접 체크)에 맞게 고침. 이용자의 권리와 의무는 바뀌지 않음.',
  },
];

/** 현재 약관 버전의 판단이나 통지가 빠졌으면 설명한다. 비어 있으면 정상이다. */
export function findTermsNoticeProblems(
  currentVersion: string,
  versions: readonly TermsVersionRecord[],
  notices: readonly LegalNotice[],
): string[] {
  const current = versions.find(({ version }) => version === currentVersion);
  if (!current) {
    return [
      `약관 ${currentVersion}이 functions/src/legalNotices/termsVersions.ts에 없다. 불리한 변경인지 판단해 추가한다.`,
    ];
  }
  const hasNotice = notices.some(
    ({ documentName, version }) =>
      documentName === TERMS_DOCUMENT_NAME && version === currentVersion,
  );
  return current.isAdverse && !hasNotice
    ? [`약관 ${currentVersion}은 불리한 변경인데 functions/src/legalNotices/notices.ts에 통지가 없다.`]
    : [];
}
