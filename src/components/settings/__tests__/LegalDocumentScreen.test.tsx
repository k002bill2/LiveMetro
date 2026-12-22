/**
 * LegalDocumentScreen Test Suite
 * Shared legal long-form layout: meta card, TOC, numbered sections,
 * bullet paragraphs, contact footer.
 */

import React from 'react';
import { Alert, Linking } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import {
  LegalDocumentScreen,
  type LegalSection,
} from '../LegalDocumentScreen';

jest.mock('lucide-react-native', () => ({
  FileText: 'FileText',
  ChevronRight: 'ChevronRight',
  Mail: 'Mail',
}));

const mockNavigate = jest.fn();
let mockRouteNames: string[] = [];
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: jest.fn(),
    getState: () => ({ routeNames: mockRouteNames }),
  }),
}));

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
  useTheme: jest.fn(() => ({ isDark: false })),
}));

const SECTIONS: readonly LegalSection[] = [
  {
    num: '제 1 조',
    title: '첫 번째 조항',
    body: ['첫 번째 단락입니다.', '두 번째 단락입니다.'],
  },
  {
    num: '제 2 조',
    title: '두 번째 조항',
    body: ['세 번째 단락입니다.', '네 번째 단락입니다.', '다섯 번째 단락입니다.'],
  },
];

const defaultProps = {
  intro: '테스트 소개 문단입니다.',
  sections: SECTIONS,
  lastUpdated: '2025년 1월 1일',
  version: '1.0',
};

