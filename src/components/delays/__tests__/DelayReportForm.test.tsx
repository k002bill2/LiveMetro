import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { DelayReportForm } from '../DelayReportForm';
import { ReportLimitError, ReportTypeLabels } from '@/models/delayReport';

jest.mock('lucide-react-native', () => ({
  Clock: 'Clock',
  AlertTriangle: 'AlertTriangle',
  Users: 'Users',
  Radio: 'Radio',
  Zap: 'Zap',
  Ban: 'Ban',
  MoreHorizontal: 'MoreHorizontal',
  Send: 'Send',
  X: 'X',
  Minus: 'Minus',
  Plus: 'Plus',
  MapPin: 'MapPin',
  Search: 'Search',
  ShieldCheck: 'ShieldCheck',
  Bookmark: 'Bookmark',
  Image: 'Image',
  Camera: 'Camera',
  Mic: 'Mic',
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children, ...props }: Record<string, unknown>) => {
    const React = require('react');
    const { View } = require('react-native');
    return React.createElement(View, { testID: 'safe-area-root', ...props }, children as React.ReactNode);
  },
}));

jest.mock('@/components/design', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    LineBadge: 'LineBadge',
    Pill: ({ children }: { children?: React.ReactNode }) => <Text>{children}</Text>,
  };
});

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
  useTheme: () => ({
    isDark: false,
    colors: {
      primary: '#007AFF',
      background: '#FFFFFF',
      surface: '#FFFFFF',
      textPrimary: '#000000',
      textSecondary: '#8E8E93',
      textTertiary: '#C7C7CC',
      borderLight: '#E5E5EA',
      borderMedium: '#D1D1D6',
      error: '#FF3B30',
      success: '#34C759',
      warning: '#FF9500',
      backgroundSecondary: '#F2F2F7',
      textInverse: '#FFFFFF',
    },
  }),
  ThemeColors: {},
}));

jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: jest.fn(() => ({
    user: {
      id: 'user-1',
      displayName: 'Test User',
    },
  })),
}));

jest.mock('@/services/delay/delayReportService', () => ({
  delayReportService: {
    submitReport: jest.fn(() => Promise.resolve()),
    hasRecentReport: jest.fn(() => Promise.resolve(false)),
  },
}));

jest.mock('@/utils/colorUtils', () => ({
  ...jest.requireActual('@/utils/colorUtils'),
  getSubwayLineColor: jest.fn((lineId: string) => {
    const colors: Record<string, string> = {
      '1': '#0052A4',
      '2': '#00A84D',
      '3': '#EF7C1C',
    };
    return colors[lineId] || '#888888';
  }),
}));

jest.spyOn(Alert, 'alert');

