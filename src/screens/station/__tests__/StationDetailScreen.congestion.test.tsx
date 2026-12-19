/**
 * StationDetailScreen — realtime congestion per arrival card (coverage ★B).
 * (a) unsupported line → no API call, no congestion row; (c) realtime
 * pending → no caption (layout jump guard); (b) answered without the train →
 * "측정 열차 아님" caption; API error → no caption; 산곡 재현: one line call,
 * bars only on the measured train.
 */
import React from 'react';
import { liveSnapshot } from '@/__tests__/congestionTestUtils';
import { act, render, waitFor } from '@testing-library/react-native';
import StationDetailScreen from '../StationDetailScreen';
import { useRoute } from '@react-navigation/native';
import { useRealtimeTrains } from '@/hooks/useRealtimeTrains';
import { useCongestion } from '@/hooks/useCongestion';
import { mapCacheService } from '@/services/map/mapCacheService';
import {
  __resetCongestionApiStateForTests,
  fetchLineCongestion,
} from '@/services/api/seoulMetroCongestionApi';
import { CongestionLevel, RealtimeTrainCongestion } from '@/models/congestion';
import { clearBoardingSelection } from '@/services/train/boardingSelectionStore';

const mockNavigate = jest.fn();

// 운행 종료 판정은 데이터 소스 모드에 따라 갈린다 — .env 값과 무관하게 서버 모드(기본)로 고정.
jest.mock('@/services/arrival/arrivalSource', () => ({
  getArrivalSource: jest.fn(() => 'server'),
}));

jest.mock('@react-navigation/native', () => ({
  useIsFocused: jest.fn(() => true),
  useNavigation: jest.fn(() => ({
    navigate: mockNavigate,
    push: jest.fn(),
    goBack: jest.fn(),
    canGoBack: jest.fn(() => true),
  })),
  useRoute: jest.fn(() => ({
    params: { stationId: 'gangnam', stationName: '강남', lineId: '2' },
  })),
}));

jest.mock('@/services/theme/themeContext', () => ({
  useTheme: jest.fn(() => ({ isDark: false })),
}));

jest.mock('@/hooks/useRealtimeTrains', () => ({
  useRealtimeTrains: jest.fn(() => ({
    trains: [],
    loading: false,
    error: null,
    refetch: jest.fn(),
  })),
}));

jest.mock('@/services/api/seoulMetroCongestionApi', () => ({
  ...jest.requireActual('@/services/api/seoulMetroCongestionApi'),
  fetchLineCongestion: jest.fn(),
}));

jest.mock('@/hooks/useCongestion', () => ({
  useCongestion: jest.fn(() => ({
    trainCongestion: null,
    submitReport: jest.fn(),
    submitting: false,
  })),
}));

jest.mock('@/hooks/usePublicData', () => ({
  usePublicDataForStation: jest.fn(() => ({
    accessibility: null,
    exitInfo: [],
    alerts: [],
    loading: false,
  })),
}));

jest.mock('@/hooks/useFavorites', () => ({
  useFavorites: jest.fn(() => ({
    isFavorite: jest.fn(() => false),
    toggleFavorite: jest.fn(),
  })),
}));

// useAutoCommuteLog는 useAuth/useFavorites 의존성이 있어 별도 provider 셋업이
// 필요. 본 화면 테스트는 commute 로깅과 무관하므로 no-op으로 mock.
jest.mock('@/hooks/useAutoCommuteLog', () => ({
  useAutoCommuteLog: jest.fn(),
}));

// useWeatherAlert는 weatherService/useLocation 의존성. 본 화면 테스트는
// weather alert 자체를 검증하지 않으므로 null 반환으로 mock — 기존 alerts
// 배열 흐름이 변하지 않음을 보장.
jest.mock('@/hooks/useWeatherAlert', () => ({
  useWeatherAlert: jest.fn(() => null),
}));

jest.mock('@/services/map/mapCacheService', () => ({
  mapCacheService: {
    searchStations: jest.fn(),
  },
}));

jest.mock('@/components/common/AlertBanner', () => {
  const { View } = jest.requireActual('react-native');
  return {
    AlertBanner: ({ testID }: { testID?: string }) => <View testID={testID} />,
  };
});

const mockedUseRealtimeTrains = useRealtimeTrains as jest.Mock;
const mockedUseCongestion = useCongestion as jest.Mock;
const mockedSearchStations = mapCacheService.searchStations as jest.Mock;
const mockedFetchLine = fetchLineCongestion as jest.MockedFunction<typeof fetchLineCongestion>;
const NOT_MEASURED = '이 열차는 혼잡도 측정 열차가 아니에요';
const originalKey = process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;

const train = (lineId: string, id = '2145', minutesAway = 2) => ({
  id,
  lineId,
  direction: 'up' as const,
  currentStationId: 'X',
  nextStationId: 'Y',
  finalDestination: '종점',
  status: 'normal',
  arrivalTime: new Date(Date.now() + minutesAway * 60_000),
  delayMinutes: 0,
  lastUpdated: new Date(),
});

