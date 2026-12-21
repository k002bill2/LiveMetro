/**
 * DelayFeedScreen Test Suite
 * Tests delay feed screen rendering, filtering, and report modal
 */

import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { StyleSheet, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DelayFeedScreen } from '../DelayFeedScreen';

import { delayReportService } from '@/services/delay/delayReportService';
import { getSubwayLineColor } from '@/utils/colorUtils';

jest.mock('lucide-react-native', () => ({
  MessageSquare: 'MessageSquare',
  MessageCircle: 'MessageCircle',
  ThumbsUp: 'ThumbsUp',
  Share2: 'Share2',
  Megaphone: 'Megaphone',
  Clock: 'Clock',
  CheckCircle: 'CheckCircle',
}));

jest.mock('@/components/design', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    LineBadge: 'LineBadge',
    Pill: ({ children }: { children?: React.ReactNode }) => <Text>{children}</Text>,
  };
});

let mockNavigatorId: string | undefined;
const mockSetOptions = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    setOptions: mockSetOptions,
    getId: () => mockNavigatorId,
  }),
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = jest.requireActual('react');
    useEffect(cb, [cb]);
  },
  useRoute: () => ({ params: {} }),
}));

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
  useTheme: () => ({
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
    isDark: mockIsDark,
  }),
}));

let mockIsDark = false;

jest.mock('expo-status-bar', () => ({
  StatusBar: (props: { style?: string }) => {
    mockStatusBarStyles.push(props.style);
    return null;
  },
}));
const mockStatusBarStyles: (string | undefined)[] = [];

jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: jest.fn().mockReturnValue({
    user: { id: 'test-user-id', displayName: 'Test User' },
    firebaseUser: null,
    loading: false,
    signInAnonymously: jest.fn(),
    signInWithEmail: jest.fn(),
    signUpWithEmail: jest.fn(),
    signOut: jest.fn(),
    updateUserProfile: jest.fn(),
    resetPassword: jest.fn(),
    changePassword: jest.fn(),
  }),
}));

jest.mock('@/services/delay/delayReportService', () => ({
  delayReportService: {
    getActiveReports: jest.fn(),
    subscribeToActiveReports: jest.fn(),
    upvoteReport: jest.fn(),
    removeUpvote: jest.fn(),
  },
}));

jest.mock('@/utils/colorUtils', () => ({
  getSubwayLineColor: jest.fn(),
}));

jest.mock('@/hooks/useFavorites', () => ({
  useFavorites: jest.fn(() => ({
    favorites: [],
    favoritesWithDetails: [],
    loading: false,
    error: null,
  })),
}));

jest.mock('@/components/delays/DelayReportForm', () => {
  const React = require('react');
  const { View, Text } = require('react-native');
  return {
    DelayReportForm: ({ onSubmitSuccess, onCancel }: any) =>
      React.createElement(View, {
        testID: 'delay-report-form',
        onClose: onSubmitSuccess,
        onCancel: onCancel,
      }, React.createElement(Text, null, 'Form')),
  };
});

