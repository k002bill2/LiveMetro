/**
 * GPS로 자동 입력된 역에서 시작한 길안내는 서버 이동 기록(commuteLogs)을 남기지
 * 않는다. 경로 탭 → 세션 저장소 → 동기화 훅 → 서비스를 실제 코드로 연결하고
 * Firestore SDK만 mock해, "쓰기 0회"를 서버 경계에서 확인한다.
 */
import React from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { addDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { RoutesTabScreen } from '@/screens/route/RoutesTabScreen';
import { useGuidanceCommuteLogSync } from '@/hooks/useGuidanceCommuteLogSync';
import { useStartCommuteGuidance } from '@/hooks/useStartCommuteGuidance';
import {
  clearGuidanceSession,
  getGuidanceSession,
  hydrateGuidanceSession,
  updateGuidanceLocalCompletion,
  updateGuidanceProgressAnchor,
} from '@/services/guidance/guidanceSessionStore';
import {
  PENDING_COMMUTE_COMPLETION_KEY,
  savePendingCompletion,
} from '@/services/guidance/guidanceCompletionOutbox';
import type { GuidanceSession } from '@/models/guidance';

const SESSION_KEY = '@livemetro/guidance_session';
const MINUTE_MS = 60_000;

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    getItem: jest.fn(async (key: string) => store.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      store.delete(key);
    }),
  };
});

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
jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' } }),
}));
jest.mock('@/services/notification/notificationService', () => ({
  notificationService: { cancelScheduledMlDepartureAlerts: jest.fn(async () => undefined) },
}));
jest.mock('@/services/guidance/destinationPreferenceSync', () => ({
  attachDestinationPreferences: jest.fn(async () => undefined),
}));

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
  useTheme: () => ({ isDark: false }),
}));
jest.mock('@/services/i18n', () => {
  const { translations } = jest.requireActual('@/services/i18n/translations');
  return { useTranslation: jest.fn(() => translations.ko) };
});

const mockNavigate = jest.fn();
const mockRouteParams: { current: Record<string, unknown> | undefined } = { current: undefined };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  useIsFocused: () => true,
  useRoute: () => ({ params: mockRouteParams.current }),
}));

jest.mock('@/hooks/useNearbyStations', () => ({
  useNearbyStations: () => ({ closestStation: { id: '0222', name: '강남' } }),
}));

jest.mock('@/hooks/useRouteSearch', () => {
  const { createRoute } = jest.requireActual('@/models/route');
  return {
    useRouteSearch: ({ fromId, toId }: { fromId?: string; toId?: string }) => ({
      routes:
        fromId && toId
          ? [
              {
                ...createRoute([
                  {
                    fromStationId: fromId,
                    fromStationName: fromId,
                    toStationId: toId,
                    toStationName: toId,
                    lineId: '2',
                    lineName: '2호선',
                    estimatedMinutes: 10,
                    isTransfer: false,
                  },
                ]),
                id: 'r1',
                etaMinutes: 10,
              },
            ]
          : [],
      loading: false,
      error: null,
      refetch: jest.fn(),
    }),
  };
});
jest.mock('@/components/route/RouteCard', () => ({ RouteCard: () => null }));
jest.mock('@/components/route/TimeChipRow', () => ({ TimeChipRow: () => null }));
jest.mock('@/components/route/StationPickerModal', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    StationPickerModal: ({
      visible,
      onSelect,
    }: {
      visible: boolean;
      onSelect: (station: { id: string; name: string }) => void;
    }) =>
      visible ? (
        <>
          <Text testID="pick-gangnam" onPress={() => onSelect({ id: 'gangnam', name: '강남' })} />
          <Text testID="pick-jamsil" onPress={() => onSelect({ id: 'jamsil', name: '잠실' })} />
        </>
      ) : null,
  };
});

const App = (): React.ReactElement => {
  useGuidanceCommuteLogSync();
  return <RoutesTabScreen />;
};

const flush = async (): Promise<void> => {
  await act(async () => {
    for (let i = 0; i < 30; i += 1) await Promise.resolve();
  });
};

const writeCount = (): number =>
  [addDoc, setDoc, updateDoc].reduce((sum, fn) => sum + (fn as jest.Mock).mock.calls.length, 0);

type Screen = ReturnType<typeof render>;

const pick = (screen: Screen, slot: 'from' | 'to', station: 'gangnam' | 'jamsil'): void => {
  fireEvent.press(screen.getByTestId(`search-bar-${slot}-row`));
  fireEvent.press(screen.getByTestId(`pick-${station}`));
};

const startGuidance = async (screen: Screen): Promise<GuidanceSession> => {
  fireEvent.press(screen.getByTestId('route-start-cta'));
  await flush();
  const session = getGuidanceSession();
  if (session === null) throw new Error('guidance session was not started');
  expect(mockNavigate).toHaveBeenCalledWith('RouteGuidance');
  return session;
};