const renderLine = (lineId: string, ids: readonly string[] = ['2145']) => {
  (useRoute as jest.Mock).mockReturnValue({
    params: { stationId: 'st', stationName: '테스트역', lineId },
  });
  mockedUseRealtimeTrains.mockReturnValue({
    trains: ids.map((id, idx) => train(lineId, id, 2 + idx * 4)),
    loading: false,
    error: null,
    refetch: jest.fn(),
  });
  return render(<StationDetailScreen />);
};

describe('StationDetailScreen — realtime congestion gating', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY = 'test-key';
    clearBoardingSelection();
    mockedSearchStations.mockImplementation(() => new Promise(() => {}));
    mockedUseCongestion.mockReturnValue({ trainCongestion: null, loading: false, realtimeLoading: false });
    __resetCongestionApiStateForTests();
    mockedFetchLine.mockReset();
    mockedFetchLine.mockResolvedValue(liveSnapshot([]));
  });

  afterAll(() => {
    if (originalKey === undefined) delete process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;
    else process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY = originalKey;
  });

  it('(a) unsupported line (8호선) → no API call and no congestion row (D5)', async () => {
    const { getByTestId, queryByTestId, queryByText } = renderLine('8');
    expect(getByTestId('station-detail-arrival-0')).toBeTruthy();
    expect(mockedUseCongestion).toHaveBeenCalledWith(
      expect.objectContaining({ autoSubscribe: false, includeRealtime: false })
    );
    await waitFor(() => expect(mockedFetchLine).not.toHaveBeenCalled());
    expect(queryByTestId('station-detail-arrival-0-congestion')).toBeNull();
    expect(queryByTestId('station-detail-arrival-0-congestion-empty')).toBeNull();
    expect(queryByText(NOT_MEASURED)).toBeNull();
  });

  it('(c) supported line, realtime pending → no caption on any card (D2)', () => {
    mockedFetchLine.mockImplementation(() => new Promise(() => undefined));
    const { queryByTestId, queryAllByText } = renderLine('2', ['2145', '2146']);
    expect(queryByTestId('station-detail-arrival-0-congestion-empty')).toBeNull();
    expect(queryAllByText(NOT_MEASURED)).toHaveLength(0);
  });

  it('(b) supported line, answered without the train → one-line "측정 열차 아님" caption', async () => {
    const { findByTestId, getByLabelText, queryByText } = renderLine('2');
    const caption = await findByTestId('station-detail-arrival-0-congestion-empty');
    expect(caption).toHaveTextContent(NOT_MEASURED);
    expect(getByLabelText(NOT_MEASURED)).toBeTruthy();
    expect(queryByText('실시간 혼잡도 없음')).toBeNull();
  });

  it('API error → no caption (an error is never shown as "측정 열차 아님")', async () => {
    mockedFetchLine.mockResolvedValue(null);
    const { queryAllByText, queryByTestId } = renderLine('2', ['2145', '2146']);
    await waitFor(() => expect(mockedFetchLine).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(queryAllByText(NOT_MEASURED)).toHaveLength(0);
    expect(queryByTestId('station-detail-arrival-0-congestion')).toBeNull();
  });

  it('산곡 재현: 7114 없음 / 7077 있음 / 7081 없음 → bars 1·captions 2, one line call', async () => {
    const measured7077: RealtimeTrainCongestion = {
      lineId: '7',
      trainNo: '7077',
      rawTrainNo: '7077',
      direction: 'up',
      nowStationName: '부평구청',
      nowStationCode: '2761',
      nextStationName: '산곡',
      cars: [
        { carNumber: 1, rate: 34, level: CongestionLevel.LOW },
        { carNumber: 2, rate: 58, level: CongestionLevel.MODERATE },
      ],
      observedAt: new Date(Date.now() - 30_000),
    };
    mockedFetchLine.mockResolvedValue(liveSnapshot([measured7077]));
    const { findByTestId, queryByTestId, getAllByText } = renderLine('7', ['7114', '7077', '7081']);
    expect(await findByTestId('station-detail-arrival-1-congestion')).toBeTruthy();
    expect(queryByTestId('station-detail-arrival-0-congestion')).toBeNull();
    expect(queryByTestId('station-detail-arrival-2-congestion')).toBeNull();
    expect(queryByTestId('station-detail-arrival-0-congestion-empty')).toBeTruthy();
    expect(queryByTestId('station-detail-arrival-1-congestion-empty')).toBeNull();
    expect(queryByTestId('station-detail-arrival-2-congestion-empty')).toBeTruthy();
    expect(getAllByText(NOT_MEASURED)).toHaveLength(2);
    expect(mockedFetchLine).toHaveBeenCalledTimes(1);
    expect(mockedFetchLine).toHaveBeenCalledWith('7');
  });
});
