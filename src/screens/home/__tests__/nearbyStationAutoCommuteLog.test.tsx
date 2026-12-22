/**
 * GPS로 찾은 「주변 역」 카드로 통근역 상세를 열어도 commuteLogs에 쓰지 않는다.
 * 홈 → 실제 StackRouter → 역 상세 → useAutoCommuteLog → commuteLogService를 실제
 * 코드로 연결하고, 서버 경계인 Firestore SDK에서 쓰기를 센다.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import {
  BaseNavigationContainer,
  createNavigationContainerRef,
  createNavigatorFactory,
  StackRouter,
  useNavigationBuilder,
  type DefaultNavigatorOptions,
  type EventMapBase,
  type ParamListBase,
  type StackNavigationState,
  type StackRouterOptions,
} from '@react-navigation/native';
import { addDoc, getDocs, updateDoc } from 'firebase/firestore';
import { HomeScreen } from '@/screens/home/HomeScreen';
import StationDetailScreen from '@/screens/station/StationDetailScreen';

jest.mock('firebase/firestore', () => ({
  collection: jest.fn(),
  doc: jest.fn(),
  addDoc: jest.fn(),
  setDoc: jest.fn(),
  updateDoc: jest.fn(),
  deleteDoc: jest.fn(),
  query: jest.fn(),
  where: jest.fn(),
  orderBy: jest.fn(),
  limit: jest.fn(),
  getDocs: jest.fn(),
  Timestamp: { fromDate: (date: Date) => ({ toDate: () => date }) },
}));
jest.mock('@/services/firebase/config', () => ({ firestore: {} }));
jest.mock('@/services/auth/AuthContext', () => {
  const user = { id: 'user-1', displayName: '테스트' };
  return { useAuth: () => ({ user }) };
});
jest.mock('@/services/theme', () => ({
  useSemanticTokens: () => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light,
  useTheme: () => ({ isDark: false }),
}));
jest.mock('@/services/theme/themeContext', () => ({ useTheme: () => ({ isDark: false }) }));
jest.mock('@/services/i18n', () => {
  const { translations } = jest.requireActual('@/services/i18n/translations');
  return {
    useI18n: () => ({ language: 'ko', t: translations.ko }),
    useTranslation: () => translations.ko,
  };
});

const mockStation = {
  id: '0222',
  name: '강남',
  nameEn: 'Gangnam',
  lineId: '2',
  coordinates: { latitude: 37.4979, longitude: 127.0276 },
  transfers: [],
};
const mockToggleFavorite = jest.fn(async () => undefined);
jest.mock('@/hooks/useFavorites', () => {
  const favorite = { id: 'f1', stationId: '0222', lineId: '2', alias: null, isCommuteStation: true };
  const value = {
    favorites: [favorite],
    get favoritesWithDetails() {
      return [{ ...favorite, station: mockStation }];
    },
    isFavorite: () => false,
    toggleFavorite: () => mockToggleFavorite(),
    refresh: jest.fn(),
  };
  return { useFavorites: () => value };
});

const mockHasLocation = { current: true };
jest.mock('@/hooks/useNearbyStations', () => ({
  useNearbyStations: () => ({
    nearbyStations: mockHasLocation.current ? [{ ...mockStation, distance: 120 }] : [],
    closestStation: null,
    hasLocation: mockHasLocation.current,
    isEstimated: false,
    refresh: jest.fn(),
  }),
}));
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'denied' })),
  Accuracy: { Balanced: 3, High: 6, Low: 1 },
}));
jest.mock('@/hooks/useDelayDetection', () => ({ useDelayDetection: () => ({ delays: [] }) }));
jest.mock('@/hooks/useCommuteHeroEstimate', () => ({
  useCommuteHeroEstimate: () => ({
    activeCommuteType: 'morning',
    routeSummary: {},
    commuteStationNames: {},
  }),
}));
jest.mock('@/hooks/useStartCommuteGuidance', () => ({ useStartCommuteGuidance: () => null }));
jest.mock('@/components/common/LoadingScreen', () => ({ LoadingScreen: () => null }));
jest.mock('@/components/common/Toast', () => ({
  useToast: () => ({
    showError: jest.fn(),
    showSuccess: jest.fn(),
    showInfo: jest.fn(),
    ToastComponent: () => null,
  }),
}));
jest.mock('@/screens/home/HomeFavoriteRow', () => {
  const { Text: MockText } = jest.requireActual('react-native');
  return {
    HomeFavoriteRow: ({ onPress }: { onPress: () => void }) => (
      <MockText testID="favorite-row" onPress={onPress} />
    ),
  };
});
jest.mock('@/components/design/NearbyStationCard', () => {
  const { Text: MockText } = jest.requireActual('react-native');
  return {
    NearbyStationCard: ({ onPress }: { onPress: () => void }) => (
      <MockText testID="nearby-card" onPress={onPress} />
    ),
  };
});

jest.mock('@/services/arrival/arrivalSource', () => ({ getArrivalSource: () => 'server' }));
const mockUseRealtimeTrains = jest.fn((..._args: unknown[]) => ({
  trains: [],
  loading: false,
  error: null,
  refetch: jest.fn(),
}));
jest.mock('@/hooks/useRealtimeTrains', () => ({
  useRealtimeTrains: (...args: unknown[]) => mockUseRealtimeTrains(...args),
}));
jest.mock('@/hooks/useCongestion', () => ({ useCongestion: () => ({ trainCongestion: null }) }));
jest.mock('@/hooks/usePublicData', () => ({
  usePublicDataForStation: () => ({ exitInfo: [], alerts: [] }),
}));
jest.mock('@/hooks/useWeatherAlert', () => ({ useWeatherAlert: () => null }));
jest.mock('@/services/map/mapCacheService', () => ({
  mapCacheService: { searchStations: () => new Promise(() => undefined) },
}));
jest.mock('@/components/station/StationTimetableSection', () => ({
  StationTimetableSection: () => null,
}));

type HeadlessStackProps = DefaultNavigatorOptions<
  ParamListBase,
  string | undefined,
  StackNavigationState<ParamListBase>,
  object,
  EventMapBase,
  unknown
> &
  StackRouterOptions;

/** 네이티브 뷰 없이 실제 StackRouter만 쓰는 내비게이터 (navigateSemanticsV7 선례). */
function HeadlessStack(props: HeadlessStackProps): React.JSX.Element {
  const { state, descriptors, NavigationContent } = useNavigationBuilder(StackRouter, props);
  const focusedKey = state.routes[state.index]?.key ?? '';
  return <NavigationContent>{descriptors[focusedKey]?.render() ?? null}</NavigationContent>;
}
const Stack = createNavigatorFactory(HeadlessStack)();
const Blank = (): React.JSX.Element => <Text>screen</Text>;