const arrive = async (session: GuidanceSession): Promise<number> => {
  const arrivedAt = session.startedAt + 20 * MINUTE_MS;
  act(() => updateGuidanceLocalCompletion(arrivedAt, session.startedAt));
  await flush();
  return arrivedAt;
};

describe('GPS 자동 입력 역과 서버 이동 기록', () => {
  beforeEach(async () => {
    mockRouteParams.current = undefined;
    (addDoc as jest.Mock).mockResolvedValue({ id: 'log-1' });
    (updateDoc as jest.Mock).mockResolvedValue(undefined);
    (getDocs as jest.Mock).mockResolvedValue({ empty: true, docs: [] });
    clearGuidanceSession();
    await AsyncStorage.removeItem(PENDING_COMMUTE_COMPLETION_KEY);
  });

  it('GPS 자동 입력 출발역으로 시작·완주하면 쓰기 0회, 완료 스탬프로 루프가 끝난다', async () => {
    const screen = render(<App />);
    pick(screen, 'to', 'jamsil');
    const session = await startGuidance(screen);
    expect(session.fromStationName).toBe('강남');
    expect(writeCount()).toBe(0);

    const arrivedAt = await arrive(session);
    act(() => updateGuidanceProgressAnchor({ stepIndex: 2, atMs: arrivedAt }, session.startedAt));
    await flush();

    expect(getGuidanceSession()?.commuteLogCompletedAt).toBe(arrivedAt);
    expect(await AsyncStorage.getItem(PENDING_COMMUTE_COMPLETION_KEY)).toBeNull();
    expect(writeCount()).toBe(0);
  });

  it('자동 입력 뒤 출발·도착을 맞바꿔도 쓰기 0회', async () => {
    const screen = render(<App />);
    pick(screen, 'to', 'jamsil');
    fireEvent.press(screen.getByTestId('search-bar-swap'));
    const session = await startGuidance(screen);
    expect([session.fromStationName, session.toStationName]).toEqual(['잠실', '강남']);
    await arrive(session);

    expect(writeCount()).toBe(0);
  });

  it('자동 입력 뒤 같은 역을 직접 고르면 기존처럼 기록한다', async () => {
    const screen = render(<App />);
    pick(screen, 'from', 'gangnam');
    pick(screen, 'to', 'jamsil');
    const session = await startGuidance(screen);
    expect(addDoc).toHaveBeenCalledTimes(1);
    await arrive(session);

    expect(updateDoc).toHaveBeenCalledTimes(1);
  });

  it('화면 파라미터로 들어온 역은 기존처럼 기록한다', async () => {
    mockRouteParams.current = {
      fromStationId: 'gangnam',
      fromStationName: '강남',
      toStationId: 'jamsil',
      toStationName: '잠실',
      source: 'commute',
    };
    const screen = render(<App />);
    await startGuidance(screen);

    expect(addDoc).toHaveBeenCalledTimes(1);
  });

  it('출퇴근 카드로 시작하면 기존처럼 기록한다', async () => {
    const { result } = renderHook(() => {
      useGuidanceCommuteLogSync();
      return useStartCommuteGuidance({
        fromStationId: '0222',
        toStationId: '0216',
        fromStationName: '강남',
        toStationName: '잠실',
        commuteType: 'morning',
        uid: 'user-1',
      });
    });
    act(() => result.current?.());
    await flush();

    expect(getGuidanceSession()).not.toBeNull();
    expect(addDoc).toHaveBeenCalledTimes(1);
  });

  it('앱 재시작으로 세션을 복원해도 출발·완주 모두 쓰기 0회', async () => {
    const screen = render(<App />);
    pick(screen, 'to', 'jamsil');
    const session = await startGuidance(screen);
    const persisted = await AsyncStorage.getItem(SESSION_KEY);
    screen.unmount();
    clearGuidanceSession();
    await flush();
    await AsyncStorage.setItem(SESSION_KEY, persisted ?? '');
    (addDoc as jest.Mock).mockClear();

    await hydrateGuidanceSession();
    expect(getGuidanceSession()?.startedAt).toBe(session.startedAt);
    renderHook(() => useGuidanceCommuteLogSync());
    await flush();
    await arrive(session);

    expect(writeCount()).toBe(0);
  });

  it('GPS 세션의 outbox 항목은 쓰기 없이 비워진다', async () => {
    const screen = render(<App />);
    pick(screen, 'to', 'jamsil');
    const session = await startGuidance(screen);
    screen.unmount();
    clearGuidanceSession();
    (addDoc as jest.Mock).mockClear();
    await savePendingCompletion({
      userId: 'user-1',
      session,
      arrivalAtMs: session.startedAt + 20 * MINUTE_MS,
      savedAt: Date.now(),
    });

    renderHook(() => useGuidanceCommuteLogSync());
    await flush();

    expect(await AsyncStorage.getItem(PENDING_COMMUTE_COMPLETION_KEY)).toBeNull();
    expect(writeCount()).toBe(0);
  });
});
