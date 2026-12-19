/**
 * StationDetailScreen — realtime congestion gating at screen level (QA D2·D5).
 * (a) unsupported line → no subscription, no congestion row; (c) realtime
 * pending → no empty row (layout jump guard); (b) realtime answered null → row.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import StationDetailScreen from '../StationDetailScreen';
import { useRoute } from '@react-navigation/native';
import { useRealtimeTrains } from '@/hooks/useRealtimeTrains';
import { useCongestion } from '@/hooks/useCongestion';
import { mapCacheService } from '@/services/map/mapCacheService';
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
const originalKey = process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;

const train = (lineId: string) => ({
  id: 't1',
  lineId,
  direction: 'up' as const,
  currentStationId: 'X',
  nextStationId: 'Y',
  finalDestination: '종점',
  status: 'normal',
  arrivalTime: new Date(Date.now() + 2 * 60_000),
  delayMinutes: 0,
  lastUpdated: new Date(),
});

const renderLine = (lineId: string) => {
  (useRoute as jest.Mock).mockReturnValue({
    params: { stationId: 'st', stationName: '테스트역', lineId },
  });
  mockedUseRealtimeTrains.mockReturnValue({
    trains: [train(lineId)],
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
  });

  afterAll(() => {
    if (originalKey === undefined) delete process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY;
    else process.env.EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY = originalKey;
  });

  it('(a) unsupported line (8호선) → no subscription and no congestion row (D5)', () => {
    const { getByTestId, queryByTestId, queryByText } = renderLine('8');
    expect(getByTestId('station-detail-arrival-0')).toBeTruthy();
    expect(mockedUseCongestion).toHaveBeenCalledWith(
      expect.objectContaining({ autoSubscribe: false })
    );
    expect(queryByTestId('station-detail-arrival-0-congestion')).toBeNull();
    expect(queryByTestId('station-detail-arrival-0-congestion-empty')).toBeNull();
    expect(queryByText('실시간 혼잡도 없음')).toBeNull();
  });

  it('(c) supported line, realtime pending (Firestore already answered) → no empty row (D2)', () => {
    mockedUseCongestion.mockReturnValue({ trainCongestion: null, loading: false, realtimeLoading: true });
    const { queryByTestId } = renderLine('2');
    expect(queryByTestId('station-detail-arrival-0-congestion-empty')).toBeNull();
  });

  it('(b) supported line, realtime answered null while Firestore is silent → empty row (D2)', () => {
    mockedUseCongestion.mockReturnValue({ trainCongestion: null, loading: true, realtimeLoading: false });
    const { getByTestId } = renderLine('2');
    expect(getByTestId('station-detail-arrival-0-congestion-empty')).toBeTruthy();
  });
});