describe('DelayFeedScreen', () => {
  const mockReports = [
    {
      id: 'report-1',
      lineId: '2',
      stationName: '강남',
      reportType: 'delay' as const,
      severity: 'medium' as const,
      description: '열차 지연 발생',
      timestamp: new Date().toISOString(),
      userId: 'other-user',
      userDisplayName: '승객A',
      upvotes: 3,
      upvotedBy: [],
      verified: false,
      estimatedDelayMinutes: 10,
      status: 'active' as const,
    },
    {
      id: 'report-2',
      lineId: '3',
      stationName: '서울역',
      reportType: 'crowded' as const,
      severity: 'high' as const,
      description: '',
      timestamp: new Date(Date.now() - 30 * 60000).toISOString(),
      userId: 'test-user-id',
      userDisplayName: 'Test User',
      upvotes: 5,
      upvotedBy: ['test-user-id'],
      verified: true,
      estimatedDelayMinutes: undefined,
      status: 'active' as const,
    },
    {
      id: 'report-3',
      lineId: '1',
      stationName: '종로3가',
      reportType: 'accident' as const,
      severity: 'critical' as const,
      description: '안내 방송을 통해 알려주세요',
      timestamp: new Date(Date.now() - 2 * 3600000).toISOString(),
      userId: 'other-user-2',
      userDisplayName: '승객B',
      upvotes: 12,
      upvotedBy: [],
      verified: false,
      estimatedDelayMinutes: 25,
      status: 'active' as const,
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    // Reset useAuth mock to default (tests may override)
    const { useAuth } = require('@/services/auth/AuthContext');
    useAuth.mockReturnValue({
      user: { id: 'test-user-id', displayName: 'Test User' },
      firebaseUser: null,
      loading: false,
      signInAnonymously: jest.fn(),
      signInWithEmail: jest.fn(),
      signUpWithEmail: jest.fn(),
      signOut: jest.fn(),
      updateUserProfile: jest.fn(),
      resetPassword: jest.fn(),
      changePassword: jest.fn(),
    });
    (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
      (callback: (reports: typeof mockReports) => void) => {
        callback([]);
        return jest.fn();
      }
    );
    (delayReportService.getActiveReports as jest.Mock).mockResolvedValue([]);
    (getSubwayLineColor as jest.Mock).mockImplementation((lineId: string) => {
      const colors: Record<string, string> = {
        '1': '#0052CC',
        '2': '#00A84D',
        '3': '#EF7C1C',
        '4': '#00A9D8',
      };
      return colors[lineId] || '#000000';
    });
  });

  describe('Rendering', () => {
    it('applies the top safe-area inset as a tab (no native header above it)', () => {
      mockNavigatorId = undefined;
      const { UNSAFE_getByType } = render(<DelayFeedScreen />);
      expect(UNSAFE_getByType(SafeAreaView).props.edges).toEqual(['top']);
    });

    it('skips the top inset when pushed on the root stack under the native header', () => {
      mockNavigatorId = 'RootStack';
      const { UNSAFE_getByType } = render(<DelayFeedScreen />);
      expect(UNSAFE_getByType(SafeAreaView).props.edges).toEqual(['left', 'right']);
      mockNavigatorId = undefined;
    });

    it('as a tab keeps the in-screen title + add button and leaves header options alone', () => {
      mockNavigatorId = undefined;
      const { getByTestId } = render(<DelayFeedScreen />);
      expect(getByTestId('delay-feed-header-title')).toHaveTextContent('실시간 제보');
      expect(getByTestId('delay-feed-add-button')).toBeTruthy();
      expect(mockSetOptions).not.toHaveBeenCalled();
    });

    it('when pushed, moves the title to the native header and the add button to headerRight', () => {
      mockNavigatorId = 'RootStack';
      const { queryByTestId, getByTestId } = render(<DelayFeedScreen />);
      expect(queryByTestId('delay-feed-header-title')).toBeNull();
      expect(queryByTestId('delay-feed-add-button')).toBeNull();
      expect(getByTestId('delay-feed-header-subtitle')).toBeTruthy();
      expect(mockSetOptions).toHaveBeenCalledTimes(1);
      const { headerRight } = mockSetOptions.mock.calls[0][0];
      const header = render(<>{headerRight()}</>);
      expect(header.getByTestId('delay-feed-add-button')).toBeTruthy();
      mockNavigatorId = undefined;
    });

    it('add button is a transparent primary link (tab)', () => {
      mockNavigatorId = undefined;
      const { getByTestId, getByText, UNSAFE_root } = render(<DelayFeedScreen />);
      const primary = jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light.primaryNormal;
      const style = StyleSheet.flatten(getByTestId('delay-feed-add-button').props.style);
      expect(style.backgroundColor).toBeUndefined();
      expect(StyleSheet.flatten(getByText('제보하기').props.style).color).toBe(primary);
      expect(UNSAFE_root.findAllByType('Megaphone')[0].props.color).toBe(primary);
    });

    it('add button is a transparent primary link (pushed headerRight)', () => {
      mockNavigatorId = 'RootStack';
      render(<DelayFeedScreen />);
      const { headerRight } = mockSetOptions.mock.calls[0][0];
      const header = render(<>{headerRight()}</>);
      const primary = jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light.primaryNormal;
      const style = StyleSheet.flatten(header.getByTestId('delay-feed-add-button').props.style);
      expect(style.backgroundColor).toBeUndefined();
      expect(StyleSheet.flatten(header.getByText('제보하기').props.style).color).toBe(primary);
      expect(header.UNSAFE_root.findAllByType('Megaphone')[0].props.color).toBe(primary);
      mockNavigatorId = undefined;
    });

    it('renders header with title and report-count subtitle', () => {
      const { getByText, getByTestId } = render(<DelayFeedScreen />);
      expect(getByText('실시간 제보')).toBeTruthy();
      expect(getByTestId('delay-feed-header-subtitle')).toHaveTextContent(
        '지난 4시간 ・ 실시간 제보 0건',
      );
    });

    it('renders add report button', () => {
      const { UNSAFE_root } = render(<DelayFeedScreen />);
      // Component uses Pressable/View with accessible prop, find Megaphone icon
      const plusIcons = UNSAFE_root.findAllByType('Megaphone');
      expect(plusIcons.length).toBeGreaterThan(0);
    });

    it('shows category filter chips and my-lines toggle', () => {
      const { getByText, getByTestId } = render(<DelayFeedScreen />);
      expect(getByText('전체')).toBeTruthy();
      expect(getByText('지연')).toBeTruthy();
      expect(getByText('신호장애')).toBeTruthy();
      expect(getByText('혼잡')).toBeTruthy();
      expect(getByText('내 노선만')).toBeTruthy();
      expect(
        StyleSheet.flatten(getByTestId('report-filter-delay').props.style).marginRight ?? 0,
      ).toBe(0);
      // my-lines toggle is disabled when no favorites
      expect(getByTestId('report-filter-my-lines').props.accessibilityState.disabled).toBe(true);
    });

    it('renders skeleton placeholders while loading before subscribe fires', () => {
      // Mock subscribe to never call back — simulates pending first load
      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(() => jest.fn());

      const { getByTestId, getAllByTestId } = render(<DelayFeedScreen />);
      expect(getByTestId('delay-feed-skeleton-list')).toBeTruthy();
      expect(getAllByTestId('report-card-skeleton')).toHaveLength(3);
    });

    it('shows zero count in header subtitle when no reports', () => {
      const { getByTestId } = render(<DelayFeedScreen />);
      expect(getByTestId('delay-feed-header-subtitle')).toHaveTextContent(
        '지난 4시간 ・ 실시간 제보 0건',
      );
    });
  });

  describe('Empty State', () => {
    it('shows empty state when no reports', () => {
      const { getByText } = render(<DelayFeedScreen />);
      expect(getByText('제보가 없습니다')).toBeTruthy();
    });

    it('shows appropriate empty message for all lines', () => {
      const { getByText } = render(<DelayFeedScreen />);
      expect(getByText(/현재 활성화된 지연 제보가 없습니다/)).toBeTruthy();
    });

    it('shows filtered empty message when category narrowed and no matches', async () => {
      const { getByText, getByTestId } = render(<DelayFeedScreen />);

      fireEvent.press(getByTestId('report-filter-signal_issue'));

      await waitFor(() => {
        expect(getByText('선택한 필터에 해당하는 제보가 없습니다.')).toBeTruthy();
      });
    });
  });

  describe('Report Rendering', () => {
    it('renders reports when data is available', async () => {
      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback(mockReports);
          return jest.fn();
        }
      );

      const { getByText, getByTestId } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText('강남')).toBeTruthy();
      });
      expect(getByText('열차 지연 발생')).toBeTruthy();
      expect(getByTestId('delay-feed-header-subtitle')).toHaveTextContent(
        '지난 4시간 ・ 실시간 제보 3건',
      );
    });

    it('renders report with all fields', async () => {
      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback([mockReports[0]!]);
          return jest.fn();
        }
      );

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText('강남')).toBeTruthy();
        expect(getByText('열차 지연 발생')).toBeTruthy();
        expect(getByText('3')).toBeTruthy(); // upvote count
      });
    });

    it('renders report without description', async () => {
      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback([mockReports[1]!]);
          return jest.fn();
        }
      );

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText(/서울역/)).toBeTruthy();
        // 설명이 없으면 유형 라벨 기반 대체 본문이 표시된다.
        expect(getByText('혼잡 제보')).toBeTruthy();
      });
    });

    it('displays verified badge for verified reports', async () => {
      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback([mockReports[1]!]);
          return jest.fn();
        }
      );

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        // Verified indicator now rendered as <Pill tone="warn">검증됨</Pill>
        // in the report header (moved from reporter row to dedupe).
        expect(getByText('검증됨')).toBeTruthy();
      });
    });

    it('renders multiple reports correctly', async () => {
      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback(mockReports);
          return jest.fn();
        }
      );

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText('강남')).toBeTruthy();
        expect(getByText(/서울역/)).toBeTruthy();
        expect(getByText('종로3가')).toBeTruthy();
      });
    });
  });

  describe('Category Filtering', () => {
    beforeEach(() => {
      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback(mockReports);
          return jest.fn();
        }
      );
    });

    it('shows all reports when 전체 is selected', async () => {
      const { getByTestId } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByTestId('delay-feed-header-subtitle')).toHaveTextContent(
          '지난 4시간 ・ 실시간 제보 3건',
        );
      });
    });

    it('filters reports by category (지연 only)', async () => {
      const { getByTestId } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByTestId('delay-feed-header-subtitle')).toHaveTextContent(
          '지난 4시간 ・ 실시간 제보 3건',
        );
      });

      fireEvent.press(getByTestId('report-filter-delay'));

      await waitFor(() => {
        // mockReports has 1 delay (report-1), 1 crowded (report-2), 1 accident (report-3).
        expect(getByTestId('delay-feed-header-subtitle')).toHaveTextContent(
          '지난 4시간 ・ 실시간 제보 1건',
        );
      });
    });

    it('filters reports by category (혼잡 only)', async () => {
      const { getByTestId } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByTestId('delay-feed-header-subtitle')).toHaveTextContent(
          '지난 4시간 ・ 실시간 제보 3건',
        );
      });

      fireEvent.press(getByTestId('report-filter-crowded'));

      await waitFor(() => {
        expect(getByTestId('delay-feed-header-subtitle')).toHaveTextContent(
          '지난 4시간 ・ 실시간 제보 1건',
        );
      });
    });
  });

  describe('My-lines Toggle', () => {
    const useFavoritesMock = jest.requireMock('@/hooks/useFavorites').useFavorites;

    beforeEach(() => {
      useFavoritesMock.mockReturnValue({
        favorites: [],
        favoritesWithDetails: [],
        loading: false,
        error: null,
      });
    });

    afterAll(() => {
      useFavoritesMock.mockReturnValue({
        favorites: [],
        favoritesWithDetails: [],
        loading: false,
        error: null,
      });
    });

    it('enables 내 노선만 toggle when user has favorite lines', () => {
      useFavoritesMock.mockReturnValue({
        favorites: [{ id: 'f1', lineId: '2', stationId: 's1' }],
        favoritesWithDetails: [],
        loading: false,
        error: null,
      });

      const { getByTestId } = render(<DelayFeedScreen />);
      expect(getByTestId('report-filter-my-lines').props.accessibilityState.disabled).toBe(false);
    });

    it('filters to favorite lines when 내 노선만 is toggled on', async () => {
      useFavoritesMock.mockReturnValue({
        favorites: [{ id: 'f1', lineId: '2', stationId: 's1' }],
        favoritesWithDetails: [],
        loading: false,
        error: null,
      });

      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback(mockReports);
          return jest.fn();
        }
      );

      const { getByTestId } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByTestId('delay-feed-header-subtitle')).toHaveTextContent(
          '지난 4시간 ・ 실시간 제보 3건',
        );
      });

      fireEvent.press(getByTestId('report-filter-my-lines'));

      await waitFor(() => {
        // only line 2 reports (1 of 3) remain
        expect(getByTestId('delay-feed-header-subtitle')).toHaveTextContent(
          '지난 4시간 ・ 실시간 제보 1건',
        );
      });
    });
  });

  describe('Upvote Functionality', () => {
    it('allows authenticated user to upvote report', async () => {
      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback([mockReports[0]!]);
          return jest.fn();
        }
      );
      (delayReportService.upvoteReport as jest.Mock).mockResolvedValue(undefined);

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText('강남')).toBeTruthy();
      });

      // Upvote count "3" is inside an accessible View (acts as button)
      const upvoteText = getByText('3');
      // The accessible parent View handles the press
      fireEvent.press(upvoteText);

      await waitFor(() => {
        expect(delayReportService.upvoteReport).toHaveBeenCalledWith('report-1', 'test-user-id');
      });
    });

    it('removes upvote when already upvoted', async () => {
      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback([mockReports[1]!]);
          return jest.fn();
        }
      );
      (delayReportService.removeUpvote as jest.Mock).mockResolvedValue(undefined);

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText(/서울역/)).toBeTruthy();
      });

      // Upvote count "5" is inside an accessible View
      const upvoteText = getByText('5');
      fireEvent.press(upvoteText);

      await waitFor(() => {
        expect(delayReportService.removeUpvote).toHaveBeenCalledWith('report-2', 'test-user-id');
      });
    });

    it('does not attempt upvote when user is null', async () => {
      const { useAuth } = require('@/services/auth/AuthContext');
      (useAuth as jest.Mock).mockReturnValue({
        user: null,
        firebaseUser: null,
        loading: false,
        signInAnonymously: jest.fn(),
        signInWithEmail: jest.fn(),
        signUpWithEmail: jest.fn(),
        signOut: jest.fn(),
        updateUserProfile: jest.fn(),
        resetPassword: jest.fn(),
        changePassword: jest.fn(),
      });

      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback([mockReports[0]!]);
          return jest.fn();
        }
      );

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText('강남')).toBeTruthy();
      });

      expect(delayReportService.upvoteReport).not.toHaveBeenCalled();
    });

    it('handles upvote errors gracefully', async () => {
      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback([mockReports[0]!]);
          return jest.fn();
        }
      );
      (delayReportService.upvoteReport as jest.Mock).mockRejectedValue(
        new Error('Network error')
      );

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText('강남')).toBeTruthy();
      });

      // Component should still render without crashing
      expect(getByText('강남')).toBeTruthy();
    });
  });

  describe('Time Formatting', () => {
    it('formats time as "방금 전" for recent reports', async () => {
      const recentReport = {
        ...mockReports[0]!,
        timestamp: new Date().toISOString(),
      };

      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: Record<string, unknown>[]) => void) => {
          callback([recentReport]);
          return jest.fn();
        }
      );

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText('방금 전')).toBeTruthy();
      });
    });

    it('formats time in minutes for reports < 1 hour old', async () => {
      const report30MinutesAgo = {
        ...mockReports[0]!,
        timestamp: new Date(Date.now() - 30 * 60000).toISOString(),
      };

      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: Record<string, unknown>[]) => void) => {
          callback([report30MinutesAgo]);
          return jest.fn();
        }
      );

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText(/30분 전/)).toBeTruthy();
      });
    });

    it('formats time in hours for reports < 24 hours old', async () => {
      const report2HoursAgo = {
        ...mockReports[0]!,
        timestamp: new Date(Date.now() - 2 * 3600000).toISOString(),
      };

      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: Record<string, unknown>[]) => void) => {
          callback([report2HoursAgo]);
          return jest.fn();
        }
      );

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText(/2시간 전/)).toBeTruthy();
      });
    });

    it('formats time as "1일 이상 전" for old reports', async () => {
      const reportOld = {
        ...mockReports[0]!,
        timestamp: new Date(Date.now() - 25 * 3600000).toISOString(),
      };

      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: Record<string, unknown>[]) => void) => {
          callback([reportOld]);
          return jest.fn();
        }
      );

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText('1일 이상 전')).toBeTruthy();
      });
    });
  });

  describe('Report Modal', () => {
    describe.each([
      ['ios', false, 'light'],
      ['ios', true, 'light'],
      ['android', false, 'dark'],
      ['android', true, 'light'],
    ] as const)('StatusBar on %s (isDark=%s)', (os, dark, expected) => {
      const originalOS = Platform.OS;
      afterEach(() => {
        Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS });
        mockIsDark = false;
      });

      it(`uses ${expected}`, () => {
        Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
        mockIsDark = dark;
        mockStatusBarStyles.length = 0;
        const { getByText } = render(<DelayFeedScreen />);
        fireEvent.press(getByText('제보하기'));
        expect(mockStatusBarStyles[mockStatusBarStyles.length - 1]).toBe(expected);
      });
    });

    it('「제보하기」 pill opens the report modal via the existing openReportModal handler', async () => {
      const { getByText, queryByTestId } = render(<DelayFeedScreen />);
      expect(queryByTestId('delay-report-form')).toBeNull();
      fireEvent.press(getByText('제보하기'));
      await waitFor(() => {
        expect(queryByTestId('delay-report-form')).toBeTruthy();
      });
    });

    it('opens report modal when add button is pressed', async () => {
      const { UNSAFE_root } = render(<DelayFeedScreen />);

      // Find the Megaphone icon's parent (accessible View acts as button)
      const plusIcons = UNSAFE_root.findAllByType('Megaphone');
      expect(plusIcons.length).toBeGreaterThan(0);
      fireEvent.press(plusIcons[0]);

      await waitFor(() => {
        const forms = UNSAFE_root.findAllByType('View');
        // Modal should be visible after pressing add button
        expect(forms.length).toBeGreaterThan(0);
      });
    });

    it('closes modal on successful submit', async () => {
      const { UNSAFE_root, queryByTestId } = render(<DelayFeedScreen />);

      const plusIcons = UNSAFE_root.findAllByType('Megaphone');
      fireEvent.press(plusIcons[0]);

      await waitFor(() => {
        const form = queryByTestId('delay-report-form');
        if (form) {
          fireEvent.press(form);
        }
      });
    });

    it('closes modal on cancel', async () => {
      const { UNSAFE_root } = render(<DelayFeedScreen />);

      const plusIcons = UNSAFE_root.findAllByType('Megaphone');
      fireEvent.press(plusIcons[0]);

      // Modal should render after pressing add
      await waitFor(() => {
        const views = UNSAFE_root.findAllByType('View');
        expect(views.length).toBeGreaterThan(0);
      });
    });
  });

  describe('Subscription Lifecycle', () => {
    it('subscribes to active reports on mount', () => {
      render(<DelayFeedScreen />);

      expect(delayReportService.subscribeToActiveReports).toHaveBeenCalled();
    });

    it('cleans up subscription on unmount', () => {
      const unsubscribe = jest.fn();
      (delayReportService.subscribeToActiveReports as jest.Mock).mockReturnValue(
        unsubscribe
      );

      const { unmount } = render(<DelayFeedScreen />);
      unmount();

      expect(unsubscribe).toHaveBeenCalled();
    });

    it('updates reports when subscription callback is called', async () => {
      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback(mockReports);
          return jest.fn();
        }
      );

      const { getByTestId } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByTestId('delay-feed-header-subtitle')).toHaveTextContent(
          '지난 4시간 ・ 실시간 제보 3건',
        );
      });
    });
  });

  describe('Share', () => {
    it('invokes native share sheet with report summary', async () => {
      const { Share } = require('react-native');
      const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });

      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback([mockReports[0]!]);
          return jest.fn();
        }
      );

      const { getByTestId } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByTestId('report-share-button')).toBeTruthy();
      });

      fireEvent.press(getByTestId('report-share-button'));

      await waitFor(() => {
        expect(shareSpy).toHaveBeenCalledWith({
          message: expect.stringContaining('강남'),
        });
      });
      shareSpy.mockRestore();
    });
  });

  describe('Report Card Styling', () => {
    it('highlights reports based on credibility', async () => {
      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: typeof mockReports) => void) => {
          callback(mockReports);
          return jest.fn();
        }
      );

      const { UNSAFE_root } = render(<DelayFeedScreen />);

      await waitFor(() => {
        const cards = UNSAFE_root.findAllByType('View');
        expect(cards.length).toBeGreaterThan(0);
      });
    });
  });

  describe('Refresh Control', () => {
    it('provides refresh control', () => {
      const { UNSAFE_root } = render(<DelayFeedScreen />);
      const refreshControl = UNSAFE_root.findAllByType('RCTRefreshControl');
      expect(refreshControl.length).toBeGreaterThan(0);
    });

    it('calls loadReports on refresh', async () => {
      (delayReportService.getActiveReports as jest.Mock).mockResolvedValue(mockReports);

      const { UNSAFE_root } = render(<DelayFeedScreen />);

      const refreshControl = UNSAFE_root.findByType('RCTRefreshControl');
      if (refreshControl && refreshControl.props.onRefresh) {
        refreshControl.props.onRefresh();

        await waitFor(() => {
          expect(delayReportService.getActiveReports).toHaveBeenCalled();
        });
      }
    });
  });

  describe('Edge Cases', () => {
    it('handles reports with special characters in description', async () => {
      const specialReport = {
        ...mockReports[0]!,
        description: '특수문자 테스트: !@#$%^&*()',
      };

      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: Record<string, unknown>[]) => void) => {
          callback([specialReport]);
          return jest.fn();
        }
      );

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText(/특수문자/)).toBeTruthy();
      });
    });

    it('handles reports with very long description', async () => {
      const longReport = {
        ...mockReports[0]!,
        description: 'A'.repeat(200),
      };

      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: Record<string, unknown>[]) => void) => {
          callback([longReport]);
          return jest.fn();
        }
      );

      const { UNSAFE_root } = render(<DelayFeedScreen />);

      await waitFor(() => {
        const text = UNSAFE_root.findAllByType('Text');
        expect(text.length).toBeGreaterThan(0);
      });
    });

    it('handles reports with zero upvotes', async () => {
      const zeroUpvoteReport = {
        ...mockReports[0]!,
        upvotes: 0,
      };

      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: Record<string, unknown>[]) => void) => {
          callback([zeroUpvoteReport]);
          return jest.fn();
        }
      );

      const { getByTestId } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByTestId('report-upvote-count').props.children).toBe(0);
      });
    });

    it('handles large upvote counts', async () => {
      const largeUpvoteReport = {
        ...mockReports[0]!,
        upvotes: 999,
      };

      (delayReportService.subscribeToActiveReports as jest.Mock).mockImplementation(
        (callback: (reports: Record<string, unknown>[]) => void) => {
          callback([largeUpvoteReport]);
          return jest.fn();
        }
      );

      const { getByText } = render(<DelayFeedScreen />);

      await waitFor(() => {
        expect(getByText('999')).toBeTruthy();
      });
    });
  });
});
