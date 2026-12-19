/**
 * TrainSelectionScreen — realtime congestion gating (integration, SPEC §5).
 *
 * Renders the REAL SelectableTrainCard. Guards:
 *   (a) service key missing or unsupported line (2·4·5·7 외) → no congestion
 *       section, no empty row, no recommendation, hero does not promise 칸별 혼잡도.
 *   (b) supported line without data (stale >5min → service returns null) →
 *       "실시간 혼잡도 없음" row, never the crowd-only "사용자 제보가 쌓이면…" copy.
 *   (c) loading → no empty row (layout jump guard).
 */
import { appTrainId } from '@/__tests__/congestionTestUtils';
import React from 'react';
import { render } from '@testing-library/react-native';
import TrainSelectionScreen from '../TrainSelectionScreen';
import { useRealtimeTrains } from '@/hooks/useRealtimeTrains';
import { useCongestion } from '@/hooks/useCongestion';

let mockRouteParams: { stationId: string; stationName: string; lineId: string } = {
  stationId: 'gangnam',
  stationName: '강남',
  lineId: '2',
};
const originalKey = process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;

// The screen reads useSafeAreaInsets (edge-to-edge bottom inset); without a
// provider the real hook throws, so stub zero insets.
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('@react-navigation/native', () => ({
  useIsFocused: jest.fn(() => true),
  useNavigation: jest.fn(() => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    canGoBack: jest.fn(() => true),
  })),
  useRoute: jest.fn(() => ({ params: mockRouteParams })),
}));

jest.mock('@/services/theme/themeContext', () => ({
  useTheme: jest.fn(() => ({ isDark: false })),
}));

jest.mock('@/hooks/useRealtimeTrains', () => ({ useRealtimeTrains: jest.fn() }));

jest.mock('@/hooks/useCongestion', () => ({
  useCongestion: jest.fn(() => ({ trainCongestion: null })),
}));

jest.mock('@/services/notification/boardingAlertService', () => ({
  scheduleBoardingAlert: jest.fn(() => Promise.resolve(null)),
}));
jest.mock('@/services/notification/notificationService', () => ({
  notificationService: {
    requestPermissions: jest.fn(() => Promise.resolve({ granted: true })),
  },
}));

// Inline design barrel mock — avoids atom-barrel cascade; Pill wraps in <Text>.
// NOTE: SelectableTrainCard is intentionally NOT mocked here (real card renders
// the placeholder we assert).
jest.mock('@/components/design', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    LineBadge: ({ line }: { line: string }) => <Text>{`line-${line}`}</Text>,
    Pill: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>,
    congFromPct: (pct: number): string =>
      pct < 45 ? 'low' : pct < 70 ? 'mid' : pct < 88 ? 'high' : 'vhigh',
    CONG_TONE: {
      low: { color: '#22C55E', label: '여유' },
      mid: { color: '#F59E0B', label: '보통' },
      high: { color: '#F97316', label: '혼잡' },
      vhigh: { color: '#EF4444', label: '매우 혼잡' },
    },
  };
});

const mockedUseRealtimeTrains = useRealtimeTrains as jest.Mock;
const mockedUseCongestion = useCongestion as jest.Mock;

const upTrain = () => ({
  id: appTrainId('7077'),
  lineId: '2',
  direction: 'up' as const,
  currentStationId: 'X',
  nextStationId: 'Y',
  finalDestination: '잠실',
  status: 'normal',
  arrivalTime: new Date(Date.now() + 120_000),
  delayMinutes: 0,
  lastUpdated: new Date(),
  trainType: 'normal' as const,
});

