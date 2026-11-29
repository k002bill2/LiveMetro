import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { RouteCard } from '../RouteCard';
import type { RouteWithMLMeta } from '@/hooks/useRouteSearch';

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
  useTheme: () => ({ isDark: false }),
}));

jest.mock('@/components/design/LineBadge', () => {
  const { View: RNView } = jest.requireActual('react-native');
  return {
    LineBadge: ({ line }: { line: string }) => <RNView testID={`line-badge-${line}`} />,
    getLineShortLabel: (line: string) => line,
  };
});

jest.mock('@/components/design/JourneyStrip', () => {
  const { Text: RNText } = jest.requireActual('react-native');
  return {
    JourneyStrip: ({ legs }: { legs: readonly { type: string; minutes?: number }[] }) => (
      <RNText testID="journey-strip">
        {legs.map((l) => (l.type === 'train' ? `t${l.minutes}` : l.type)).join(',')}
      </RNText>
    ),
  };
});

const baseRoute: RouteWithMLMeta = {
  id: 'r1',
  segments: [
    {
      fromStationId: 'a',
      toStationId: 'b',
      lineId: '2',
      isTransfer: false,
      fromStationName: '강남',
      toStationName: '잠실',
      estimatedMinutes: 25,
      stationCount: 9,
    },
  ] as never,
  totalMinutes: 25,
  transferCount: 0,
  lineIds: ['2'],
  etaMinutes: 25,
  etaConfidenceMinutes: 3,
  delayRiskLineIds: [],
};