describe('LegalDocumentScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteNames = ['SettingsHome', 'Help', 'PrivacyPolicy', 'TermsOfService'];
  });

  describe('Meta card', () => {
    it('renders version eyebrow, last updated, and intro', () => {
      const { getByText, getByTestId } = render(
        <LegalDocumentScreen {...defaultProps} />,
      );

      expect(getByTestId('legal-meta-card')).toBeTruthy();
      expect(getByText('버전 1.0')).toHaveTextContent('버전 1.0');
      expect(getByText('최종 개정 2025년 1월 1일')).toHaveTextContent(
        '최종 개정 2025년 1월 1일',
      );
      expect(getByText('테스트 소개 문단입니다.')).toHaveTextContent(
        '테스트 소개 문단입니다.',
      );
    });
  });

  describe('Table of contents', () => {
    it('renders one TOC item per section with numbered badges', () => {
      const { getByTestId, queryByTestId, getByText } = render(
        <LegalDocumentScreen {...defaultProps} />,
      );

      expect(getByTestId('legal-toc-item-0')).toBeTruthy();
      expect(getByTestId('legal-toc-item-1')).toBeTruthy();
      expect(queryByTestId('legal-toc-item-2')).toBeNull();
      expect(getByText('1')).toHaveTextContent('1');
      expect(getByText('2')).toHaveTextContent('2');
    });

    it('renders the item-count hint', () => {
      const { getByText } = render(<LegalDocumentScreen {...defaultProps} />);

      expect(getByText('2개 항목')).toHaveTextContent('2개 항목');
    });

    it('shows each section title in both TOC and body', () => {
      const { getAllByText } = render(
        <LegalDocumentScreen {...defaultProps} />,
      );

      expect(getAllByText('첫 번째 조항')).toHaveLength(2);
      expect(getAllByText('두 번째 조항')).toHaveLength(2);
    });

    it('scrolls to the section when a TOC item is pressed after layout', () => {
      const { getByTestId } = render(<LegalDocumentScreen {...defaultProps} />);

      // Report section layout, then tap the matching TOC entry.
      fireEvent(getByTestId('legal-section-1'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 480, width: 375, height: 200 } },
      });

      expect(() =>
        fireEvent.press(getByTestId('legal-toc-item-1')),
      ).not.toThrow();
    });

    it('handles a TOC press before any layout event without crashing', () => {
      const { getByTestId } = render(<LegalDocumentScreen {...defaultProps} />);

      expect(() =>
        fireEvent.press(getByTestId('legal-toc-item-0')),
      ).not.toThrow();
    });
  });

  describe('Body sections', () => {
    it('renders one body block per section with the article eyebrow', () => {
      const { getByTestId, queryByTestId, getByText } = render(
        <LegalDocumentScreen {...defaultProps} />,
      );

      expect(getByTestId('legal-section-0')).toBeTruthy();
      expect(getByTestId('legal-section-1')).toBeTruthy();
      expect(queryByTestId('legal-section-2')).toBeNull();
      expect(getByText('제 1 조')).toHaveTextContent('제 1 조');
      expect(getByText('제 2 조')).toHaveTextContent('제 2 조');
    });

    it('renders every bullet paragraph of every section', () => {
      const { getByText } = render(<LegalDocumentScreen {...defaultProps} />);

      expect(getByText('첫 번째 단락입니다.')).toHaveTextContent('첫 번째 단락입니다.');
      expect(getByText('두 번째 단락입니다.')).toHaveTextContent('두 번째 단락입니다.');
      expect(getByText('세 번째 단락입니다.')).toHaveTextContent('세 번째 단락입니다.');
      expect(getByText('네 번째 단락입니다.')).toHaveTextContent('네 번째 단락입니다.');
      expect(getByText('다섯 번째 단락입니다.')).toHaveTextContent('다섯 번째 단락입니다.');
    });
  });

  describe('Contact footer', () => {
    it('highlights the privacy contact e-mail', () => {
      const { getByText } = render(<LegalDocumentScreen {...defaultProps} />);

      expect(getByText('k002bill2@gmail.com')).toHaveTextContent(
        'k002bill2@gmail.com',
      );
    });
  });

  describe('Help link (37/38)', () => {
    it('navigates to the existing Help route when the 앱 내 도움말 link is pressed', () => {
      const { getByTestId } = render(<LegalDocumentScreen {...defaultProps} />);

      fireEvent.press(getByTestId('legal-help-link'));

      // pop:true — Help가 이미 스택에 있으면 새로 쌓지 않고 그 화면으로 돌아간다.
      expect(mockNavigate).toHaveBeenCalledWith('Help', undefined, { pop: true });
      expect(mockNavigate).toHaveBeenCalledTimes(1);
    });

    it('does not push another Help route when Help is already in the stack (pop: true)', () => {
      const { getByTestId } = render(<LegalDocumentScreen {...defaultProps} />);

      fireEvent.press(getByTestId('legal-help-link'));
      fireEvent.press(getByTestId('legal-help-link'));

      // 모든 호출이 pop 옵션을 달고 있어야 왕복해도 스택이 누적되지 않는다.
      expect(mockNavigate).toHaveBeenCalledTimes(2);
      mockNavigate.mock.calls.forEach((call) => {
        expect(call).toEqual(['Help', undefined, { pop: true }]);
      });
    });

    it('exposes the link with a link role, label and a 44pt minimum height', () => {
      const { getByTestId } = render(<LegalDocumentScreen {...defaultProps} />);
      const link = getByTestId('legal-help-link');

      expect(link.props.accessibilityRole).toBe('link');
      expect(link.props.accessibilityLabel).toBe(
        '관련 문의는 k002bill2@gmail.com 또는 앱 내 도움말을 통해 보내주세요.',
      );
      expect(link.props.accessibilityHint).toBe('도움말 화면으로 이동해요');
      expect(link).toHaveStyle({ minHeight: 44 });
    });
  });

  describe('Help link without a Help route (logged-out stack)', () => {
    beforeEach(() => {
      mockRouteNames = ['Auth', 'PrivacyPolicy', 'TermsOfService'];
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('opens a mailto link to the support address instead of navigating', () => {
      const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
      const { getByTestId } = render(<LegalDocumentScreen {...defaultProps} />);

      fireEvent.press(getByTestId('legal-help-link'));

      expect(openURL.mock.calls).toEqual([['mailto:k002bill2@gmail.com']]);
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('shows the address in an alert when no mail app can open the link', async () => {
      jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no mail app'));
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const { getByTestId } = render(<LegalDocumentScreen {...defaultProps} />);

      fireEvent.press(getByTestId('legal-help-link'));

      await waitFor(() =>
        expect(alert).toHaveBeenCalledWith(expect.any(String), expect.stringContaining('k002bill2@gmail.com')),
      );
    });

    it('describes the mail action to screen readers', () => {
      const { getByTestId } = render(<LegalDocumentScreen {...defaultProps} />);

      expect(getByTestId('legal-help-link').props.accessibilityHint).toBe('이메일 앱을 열어요');
    });
  });

  // QA r2 R4·10: 37/38 본문·안내 카드가 「통 / 해」「않 / 습니다」처럼 단어 중간에서
  // 끊겼다. iOS 한글 단어 단위 줄바꿈(COMMON 7)을 산문 Text 전부에 건다.
  describe('Korean word line-breaking (iOS)', () => {
    it('sets lineBreakStrategyIOS="hangul-word" on intro, section title, bullets and footer', () => {
      const { getByText, getAllByText, getByTestId } = render(
        <LegalDocumentScreen {...defaultProps} />,
      );
      expect(getByText('테스트 소개 문단입니다.').props.lineBreakStrategyIOS).toBe('hangul-word');
      expect(getByText('첫 번째 단락입니다.').props.lineBreakStrategyIOS).toBe('hangul-word');
      const bodyTitle = getByTestId('legal-section-0').findByProps({ testID: 'legal-section-title' });
      expect(bodyTitle.props.lineBreakStrategyIOS).toBe('hangul-word');
      expect(getAllByText(/관련 문의는/)[0].props.lineBreakStrategyIOS).toBe('hangul-word');
    });
  });

  describe('Edge cases', () => {
    it('renders meta card and zero-item TOC for an empty sections array', () => {
      const { getByText, queryByTestId, getByTestId } = render(
        <LegalDocumentScreen {...defaultProps} sections={[]} />,
      );

      expect(getByTestId('legal-meta-card')).toBeTruthy();
      expect(getByText('0개 항목')).toHaveTextContent('0개 항목');
      expect(queryByTestId('legal-toc-item-0')).toBeNull();
      expect(queryByTestId('legal-section-0')).toBeNull();
    });

    it('renders a section whose body is empty without bullets', () => {
      const emptyBodySections: readonly LegalSection[] = [
        { num: '제 1 조', title: '본문 없는 조항', body: [] },
      ];
      const { getAllByText, getByTestId } = render(
        <LegalDocumentScreen {...defaultProps} sections={emptyBodySections} />,
      );

      expect(getByTestId('legal-section-0')).toBeTruthy();
      expect(getAllByText('본문 없는 조항')).toHaveLength(2);
    });
  });
});
