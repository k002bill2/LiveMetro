/**
 * StationDetailScreen — 환승역 노선 전환 (선릉 2호선 ↔ 수인분당선).
 */
import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import StationDetailScreen from '../StationDetailScreen';
import { useRoute } from '@react-navigation/native';
import { useRealtimeTrains } from '@/hooks/useRealtimeTrains';
import { usePublicDataForStation } from '@/hooks/usePublicData';
import { mapCacheService } from '@/services/map/mapCacheService';
import { useAutoCommuteLog } from '@/hooks/useAutoCommuteLog';
import { useFavorites } from '@/hooks/useFavorites';
import * as stationsDataService from '@/services/data/stationsDataService';
import { findStationCdByNameAndLine } from '@/services/data/stationsDataService';
import { normalizeSeoulLineId } from '@/utils/formatUtils';

const mockNavigate = jest.fn();
const mockTimetableProps: {
  lineId: string;
  direction: string;
  onSwitchDirection?: (next: 'up' | 'down') => void;
}[] = [];
const mockTimetableMounts: string[] = [];
const lastTimetable = (): {
  lineId?: string;
  direction?: string;
  onSwitchDirection?: (next: 'up' | 'down') => void;
} =>
  mockTimetableProps[mockTimetableProps.length - 1] ?? {};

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
  useRoute: jest.fn(),
}));
jest.mock('@/services/theme/themeContext', () => ({
  useTheme: jest.fn(() => ({ isDark: false })),
}));
jest.mock('@/hooks/useRealtimeTrains', () => ({ useRealtimeTrains: jest.fn() }));
jest.mock('@/hooks/useCongestion', () => ({
  useCongestion: jest.fn(() => ({ trainCongestion: null, loading: false })),
}));
jest.mock('@/hooks/usePublicData', () => ({
  usePublicDataForStation: jest.fn(() => ({ accessibility: null, exitInfo: [], alerts: [], loading: false })),
}));
jest.mock('@/hooks/useFavorites', () => ({
  useFavorites: jest.fn(() => ({ isFavorite: jest.fn(() => false), toggleFavorite: jest.fn() })),
}));
jest.mock('@/hooks/useAutoCommuteLog', () => ({ useAutoCommuteLog: jest.fn() }));
jest.mock('@/hooks/useWeatherAlert', () => ({ useWeatherAlert: jest.fn(() => null) }));
jest.mock('@/services/map/mapCacheService', () => ({
  mapCacheService: { searchStations: jest.fn() },
}));
jest.mock('@/components/common/AlertBanner', () => {
  const { View } = jest.requireActual('react-native');
  return { AlertBanner: ({ testID }: { testID?: string }) => <View testID={testID} /> };
});
jest.mock('@/components/station/StationTimetableSection', () => {
  const { View } = jest.requireActual('react-native');
  const { useEffect } = jest.requireActual('react');
  return {
    StationTimetableSection: (props: {
      lineId: string;
      direction: string;
      onSwitchDirection?: (next: 'up' | 'down') => void;
      testID?: string;
    }) => {
      useEffect(() => {
        mockTimetableMounts.push(props.lineId);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      mockTimetableProps.push({
        lineId: props.lineId,
        direction: props.direction,
        onSwitchDirection: props.onSwitchDirection,
      });
      return <View testID={props.testID} />;
    },
  };
});

const mockedUseRoute = useRoute as jest.Mock;
const mockedUseRealtimeTrains = useRealtimeTrains as jest.Mock;
const mockedUsePublicData = usePublicDataForStation as jest.Mock;
const mockedSearchStations = mapCacheService.searchStations as jest.Mock;

const buildTrain = (id: string, lineId: string, direction: 'up' | 'down', finalDestination: string) => ({
  id,
  lineId,
  direction,
  currentStationId: 'X',
  nextStationId: 'Y',
  finalDestination,
  status: 'normal',
  arrivalTime: new Date(Date.now() + 120_000),
  delayMinutes: 0,
  lastUpdated: new Date(),
});

// React.memo 화면 — 실제 앱은 route context 변경으로 재렌더되지만 테스트의 mocked
// useRoute는 context가 아니므로 prop을 바꿔 memo를 통과시킨다.
const RerenderableScreen = StationDetailScreen as unknown as React.FC<{ routeKey?: number }>;

const seolleungMeta = { id: '224', name: '선릉', nameEn: 'Seolleung', lineIds: ['2', '분당'], coordinates: { x: 0, y: 0 } };

const renderSeolleung = async () => {
  const utils = render(<StationDetailScreen />);
  await act(async () => {
    await Promise.resolve();
  });
  return utils;
};

describe('StationDetailScreen — transfer line switch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTimetableProps.length = 0;
    mockTimetableMounts.length = 0;
    mockedUseRoute.mockReturnValue({ params: { stationId: '0220', stationName: '선릉', lineId: '2' } });
    mockedSearchStations.mockResolvedValue([seolleungMeta]);
    mockedUseRealtimeTrains.mockReturnValue({
      trains: [
        buildTrain('l2-up', '1002', 'up', '성수'),
        buildTrain('bd-up', '1075', 'up', '왕십리'),
        buildTrain('bd-down', '1075', 'down', '인천'),
      ],
      loading: false,
      error: null,
      refetch: jest.fn(),
    });
  });

  it('renders the line badges as tabs with the route line selected', async () => {
    const { getByTestId } = await renderSeolleung();
    expect(getByTestId('station-detail-header-line-tab-0').props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );
    expect(getByTestId('station-detail-header-line-tab-1').props.accessibilityState).toEqual(
      expect.objectContaining({ selected: false }),
    );
    expect(getByTestId('station-detail-header-line-tab-1').props.accessibilityLabel).toBe('수인분당선 선택');
  });

  it('switching to 수인분당선 filters arrivals, timetable lineId, alerts and navigation to that line', async () => {
    const { getByTestId, getByText, queryByText } = await renderSeolleung();
    expect(getByText('성수 방면')).toBeTruthy();
    expect(lastTimetable().lineId).toBe('2');

    fireEvent.press(getByTestId('station-detail-header-line-tab-1'));

    expect(queryByText('성수 방면')).toBeNull();
    expect(getByText('왕십리 방면')).toBeTruthy();
    expect(lastTimetable().lineId).toBe('수인분당선');
    expect(mockedUsePublicData).toHaveBeenLastCalledWith(
      '선릉',
      expect.objectContaining({ lineName: '수인분당선' }),
    );
    expect(getByTestId('station-detail-header-line-tab-1').props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );

    fireEvent.press(getByTestId('station-detail-train-position'));
    expect(mockNavigate).toHaveBeenCalledWith('TrainPosition', expect.objectContaining({ lineId: '수인분당선' }));
    fireEvent.press(getByTestId('station-detail-train-select'));
    expect(mockNavigate).toHaveBeenCalledWith('TrainSelection', expect.objectContaining({ lineId: '수인분당선' }));
  });

  // 시간표 섹션 내부 상태(방면 필터·펼침·스케줄)가 이전 노선 값으로 남지 않도록
  // 노선 전환 시 섹션을 새로 마운트한다.
  it('remounts the timetable section on line switch so 2호선 filter state does not leak', async () => {
    const { getByTestId } = await renderSeolleung();
    fireEvent.press(getByTestId('station-detail-header-line-tab-1'));
    expect(mockTimetableMounts).toEqual(['2', '수인분당선']);
    // 탭 전환은 이동이 아니므로 출퇴근 자동 로깅은 route 노선 그대로.
    expect(useAutoCommuteLog).toHaveBeenLastCalledWith(expect.objectContaining({ lineId: '2' }));
  });

  it('wires the timetable terminal-station switch to the screen direction (종착역 반대 방향 보기)', async () => {
    await renderSeolleung();
    expect(lastTimetable().direction).toBe('up');
    expect(typeof lastTimetable().onSwitchDirection).toBe('function');

    act(() => {
      lastTimetable().onSwitchDirection?.('down');
    });

    expect(lastTimetable().direction).toBe('down');
  });

  it('resets a manually selected direction when the line changes', async () => {
    const { getByTestId, getByText } = await renderSeolleung();
    fireEvent.press(getByTestId('station-detail-direction-down'));
    expect(lastTimetable().direction).toBe('down');

    fireEvent.press(getByTestId('station-detail-header-line-tab-1'));

    expect(lastTimetable().direction).toBe('up');
    expect(getByText('왕십리 방면')).toBeTruthy();
  });

  it('prepends the route line when station meta does not list it', async () => {
    mockedSearchStations.mockResolvedValue([{ ...seolleungMeta, lineIds: ['분당'] }]);
    const { getByTestId } = await renderSeolleung();
    expect(getByTestId('station-detail-header-line-tab-0').props.accessibilityLabel).toBe('2호선 선택');
    expect(getByTestId('station-detail-header-line-tab-0').props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );
  });

  it('resets the selected line to the new route lineId on navigation', async () => {
    const utils = await renderSeolleung();
    fireEvent.press(utils.getByTestId('station-detail-header-line-tab-1'));
    expect(lastTimetable().lineId).toBe('수인분당선');

    mockedUseRoute.mockReturnValue({ params: { stationId: '0222', stationName: '강남', lineId: '2' } });
    mockedSearchStations.mockResolvedValue([]);
    utils.rerender(<RerenderableScreen routeKey={2} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(lastTimetable().lineId).toBe('2');
  });

  // FIX1-P1: mapCacheService 메타는 예시 10개 역뿐 — 환승 노선은 번들 역 데이터에서.
  it('derives transfer lines from bundled station data when mapCache meta lacks them (강남)', async () => {
    mockedUseRoute.mockReturnValue({ params: { stationId: '0222', stationName: '강남', lineId: '2' } });
    mockedSearchStations.mockResolvedValue([{ ...seolleungMeta, id: '222', name: '강남', lineIds: ['2'] }]);
    const { getByTestId } = await renderSeolleung();
    expect(getByTestId('station-detail-header-line-tab-0').props.accessibilityLabel).toBe('2호선 선택');
    expect(getByTestId('station-detail-header-line-tab-1').props.accessibilityLabel).toBe('신분당선 선택');
  });

  it('renders a single non-interactive badge for a single-line station (역삼)', async () => {
    mockedUseRoute.mockReturnValue({ params: { stationId: '0221', stationName: '역삼', lineId: '2' } });
    mockedSearchStations.mockResolvedValue([]);
    const { getByTestId, queryByTestId } = await renderSeolleung();
    expect(getByTestId('station-detail-header-line-0')).toBeTruthy();
    expect(queryByTestId('station-detail-header-line-tab-0')).toBeNull();
    expect(queryByTestId('station-detail-header-line-1')).toBeNull();
  });

  // FIX1-P2: 즐겨찾기 id는 변경 전 계산(normalizeSeoulLineId(lineId))을 그대로 써야
  // 기존 사용자 즐겨찾기가 풀리지 않는다.
  it.each([
    ['2', '0220'],
    ['분당', 'legacy-seolleung'],
  ])('keeps the pre-switch favorite id for route lineId %s', async (routeLineId, expectedId) => {
    const isFavorite = jest.fn(() => false);
    (useFavorites as jest.Mock).mockReturnValue({ isFavorite, toggleFavorite: jest.fn() });
    mockedUseRoute.mockReturnValue({ params: { stationId: 'legacy-seolleung', stationName: '선릉', lineId: routeLineId } });
    await renderSeolleung();
    const legacyId =
      findStationCdByNameAndLine('선릉', normalizeSeoulLineId(routeLineId)) ?? 'legacy-seolleung';
    expect(legacyId).toBe(expectedId);
    expect(isFavorite).toHaveBeenLastCalledWith(expectedId);
  });

  // FIX2 P2-B: 이미 선택된 탭 재선택은 무동작 — 비정규 route lineId가 canonical로
  // 바뀌면서 즐겨찾기 키·시간표·방향이 바뀌면 안 된다.
  it.each(['분당', '02호선', '1002'])(
    're-pressing the already selected tab is a no-op for route lineId %s',
    async (routeLineId) => {
      const isFavorite = jest.fn(() => false);
      (useFavorites as jest.Mock).mockReturnValue({ isFavorite, toggleFavorite: jest.fn() });
      mockedUseRoute.mockReturnValue({ params: { stationId: 'legacy-seolleung', stationName: '선릉', lineId: routeLineId } });
      const { getByTestId } = await renderSeolleung();
      fireEvent.press(getByTestId('station-detail-direction-down'));
      const keyBefore = (isFavorite.mock.calls as unknown as string[][]).slice(-1)[0]?.[0];
      const mountsBefore = [...mockTimetableMounts];

      fireEvent.press(getByTestId('station-detail-header-line-tab-0'));

      expect(isFavorite).toHaveBeenLastCalledWith(keyBefore);
      expect(mockTimetableMounts).toEqual(mountsBefore);
      expect(lastTimetable().direction).toBe('down');
    },
  );

  // FIX2 P3-B: TrainSelection/TrainPosition은 정규 노선 id를 받는다(탭 미조작 시에도).
  it('navigates with the canonical line id even before any tab press (route 분당)', async () => {
    mockedUseRoute.mockReturnValue({ params: { stationId: 'legacy-seolleung', stationName: '선릉', lineId: '분당' } });
    const { getByTestId } = await renderSeolleung();
    fireEvent.press(getByTestId('station-detail-train-select'));
    expect(mockNavigate).toHaveBeenCalledWith('TrainSelection', expect.objectContaining({ lineId: '수인분당선' }));
    fireEvent.press(getByTestId('station-detail-train-position'));
    expect(mockNavigate).toHaveBeenCalledWith('TrainPosition', expect.objectContaining({ lineId: '수인분당선' }));
  });

  // FIX2 P3-A: route 노선이 아닌 탭에서 station_cd 조회가 실패하면 route stationId를
  // 공유하지 않고 노선 포함 키를 쓴다. route 노선 탭은 기존 폴백(stationId) 유지.
  it('uses a line-scoped favorite key on a non-route tab when station_cd lookup fails', async () => {
    const spy = jest
      .spyOn(stationsDataService, 'findStationCdByNameAndLine')
      .mockImplementation(() => null);
    try {
      const isFavorite = jest.fn(() => false);
      (useFavorites as jest.Mock).mockReturnValue({ isFavorite, toggleFavorite: jest.fn() });
      mockedUseRoute.mockReturnValue({ params: { stationId: 'legacy-seolleung', stationName: '선릉', lineId: '2' } });
      const { getByTestId } = await renderSeolleung();
      expect(isFavorite).toHaveBeenLastCalledWith('legacy-seolleung');

      fireEvent.press(getByTestId('station-detail-header-line-tab-1'));
      expect(isFavorite).toHaveBeenLastCalledWith('선릉-수인분당선');

      fireEvent.press(getByTestId('station-detail-header-line-tab-0'));
      expect(isFavorite).toHaveBeenLastCalledWith('legacy-seolleung');
    } finally {
      spy.mockRestore();
    }
  });
});
