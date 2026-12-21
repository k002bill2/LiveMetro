/**
 * TrainPositionScreen test suite — branch chips, direction labels,
 * station-timeline join, and state panels.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import TrainPositionScreen from '../TrainPositionScreen';
import { useTrainPositions } from '@/hooks/useTrainPositions';
import type { TrainPosition } from '@/models/trainPosition';
import { Dimensions, StyleSheet } from 'react-native';
import { getLineBranches, buildStationNameToIdMap, STATIONS } from '@/utils/subwayMapData';
import { TIMELINE_ROW_HEIGHT } from '@/components/station/StationTimelineRow';
import { computeMarkerTop, getTrainMarkerHeight } from '@/components/station/TrainMarkerOverlay';
import { ChevronDown, ChevronUp } from 'lucide-react-native';

const mockUseRoute = jest.fn(
  (): { params: { lineId: string; focusStationId?: string } } => ({
    params: { lineId: '2', focusStationId: 'city_hall_1' },
  })
);

jest.mock('@react-navigation/native', () => ({
  useIsFocused: jest.fn(() => true),
  useRoute: () => mockUseRoute(),
}));

jest.mock('@/services/theme/themeContext', () => ({
  useTheme: jest.fn(() => ({ isDark: false })),
}));

jest.mock('@/hooks/useTrainPositions', () => ({
  useTrainPositions: jest.fn(),
}));

// TrainMarkerOverlay cards animate via Animated.timing (setTimeout-driven in
// jest); fake timers keep frames from firing outside act() after teardown.
jest.useFakeTimers();

const mockedUseTrainPositions = useTrainPositions as jest.Mock;

const buildPosition = (overrides: Partial<TrainPosition> = {}): TrainPosition => ({
  trainNo: '2438',
  subwayId: '1002',
  stationId: '0201',
  stationName: '시청',
  direction: 'up',
  terminalName: '성수',
  status: 'arrived',
  isExpress: false,
  isLastTrain: false,
  receivedAt: 1700000000000,
  ...overrides,
});

const okState = (positions: TrainPosition[]) => ({
  positions,
  loading: false,
  error: null,
  lastUpdated: new Date('2026-06-11T12:00:00+09:00'),
  isStale: false,
  unsupported: false,
  refetch: jest.fn(),
});

describe('TrainPositionScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseRoute.mockReturnValue({ params: { lineId: '2', focusStationId: 'city_hall_1' } });
    mockedUseTrainPositions.mockReturnValue(okState([]));
  });

  it('renders 3 branch chips for Line 2 (순환선/성수–신설동/신도림–까치산)', () => {
    mockedUseTrainPositions.mockReturnValue(okState([buildPosition()]));
    const { getByTestId, getByText } = render(<TrainPositionScreen />);
    expect(getByTestId('train-position-branch-chips')).toBeTruthy();
    expect(getByText('순환선')).toBeTruthy();
    expect(getByText('성수–신설동')).toBeTruthy();
    expect(getByText('신도림–까치산')).toBeTruthy();
  });

  it('shows 내선순환/외선순환 direction labels on the Line 2 loop', () => {
    mockedUseTrainPositions.mockReturnValue(okState([buildPosition()]));
    const { getByText } = render(<TrainPositionScreen />);
    expect(getByText('내선순환')).toBeTruthy();
    expect(getByText('외선순환')).toBeTruthy();
  });

  it('switches to 상행/하행 labels and branch stations when a 지선 chip is selected', () => {
    mockedUseTrainPositions.mockReturnValue(okState([buildPosition()]));
    const { getByTestId, getByText, queryByTestId } = render(<TrainPositionScreen />);

    fireEvent.press(getByTestId('train-position-chip-2-2')); // 신도림–까치산

    expect(getByText('상행')).toBeTruthy();
    expect(getByText('하행')).toBeTruthy();
    expect(getByTestId('train-position-row-kkachisan')).toBeTruthy();
    expect(queryByTestId('train-position-row-city_hall_1')).toBeNull();
  });

  it('joins trains onto the overlay marker by normalized name', () => {
    mockedUseTrainPositions.mockReturnValue(
      okState([buildPosition({ trainNo: '2438', stationName: '시청' })])
    );
    const { getByTestId } = render(<TrainPositionScreen />);
    expect(getByTestId('train-position-overlay-marker-2438', { includeHiddenElements: true })).toBeTruthy();
  });

  it('filters markers by the selected direction (down train hidden on up)', () => {
    mockedUseTrainPositions.mockReturnValue(
      okState([buildPosition({ trainNo: '2445', direction: 'down' })])
    );
    const { queryByTestId, getByTestId } = render(<TrainPositionScreen />);
    expect(queryByTestId('train-position-overlay-marker-2445', { includeHiddenElements: true })).toBeNull();

    fireEvent.press(getByTestId('train-position-direction-down'));
    expect(getByTestId('train-position-overlay-marker-2445', { includeHiddenElements: true })).toBeTruthy();
  });

  it('skips trains whose station name fails the join (no crash, no marker)', () => {
    mockedUseTrainPositions.mockReturnValue(
      okState([buildPosition({ trainNo: '9999', stationName: '존재하지않는역' })])
    );
    const { queryByTestId, getByTestId } = render(<TrainPositionScreen />);
    expect(getByTestId('train-position-list')).toBeTruthy();
    expect(queryByTestId('train-position-overlay-marker-9999', { includeHiddenElements: true })).toBeNull();
  });

  it('keeps a single marker per trainNo after a poll moves the train (animated, not remounted)', () => {
    mockedUseTrainPositions.mockReturnValue(
      okState([buildPosition({ trainNo: '2438', stationName: '시청', status: 'arrived' })])
    );
    const { rerender, getAllByTestId } = render(<TrainPositionScreen />);

    mockedUseTrainPositions.mockReturnValue(
      okState([buildPosition({ trainNo: '2438', stationName: '충정로', status: 'entering' })])
    );
    rerender(<TrainPositionScreen />);

    expect(getAllByTestId('train-position-overlay-marker-2438', { includeHiddenElements: true })).toHaveLength(1);
  });

  it('joins 7호선 parenthesized/alias statnNm onto 공릉·이수·자양 and counts them (#466)', () => {
    mockUseRoute.mockReturnValue({ params: { lineId: '7', focusStationId: undefined } });
    mockedUseTrainPositions.mockReturnValue(
      okState([
        buildPosition({ trainNo: '7001', subwayId: '1007', stationName: '공릉(서울산업대입구)' }),
        buildPosition({ trainNo: '7002', subwayId: '1007', stationName: '총신대입구(이수)' }),
        buildPosition({ trainNo: '7003', subwayId: '1007', stationName: '뚝섬유원지' }),
      ])
    );
    const { getByText, getByTestId } = render(<TrainPositionScreen />);
    expect(getByText('운행 중 3대')).toBeTruthy();

    const branch = getLineBranches('7')[0]!;
    const nameToId = buildStationNameToIdMap(branch.stationIds);
    const expectations: readonly (readonly [string, string])[] = [
      ['7001', '공릉'],
      ['7002', '이수'],
      ['7003', '자양'],
    ];
    for (const [trainNo, stationName] of expectations) {
      const stationIndex = branch.stationIds.indexOf(nameToId.get(stationName)!);
      expect(stationIndex).toBeGreaterThanOrEqual(0);
      const marker = getByTestId(`train-position-overlay-marker-${trainNo}`, { includeHiddenElements: true });
      const style = StyleSheet.flatten(marker.props.style) as { transform?: { translateY?: unknown }[] };
      const translateY = style.transform?.find((t) => t.translateY !== undefined)?.translateY;
      expect(translateY).toBe(computeMarkerTop(stationIndex, false, 0, getTrainMarkerHeight(Dimensions.get('window').fontScale)));
    }
  });

it.each([1, 1.15, 1.3, 2])(
    'keeps the first station between card inside the list top (fontScale %s)',
    (fs) => {
      const realGet = Dimensions.get.bind(Dimensions);
      const spy = jest
        .spyOn(Dimensions, 'get')
        .mockImplementation((dim) => (dim === 'window' ? { ...realGet('window'), fontScale: fs } : realGet(dim)));
      try {
        mockUseRoute.mockReturnValue({ params: { lineId: '9', focusStationId: undefined } });
        const branch = getLineBranches('9')[0]!;
        const firstName = STATIONS[branch.stationIds[0]!]!.name;
        mockedUseTrainPositions.mockReturnValue(
          okState([buildPosition({ trainNo: '9001', subwayId: '1009', stationName: firstName, status: 'entering', direction: 'down' })])
        );
        // direction down + unresolved terminal → fallback travel +1 (upper boundary of row 0)
        const { getByTestId } = render(<TrainPositionScreen />);
        fireEvent.press(getByTestId('train-position-direction-down'));
        const marker = getByTestId('train-position-overlay-marker-9001', { includeHiddenElements: true });
        const markerStyle = StyleSheet.flatten(marker.props.style) as { transform?: { translateY?: unknown }[] };
        const top = markerStyle.transform?.find((t) => t.translateY !== undefined)?.translateY as number;
        const h = getTrainMarkerHeight(fs);
        expect(top).toBe(computeMarkerTop(0, true, 0, h));

        const list = getByTestId('train-position-list');
        const paddingTop = Number(StyleSheet.flatten(list.props.contentContainerStyle).paddingTop ?? 0);
        expect(paddingTop + top).toBeGreaterThanOrEqual(0);
        // Row offsets reported to FlatList include the same top inset.
        const layout = list.props.getItemLayout(null, 3) as { offset: number };
        expect(layout.offset).toBe(paddingTop + TIMELINE_ROW_HEIGHT * 3);
      } finally {
        spy.mockRestore();
      }
    }
  );

  it('hides the chip row for single-trunk lines and shows 상행/하행', () => {
    mockUseRoute.mockReturnValue({ params: { lineId: '9', focusStationId: undefined } });
    mockedUseTrainPositions.mockReturnValue(okState([buildPosition()]));
    const { queryByTestId, getByText } = render(<TrainPositionScreen />);
    expect(queryByTestId('train-position-branch-chips')).toBeNull();
    expect(getByText('상행')).toBeTruthy();
    expect(getByText('하행')).toBeTruthy();
  });

  it('shows the loading panel while the first fetch is in flight', () => {
    mockedUseTrainPositions.mockReturnValue({
      positions: [],
      loading: true,
      error: null,
      lastUpdated: null,
      isStale: false,
      refetch: jest.fn(),
    });
    const { getByTestId } = render(<TrainPositionScreen />);
    expect(getByTestId('train-position-loading')).toBeTruthy();
  });

  it('shows the error panel with a retry affordance that calls refetch', () => {
    const refetch = jest.fn();
    mockedUseTrainPositions.mockReturnValue({
      positions: [],
      loading: false,
      error: '열차 위치를 불러오지 못했습니다',
      lastUpdated: null,
      isStale: false,
      refetch,
    });
    const { getByTestId } = render(<TrainPositionScreen />);
    fireEvent.press(getByTestId('train-position-error-retry'));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('shows the empty panel when no trains are running', () => {
    mockedUseTrainPositions.mockReturnValue(okState([]));
    const { getByTestId } = render(<TrainPositionScreen />);
    expect(getByTestId('train-position-empty')).toBeTruthy();
  });

  it('renders the timeline and joins trains for a Korean line name id (수인분당선)', () => {
    // Regression: Station.lineId for non-numeric lines is the Seoul API
    // Korean name; before resolveLineKey the LINE_STATIONS lookup missed
    // ('bundang' key) and the screen showed 운행 중 0대 over a blank list
    // while the API was returning trains.
    mockUseRoute.mockReturnValue({ params: { lineId: '수인분당선', focusStationId: undefined } });
    mockedUseTrainPositions.mockReturnValue(
      // 왕십리 — near the head of the bundang order so the row is inside
      // the FlatList initial render window under test virtualization.
      okState([buildPosition({ trainNo: '6152', stationName: '왕십리', terminalName: '왕십리' })])
    );
    const { getByTestId, getByText } = render(<TrainPositionScreen />);
    expect(getByTestId('train-position-row-wangsimni')).toBeTruthy();
    expect(
      getByTestId('train-position-overlay-marker-6152', { includeHiddenElements: true })
    ).toBeTruthy();
    expect(getByText('운행 중 1대')).toBeTruthy();
  });

  it('resolves an external station_cd focusStationId to pick the containing branch', () => {
    // StationDetail passes the Seoul station_cd (까치산 2호선 = '0200');
    // branch.stationIds hold internal slugs, so without resolution the
    // initial-branch selection never matched and fell back to the loop.
    mockUseRoute.mockReturnValue({ params: { lineId: '2', focusStationId: '0200' } });
    mockedUseTrainPositions.mockReturnValue(okState([buildPosition()]));
    const { getByTestId, queryByTestId } = render(<TrainPositionScreen />);
    expect(getByTestId('train-position-row-kkachisan')).toBeTruthy();
    expect(queryByTestId('train-position-row-city_hall_1')).toBeNull();
  });

  it('shows the unsupported panel instead of 운행 종료 for lines the Seoul API does not provide', () => {
    mockUseRoute.mockReturnValue({ params: { lineId: '김포도시철도', focusStationId: undefined } });
    mockedUseTrainPositions.mockReturnValue({ ...okState([]), unsupported: true });
    const { getByTestId, queryByTestId, getByText } = render(<TrainPositionScreen />);
    expect(getByTestId('train-position-unsupported')).toBeTruthy();
    expect(getByText('이 노선은 실시간 열차 위치 정보를 제공하지 않아요')).toBeTruthy();
    expect(queryByTestId('train-position-empty')).toBeNull();
    expect(queryByTestId('train-position-list')).toBeNull();
  });

  it('marks stale data in the status row', () => {
    mockedUseTrainPositions.mockReturnValue({
      ...okState([buildPosition()]),
      isStale: true,
      error: '열차 위치를 불러오지 못했습니다',
    });
    const { getByText } = render(<TrainPositionScreen />);
    expect(getByText(/이전 데이터/)).toBeTruthy();
  });
});

describe('TrainPositionScreen travel direction (travelSign)', () => {
  type Box = { top: number; height: number; arrow: { top?: unknown; bottom?: unknown } | null };
  const readMarker = (view: ReturnType<typeof render>, trainNo: string): Box => {
    const marker = view.getByTestId(`train-position-overlay-marker-${trainNo}`, { includeHiddenElements: true });
    const style = StyleSheet.flatten(marker.props.style) as { height?: number; transform?: { translateY?: unknown }[] };
    const moving = view.queryByTestId(`train-position-overlay-marker-${trainNo}-moving`, { includeHiddenElements: true });
    return {
      top: style.transform?.find((t) => t.translateY !== undefined)?.translateY as number,
      height: Number(style.height),
      arrow: moving ? (StyleSheet.flatten(moving.props.style) as { top?: unknown; bottom?: unknown }) : null,
    };
  };
  const glyph = (view: ReturnType<typeof render>, trainNo: string): 'down' | 'up' | 'none' => {
    const moving = view.getByTestId(`train-position-overlay-marker-${trainNo}-moving`, { includeHiddenElements: true });
    if (moving.findAllByType(ChevronDown).length > 0) return 'down';
    if (moving.findAllByType(ChevronUp).length > 0) return 'up';
    return 'none';
  };
  const pointsDown = (b: Box): boolean => b.arrow !== null && b.arrow.top === undefined && typeof b.arrow.bottom === 'number';
  const pointsUp = (b: Box): boolean => b.arrow !== null && b.arrow.bottom === undefined && typeof b.arrow.top === 'number';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('2호선 내선 성수행 trains at 왕십리·한양대 (departed) point ↓ (진단 재현)', () => {
    mockUseRoute.mockReturnValue({ params: { lineId: '2', focusStationId: 'city_hall_1' } });
    mockedUseTrainPositions.mockReturnValue(
      okState([
        buildPosition({ trainNo: '2436', stationName: '왕십리', direction: 'up', status: 'departed', terminalName: '성수' }),
        buildPosition({ trainNo: '3432', stationName: '한양대', direction: 'up', status: 'departed', terminalName: '성수' }),
      ])
    );
    const view = render(<TrainPositionScreen />);
    expect(pointsDown(readMarker(view, '2436'))).toBe(true);
    expect(pointsDown(readMarker(view, '3432'))).toBe(true);
    expect(glyph(view, '2436')).toBe('down');
    expect(glyph(view, '3432')).toBe('down');
  });

  it('2호선 내선 entering card sits on the upper boundary (travel +1)', () => {
    mockUseRoute.mockReturnValue({ params: { lineId: '2', focusStationId: 'city_hall_1' } });
    mockedUseTrainPositions.mockReturnValue(
      okState([buildPosition({ trainNo: '2440', stationName: '성수', direction: 'up', status: 'entering', terminalName: '성수' })])
    );
    const view = render(<TrainPositionScreen />);
    const branch = getLineBranches('2')[0]!;
    const idx = branch.stationIds.indexOf(buildStationNameToIdMap(branch.stationIds).get('성수')!);
    const m = readMarker(view, '2440');
    expect(m.top + m.height / 2).toBe(idx * TIMELINE_ROW_HEIGHT);
  });

  it('2호선 외선(down) train points ↑', () => {
    mockUseRoute.mockReturnValue({ params: { lineId: '2', focusStationId: 'city_hall_1' } });
    mockedUseTrainPositions.mockReturnValue(
      okState([buildPosition({ trainNo: '2501', stationName: '왕십리', direction: 'down', status: 'departed', terminalName: '성수' })])
    );
    const view = render(<TrainPositionScreen />);
    fireEvent.press(view.getByTestId('train-position-direction-down'));
    expect(pointsUp(readMarker(view, '2501'))).toBe(true);
    expect(glyph(view, '2501')).toBe('up');
  });

  describe('non-loop line (3호선) follows the terminal position', () => {
    const branch = getLineBranches('3')[0]!;
    const name = (i: number): string => STATIONS[branch.stationIds[i]!]!.name;
    const mid = Math.floor(branch.stationIds.length / 2);

    it('terminal at the lower index (first station) → ↑', () => {
      mockUseRoute.mockReturnValue({ params: { lineId: '3', focusStationId: undefined } });
      mockedUseTrainPositions.mockReturnValue(
        okState([buildPosition({ trainNo: '3101', subwayId: '1003', stationName: name(mid), direction: 'down', status: 'departed', terminalName: name(0) })])
      );
      const view = render(<TrainPositionScreen />);
      fireEvent.press(view.getByTestId('train-position-direction-down'));
      expect(pointsUp(readMarker(view, '3101'))).toBe(true);
    });

    it('terminal at the higher index (last station) → ↓ and entering card on the upper boundary', () => {
      const last = branch.stationIds.length - 1;
      mockUseRoute.mockReturnValue({ params: { lineId: '3', focusStationId: undefined } });
      mockedUseTrainPositions.mockReturnValue(
        okState([
          buildPosition({ trainNo: '3102', subwayId: '1003', stationName: name(mid), direction: 'up', status: 'departed', terminalName: name(last) }),
          buildPosition({ trainNo: '3103', subwayId: '1003', stationName: name(mid - 2), direction: 'up', status: 'entering', terminalName: name(last) }),
        ])
      );
      const view = render(<TrainPositionScreen />);
      expect(pointsDown(readMarker(view, '3102'))).toBe(true);
      const e = readMarker(view, '3103');
      expect(e.top + e.height / 2).toBe((mid - 2) * TIMELINE_ROW_HEIGHT);
    });

    it('terminal at the lower index → entering card on the lower boundary', () => {
      mockUseRoute.mockReturnValue({ params: { lineId: '3', focusStationId: undefined } });
      mockedUseTrainPositions.mockReturnValue(
        okState([buildPosition({ trainNo: '3104', subwayId: '1003', stationName: name(mid), direction: 'up', status: 'entering', terminalName: name(0) })])
      );
      const view = render(<TrainPositionScreen />);
      const e = readMarker(view, '3104');
      expect(e.top + e.height / 2).toBe((mid + 1) * TIMELINE_ROW_HEIGHT);
    });
  });

  it('fallback (terminal not on the branch) keeps the legacy arrow: up → ↑', () => {
    mockUseRoute.mockReturnValue({ params: { lineId: '3', focusStationId: undefined } });
    const branch = getLineBranches('3')[0]!;
    mockedUseTrainPositions.mockReturnValue(
      okState([buildPosition({ trainNo: '3201', subwayId: '1003', stationName: STATIONS[branch.stationIds[5]!]!.name, direction: 'up', status: 'departed', terminalName: '없는역' })])
    );
    const view = render(<TrainPositionScreen />);
    expect(pointsUp(readMarker(view, '3201'))).toBe(true);
  });

  it.each([1, 1.3, 2])('B: two stacked between cards at the first/last boundary stay inside the list content (fontScale %s)', (fs) => {
    const realGet = Dimensions.get.bind(Dimensions);
    const spy = jest
      .spyOn(Dimensions, 'get')
      .mockImplementation((dim) => (dim === 'window' ? { ...realGet('window'), fontScale: fs } : realGet(dim)));
    try {
      mockUseRoute.mockReturnValue({ params: { lineId: '9', focusStationId: undefined } });
      const branch = getLineBranches('9')[0]!;
      const lastIndex = branch.stationIds.length - 1;
      const nameAt = (i: number): string => STATIONS[branch.stationIds[i]!]!.name;
      const lastTerm = nameAt(lastIndex);
      const firstTerm = nameAt(0);
      // 9호선: terminal below the current station → +1 (first-boundary stack), above → -1 (last-boundary stack)
      mockedUseTrainPositions.mockReturnValue(
        okState([
          buildPosition({ trainNo: '9101', subwayId: '1009', stationName: nameAt(lastIndex), status: 'departed_prev', direction: 'up', terminalName: firstTerm }),
          buildPosition({ trainNo: '9102', subwayId: '1009', stationName: nameAt(lastIndex), status: 'entering', direction: 'up', terminalName: firstTerm }),
          buildPosition({ trainNo: '9103', subwayId: '1009', stationName: nameAt(0), status: 'entering', direction: 'up', terminalName: lastTerm }),
          buildPosition({ trainNo: '9104', subwayId: '1009', stationName: nameAt(0), status: 'departed_prev', direction: 'up', terminalName: lastTerm }),
        ])
      );
      const view = render(<TrainPositionScreen />);
      const content = StyleSheet.flatten(view.getByTestId('train-position-list').props.contentContainerStyle);
      const paddingTop = Number(content.paddingTop ?? 0);
      const paddingBottom = Number(content.paddingBottom ?? 0);
      const contentHeight = paddingTop + branch.stationIds.length * TIMELINE_ROW_HEIGHT + paddingBottom;
      for (const no of ['9101', '9102', '9103', '9104']) {
        const m = readMarker(view, no);
        expect(paddingTop + m.top).toBeGreaterThanOrEqual(0);
        expect(paddingTop + m.top + m.height).toBeLessThanOrEqual(contentHeight);
      }
      const a = readMarker(view, '9101');
      const b = readMarker(view, '9102');
      expect(Math.abs(a.top - b.top)).toBeGreaterThanOrEqual(a.height);
    } finally {
      spy.mockRestore();
    }
  });

  it.each([1, 1.3, 2])('keeps the last station travel -1 between card inside the list content (fontScale %s)', (fs) => {
    const realGet = Dimensions.get.bind(Dimensions);
    const spy = jest
      .spyOn(Dimensions, 'get')
      .mockImplementation((dim) => (dim === 'window' ? { ...realGet('window'), fontScale: fs } : realGet(dim)));
    try {
      mockUseRoute.mockReturnValue({ params: { lineId: '9', focusStationId: undefined } });
      const branch = getLineBranches('9')[0]!;
      const lastIndex = branch.stationIds.length - 1;
      const lastName = STATIONS[branch.stationIds[lastIndex]!]!.name;
      mockedUseTrainPositions.mockReturnValue(
        okState([buildPosition({ trainNo: '9002', subwayId: '1009', stationName: lastName, status: 'departed_prev', direction: 'up', terminalName: '없는역' })])
      );
      const view = render(<TrainPositionScreen />);
      const m = readMarker(view, '9002');
      expect(m.top).toBe(computeMarkerTop(lastIndex, true, 0, getTrainMarkerHeight(fs), -1));
      const content = StyleSheet.flatten(view.getByTestId('train-position-list').props.contentContainerStyle);
      const paddingTop = Number(content.paddingTop ?? 0);
      const paddingBottom = Number(content.paddingBottom ?? 0);
      const contentHeight = paddingTop + branch.stationIds.length * TIMELINE_ROW_HEIGHT + paddingBottom;
      expect(paddingTop + m.top).toBeGreaterThanOrEqual(0);
      expect(paddingTop + m.top + m.height).toBeLessThanOrEqual(contentHeight);
    } finally {
      spy.mockRestore();
    }
  });
});