describe('RouteCard', () => {
  it('renders ETA minutes as the big number', () => {
    const { getByText } = render(
      <RouteCard route={baseRoute} expanded={false} onToggleExpand={() => {}} />
    );
    expect(getByText('25')).toBeTruthy();
  });

  it('truncates a float ETA to a whole number (no 76.56 tail)', () => {
    const floatRoute: RouteWithMLMeta = { ...baseRoute, etaMinutes: 76.56 };
    const { getByTestId } = render(
      <RouteCard route={floatRoute} expanded={false} onToggleExpand={() => {}} />
    );
    expect(getByTestId('route-card-eta').props.children).toBe(76);
  });

  it('renders the meta sub-line with transfer / walk / fare', () => {
    const { getByText } = render(
      <RouteCard route={baseRoute} expanded={false} onToggleExpand={() => {}} />
    );
    expect(getByText(/환승 0.*도보.*분.*원/)).toBeTruthy();
  });

  it('prefers an attached route.fare over the deriveFare fallback', () => {
    // baseRoute (1 hop) derives 1,400원; an explicit fare must win.
    const farePinned: RouteWithMLMeta = { ...baseRoute, fare: 1500 };
    const { getByText } = render(
      <RouteCard route={farePinned} expanded={false} onToggleExpand={() => {}} />
    );
    expect(getByText(/1,500원/)).toBeTruthy();
  });

  it('renders journey strip', () => {
    const { getByTestId } = render(
      <RouteCard route={baseRoute} expanded={false} onToggleExpand={() => {}} />
    );
    expect(getByTestId('journey-strip')).toBeTruthy();
  });

  it('calls onToggleExpand when tapped', () => {
    const onToggle = jest.fn();
    const { getByTestId } = render(
      <RouteCard route={baseRoute} expanded={false} onToggleExpand={onToggle} />
    );
    fireEvent.press(getByTestId('route-card'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('renders detail steps when expanded', () => {
    const { getByTestId } = render(
      <RouteCard route={baseRoute} expanded={true} onToggleExpand={() => {}} />
    );
    expect(getByTestId('route-card-details')).toBeTruthy();
  });

  it('uses the primary border only for the expanded card, not merely recommended or fastest', () => {
    const fastestRoute: RouteWithMLMeta = { ...baseRoute, category: 'fastest' };
    const { getByTestId, rerender } = render(
      <RouteCard
        route={fastestRoute}
        expanded={false}
        onToggleExpand={() => {}}
        recommended
      />
    );

    expect(StyleSheet.flatten(getByTestId('route-card').props.style).borderWidth).toBe(1);

    rerender(
      <RouteCard
        route={fastestRoute}
        expanded
        onToggleExpand={() => {}}
        recommended
      />
    );

    expect(StyleSheet.flatten(getByTestId('route-card').props.style).borderWidth).toBe(2);
  });

  it('shows "추천" + "최단" tags when route.category is "fastest"', () => {
    const fastestRoute: RouteWithMLMeta = { ...baseRoute, category: 'fastest' };
    const { getByText } = render(
      <RouteCard route={fastestRoute} expanded={false} onToggleExpand={() => {}} />
    );
    expect(getByText('추천')).toBeTruthy();
    expect(getByText('최단')).toBeTruthy();
  });

  it('shows "환승 최소" + "빠른 길" tags when route.category is "min-transfer"', () => {
    const minTransferRoute: RouteWithMLMeta = { ...baseRoute, category: 'min-transfer' };
    const { getByText } = render(
      <RouteCard route={minTransferRoute} expanded={false} onToggleExpand={() => {}} />
    );
    expect(getByText('환승 최소')).toBeTruthy();
    expect(getByText('빠른 길')).toBeTruthy();
  });

  it('renders via-station tags when route.category is "via-station"', () => {
    const viaStationRoute: RouteWithMLMeta = {
      ...baseRoute,
      category: 'via-station',
      viaTags: ['강남구청 경유'],
    };
    const { getByText } = render(
      <RouteCard route={viaStationRoute} expanded={false} onToggleExpand={() => {}} />
    );
    expect(getByText('강남구청 경유')).toBeTruthy();
  });

  it('shows the active sort-tab badge on the recommended card (min-fare → 최소요금)', () => {
    const { getByText, queryByText } = render(
      <RouteCard
        route={{ ...baseRoute, category: 'fastest' }}
        expanded={false}
        onToggleExpand={() => {}}
        recommended
        activeSortTab="min-fare"
      />
    );
    expect(getByText('최소요금')).toBeTruthy();
    // sort-tab badge replaces the static category tags on the top card
    expect(queryByText('최단')).toBeNull();
  });

  it('keeps category tags on the optimal tab (no override)', () => {
    const { getByText } = render(
      <RouteCard
        route={{ ...baseRoute, category: 'fastest' }}
        expanded={false}
        onToggleExpand={() => {}}
        recommended
        activeSortTab="optimal"
      />
    );
    expect(getByText('추천')).toBeTruthy();
    expect(getByText('최단')).toBeTruthy();
  });

  it('does not show a sort-tab badge on non-recommended cards', () => {
    const { queryByText } = render(
      <RouteCard
        route={{ ...baseRoute, category: 'via-station', viaTags: ['강남구청 경유'] }}
        expanded={false}
        onToggleExpand={() => {}}
        recommended={false}
        activeSortTab="min-fare"
      />
    );
    expect(queryByText('최소요금')).toBeNull();
    expect(queryByText('강남구청 경유')).toBeTruthy();
  });

  it('elevator-priority 경로 → "엘리베이터 우선" 태그 렌더', () => {
    const route = {
      segments: [],
      totalMinutes: 30,
      transferCount: 1,
      lineIds: ['2'],
      category: 'elevator-priority' as const,
      etaMinutes: 30,
    };
    const { getByText } = render(
      <RouteCard route={route as never} expanded={false} onToggleExpand={() => {}} />,
    );
    expect(getByText('엘리베이터 우선')).toBeTruthy();
  });

  it('shows the "다음 열차 N분" boarding-wait label when boardingWaitMinutes > 0', () => {
    const route: RouteWithMLMeta = { ...baseRoute, boardingWaitMinutes: 4 };
    const { getByTestId } = render(
      <RouteCard route={route} expanded={false} onToggleExpand={() => {}} />,
    );
    expect(getByTestId('route-card-boarding-wait')).toHaveTextContent('다음 열차 4분');
  });

  it('shows ride time only in the first leg — boarding wait lives in the pill, not double-counted', () => {
    // 불변: applyRealtimeBoardingWait가 첫 segment estimatedMinutes에 wait를 합산
    // (25 ride + 4 wait = 29)하고 boardingWaitMinutes=4를 세팅한다. 카드는 첫 leg에서
    // 그 4분을 빼 ride(25)만 보여야 한다(대기는 pill로 별도). 총시간 29는 불변.
    const route: RouteWithMLMeta = {
      ...baseRoute,
      segments: [{ ...baseRoute.segments[0], estimatedMinutes: 29 }] as never,
      totalMinutes: 29,
      boardingWaitMinutes: 4,
    };
    const { getByTestId } = render(
      <RouteCard route={route} expanded={false} onToggleExpand={() => {}} />,
    );
    // 첫 train leg = 25(ride), not 29(ride+wait) — 이중계산 방지
    expect(getByTestId('journey-strip')).toHaveTextContent('t25');
    // 대기는 pill로만 표시
    expect(getByTestId('route-card-boarding-wait')).toHaveTextContent('다음 열차 4분');
  });

  it('hides the boarding-wait label when boardingWaitMinutes is absent', () => {
    const { queryByTestId } = render(
      <RouteCard route={baseRoute} expanded={false} onToggleExpand={() => {}} />,
    );
    expect(queryByTestId('route-card-boarding-wait')).toBeNull();
  });

  it('hides the boarding-wait label when boardingWaitMinutes is 0', () => {
    const route: RouteWithMLMeta = { ...baseRoute, boardingWaitMinutes: 0 };
    const { queryByTestId } = render(
      <RouteCard route={route} expanded={false} onToggleExpand={() => {}} />,
    );
    expect(queryByTestId('route-card-boarding-wait')).toBeNull();
  });

  it('rounds float totalMinutes in the card a11y label (D3)', () => {
    const route: RouteWithMLMeta = { ...baseRoute, totalMinutes: 73.95999999999995 };
    const { getByTestId } = render(
      <RouteCard route={route} expanded={false} onToggleExpand={() => {}} />,
    );
    expect(getByTestId('route-card').props.accessibilityLabel).toBe('74분 경로');
  });

  it('draws the primary 2px border and exposes selected state on the guidance-target card (17)', () => {
    const { getByTestId } = render(
      <RouteCard route={baseRoute} expanded={false} selected onToggleExpand={() => {}} />,
    );
    const card = getByTestId('route-card');
    const flat = Object.assign({}, ...[card.props.style].flat(Infinity).filter(Boolean));
    expect(flat.borderWidth).toBe(2);
    expect(card.props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
  });

  describe('artboard 17 native gap — display only', () => {
    const seg = (over: Record<string, unknown>): Record<string, unknown> => ({
      fromStationId: 'x',
      toStationId: 'y',
      lineId: '2',
      isTransfer: false,
      fromStationName: 'A',
      toStationName: 'B',
      estimatedMinutes: 5,
      ...over,
    });
    const transferRoute: RouteWithMLMeta = {
      ...baseRoute,
      segments: [
        seg({ isTransfer: true, fromStationName: '홍대입구', toStationName: '홍대입구', estimatedMinutes: 2 }),
        seg({ fromStationName: '홍대입구', toStationName: '신촌', estimatedMinutes: 3 }),
        seg({ fromStationName: '신촌', toStationName: '교대', estimatedMinutes: 13 }),
        seg({ isTransfer: true, fromStationName: '교대', toStationName: '교대', estimatedMinutes: 3 }),
        seg({ lineId: '3', fromStationName: '교대', toStationName: '남부터미널', estimatedMinutes: 2 }),
        seg({ isTransfer: true, fromStationName: '남부터미널', toStationName: '남부터미널', estimatedMinutes: 1 }),
      ] as never,
      totalMinutes: 24,
      transferCount: 1,
      lineIds: ['2', '3'],
      etaMinutes: 24,
    };

    it('drops leading/trailing transfer legs from the strip (no dangling arrow)', () => {
      const { getByTestId } = render(
        <RouteCard route={transferRoute} expanded={false} onToggleExpand={() => {}} />,
      );
      expect(getByTestId('journey-strip').props.children).toBe('t16,transfer,t2');
    });

    it('shows per-line rows on a selected transfer card only', () => {
      const { queryByTestId, getByText, rerender } = render(
        <RouteCard route={transferRoute} expanded={false} onToggleExpand={() => {}} />,
      );
      expect(queryByTestId('route-card-leg-rows')).toBeNull();
      rerender(<RouteCard route={transferRoute} expanded={false} selected onToggleExpand={() => {}} />);
      expect(queryByTestId('route-card-leg-rows')).toBeTruthy();
      expect(getByText('홍대입구 → 교대 (2개역)')).toBeTruthy();
      expect(getByText('교대 → 남부터미널 (1개역)')).toBeTruthy();
    });

    it('does not add per-line rows to single-line routes (existing inline summary only)', () => {
      const { queryByTestId } = render(
        <RouteCard route={baseRoute} expanded selected onToggleExpand={() => {}} />,
      );
      expect(queryByTestId('route-card-leg-rows')).toBeNull();
    });
  });
});