describe('TrainSelectionScreen — realtime congestion gating', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY = 'test-key';
    mockRouteParams = { stationId: 'gangnam', stationName: '강남', lineId: '2' };
    mockedUseCongestion.mockReturnValue({
      trainCongestion: null,
      loading: false,
      realtimeLoading: false,
      realtimeStatus: 'notMeasured',
    });
    mockedUseRealtimeTrains.mockReturnValue({
      trains: [upTrain()],
      loading: false,
      error: null,
      refetch: jest.fn(),
    });
  });

  afterAll(() => {
    if (originalKey === undefined) delete process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;
    else process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY = originalKey;
  });

  it('(b) supported line, answered without the train → "측정 열차 아님" caption (no crowd copy)', () => {
    const { getByTestId, getByText, queryByText } = render(<TrainSelectionScreen />);
    expect(getByTestId('train-selection-card-0-congestion-empty')).toHaveTextContent('이 열차는 혼잡도 측정 열차가 아니에요');
    expect(queryByText('실시간 혼잡도 없음')).toBeNull();
    expect(queryByText(/사용자 제보가 쌓이면/)).toBeNull();
    expect(getByText('탑승할 열차를 선택하면 칸별 혼잡도를 안내해 드려요')).toBeTruthy();
  });

  it('(c) realtime first response pending → no empty row even after Firestore answered (D2)', () => {
    mockedUseCongestion.mockReturnValue({
      trainCongestion: null,
      loading: false,
      realtimeLoading: true,
      realtimeStatus: 'unavailable',
    });
    const { queryByTestId } = render(<TrainSelectionScreen />);
    expect(queryByTestId('train-selection-card-0-congestion-empty')).toBeNull();
    expect(queryByTestId('train-selection-card-0-congestion')).toBeNull();
  });

  it('(b) realtime answered without the train while Firestore never called back (offline) → caption (D2)', () => {
    mockedUseCongestion.mockReturnValue({
      trainCongestion: null,
      loading: true,
      realtimeLoading: false,
      realtimeStatus: 'notMeasured',
    });
    const { getByTestId } = render(<TrainSelectionScreen />);
    expect(getByTestId('train-selection-card-0-congestion-empty')).toBeTruthy();
  });

  it('API error (realtime unavailable) → no caption, never "측정 열차 아님"', () => {
    mockedUseCongestion.mockReturnValue({
      trainCongestion: null,
      loading: false,
      realtimeLoading: false,
      realtimeStatus: 'unavailable',
    });
    const { queryByTestId, queryByText } = render(<TrainSelectionScreen />);
    expect(queryByTestId('train-selection-card-0-congestion-empty')).toBeNull();
    expect(queryByText('이 열차는 혼잡도 측정 열차가 아니에요')).toBeNull();
  });

  it('(a) service key missing → no congestion section, row or recommendation; no subscription', () => {
    delete process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;
    const { queryByTestId, getByText, queryByText } = render(<TrainSelectionScreen />);
    expect(queryByTestId('train-selection-card-0-congestion')).toBeNull();
    expect(queryByTestId('train-selection-card-0-congestion-empty')).toBeNull();
    expect(queryByTestId('train-selection-card-0-recommendation')).toBeNull();
    expect(getByText('탑승할 열차를 선택하면 도착 시간과 30초 전 알림을 안내해 드려요')).toBeTruthy();
    expect(queryByText('탑승할 열차를 선택하면 칸별 혼잡도를 안내해 드려요')).toBeNull();
    expect(mockedUseCongestion).toHaveBeenCalledWith(expect.objectContaining({ autoSubscribe: false }));
  });

  it('(a) unsupported line (수인분당 선릉) → no congestion DOM even if a crowd summary exists', () => {
    mockRouteParams = { stationId: 'seolleung', stationName: '선릉', lineId: '수인분당선' };
    mockedUseRealtimeTrains.mockReturnValue({
      trains: [{ ...upTrain(), lineId: '수인분당선' }],
      loading: false,
      error: null,
      refetch: jest.fn(),
    });
    const { queryByTestId } = render(<TrainSelectionScreen />);
    expect(queryByTestId('train-selection-card-0-congestion')).toBeNull();
    expect(queryByTestId('train-selection-card-0-congestion-empty')).toBeNull();
    expect(queryByTestId('train-selection-card-0-congestion-source')).toBeNull();
  });

  it('still shows the selected train arrival time in the CTA (feature works without congestion)', () => {
    delete process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;
    const { getByTestId } = render(<TrainSelectionScreen />);
    expect(getByTestId('train-selection-cta-eta')).toBeTruthy();
  });
});
