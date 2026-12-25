/**
 * CommuteRouteScreen Test Suite — Wanted handoff redesign.
 *
 * Validates the redesigned step 2/4: stacked station card with departure/
 * arrival rows, transfer recommendation list (radio), and footer summary.
 * The legacy "이전" button + transfer-add modal pattern was retired.
 */

import React from 'react';
import { render, fireEvent, waitFor, act, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { CommuteRouteScreen } from '../CommuteRouteScreen';
import { WANTED_TOKENS } from '@/styles/modernTheme';
import { saveCommuteRoutes } from '@/services/commute/commuteService';
import { routeVia } from '@/services/route/routeVia';
import { resolveInternalStationId } from '@/utils/stationIdResolver';
import { selectCommuteRoute } from '@/services/route/selectCommuteRoute';
import { STATIONS } from '@/utils/subwayMapData';

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  // Non-zero bottom inset so the bottom bar's inset padding is observable.
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }),
}));

jest.mock('lucide-react-native', () => ({
  ArrowLeftRight: 'ArrowLeftRight',
  ArrowRight: 'ArrowRight',
  Building2: 'Building2',
  ChevronLeft: 'ChevronLeft',
  ChevronRight: 'ChevronRight',
  Home: 'Home',
  Search: 'Search',
  Zap: 'Zap',
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(() => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
  })),
  useRoute: jest.fn(() => ({ params: {} })),
}));

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
  useTheme: jest.fn(() => ({ isDark: false })),
}));

// OnbHeader imports useTheme from the themeContext path directly — mocking
// only the index alias above would still bubble up ThemeProvider errors.
jest.mock('@/services/theme/themeContext', () => ({
  useTheme: jest.fn(() => ({ isDark: false })),
}));

// LineBadge is exercised heavily by other tests; for this screen we just
// stub it so the recommendation list renders without pulling the real
// design-system barrel (atom cascade trap — see feedback memory).
jest.mock('@/components/design/LineBadge', () => ({
  LineBadge: 'LineBadge',
}));

const mockOnSkip = jest.fn();
jest.mock('@/navigation/onboardingCallbacks', () => ({
  // CommuteRouteScreen now uses the optional variant so it can also host
  // the in-settings EditCommuteRoute flow (no provider). Tests live in
  // onboarding context, so both variants resolve the same callbacks.
  // Use implementation callbacks (not factory-time literals) so the
  // closure captures `mockOnSkip` after its TDZ resolves.
  useOnboardingCallbacks: jest.fn(() => ({
    onComplete: jest.fn(),
    onSkip: mockOnSkip,
  })),
  useOnboardingCallbacksOptional: jest.fn(() => ({
    onComplete: jest.fn(),
    onSkip: mockOnSkip,
  })),
}));

// Phase: edit-mode-in-settings — CommuteRouteScreen now also hosts the
// SettingsStack.EditCommuteRoute route and calls useAuth() so save can
// target the current user. Onboarding tests don't exercise save, but the
// hook still runs on mount so it needs a stub provider.
jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: jest.fn(() => ({ user: { id: 'test-uid' } })),
}));

// Same reason: the edit-mode save path calls saveCommuteRoutes. Onboarding
// tests never trigger it, but the module is imported at file scope.
jest.mock('@/services/commute/commuteService', () => ({
  saveCommuteRoutes: jest.fn(),
}));

// Keep the model module live so DEFAULT_COMMUTE_NOTIFICATIONS / TransferStation
// type-check at compile time. Importing for real is fine — it has no native deps.

// 경로 서비스는 전부 실제 구현을 쓴다 — 옵션 분은 설정 카드·홈과 같은 path
// SSOT(selectCommuteRoute → getDiverseRoutes / routeVia)로 계산되므로, 이 seam을
// 목으로 바꾸면 두 화면이 같은 이름·분을 보이는지 증명할 수 없다.
jest.mock('@/services/route', () => ({
  getDiverseRoutes: (...args: unknown[]) =>
    jest.requireActual('@/services/route').getDiverseRoutes(...args),
}));
// 검색 결과 1건당 routeVia를 1회 부른다. 디바운스가 걸렸는지는 "타이핑 직후
// 호출 0"으로만 직접 증명할 수 있어 이 seam을 센다(구현은 실제 그대로).
jest.mock('@/services/route/routeVia', () => {
  const actual = jest.requireActual('@/services/route/routeVia');
  return {
    ...actual,
    routeVia: jest.fn((...args: Parameters<typeof actual.routeVia>) =>
      actual.routeVia(...args),
    ),
  };
});

/** 화면과 같은 반올림 규칙으로 계산한 SSOT 분 (via 경로). */
const ssotViaMinutes = (depId: string, viaSlug: string, arrId: string): number => {
  const route = jest
    .requireActual('@/services/route/routeVia')
    .routeVia(resolveInternalStationId(depId), viaSlug, resolveInternalStationId(arrId));
  return Math.max(1, Math.round(route.totalMinutes));
};

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockSetParams = jest.fn();
const mockCanGoBack = jest.fn(() => true);

const mockNavigation = {
  navigate: mockNavigate,
  goBack: mockGoBack,
  canGoBack: mockCanGoBack,
  setParams: mockSetParams,
} as unknown;