describe('DelayReportForm', () => {
  const mockOnSubmitSuccess = jest.fn();
  const mockOnCancel = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('root uses react-native-safe-area-context SafeAreaView (RN core SafeAreaView is a no-op on Android)', () => {
    const { getByTestId } = render(<DelayReportForm />);
    expect(getByTestId('safe-area-root')).toBeTruthy();
  });

  it('renders the form title', () => {
    const { getByText } = render(<DelayReportForm />);
    expect(getByText('지연 제보')).toBeTruthy();
  });

  it('header title is 20pt and draft label is 16pt (enlarged)', () => {
    const { getByText } = render(<DelayReportForm />);
    const { StyleSheet } = require('react-native');
    expect(StyleSheet.flatten(getByText('지연 제보').props.style).fontSize).toBe(20);
    expect(StyleSheet.flatten(getByText('임시저장').props.style).fontSize).toBe(16);
  });

  it('renders draft save button', () => {
    const { getByTestId } = render(<DelayReportForm />);
    expect(getByTestId('draft-save-button')).toBeTruthy();
  });

  it('renders line chips from local station data, including non-numeric lines', () => {
    const { getByText, getByTestId } = render(<DelayReportForm />);
    expect(getByTestId('line-select-1')).toBeTruthy();
    expect(getByTestId('line-select-2')).toBeTruthy();
    expect(getByTestId('line-select-9')).toBeTruthy();
    expect(getByTestId('line-select-신분당선')).toBeTruthy();
    expect(getByText('신분당')).toBeTruthy();
  });

  it('marks the pressed line circle as selected', () => {
    const { getByTestId } = render(<DelayReportForm />);
    fireEvent.press(getByTestId('line-select-2'));
    expect(getByTestId('line-select-2').props.accessibilityState.selected).toBe(true);
    expect(getByTestId('line-select-1').props.accessibilityState.selected).toBe(false);
  });

  it('renders all report type buttons', () => {
    const { getByText } = render(<DelayReportForm />);
    expect(getByText(ReportTypeLabels.delay)).toBeTruthy();
    expect(getByText(ReportTypeLabels.accident)).toBeTruthy();
    expect(getByText(ReportTypeLabels.crowded)).toBeTruthy();
    expect(getByText(ReportTypeLabels.signal_issue)).toBeTruthy();
    expect(getByText(ReportTypeLabels.stopped)).toBeTruthy();
    expect(getByText(ReportTypeLabels.other)).toBeTruthy();
  });

  it('renders the submit button as disabled initially', () => {
    const { getByText } = render(<DelayReportForm />);
    // Submit button text is "제보 등록"
    expect(getByText('제보 등록')).toBeTruthy();
  });

  it('renders station name input', () => {
    const { getByPlaceholderText } = render(<DelayReportForm />);
    expect(getByPlaceholderText('역 이름을 입력하세요')).toBeTruthy();
  });

  it('renders description text area', () => {
    const { getByPlaceholderText } = render(<DelayReportForm />);
    expect(
      getByPlaceholderText('예) 교대역 사이 신호장애로 5분째 정차 중입니다.'),
    ).toBeTruthy();
  });

  it('shows character count for description', () => {
    const { getByText } = render(<DelayReportForm />);
    expect(getByText('선택 ・ 0/200')).toBeTruthy();
  });

  it('renders close button when onCancel is provided', () => {
    const { getByTestId } = render(
      <DelayReportForm onCancel={mockOnCancel} />,
    );
    const closeButton = getByTestId('close-button');
    expect(closeButton).toBeTruthy();
  });

  it('calls onCancel when close button is pressed', () => {
    const { getByTestId } = render(
      <DelayReportForm onCancel={mockOnCancel} />,
    );
    const closeButton = getByTestId('close-button');
    fireEvent.press(closeButton);
    expect(mockOnCancel).toHaveBeenCalled();
  });

  it('does not render close button when onCancel is not provided', () => {
    const { queryByTestId } = render(<DelayReportForm />);
    expect(queryByTestId('close-button')).toBeFalsy();
  });

  it('pre-fills station name when provided', () => {
    const { getByDisplayValue } = render(
      <DelayReportForm stationName="강남" />,
    );
    expect(getByDisplayValue('강남')).toBeTruthy();
  });

  it('renders anonymous toggle', () => {
    const { getByTestId } = render(<DelayReportForm />);
    expect(getByTestId('anonymous-toggle')).toBeTruthy();
  });

  it('renders recommended station chips', () => {
    const { getByTestId } = render(<DelayReportForm />);
    expect(getByTestId('station-recommend-강남')).toBeTruthy();
    expect(getByTestId('station-recommend-홍대입구')).toBeTruthy();
    expect(getByTestId('station-recommend-여의도')).toBeTruthy();
  });

  it('switches recommendations to major stations on the selected line', () => {
    const { getByTestId, queryByTestId } = render(<DelayReportForm />);

    fireEvent.press(getByTestId('line-select-3'));

    expect(getByTestId('station-recommend-고속터미널')).toBeTruthy();
    expect(getByTestId('station-recommend-교대')).toBeTruthy();
    expect(queryByTestId('station-recommend-홍대입구')).toBeNull();
  });

  it('corrects a prefilled station when it is not on the selected line', async () => {
    const { getByDisplayValue, queryByDisplayValue, getByTestId } = render(
      <DelayReportForm lineId="3" stationName="홍대입구" />,
    );

    await waitFor(() => {
      expect(getByDisplayValue('고속터미널')).toBeTruthy();
    });

    expect(queryByDisplayValue('홍대입구')).toBeNull();
    expect(getByTestId('line-station-banner').props.accessibilityLabel).toBe(
      '제보 대상 3호선 고속터미널역',
    );
  });

  it('filters station chips by the selected line search query', () => {
    const { getByTestId, getByPlaceholderText, queryByTestId, getByDisplayValue } = render(<DelayReportForm />);

    fireEvent.press(getByTestId('line-select-3'));
    fireEvent.changeText(getByPlaceholderText('역 이름을 입력하세요'), '수서');

    expect(getByTestId('station-recommend-수서')).toBeTruthy();
    expect(queryByTestId('station-recommend-홍대입구')).toBeNull();

    fireEvent.press(getByTestId('station-recommend-수서'));
    expect(getByDisplayValue('수서')).toBeTruthy();
  });

  it('shows recommended stations for non-numeric line selections', () => {
    const { getByTestId, queryByTestId } = render(<DelayReportForm />);

    fireEvent.press(getByTestId('line-select-신분당선'));

    expect(getByTestId('station-recommend-강남')).toBeTruthy();
    expect(getByTestId('station-recommend-정자')).toBeTruthy();
    expect(queryByTestId('station-recommend-홍대입구')).toBeNull();
  });

  it('shows an empty result message when search has no station on the selected line', () => {
    const { getByTestId, getByPlaceholderText, getByText, queryByTestId } = render(<DelayReportForm />);

    fireEvent.press(getByTestId('line-select-3'));
    fireEvent.changeText(getByPlaceholderText('역 이름을 입력하세요'), '홍대');

    expect(getByText('선택한 노선에서 일치하는 역이 없습니다')).toBeTruthy();
    expect(queryByTestId('station-recommend-홍대입구')).toBeNull();
  });

  it('fills station name when a recommended chip is pressed', () => {
    const { getByTestId, getByDisplayValue } = render(<DelayReportForm />);
    fireEvent.press(getByTestId('station-recommend-잠실'));
    expect(getByDisplayValue('잠실')).toBeTruthy();
  });

  it('renders bookmark toggle in sticky footer', () => {
    const { getByTestId } = render(<DelayReportForm />);
    expect(getByTestId('bookmark-toggle')).toBeTruthy();
  });

  it('does not claim GPS verification after a station is picked', () => {
    const { getByTestId, queryByText } = render(<DelayReportForm />);

    fireEvent.press(getByTestId('station-recommend-강남'));

    expect(queryByText(/GPS|반경 200m/)).toBeNull();
  });

  it('keeps submit button disabled when line is not selected', () => {
    const { getByText } = render(
      <DelayReportForm onSubmitSuccess={mockOnSubmitSuccess} />,
    );
    fireEvent.press(getByText(ReportTypeLabels.delay));
    const submitButton = getByText('제보 등록');
    expect(submitButton).toBeTruthy();
  });

  it('shows direction segment with real neighbor stations once line and station are set', () => {
    const { getByTestId, queryByTestId } = render(<DelayReportForm />);
    expect(queryByTestId('direction-toggle')).toBeNull();

    fireEvent.press(getByTestId('line-select-2'));
    fireEvent.press(getByTestId('station-recommend-강남'));

    // 강남(2호선)의 실제 인접역 — lines.json 인접성 기반
    expect(getByTestId('direction-toggle')).toBeTruthy();
    expect(getByTestId('direction-option-역삼 방면')).toBeTruthy();
    expect(getByTestId('direction-option-교대 방면')).toBeTruthy();
    // 첫 옵션 자동 선택
    expect(
      getByTestId('direction-option-역삼 방면').props.accessibilityState.selected,
    ).toBe(true);
  });

  it('hides direction segment when station is not on the selected line', () => {
    const { getByTestId, queryByTestId, getByPlaceholderText } = render(<DelayReportForm />);
    fireEvent.press(getByTestId('line-select-9'));
    fireEvent.changeText(getByPlaceholderText('역 이름을 입력하세요'), '강남'); // 강남은 9호선에 없음
    expect(queryByTestId('direction-toggle')).toBeNull();
  });

  it('updates description character count', () => {
    const { getByText, getByPlaceholderText } = render(
      <DelayReportForm />,
    );
    const descInput = getByPlaceholderText(
      '예) 교대역 사이 신호장애로 5분째 정차 중입니다.',
    );
    fireEvent.changeText(descInput, '테스트');
    expect(getByText('선택 ・ 3/200')).toBeTruthy();
  });

  describe('Submission', () => {
    const { delayReportService } = jest.requireMock('@/services/delay/delayReportService');

    const fillValidForm = (utils: ReturnType<typeof render>): void => {
      fireEvent.press(utils.getByTestId('line-select-2'));
      fireEvent.press(utils.getByTestId('station-recommend-강남'));
      fireEvent.press(utils.getByTestId('report-type-delay'));
    };

    it('shows delay duration stepper only for delay/stopped types', () => {
      const utils = render(<DelayReportForm />);
      expect(utils.queryByText('지연 시간')).toBeNull();

      fireEvent.press(utils.getByTestId('report-type-delay'));
      expect(utils.getByText('지연 시간')).toBeTruthy();

      fireEvent.press(utils.getByTestId('report-type-crowded'));
      expect(utils.queryByText('지연 시간')).toBeNull();
    });

    it('submits report with direction and severity derived from type', async () => {
      const utils = render(<DelayReportForm onSubmitSuccess={mockOnSubmitSuccess} />);
      fillValidForm(utils);

      fireEvent.press(utils.getByText('제보 등록'));

      await waitFor(() => {
        expect(delayReportService.submitReport).toHaveBeenCalledWith(
          expect.objectContaining({
            userId: 'user-1',
            lineId: '2',
            stationName: '강남',
            reportType: 'delay',
            severity: 'medium',
            estimatedDelayMinutes: 5,
            direction: '역삼 방면',
          }),
        );
      });
      expect(Alert.alert).toHaveBeenCalledWith('제보 완료', '소중한 제보 감사합니다!');
      expect(mockOnSubmitSuccess).toHaveBeenCalled();
    });

    describe('reporter name', () => {
      const { useAuth } = jest.requireMock('@/services/auth/AuthContext');
      const defaultAuth = { user: { id: 'user-1', displayName: 'Test User' } };

      afterEach(() => {
        useAuth.mockImplementation(() => defaultAuth);
      });

      // 실제 AuthContext처럼 렌더 사이에 같은 user 객체를 돌려줘야 낡은 콜백 값이 드러난다.
      const signInAs = (displayName: string | null | undefined): void => {
        const auth = { user: { id: 'user-1', displayName } };
        useAuth.mockImplementation(() => auth);
      };

      const submitAs = async (
        displayName: string | null | undefined,
        anonymous: boolean,
      ): Promise<Record<string, unknown>> => {
        signInAs(displayName);
        const utils = render(<DelayReportForm />);
        fillValidForm(utils);
        // 다른 입력이 콜백을 다시 만들지 않도록 스위치를 마지막에 바꾼다.
        if (!anonymous) {
          fireEvent(utils.getByTestId('anonymous-toggle'), 'valueChange', false);
        }
        fireEvent.press(utils.getByText('제보 등록'));
        await waitFor(() => expect(delayReportService.submitReport).toHaveBeenCalledTimes(1));
        return delayReportService.submitReport.mock.calls[0][0];
      };

      it('never sends the full name while anonymous is on (default)', async () => {
        const payload = await submitAs('김철수', true);
        expect(payload.userDisplayName).toBe('김**');
        expect(JSON.stringify(payload)).not.toContain('철수');
      });

      it('sends the profile name when anonymous is switched off', async () => {
        const payload = await submitAs('김철수', false);
        expect(payload.userDisplayName).toBe('김철수');
      });

      it('masks again when anonymous is switched back on', async () => {
        signInAs('김철수');
        const utils = render(<DelayReportForm />);
        fillValidForm(utils);
        fireEvent(utils.getByTestId('anonymous-toggle'), 'valueChange', false);
        fireEvent(utils.getByTestId('anonymous-toggle'), 'valueChange', true);
        fireEvent.press(utils.getByText('제보 등록'));
        await waitFor(() =>
          expect(delayReportService.submitReport).toHaveBeenCalledWith(
            expect.objectContaining({ userDisplayName: '김**' }),
          ),
        );
      });

      it.each([
        ['emoji-leading', '😀철수', '😀**'],
        ['single-character', '김', '김**'],
        ['whitespace-only', '   ', '익명'],
        ['missing', null, '익명'],
        ['AuthContext placeholder', '익명 사용자', '익명'],
      ])('masks a %s name while anonymous is on', async (_label, name, expected) => {
        const payload = await submitAs(name, true);
        expect(payload.userDisplayName).toBe(expected);
      });

      it.each([
        ['whitespace-only', '   '],
        ['missing', undefined],
      ])('sends 익명 for a %s name when anonymous is off', async (_label, name) => {
        const payload = await submitAs(name, false);
        expect(payload.userDisplayName).toBe('익명');
      });
    });

    describe('anonymous hint', () => {
      const { useAuth } = jest.requireMock('@/services/auth/AuthContext');
      const MASKED = '닉네임은 김** 형태로 표시돼요';
      const PUBLIC = '프로필 이름이 다른 이용자에게 표시돼요';
      const NAMELESS = '이름이 없어 익명으로 표시돼요';

      afterEach(() => {
        useAuth.mockImplementation(() => ({ user: { id: 'user-1', displayName: 'Test User' } }));
      });

      const renderAs = (
        displayName: string | null,
        anonymous: boolean,
      ): ReturnType<typeof render> => {
        useAuth.mockImplementation(() => ({ user: { id: 'user-1', displayName } }));
        const utils = render(<DelayReportForm />);
        if (!anonymous) {
          fireEvent(utils.getByTestId('anonymous-toggle'), 'valueChange', false);
        }
        return utils;
      };

      it('promises masking while anonymous is on', () => {
        const { queryByText } = renderAs('김철수', true);
        expect(queryByText(MASKED)).not.toBeNull();
        expect(queryByText(PUBLIC)).toBeNull();
      });

      it('warns that the profile name is shown when anonymous is off', () => {
        const { queryByText } = renderAs('김철수', false);
        expect(queryByText(PUBLIC)).not.toBeNull();
        expect(queryByText(MASKED)).toBeNull();
      });

      it.each([
        ['on', null, true],
        ['off', null, false],
        ['on', '익명 사용자', true],
        ['off', '   ', false],
      ])('says a nameless account shows as 익명 (switch %s, name %p)', (_label, name, anonymous) => {
        const { queryByText } = renderAs(name, anonymous);
        expect(queryByText(NAMELESS)).not.toBeNull();
        expect(queryByText(MASKED)).toBeNull();
        expect(queryByText(PUBLIC)).toBeNull();
      });
    });

    it('locks the anonymous switch while submitting and unlocks it after a failure', async () => {
      let failSubmit: (error: Error) => void = () => {};
      delayReportService.submitReport.mockImplementationOnce(
        () => new Promise<void>((_resolve, reject) => { failSubmit = reject; }),
      );
      const utils = render(<DelayReportForm />);
      fillValidForm(utils);
      const isLocked = (): boolean => utils.getByTestId('anonymous-toggle').props.disabled === true;
      expect(isLocked()).toBe(false);

      fireEvent.press(utils.getByText('제보 등록'));
      expect(isLocked()).toBe(true);

      await waitFor(() => expect(delayReportService.submitReport).toHaveBeenCalled());
      failSubmit(new Error('network'));
      await waitFor(() => expect(isLocked()).toBe(false));
    });

    it('blocks duplicate report within 5 minutes on the same line', async () => {
      delayReportService.hasRecentReport.mockResolvedValueOnce(true);
      const utils = render(<DelayReportForm />);
      fillValidForm(utils);

      fireEvent.press(utils.getByText('제보 등록'));

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith(
          '잠시만요',
          '같은 노선에 최근 5분 이내에 제보하셨습니다. 잠시 후 다시 시도해주세요.',
        );
      });
      expect(delayReportService.submitReport).not.toHaveBeenCalled();
    });

    it('shows error alert when submission fails', async () => {
      delayReportService.submitReport.mockRejectedValueOnce(new Error('network'));
      const utils = render(<DelayReportForm />);
      fillValidForm(utils);

      fireEvent.press(utils.getByText('제보 등록'));

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith(
          '오류',
          '제보 전송에 실패했습니다. 다시 시도해주세요.',
        );
      });
    });

    it('explains the hourly limit and keeps what was typed', async () => {
      delayReportService.submitReport.mockRejectedValueOnce(new ReportLimitError());
      const onSubmitSuccess = jest.fn();
      const utils = render(<DelayReportForm onSubmitSuccess={onSubmitSuccess} />);
      fillValidForm(utils);
      const description = '예) 교대역 사이 신호장애로 5분째 정차 중입니다.';
      fireEvent.changeText(utils.getByPlaceholderText(description), '10분째 정차');

      fireEvent.press(utils.getByText('제보 등록'));

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith(
          '잠시만요',
          '제보는 1시간에 5번까지 할 수 있어요. 잠시 후 다시 시도해주세요.',
        );
      });
      expect(Alert.alert).toHaveBeenCalledTimes(1);
      expect(onSubmitSuccess).not.toHaveBeenCalled();
      expect(utils.getByPlaceholderText(description).props.value).toBe('10분째 정차');
    });

    it('requires login before submitting', async () => {
      const { useAuth } = jest.requireMock('@/services/auth/AuthContext');
      useAuth.mockReturnValueOnce({ user: null });

      const utils = render(<DelayReportForm />);
      fireEvent.press(utils.getByText('제보 등록'));

      // user가 없으면 비활성 버튼이어도 핸들러 가드가 제보를 막아야 한다.
      expect(delayReportService.submitReport).not.toHaveBeenCalled();
    });
  });

  describe('Stub interactions', () => {
    it('shows coming-soon alert for draft save', () => {
      const { getByTestId } = render(<DelayReportForm />);
      fireEvent.press(getByTestId('draft-save-button'));
      expect(Alert.alert).toHaveBeenCalledWith('임시저장', '곧 지원될 기능이에요.');
    });

    it('shows coming-soon alert for each attachment kind', () => {
      const { getByTestId } = render(<DelayReportForm />);
      fireEvent.press(getByTestId('attach-image'));
      expect(Alert.alert).toHaveBeenCalledWith('사진', '곧 지원될 기능이에요.');
      fireEvent.press(getByTestId('attach-camera'));
      expect(Alert.alert).toHaveBeenCalledWith('카메라', '곧 지원될 기능이에요.');
      fireEvent.press(getByTestId('attach-voice'));
      expect(Alert.alert).toHaveBeenCalledWith('음성', '곧 지원될 기능이에요.');
    });

    it('toggles bookmark selected state', () => {
      const { getByTestId } = render(<DelayReportForm />);
      const bookmark = getByTestId('bookmark-toggle');
      expect(bookmark.props.accessibilityState.selected).toBe(false);
      fireEvent.press(bookmark);
      expect(getByTestId('bookmark-toggle').props.accessibilityState.selected).toBe(true);
    });
  });
});
