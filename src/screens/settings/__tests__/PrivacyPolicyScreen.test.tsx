/**
 * PrivacyPolicyScreen Test Suite
 * Wanted handoff legal layout fed with PRIVACY_SECTIONS (제 1~13 조).
 */

import React from 'react';
import { render } from '@testing-library/react-native';
import { PrivacyPolicyScreen } from '../PrivacyPolicyScreen';
import { PRIVACY_POLICY_META, PRIVACY_SECTIONS } from '../legalContent';

jest.mock('lucide-react-native', () => ({
  FileText: 'FileText',
  ChevronRight: 'ChevronRight',
  Mail: 'Mail',
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: jest.fn(),
    getState: () => ({ routeNames: ['Help'] }),
  }),
}));

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
  useTheme: jest.fn(() => ({ isDark: false })),
}));

describe('PrivacyPolicyScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the version and the revision date from the shared source', () => {
    const { getByText } = render(<PrivacyPolicyScreen />);

    expect(getByText('버전 4.0')).toHaveTextContent('버전 4.0');
    expect(getByText(`최종 개정 ${PRIVACY_POLICY_META.lastUpdated}`)).toHaveTextContent(
      `최종 개정 ${PRIVACY_POLICY_META.lastUpdated}`,
    );
  });

  it('renders every article title in TOC and body', () => {
    const { getAllByText } = render(<PrivacyPolicyScreen />);

    PRIVACY_SECTIONS.forEach(({ title }) => {
      expect(getAllByText(title)).toHaveLength(2);
    });
  });

  it('renders exactly thirteen sections (제 1 조 ~ 제 13 조)', () => {
    const { getByTestId, queryByTestId, getByText } = render(
      <PrivacyPolicyScreen />,
    );

    expect(PRIVACY_SECTIONS).toHaveLength(13);
    expect(getByTestId('legal-section-12')).toBeTruthy();
    expect(queryByTestId('legal-section-13')).toBeNull();
    expect(getByText('제 13 조')).toHaveTextContent('제 13 조');
    expect(getByText('13개 항목')).toHaveTextContent('13개 항목');
  });

  it('renders the retention-period bullet from 제 4 조', () => {
    const { getByText } = render(<PrivacyPolicyScreen />);

    expect(
      getByText('이동 기록과 출퇴근 패턴: 탈퇴할 때까지 보관합니다.'),
    ).toHaveTextContent('이동 기록과 출퇴근 패턴: 탈퇴할 때까지 보관합니다.');
  });
});