const mockRoute = {
  params: {
    commuteType: 'morning' as const,
    departureTime: '08:30',
  },
};

beforeEach(() => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  mockSetParams.mockClear();
  mockCanGoBack.mockClear();
  mockCanGoBack.mockReturnValue(true);
  mockOnSkip.mockClear();
});

describe('CommuteRouteScreen (step 2/4 redesign)', () => {
  it('renders the OnbHeader with back + skip controls', () => {
    const { getByTestId } = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={mockRoute as never}
      />,
    );
    expect(getByTestId('onb-header')).toBeTruthy();
    expect(getByTestId('onb-header-back')).toBeTruthy();
    expect(getByTestId('onb-header-skip')).toBeTruthy();
  });

  it('renders Wanted handoff eyebrow + 2-line title', () => {
    const { getByTestId } = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={mockRoute as never}
      />,
    );
    expect(getByTestId('commute-eyebrow').props.children).toContain('STEP 2');
    expect(getByTestId('commute-title').props.children).toContain('어디서 어디까지');
  });

  it('pads the bottom bar by the bottom safe-area inset so its surface reaches the screen edge', () => {
    const { getByTestId } = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={mockRoute as never}
      />,
    );
    const flat = StyleSheet.flatten(getByTestId('commute-bottom-bar').props.style);
    expect(flat.paddingBottom).toBe(WANTED_TOKENS.spacing.s5 + 34);
  });

  // QA r2 R2: 설정 › 경로 편집은 탭바가 홈 인디케이터를 이미 덮으므로 inset을
  // 더하면 「저장」 아래~탭바 사이에 빈 띠가 생긴다. 디자인 .bar = 12 20 20.
  it('does not add the bottom safe-area inset in edit mode (tab bar below owns it)', () => {
    const { getByTestId } = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={{ key: 'edit', name: 'EditCommuteRoute', params: { kind: 'morning' } } as never}
      />,
    );
    const flat = StyleSheet.flatten(getByTestId('commute-bottom-bar').props.style);
    expect(flat.paddingBottom).toBe(WANTED_TOKENS.spacing.s5);
  });

  it('shows departure + arrival station rows with placeholders', () => {
    const { getByText, getByTestId } = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={mockRoute as never}
      />,
    );
    expect(getByTestId('station-row-departure')).toBeTruthy();
    expect(getByTestId('station-row-arrival')).toBeTruthy();
    expect(getByText('출발역')).toBeTruthy();
    expect(getByText('도착역')).toBeTruthy();
    expect(getByText('출발역을 검색하세요')).toBeTruthy();
    expect(getByText('도착역을 검색하세요')).toBeTruthy();
  });

  it('OnbHeader back button calls navigation.goBack', () => {
    const { getByTestId } = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={mockRoute as never}
      />,
    );
    fireEvent.press(getByTestId('onb-header-back'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('OnbHeader skip link fires onSkip from OnboardingNavigator context', () => {
    const { getByTestId } = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={mockRoute as never}
      />,
    );
    fireEvent.press(getByTestId('onb-header-skip'));
    expect(mockOnSkip).toHaveBeenCalledTimes(1);
  });

  it('does not navigate forward while stations are unselected (CTA disabled)', () => {
    const { getByTestId } = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={mockRoute as never}
      />,
    );
    fireEvent.press(getByTestId('commute-next'));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('opens the OnboardingStationPicker when a station row is pressed', () => {
    const { getByTestId } = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={mockRoute as never}
      />,
    );
    fireEvent.press(getByTestId('station-row-departure'));
    expect(mockNavigate).toHaveBeenCalledWith(
      'OnboardingStationPicker',
      expect.objectContaining({ selectionType: 'departure' }),
    );
  });

  // Policy: 기본=최단. For a cross-line OD with no single-line 직행, the default
  // selection must be the app's fastest route ("최단 경로 (자동)") — NOT an
  // auto-forced first transfer (신도림) — and the hint must not falsely claim
  // "직행이 가장 빨라요".
  it('cross-line OD defaults to "최단 경로 (자동)" with an honest hint (no auto-forced transfer)', () => {
    const editRoute = {
      name: 'EditCommuteRoute',
      params: {
        kind: 'morning',
        initial: {
          departureTime: '08:30',
          departureStation: {
            stationId: 's_1032',
            stationName: '신길',
            lineId: '1',
            lineName: '1호선',
          },
          arrivalStation: {
            stationId: 'seolleung',
            stationName: '선릉',
            lineId: '2',
            lineName: '2호선',
          },
          transferStations: [],
        },
      },
    };

    const { getAllByText, queryByText } = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={editRoute as never}
      />,
    );

    // "최단 경로 (자동)" appears as both the default gate value and a radio
    // option — at least one proves the default is the fastest route.
    expect(getAllByText('최단 경로 (자동)').length).toBeGreaterThan(0);
    // The default must NOT auto-force the first transfer (신도림).
    expect(queryByText('신도림 환승')).toBeNull();
    // No false 직행 claim for a cross-line pair with no direct ride.
    expect(queryByText(/직행이 가장 빨라요/)).toBeNull();
  });

  // Edit-mode degenerate path: when the edited leg has no counterpart
  // (`otherLeg` absent), the opposite slot is materialised by REVERSING the
  // edited leg — endpoints swapped + transfer chain reversed — with the
  // opposite direction's default departure time ('18:30' for the evening slot
  // when editing morning), not a duplicate of the edited leg.
  it('edit mode without otherLeg reverses the edited leg into the opposite slot', async () => {
    (saveCommuteRoutes as jest.Mock).mockReset();
    (saveCommuteRoutes as jest.Mock).mockResolvedValue({ success: true });

    const editRoute = {
      name: 'EditCommuteRoute',
      params: {
        kind: 'morning',
        initial: {
          departureTime: '08:30',
          departureStation: {
            stationId: 'dep-id',
            stationName: '신길',
            lineId: '1',
            lineName: '1호선',
          },
          arrivalStation: {
            stationId: 'arr-id',
            stationName: '선릉',
            lineId: '2',
            lineName: '2호선',
          },
          transferStations: [],
        },
        // otherLeg intentionally absent → the evening slot is reversed.
      },
    };

    const { getByTestId } = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={editRoute as never}
      />,
    );
    fireEvent.press(getByTestId('commute-next'));

    await waitFor(() => expect(saveCommuteRoutes).toHaveBeenCalledTimes(1));
    expect(saveCommuteRoutes).toHaveBeenCalledWith(
      'test-uid',
      // morning slot = edited leg (unchanged direction + time).
      expect.objectContaining({
        departureTime: '08:30',
        departureStationId: 'dep-id',
        departureStationName: '신길',
        arrivalStationId: 'arr-id',
        arrivalStationName: '선릉',
      }),
      // evening slot = reversed edited leg with the default evening time.
      expect.objectContaining({
        departureTime: '18:30',
        departureStationId: 'arr-id',
        departureStationName: '선릉',
        departureLineId: '2',
        arrivalStationId: 'dep-id',
        arrivalStationName: '신길',
        arrivalLineId: '1',
        transferStations: [],
      }),
    );
  });

  // 경로 교체 = 종점행 선호 무효화. setDoc({merge:true})는 생략된 필드를 보존하므로
  // 명시적으로 빈 맵을 실어야 옛 선호가 새 경로에 재부착되지 않는다(같은 역·노선인데
  // 목적지만 바뀐 편집에서 도달 불가한 종점 선택이 살아남는 결함).
  it('edit mode invalidates the edited leg 종점행 선호 but leaves otherLeg untouched', async () => {
    (saveCommuteRoutes as jest.Mock).mockReset();
    (saveCommuteRoutes as jest.Mock).mockResolvedValue({ success: true });

    const editRoute = {
      name: 'EditCommuteRoute',
      params: {
        kind: 'morning',
        initial: {
          departureTime: '08:30',
          departureStation: {
            stationId: 'dep-id',
            stationName: '신길',
            lineId: '1',
            lineName: '1호선',
          },
          arrivalStation: {
            stationId: 'arr-id',
            stationName: '선릉',
            lineId: '2',
            lineName: '2호선',
          },
          transferStations: [],
        },
        otherLeg: {
          departureTime: '18:30',
          departureStation: {
            stationId: 'arr-id',
            stationName: '선릉',
            lineId: '2',
            lineName: '2호선',
          },
          arrivalStation: {
            stationId: 'dep-id',
            stationName: '신길',
            lineId: '1',
            lineName: '1호선',
          },
          transferStations: [],
        },
      },
    };

    const { getByTestId } = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={editRoute as never}
      />,
    );
    fireEvent.press(getByTestId('commute-next'));

    await waitFor(() => expect(saveCommuteRoutes).toHaveBeenCalledTimes(1));
    const [, morningArg, eveningArg] = (saveCommuteRoutes as jest.Mock).mock.calls[0];
    // 편집한 leg = 교체 → 빈 맵을 명시해 원격 선호를 지운다.
    expect(morningArg.boardingPreferences).toEqual({});
    // 손대지 않은 leg = 필드 생략 → merge가 저장된 선호를 그대로 보존한다.
    // (nav 파라미터 타입 OnboardingRouteData에 선호가 없어 여기서 {}를 쓰면 유실된다.)
    expect('boardingPreferences' in eveningArg).toBe(false);
  });

  // 추천 목록의 분은 설정 카드·홈과 같은 path SSOT로 계산한다(실그래프, 서비스 목 없음).
  // 근사치(LINE_STATIONS 인덱스 거리) 시절엔 산곡→선릉에서 자동이 "소요 시간 미상",
  // 대림 77분이 강남구청 84분보다 위라 SSOT(강남구청 75.8분)와 순서가 뒤집혔다.
  describe('환승역 추천 분 = 경로 SSOT', () => {
    const SANGOK = { stationId: '3762', stationName: '산곡', lineId: '7', lineName: '' };
    const SEOLLEUNG = { stationId: '0220', stationName: '선릉', lineId: '2', lineName: '' };
    const editRoute = {
      name: 'EditCommuteRoute',
      params: {
        kind: 'morning',
        initial: {
          departureTime: '08:30',
          departureStation: SANGOK,
          arrivalStation: SEOLLEUNG,
          transferStations: [],
        },
      },
    };
    const optionIds = (utils: ReturnType<typeof render>): string[] =>
      utils
        .getAllByTestId(/^route-option-(?!search-)[a-z0-9_]+$/)
        .map((n) => String(n.props.testID).replace('route-option-', ''));
    const minutesOf = (utils: ReturnType<typeof render>, id: string): string | undefined =>
      String(utils.getByTestId(`route-option-${id}`).props.accessibilityLabel).match(
        /, (\d+)분(?:, 가장 빠름)?$/,
      )?.[1];

    it('산곡→선릉: 자동 76분 ≤ 강남구청 76분 ≤ 대림 77분, 미상 없이 SSOT 순으로 보인다', () => {
      const utils = render(
        <CommuteRouteScreen navigation={mockNavigation as never} route={editRoute as never} />,
      );

      expect(optionIds(utils)).toEqual([
        'fastest',
        'gangnam_gu_office',
        'daelim',
        'konkuk_univ',
      ]);
      expect(minutesOf(utils, 'fastest')).toBe('76');
      expect(minutesOf(utils, 'gangnam_gu_office')).toBe('76');
      expect(minutesOf(utils, 'daelim')).toBe('77');
      // 건대입구에서 2호선으로 갈아타는 경로의 분 (강남구청으로 되돌아가던 89분 아님).
      expect(minutesOf(utils, 'konkuk_univ')).toBe('101');
      // 같은 역의 개별 옵션과 자동 옵션은 같은 SSOT 경로 → 같은 분.
      expect(minutesOf(utils, 'gangnam_gu_office')).toBe(
        String(ssotViaMinutes('3762', 'gangnam_gu_office', '0220')),
      );
      expect(utils.queryAllByText('소요 시간 미상')).toHaveLength(0);
    });

    it('온보딩 모드에서도 자동 옵션에 SSOT 분을 보인다 (라벨 확장은 편집 모드만)', () => {
      const pick = (selectionType: 'departure' | 'arrival', station: typeof SANGOK) => ({
        name: 'CommuteRoute',
        params: { pickedStation: { selectionType, station } },
      });
      const utils = render(
        <CommuteRouteScreen
          navigation={mockNavigation as never}
          route={pick('departure', SANGOK) as never}
        />,
      );
      utils.rerender(
        <CommuteRouteScreen
          navigation={mockNavigation as never}
          route={pick('arrival', SEOLLEUNG) as never}
        />,
      );

      expect(minutesOf(utils, 'fastest')).toBe('76');
      expect(utils.getByTestId('route-option-fastest').props.accessibilityLabel).toBe(
        '최단 경로 (자동), 76분, 가장 빠름',
      );
      expect(utils.queryAllByText('소요 시간 미상')).toHaveLength(0);
    });

    it('"가장 빠름"은 표시 분이 가장 작은 옵션 하나에만 붙는다 (직행보다 빠른 환승)', () => {
      const route = {
        name: 'EditCommuteRoute',
        params: {
          kind: 'morning',
          initial: {
            departureTime: '08:30',
            departureStation: { stationId: '0222', stationName: '강남', lineId: '2', lineName: '' },
            arrivalStation: { stationId: '0239', stationName: '홍대입구', lineId: '2', lineName: '' },
            transferStations: [],
          },
        },
      };
      const utils = render(
        <CommuteRouteScreen navigation={mockNavigation as never} route={route as never} />,
      );
      const ids = optionIds(utils);
      // 직행보다 빠른 SSOT 최단이 있으면 자동이 맨 위, 직행은 두 번째(직행 선택 보존).
      expect(ids.slice(0, 2)).toEqual(['fastest', 'direct']);
      const mins = ids.map((id) => Number(minutesOf(utils, id)));
      const directMin = mins[1]!;
      // 전제: 이 OD에선 SSOT상 환승 경로(신촌)가 직행보다 빠르다.
      expect(Math.min(...mins.slice(2))).toBeLessThan(directMin);
      // 그러면 직행 행은 "가장 빠름"을 주장하지 않는다(배지는 최소 분 옵션에만).
      expect(
        within(utils.getByTestId('route-option-direct')).queryByText(/가장 빠름/),
      ).toBeNull();
    });

    it('검색으로 찾은 환승역 분도 같은 routeVia SSOT로 계산한다', () => {
      jest.useFakeTimers();
      try {
        const utils = render(
          <CommuteRouteScreen navigation={mockNavigation as never} route={editRoute as never} />,
        );
        fireEvent.changeText(utils.getByTestId('recommend-search'), '왕십리');
        act(() => {
          jest.advanceTimersByTime(200);
        });

        const expected = ssotViaMinutes('3762', 'wangsimni', '0220');
        expect(utils.getByLabelText(`왕십리, ${expected}분`)).toBeTruthy();
      } finally {
        jest.useRealTimers();
      }
    });
  });

  // 불변식(R2): 편집 화면의 모든 분 == 그 선택을 저장했을 때 설정 카드·홈이 보일
  // selectCommuteRoute 분(반올림). 후보는 사전 선별 없이 전부 SSOT로 재서 상위 4개를 보인다.
  describe('불변식: 화면 분 == selectCommuteRoute 분 (대표 OD 3개)', () => {
    const ODS = [
      {
        label: '산곡→선릉',
        dep: { stationId: '3762', stationName: '산곡', lineId: '7', lineName: '' },
        arr: { stationId: '0220', stationName: '선릉', lineId: '2', lineName: '' },
      },
      {
        label: '신길→선릉',
        dep: { stationId: 's_1032', stationName: '신길', lineId: '1', lineName: '' },
        arr: { stationId: '0220', stationName: '선릉', lineId: '2', lineName: '' },
      },
      {
        label: '서울역→선릉',
        dep: { stationId: 'seoul', stationName: '서울역', lineId: '1', lineName: '' },
        arr: { stationId: '0220', stationName: '선릉', lineId: '2', lineName: '' },
      },
    ];
    const display = (m: number | undefined): number | undefined =>
      m === undefined ? undefined : Math.max(1, Math.round(m));
    const labelMinutes = (utils: ReturnType<typeof render>, id: string): number | undefined => {
      const m = String(utils.getByTestId(`route-option-${id}`).props.accessibilityLabel).match(
        /, (\d+)분(?:, 가장 빠름)?$/,
      )?.[1];
      return m === undefined ? undefined : Number(m);
    };
    /** Every 1-transfer candidate the screen scans, measured by the path SSOT. */
    const allCandidateMinutes = (depSlug: string, arrSlug: string): number[] => {
      const dl = STATIONS[depSlug]?.lines ?? [];
      const al = STATIONS[arrSlug]?.lines ?? [];
      return Object.entries(STATIONS)
        .filter(([id, s]) => {
          if (id === depSlug || id === arrSlug) return false;
          const a = dl.find((l) => s.lines?.includes(l));
          return !!a && al.some((l) => l !== a && s.lines?.includes(l));
        })
        .map(([id]) => display(selectCommuteRoute(depSlug, arrSlug, id)?.totalMinutes))
        .filter((m): m is number => m !== undefined)
        .sort((x, y) => x - y);
    };

    it.each(ODS)('$label: 후보·자동 분이 selectCommuteRoute와 같고, SSOT 상위 4개를 보인다', ({ dep, arr }) => {
      const utils = render(
        <CommuteRouteScreen
          navigation={mockNavigation as never}
          route={
            {
              name: 'EditCommuteRoute',
              params: {
                kind: 'morning',
                initial: {
                  departureTime: '08:30',
                  departureStation: dep,
                  arrivalStation: arr,
                  transferStations: [],
                },
              },
            } as never
          }
        />,
      );
      const ids = utils
        .getAllByTestId(/^route-option-(?!search-)[a-z0-9_]+$/)
        .map((n) => String(n.props.testID).replace('route-option-', ''));
      expect(ids[0]).toBe('fastest');
      expect(labelMinutes(utils, 'fastest')).toBe(
        display(selectCommuteRoute(dep.stationId, arr.stationId)?.totalMinutes),
      );
      const shown = ids.slice(1).map((id) => {
        const m = labelMinutes(utils, id);
        expect(m).toBe(display(selectCommuteRoute(dep.stationId, arr.stationId, id)?.totalMinutes));
        return m;
      });
      const depSlug = resolveInternalStationId(dep.stationId) ?? dep.stationId;
      const arrSlug = resolveInternalStationId(arr.stationId) ?? arr.stationId;
      expect(shown).toEqual(allCandidateMinutes(depSlug, arrSlug).slice(0, 4));
    });
  });

  // 편집 진입 시 저장된 환승역 복원. 산곡(7)→선릉(2)은 직행이 없는 교차 노선이라
  // 추천 = [fastest, gangnam_gu_office, daelim, konkuk_univ](SSOT 분 순). 검색으로 고른 환승역은
  // station_cd(강남구청 = 2732)로 저장되므로 그 ID로도 선택이 복원돼야 한다.
  describe('편집 모드 환승역 복원', () => {
    const editRouteWith = (transferStations: unknown[]) => ({
      name: 'EditCommuteRoute',
      params: {
        kind: 'morning',
        initial: {
          departureTime: '08:30',
          departureStation: { stationId: '3762', stationName: '산곡', lineId: '7', lineName: '' },
          arrivalStation: { stationId: '0220', stationName: '선릉', lineId: '2', lineName: '' },
          transferStations,
        },
      },
    });
    const renderEdit = (transferStations: unknown[]) =>
      render(
        <CommuteRouteScreen
          navigation={mockNavigation as never}
          route={editRouteWith(transferStations) as never}
        />,
      );
    const isSelected = (
      utils: ReturnType<typeof render>,
      optionId: string,
    ): boolean =>
      utils.getByTestId(`route-option-${optionId}`).props.accessibilityState?.selected === true;
    const savedMorningTransfers = async (): Promise<unknown[]> => {
      await waitFor(() => expect(saveCommuteRoutes).toHaveBeenCalledTimes(1));
      const [, morningArg] = (saveCommuteRoutes as jest.Mock).mock.calls[0];
      return morningArg.transferStations;
    };

    beforeEach(() => {
      (saveCommuteRoutes as jest.Mock).mockReset();
      (saveCommuteRoutes as jest.Mock).mockResolvedValue({ success: true });
    });

    it('station_cd(2732)로 저장된 강남구청을 선택 상태로 복원하고 저장 시 유지한다', async () => {
      const utils = renderEdit([
        { stationId: '2732', stationName: '강남구청', lineId: '7', lineName: '', order: 1 },
      ]);

      expect(isSelected(utils, 'gangnam_gu_office')).toBe(true);
      expect(isSelected(utils, 'fastest')).toBe(false);
      expect(utils.getByText('강남구청 환승')).toBeTruthy();

      fireEvent.press(utils.getByTestId('commute-next'));
      const transfers = await savedMorningTransfers();
      expect(transfers).toEqual([
        expect.objectContaining({ stationName: '강남구청', order: 1 }),
      ]);
    });

    it('그래프 ID로 저장된 환승역은 기존처럼 그대로 선택된다', async () => {
      const utils = renderEdit([
        { stationId: 'gangnam_gu_office', stationName: '강남구청', lineId: '7', lineName: '', order: 1 },
      ]);

      expect(isSelected(utils, 'gangnam_gu_office')).toBe(true);

      fireEvent.press(utils.getByTestId('commute-next'));
      const transfers = await savedMorningTransfers();
      expect(transfers).toEqual([
        expect.objectContaining({ stationId: 'gangnam_gu_office', stationName: '강남구청' }),
      ]);
    });

    it('추천 목록 밖 환승역은 버리지 않고 선택된 옵션으로 보존해 그대로 저장한다', async () => {
      const utils = renderEdit([
        { stationId: '0208', stationName: '왕십리', lineId: '2', lineName: '', order: 1 },
      ]);

      expect(isSelected(utils, 'fastest')).toBe(false);
      expect(utils.getByText('왕십리 환승')).toBeTruthy();

      fireEvent.press(utils.getByTestId('commute-next'));
      const transfers = await savedMorningTransfers();
      expect(transfers).toEqual([
        expect.objectContaining({ stationId: '0208', stationName: '왕십리', lineId: '2', order: 1 }),
      ]);
    });

    it('저장값이 비어 있으면 fastest를 선택하고 SSOT로 계산한 환승역을 함께 보여준다', async () => {
      const utils = renderEdit([]);

      expect(isSelected(utils, 'fastest')).toBe(true);
      // 설정 카드와 같은 seam(useCommuteRouteSteps)으로 계산한 실제 환승역.
      expect(utils.getByText('최단 경로 (자동) · 강남구청 환승')).toBeTruthy();
      expect(utils.getByTestId('commute-footer')).toHaveTextContent(
        '산곡 → 선릉 · 최단 경로 (자동) · 강남구청 환승',
      );

      // 표시만 바뀐다 — fastest는 계속 빈 배열로 저장된다.
      fireEvent.press(utils.getByTestId('commute-next'));
      expect(await savedMorningTransfers()).toEqual([]);
    });

    it('도착역을 바꿔 저장된 선택이 무의미해지면 첫 옵션으로 리셋한다', () => {
      const utils = renderEdit([
        { stationId: '0208', stationName: '왕십리', lineId: '2', lineName: '', order: 1 },
      ]);
      expect(utils.queryByTestId('route-option-search-0208')).not.toBeNull();

      const changed = editRouteWith([
        { stationId: '0208', stationName: '왕십리', lineId: '2', lineName: '', order: 1 },
      ]);
      utils.rerender(
        <CommuteRouteScreen
          navigation={mockNavigation as never}
          route={{
            ...changed,
            params: {
              ...changed.params,
              pickedStation: {
                selectionType: 'arrival',
                station: { stationId: '0222', stationName: '강남', lineId: '2', lineName: '' },
              },
            },
          } as never}
        />,
      );

      expect(utils.queryByTestId('route-option-search-0208')).toBeNull();
      expect(utils.queryByText('왕십리 환승')).toBeNull();
    });
  });

  describe('환승역 검색 디바운스', () => {
    const pickRoute = (
      selectionType: 'departure' | 'arrival',
      stationId: string,
      stationName: string,
      lineId: string,
    ) => ({
      params: {
        pickedStation: { selectionType, station: { stationId, stationName, lineId } },
      },
    });

    /** 출발/도착이 모두 선택돼야 검색 UI가 렌더된다. picker 핸드오프는
     *  route.params 병합으로 오므로 rerender 두 번으로 재현한다. */
    const renderWithBothStations = () => {
      const utils = render(
        <CommuteRouteScreen
          navigation={mockNavigation as never}
          route={pickRoute('departure', '0222', '강남', '2') as never}
        />,
      );
      utils.rerender(
        <CommuteRouteScreen
          navigation={mockNavigation as never}
          route={pickRoute('arrival', '0239', '홍대입구', '2') as never}
        />,
      );
      return utils;
    };

    afterEach(() => {
      jest.useRealTimers();
    });

    it('타이핑 직후에는 경로 계산을 돌리지 않는다', () => {
      jest.useFakeTimers();
      const { getByTestId } = renderWithBothStations();
      (routeVia as jest.Mock).mockClear();

      fireEvent.changeText(getByTestId('recommend-search'), '왕십리');

      expect(routeVia).not.toHaveBeenCalled();
    });

    it('입력이 멈추면 그때 계산한다', () => {
      jest.useFakeTimers();
      const { getByTestId } = renderWithBothStations();
      (routeVia as jest.Mock).mockClear();

      fireEvent.changeText(getByTestId('recommend-search'), '왕십리');
      act(() => {
        jest.advanceTimersByTime(200);
      });

      expect(routeVia).toHaveBeenCalled();
    });

    it('연속 입력은 마지막 한 번만 계산한다', () => {
      jest.useFakeTimers();
      const { getByTestId } = renderWithBothStations();
      const input = getByTestId('recommend-search');
      (routeVia as jest.Mock).mockClear();

      // 디바운스 창 안에서 연타 — 중간 값들은 계산되지 않아야 한다.
      // 마지막 값은 실제 역명이어야 한다("왕십리역"은 매칭 0건이라 계산 자체가 없다).
      for (const text of ['왕', '왕십', '왕십리']) {
        fireEvent.changeText(input, text);
        act(() => {
          jest.advanceTimersByTime(50);
        });
      }
      expect(routeVia).not.toHaveBeenCalled();

      act(() => {
        jest.advanceTimersByTime(200);
      });
      expect(routeVia).toHaveBeenCalled();
    });
  });
});

