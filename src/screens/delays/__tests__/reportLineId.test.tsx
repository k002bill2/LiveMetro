/**
 * lineId is client-written. A report whose lineId is an Object.prototype key
 * used to resolve to a built-in instead of "unknown line" and crash every
 * screen that badges it. Runs the real service conversion and real LineBadge.
 */
import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { getDocs, onSnapshot } from 'firebase/firestore';
import { DelayFeedScreen } from '@/screens/delays/DelayFeedScreen';
import { ReportDetailScreen } from '@/screens/delays/ReportDetailScreen';
import { ReportFeedbackScreen } from '@/screens/delays/ReportFeedbackScreen';
import { delayReportService } from '@/services/delay/delayReportService';
import { DelayReport } from '@/models/delayReport';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), getId: () => undefined }),
  useFocusEffect: () => undefined,
}));
jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u-me', displayName: '나' } }),
}));
jest.mock('@/hooks/useFavorites', () => ({ useFavorites: () => ({ favorites: [] }) }));
jest.mock('@/services/theme', () => ({
  useSemanticTokens: () => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light,
  useTheme: () => ({ isDark: false }),
}));
jest.mock('@/components/delays/DelayReportForm', () => ({ DelayReportForm: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('@/services/delay/reportCommentService', () => ({
  reportCommentService: { listComments: jest.fn().mockResolvedValue([]) },
}));
jest.mock('@/services/firebase/config', () => ({ firestore: {} }));
jest.mock('firebase/firestore', () => ({
  collection: jest.fn(),
  query: jest.fn(),
  where: jest.fn(),
  orderBy: jest.fn(),
  limit: jest.fn(),
  getDocs: jest.fn(),
  onSnapshot: jest.fn(),
  Timestamp: { fromDate: (date: Date) => ({ toDate: () => date }) },
}));

const reportDoc = (id: string, stationName: string, lineId: string) => ({
  id,
  data: () => ({
    userId: 'u-1',
    userDisplayName: '익명',
    lineId,
    stationId: '0222',
    stationName,
    reportType: 'delay',
    severity: 'medium',
    description: '',
    estimatedDelayMinutes: null,
    direction: null,
    timestamp: { toDate: () => new Date() },
    updatedAt: { toDate: () => new Date() },
    upvotes: 0,
    upvotedBy: [],
    verified: false,
    active: true,
  }),
});

// 'zzz' is the control: an unregistered line already renders without a badge.
describe.each(['constructor', '__proto__', 'toString', 'zzz'])('lineId가 %s인 제보', lineId => {
  const docs = [
    reportDoc('odd-1', '이상역', lineId),
    reportDoc('odd-2', '관련역', lineId),
    reportDoc('good', '강남', '2'),
  ];

  const firstReport = async (): Promise<DelayReport> => {
    const [report] = await delayReportService.getActiveReports();
    if (!report) throw new Error('report was filtered out');
    return report;
  };

  beforeEach(() => {
    jest.mocked(getDocs).mockResolvedValue({ docs } as never);
    jest.mocked(onSnapshot).mockImplementation(((_query: unknown, next: (snapshot: unknown) => void) => {
      next({ docs });
      return jest.fn();
    }) as never);
  });

  it('피드에 다른 제보와 함께 표시된다', () => {
    render(<DelayFeedScreen />);
    expect(screen.getByText('이상역')).toBeTruthy();
    expect(screen.getByText('강남')).toBeTruthy();
    expect(screen.getByTestId('line-badge-2')).toBeTruthy();
  });

  it('상세 화면과 관련 제보가 표시된다', async () => {
    render(<ReportDetailScreen report={await firstReport()} />);
    expect(await screen.findByTestId('related-odd-2')).toBeTruthy();
    expect(screen.getByText(`#${lineId}호선`)).toBeTruthy();
  });

  it('반응 화면이 표시된다', async () => {
    render(<ReportFeedbackScreen report={await firstReport()} />);
    expect(await screen.findByTestId('comments-empty')).toBeTruthy();
    expect(screen.getByText('이상역')).toBeTruthy();
  });
});