const MORNING = new Date('2026-12-22T08:00:00+09:00');
const EVENING = new Date('2026-12-22T18:40:00+09:00');
const PLAIN_PARAMS = { stationId: '0222', stationName: '강남', lineId: '2' };

const flush = async (): Promise<void> => {
  await act(async () => {
    for (let i = 0; i < 30; i += 1) await Promise.resolve();
  });
};

const renderHome = async (now: Date) => {
  jest.setSystemTime(now);
  const navRef = createNavigationContainerRef<ParamListBase>();
  const screen = render(
    <BaseNavigationContainer ref={navRef}>
      <Stack.Navigator>
        <Stack.Screen name="Main" component={HomeScreen} />
        <Stack.Screen name="StationDetail" component={StationDetailScreen} />
        <Stack.Screen name="TrainSelection" component={Blank} />
      </Stack.Navigator>
    </BaseNavigationContainer>
  );
  await flush();
  const open = async (testID: 'nearby-card' | 'favorite-row'): Promise<void> => {
    fireEvent.press(screen.getByTestId(testID));
    await flush();
    expect(navRef.getCurrentRoute()?.name).toBe('StationDetail');
    expect(screen.getByTestId('station-detail-header')).toBeTruthy();
  };
  return { navRef, screen, open };
};

describe('주변 역 카드 진입과 자동 통근 기록', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockHasLocation.current = true;
    (addDoc as jest.Mock).mockResolvedValue({ id: 'log-1' });
    (updateDoc as jest.Mock).mockResolvedValue(undefined);
    (getDocs as jest.Mock).mockResolvedValue({ empty: true, docs: [] });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /** 아침에 강남으로 출발해 아직 도착 시각이 없는 기록. */
  const seedOpenLogToGangnam = (): void => {
    const data = {
      userId: 'user-1',
      date: '2026-12-22',
      dayOfWeek: 2,
      departureTime: '18:00',
      departureStationId: '0216',
      departureStationName: '잠실',
      arrivalStationId: '0222',
      arrivalStationName: '강남',
      lineIds: ['2'],
      wasDelayed: false,
      isManual: false,
      createdAt: { toDate: () => EVENING },
    };
    (getDocs as jest.Mock).mockResolvedValue({
      empty: false,
      docs: [{ id: 'open-log', data: () => data }],
    });
  };

  it('출근 시간대: 주변 역 카드로 열면 기록을 만들지 않는다', async () => {
    const { open } = await renderHome(MORNING);
    await open('nearby-card');

    expect(addDoc).not.toHaveBeenCalled();
    expect(getDocs).not.toHaveBeenCalled();
  });

  it('퇴근 시간대: 주변 역 카드로 열면 열린 기록의 도착 시각을 쓰지 않는다', async () => {
    seedOpenLogToGangnam();
    const { open } = await renderHome(EVENING);
    await open('nearby-card');

    expect(updateDoc).not.toHaveBeenCalled();
  });

  it('출근 시간대: 즐겨찾기 행으로 열면 기존처럼 기록을 만든다', async () => {
    const { open } = await renderHome(MORNING);
    await open('favorite-row');

    expect(addDoc).toHaveBeenCalledTimes(1);
  });

  it('퇴근 시간대: 즐겨찾기 행으로 열면 기존처럼 도착 시각을 쓴다', async () => {
    seedOpenLogToGangnam();
    const { open } = await renderHome(EVENING);
    await open('favorite-row');

    expect(updateDoc).toHaveBeenCalledTimes(1);
  });

  it('위치가 없어 주변 역 자리에 즐겨찾기 역이 나오면 GPS 진입이 아니므로 기록한다', async () => {
    mockHasLocation.current = false;
    const { open } = await renderHome(MORNING);
    await open('nearby-card');

    expect(addDoc).toHaveBeenCalledTimes(1);
  });

  it('주변 역으로 연 라우트를 일반 진입이 재사용하면 이전 출처가 남지 않는다', async () => {
    const { navRef, open } = await renderHome(MORNING);
    await open('nearby-card');
    const nearbyKey = navRef.getCurrentRoute()?.key;
    expect(addDoc).not.toHaveBeenCalled();

    act(() => navRef.navigate('StationDetail', PLAIN_PARAMS));
    await flush();

    expect(navRef.getCurrentRoute()?.key).toBe(nearbyKey);
    expect(navRef.getCurrentRoute()?.params).toEqual(PLAIN_PARAMS);
    expect(addDoc).toHaveBeenCalledTimes(1);
  });

  it('주변 역 상세에서 다른 화면에 다녀와도 기록하지 않는다', async () => {
    const { navRef, open } = await renderHome(MORNING);
    await open('nearby-card');
    act(() => navRef.navigate('TrainSelection', PLAIN_PARAMS));
    act(() => navRef.goBack());
    await flush();

    expect(navRef.getCurrentRoute()?.name).toBe('StationDetail');
    expect(addDoc).not.toHaveBeenCalled();
  });

  it('주변 역으로 열어도 도착 정보 조회와 즐겨찾기 추가는 동작한다', async () => {
    const { screen, open } = await renderHome(MORNING);
    await open('nearby-card');

    expect(mockUseRealtimeTrains).toHaveBeenLastCalledWith(
      '강남',
      expect.objectContaining({ enabled: true })
    );
    fireEvent.press(screen.getByLabelText('즐겨찾기 추가'));
    await flush();
    expect(mockToggleFavorite).toHaveBeenCalledTimes(1);
  });
});