// 같은 노선 OD에서 SSOT 최단(환승)이 직행보다 빠를 때: 자동·직행·환승 후보를 모두 보이고,
// 직행 선택은 routePreference='direct'로 저장돼야 설정 카드·홈이 그 경로를 안내한다.
describe('같은 노선 OD 직행 선택 보존 (강남→홍대입구)', () => {
  const GANGNAM = { stationId: '0222', stationName: '강남', lineId: '2', lineName: '' };
  const HONGDAE = { stationId: '0239', stationName: '홍대입구', lineId: '2', lineName: '' };
  const editRoute = (initialExtra: Record<string, unknown> = {}) => ({
    name: 'EditCommuteRoute',
    params: {
      kind: 'morning',
      initial: {
        departureTime: '08:30',
        departureStation: GANGNAM,
        arrivalStation: HONGDAE,
        transferStations: [],
        ...initialExtra,
      },
    },
  });
  const renderEdit = (initialExtra?: Record<string, unknown>) =>
    render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={editRoute(initialExtra) as never}
      />,
    );
  const optionIds = (utils: ReturnType<typeof render>): string[] =>
    utils
      .getAllByTestId(/^route-option-(?!search-)[a-z0-9_]+$/)
      .map((n) => String(n.props.testID).replace('route-option-', ''));
  const labelOf = (utils: ReturnType<typeof render>, id: string): string =>
    String(utils.getByTestId(`route-option-${id}`).props.accessibilityLabel);
  const minutesOf = (utils: ReturnType<typeof render>, id: string): number =>
    Number(labelOf(utils, id).match(/, (\d+)분/)?.[1]);
  const isSelected = (utils: ReturnType<typeof render>, id: string): boolean =>
    utils.getByTestId(`route-option-${id}`).props.accessibilityState?.selected === true;
  const savedMorning = async (): Promise<Record<string, unknown>> => {
    await waitFor(() => expect(saveCommuteRoutes).toHaveBeenCalledTimes(1));
    return (saveCommuteRoutes as jest.Mock).mock.calls[0][1];
  };

  beforeEach(() => {
    (saveCommuteRoutes as jest.Mock).mockReset();
    (saveCommuteRoutes as jest.Mock).mockResolvedValue({ success: true });
  });

  it('자동(SSOT 분)·직행(직행 분)·환승 후보를 보이고 자동이 기본 선택이다', () => {
    const utils = renderEdit();
    const ids = optionIds(utils);
    expect(ids.slice(0, 2)).toEqual(['fastest', 'direct']);
    expect(ids.length).toBeGreaterThan(2);
    const ssot = selectCommuteRoute('0222', '0239')!;
    const direct = selectCommuteRoute('0222', '0239', undefined, 'direct')!;
    expect(direct.transferCount).toBe(0);
    expect(minutesOf(utils, 'fastest')).toBe(Math.max(1, Math.round(ssot.totalMinutes)));
    expect(minutesOf(utils, 'direct')).toBe(Math.max(1, Math.round(direct.totalMinutes)));
    expect(minutesOf(utils, 'fastest')).toBeLessThan(minutesOf(utils, 'direct'));
    expect(isSelected(utils, 'fastest')).toBe(true);
  });

  it("직행을 골라 저장하면 routePreference:'direct' + 빈 환승으로 저장된다", async () => {
    const utils = renderEdit();
    fireEvent.press(utils.getByTestId('route-option-direct'));
    fireEvent.press(utils.getByTestId('commute-next'));
    const morning = await savedMorning();
    expect(morning.routePreference).toBe('direct');
    expect(morning.transferStations).toEqual([]);
    // otherLeg 부재 → 역방향 leg도 같은 노선 직행이다.
    const evening = (saveCommuteRoutes as jest.Mock).mock.calls[0][2];
    expect(evening.routePreference).toBe('direct');
  });

  it('자동을 저장하면 routePreference를 명시적으로 지운다(null → deleteField)', async () => {
    const utils = renderEdit({ routePreference: 'direct' });
    fireEvent.press(utils.getByTestId('route-option-fastest'));
    fireEvent.press(utils.getByTestId('commute-next'));
    const morning = await savedMorning();
    expect(morning.routePreference).toBeNull();
    expect(morning.transferStations).toEqual([]);
  });

  it("저장값 'direct'는 직행 옵션 선택으로 복원된다", async () => {
    const utils = renderEdit({ routePreference: 'direct' });
    expect(isSelected(utils, 'direct')).toBe(true);
    expect(isSelected(utils, 'fastest')).toBe(false);
    fireEvent.press(utils.getByTestId('commute-next'));
    expect((await savedMorning()).routePreference).toBe('direct');
  });

  it('"가장 빠름"은 표시 분 최소 옵션 하나에만(행 종류 무관) 붙고, 힌트가 그 승자와 일치한다', () => {
    const utils = renderEdit();
    const ids = optionIds(utils);
    const tagged = ids.filter((id) => labelOf(utils, id).includes('가장 빠름'));
    expect(tagged).toHaveLength(1);
    const min = Math.min(...ids.map((id) => minutesOf(utils, id)));
    expect(minutesOf(utils, tagged[0]!)).toBe(min);
    expect(tagged[0]).not.toBe('direct');
    expect(
      within(utils.getByTestId(`route-option-${tagged[0]}`)).getByText(/가장 빠름/),
    ).toBeTruthy();
    expect(utils.getByText('가장 빠른 경로로 안내해 드려요. 필요시 환승역을 선택하세요')).toBeTruthy();
    expect(utils.queryByText('직행이 가장 빨라요. 필요시 환승역을 선택하세요')).toBeNull();
  });

  it("온보딩 모드: 직행 선택이 CommuteTime으로 routePreference:'direct'를 넘긴다", () => {
    const pick = (selectionType: 'departure' | 'arrival', station: typeof GANGNAM) => ({
      name: 'CommuteRoute',
      params: { pickedStation: { selectionType, station } },
    });
    const utils = render(
      <CommuteRouteScreen navigation={mockNavigation as never} route={pick('departure', GANGNAM) as never} />,
    );
    utils.rerender(
      <CommuteRouteScreen navigation={mockNavigation as never} route={pick('arrival', HONGDAE) as never} />,
    );
    fireEvent.press(utils.getByTestId('route-option-direct'));
    fireEvent.press(utils.getByTestId('commute-next'));
    const call = mockNavigate.mock.calls.find((c) => c[0] === 'CommuteTime');
    expect(call?.[1].route.routePreference).toBe('direct');
    expect(call?.[1].route.transferStations).toEqual([]);
  });

  it('직행이 SSOT 최단인 OD(강남→역삼)는 기존처럼 직행 하나가 기본, 저장 시 선호 없음(null)', async () => {
    const YEOKSAM = { stationId: '0221', stationName: '역삼', lineId: '2', lineName: '' };
    const utils = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={{ ...editRoute(), params: { ...editRoute().params, initial: { ...editRoute().params.initial, arrivalStation: YEOKSAM } } } as never}
      />,
    );
    const ids = optionIds(utils);
    expect(ids[0]).toBe('direct');
    expect(ids).not.toContain('fastest');
    expect(isSelected(utils, 'direct')).toBe(true);
    expect(labelOf(utils, 'direct')).toContain('가장 빠름');
    expect(utils.getByText('직행이 가장 빨라요. 필요시 환승역을 선택하세요')).toBeTruthy();
    fireEvent.press(utils.getByTestId('commute-next'));
    const morning = await savedMorning();
    expect(morning.transferStations).toEqual([]);
    expect(morning.routePreference).toBeNull();
  });

  // Codex R1 P2: getDiverseRoutes의 K·시간 필터가 직행을 떨어뜨리는 OD(강남→왕십리)에선
  // 직행 선호를 저장해도 SSOT가 환승 경로를 돌려준다 → 지킬 수 없는 직행은 보이지 않는다.
  it('SSOT가 직행을 만들 수 없는 같은 노선 OD(강남→왕십리)는 직행 옵션을 내지 않는다', () => {
    const WANGSIMNI = { stationId: '0208', stationName: '왕십리', lineId: '2', lineName: '' };
    // 전제(실그래프): 자동은 환승, 'direct'도 직행을 찾지 못해 환승 경로로 fallback.
    expect(selectCommuteRoute('0222', '0208')?.transferCount).toBeGreaterThan(0);
    expect(selectCommuteRoute('0222', '0208', undefined, 'direct')?.transferCount).toBeGreaterThan(0);
    const base = editRoute();
    const utils = render(
      <CommuteRouteScreen
        navigation={mockNavigation as never}
        route={{ ...base, params: { ...base.params, initial: { ...base.params.initial, arrivalStation: WANGSIMNI } } } as never}
      />,
    );
    const ids = optionIds(utils);
    expect(ids[0]).toBe('fastest');
    expect(ids).not.toContain('direct');
  });
});

