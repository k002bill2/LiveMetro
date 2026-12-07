/**
 * RouteSummary / RouteTimeline — 홈 히어로 D안(요약 + 펼치기).
 * Pins: collapsed by default, toggle expands/collapses the timeline with
 * accessibilityState, badge/transfer order, and omission of data the route
 * model does not have (per-station times, walk minutes).
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';
import { RouteSummary } from '../RouteSummary';
import { routeChainCompact, routeEndpointMaxWidth } from '@/components/design/routeSummaryLayout';
import { RouteTimeline, routeLineLabel } from '../RouteTimeline';
import { ThemeProvider } from '@/services/theme';

// Restore spies only after RNTL's auto-cleanup (registered at import) has unmounted the tree;
// restoring inside describe-level hooks swaps useWindowDimensions' hook shape under live components.
afterEach(() => {
  jest.restoreAllMocks();
});

const wrap = (node: React.ReactElement) => render(<ThemeProvider>{node}</ThemeProvider>);

const LEGS = [
  { lineId: '2', fromStationName: '홍대입구', toStationName: '교대', stationCount: 12, minutes: 24 },
  { lineId: '3', fromStationName: '교대', toStationName: '양재', stationCount: 1, minutes: 2 },
  { lineId: 'sinbundang', fromStationName: '양재', toStationName: '판교', stationCount: 3, minutes: 13 },
] as const;

const renderSummary = () =>
  wrap(
    <RouteSummary
      origin="홍대입구"
      destination="판교"
      departureTime="08:05"
      arrivalTime="09:00"
      legs={LEGS}
      transferCount={2}
    />,
  );

describe('RouteSummary', () => {
  // RN's jest preset reports fontScale 2; pin 1 so the base-case widths are deterministic.
  beforeEach(() => {
    jest
      .spyOn(jest.requireActual('react-native'), 'useWindowDimensions')
      .mockReturnValue({ width: 360, height: 800, scale: 3, fontScale: 1 });
  });

  it('renders the summary row and the transfer bar with transfer stations in order', () => {
    const { getByText, getByTestId } = renderSummary();
    expect(getByText('홍대입구')).toBeTruthy();
    expect(getByText('판교')).toBeTruthy();
    expect(getByText('08:05')).toBeTruthy();
    expect(getByText('09:00')).toBeTruthy();
    expect(getByTestId('route-summary-toggle')).toHaveTextContent(/환승 2회 ・ 교대, 양재/);
  });

  it('chains line badges in route order', () => {
    const { getByTestId } = renderSummary();
    const chain = within(getByTestId('route-summary-badges'));
    expect(chain.getByTestId('route-summary-badge-0')).toHaveTextContent('2');
    expect(chain.getByTestId('route-summary-badge-1')).toHaveTextContent('3');
    expect(chain.getByTestId('route-summary-badge-2')).toBeTruthy();
  });

  it('draws two line-coloured rails per leg around each badge', () => {
    const { getByTestId } = renderSummary();
    const { getSubwayLineColor } = jest.requireActual('@/utils/colorUtils');
    LEGS.forEach((leg, i) => {
      ['a', 'b'].forEach((side) => {
        const style = StyleSheet.flatten(getByTestId(`route-summary-rail-${i}-${side}`).props.style);
        expect(style.backgroundColor).toBe(getSubwayLineColor(leg.lineId));
        expect(style.flex).toBe(1);
      });
    });
  });

  it('renders all 2n rails at 3pt while not compact (route-rail-a1 FIX1)', () => {
    const { getByTestId } = renderSummary();
    LEGS.forEach((_, i) => {
      ['a', 'b'].forEach((side) => {
        expect(StyleSheet.flatten(getByTestId(`route-summary-rail-${i}-${side}`).props.style).minWidth).toBe(3);
      });
    });
  });

  // Row 290 (1.0): compact (< 302) and 6dp outer rails (text 38 ≥ 37, 13px time).
  it('drops the inner (transfer) rails entirely in compact mode, keeping the two outer rails (row 290)', () => {
    const { getByTestId, queryByTestId } = renderSummary();
    fireEvent(getByTestId('route-summary-row'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 290, height: 40 } } });
    expect(getByTestId('route-summary-rail-0-a')).toBeTruthy();
    expect(getByTestId('route-summary-rail-2-b')).toBeTruthy();
    ['route-summary-rail-0-b', 'route-summary-rail-1-a', 'route-summary-rail-1-b', 'route-summary-rail-2-a'].forEach(
      (id) => expect(queryByTestId(id)).toBeNull(),
    );
    [0, 1, 2].forEach((i) => expect(getByTestId(`route-summary-badge-${i}`)).toBeTruthy());
    // Compact minimum: Σ badges 99 + 2 outer rails·6 + (n+1)·2 gaps = 119.
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(99 + 2 * 6 + 4 * 2);
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(119);
    // Outer rails read as short lines, not dots (route-rail-stack §1).
    ['route-summary-rail-0-a', 'route-summary-rail-2-b'].forEach((id) =>
      expect(StyleSheet.flatten(getByTestId(id).props.style).minWidth).toBe(6),
    );
  });

  it('keeps every rail when the measured row is wide enough (411dp → 329)', () => {
    const { getByTestId } = renderSummary();
    fireEvent(getByTestId('route-summary-row'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 329, height: 40 } } });
    LEGS.forEach((_, i) => {
      ['a', 'b'].forEach((side) => expect(getByTestId(`route-summary-rail-${i}-${side}`)).toBeTruthy());
    });
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(133);
  });

  it('keeps both rails of a single leg as outer rails (3pt)', () => {
    const { getByTestId } = wrap(
      <RouteSummary
        origin="서울역"
        destination="수서"
        legs={[{ lineId: 'GTX-A', fromStationName: '서울역', toStationName: '수서', stationCount: 3, minutes: 12 }]}
        transferCount={0}
      />,
    );
    ['a', 'b'].forEach((side) => {
      expect(StyleSheet.flatten(getByTestId(`route-summary-rail-0-${side}`).props.style).minWidth).toBe(3);
    });
  });

  it('gives the badge chain only the leftover width (basis 0) with a content minWidth', () => {
    const { getByTestId } = renderSummary();
    const chain = StyleSheet.flatten(getByTestId('route-summary-badges').props.style);
    // route-rail-fix3: with an auto basis Yoga measured the flex:1 rails at the
    // full row width, so the chain (shrink 0) pushed the destination off-screen
    // on device. Basis 0 + shrink 1 lets endpoints keep their content width.
    expect(chain.flexGrow).toBe(1);
    expect(chain.flexShrink).toBe(1);
    expect(chain.flexBasis).toBe(0);
    // Full (non-compact) chain: Σ badge widths + 2n rails·3 + (3n−1)·2 gaps. 신분당 is a pill:
    // 2·round(22·0.32) + ceil(3·15·0.9) = 14 + 41 = 55 → 22 + 22 + 55 + 18 + 16 = 133.
    expect(chain.minWidth).toBe(22 + 22 + (14 + Math.ceil(3 * 15 * 0.9)) + 6 * 3 + 8 * 2);
    expect(chain.minWidth).toBe(133);
    ['route-summary-origin-endpoint', 'route-summary-destination-endpoint'].forEach((id) => {
      const endpoint = StyleSheet.flatten(getByTestId(id).props.style);
      expect(endpoint.flexShrink).toBe(1);
      // P3-A: never narrower than the node, so the node cannot spill onto the chain.
      expect(endpoint.minWidth).toBe(36);
    });
    const chainNow = StyleSheet.flatten(getByTestId('route-summary-badges').props.style);
    expect(chainNow.columnGap).toBe(2);
    expect(StyleSheet.flatten(getByTestId('route-summary-rail-0-a').props.style).minWidth).toBe(3);
    const node = StyleSheet.flatten(getByTestId('route-summary-origin-node').props.style);
    expect(node.flexShrink).toBe(0);
  });

  it('scales the pill text estimate by the system font scale (1.3 → 145)', () => {
    const rn = jest.requireActual('react-native');
    jest.spyOn(rn, 'useWindowDimensions').mockReturnValue({ width: 360, height: 800, scale: 3, fontScale: 1.3 });
    const { getByTestId } = renderSummary();
    const chain = StyleSheet.flatten(getByTestId('route-summary-badges').props.style);
    expect(chain.minWidth).toBe(22 + 22 + (14 + Math.ceil(3 * 15 * 0.9 * 1.3)) + 6 * 3 + 8 * 2);
    expect(chain.minWidth).toBe(145);
  });

  it('sizes the chain minWidth from the leg count (2 legs = 66)', () => {
    const { getByTestId } = wrap(
      <RouteSummary origin="산곡" destination="양재" legs={LEGS.slice(0, 2)} transferCount={1} />,
    );
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(22 + 22 + 4 * 3 + 5 * 2);
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(66);
  });

  it('counts all 2n rails in the full chain minimum (3 numeric legs = 100)', () => {
    const numericLegs = [
      LEGS[0],
      LEGS[1],
      { lineId: '7', fromStationName: '양재', toStationName: '고속터미널', stationCount: 2, minutes: 4 },
    ];
    const { getByTestId } = wrap(
      <RouteSummary origin="홍대입구" destination="고속터미널" legs={numericLegs} transferCount={2} />,
    );
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(3 * 22 + 6 * 3 + 8 * 2);
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(100);
  });

  it('widens the chain minimum for a Latin pill label (GTX-A)', () => {
    const gtxLegs = [
      LEGS[0],
      { lineId: 'GTX-A', fromStationName: '교대', toStationName: '수서', stationCount: 2, minutes: 6 },
    ];
    const { getByTestId } = wrap(
      <RouteSummary origin="홍대입구" destination="수서" legs={gtxLegs} transferCount={1} />,
    );
    // Latin glyphs at 0.7: 22 + (14 + ceil(5·15·0.7)=53 → 67) + 4·3 rails + 5·2 gaps = 111.
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(
      22 + (14 + Math.ceil(5 * 15 * 0.7)) + 4 * 3 + 5 * 2,
    );
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(111);
  });

  it('estimates a lone GTX-A pill with the Latin glyph ratio (1 leg = 77, was 73-wide badge)', () => {
    const { getByTestId } = wrap(
      <RouteSummary
        origin="서울역"
        destination="수서"
        legs={[{ lineId: 'GTX-A', fromStationName: '서울역', toStationName: '수서', stationCount: 3, minutes: 12 }]}
        transferCount={0}
      />,
    );
    // 14 + ceil(5·15·0.7) = 67 badge + 2·3 rails + 2·2 gaps = 77.
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(
      14 + Math.ceil(5 * 15 * 0.7) + 2 * 3 + 2 * 2,
    );
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(77);
  });

  it('estimates a lone incheon1 (mixed Hangul+digit) pill: 2 Hangul + 1 digit (1 leg = 62)', () => {
    const { getByTestId } = wrap(
      <RouteSummary
        origin="계양"
        destination="송도달빛축제공원"
        legs={[{ lineId: 'incheon1', fromStationName: '계양', toStationName: '송도달빛축제공원', stationCount: 5, minutes: 10 }]}
        transferCount={0}
      />,
    );
    // Badge: 14 padding + ceil((0.9+0.9+0.7)·15)=38 → 52; + 2·3 rails + 2·2 gaps = 62.
    const badge = 14 + Math.ceil((0.9 + 0.9 + 0.7) * 15);
    expect(badge).toBe(52);
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(badge + 2 * 3 + 2 * 2);
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(62);
  });

  it('keeps departure/arrival times on one line (P3-B)', () => {
    const { getByText } = renderSummary();
    expect(getByText('08:05').props.numberOfLines).toBe(1);
    expect(getByText('09:00').props.numberOfLines).toBe(1);
  });

  // min-font-13-route: the time is 13px, the app minimum, so it never auto-shrinks.
  it('never auto-shrinks times or names (15px minimum, min-font-15)', () => {
    const { getByText } = renderSummary();
    ['08:05', '09:00'].forEach((t) => {
      expect(getByText(t).props.adjustsFontSizeToFit).toBeUndefined();
      expect(getByText(t).props.minimumFontScale).toBeUndefined();
      expect(StyleSheet.flatten(getByText(t).props.style).fontSize).toBe(15);
    });
    ['홍대입구', '판교'].forEach((n) => {
      expect(getByText(n).props.numberOfLines).toBe(1);
      expect(getByText(n).props.adjustsFontSizeToFit).toBeUndefined();
      expect(getByText(n).props.minimumFontScale).toBeUndefined();
    });
  });

  it('leaves endpoints uncapped until the summary row is measured', () => {
    const { getByTestId } = renderSummary();
    ['route-summary-origin-endpoint', 'route-summary-destination-endpoint'].forEach((id) => {
      expect(StyleSheet.flatten(getByTestId(id).props.style).maxWidth).toBeUndefined();
    });
  });

  // Row 290 keeps 6dp outer rails (row 278 falls back to 3dp with the 13px time).
  it('caps each endpoint by the compact chain minimum once measured (290 − 119 − 12)/2 = 79.5', () => {
    const { getByTestId } = renderSummary();
    fireEvent(getByTestId('route-summary-row'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 290, height: 40 } } });
    ['route-summary-origin-endpoint', 'route-summary-destination-endpoint'].forEach((id) => {
      expect(StyleSheet.flatten(getByTestId(id).props.style).maxWidth).toBe(79.5);
    });
  });

  it('caps each endpoint by the full chain minimum when not compact (329 − 133 − 12)/2 = 92', () => {
    const { getByTestId } = renderSummary();
    fireEvent(getByTestId('route-summary-row'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 329, height: 40 } } });
    ['route-summary-origin-endpoint', 'route-summary-destination-endpoint'].forEach((id) => {
      expect(StyleSheet.flatten(getByTestId(id).props.style).maxWidth).toBe(92);
    });
  });

  it('exposes the whole route as one accessibility label on the summary row', () => {
    const { getByLabelText } = renderSummary();
    expect(
      getByLabelText('경로: 08:05 홍대입구 출발, 2호선 12개 역, 3호선 1개 역, 신분당선 3개 역, 09:00 판교 도착'),
    ).toBeTruthy();
  });

  it('origin node has no border', () => {
    const { getByTestId } = renderSummary();
    const style = StyleSheet.flatten(getByTestId('route-summary-origin-node').props.style);
    expect(style.borderWidth).toBeUndefined();
    expect(style.borderColor).toBeUndefined();
  });

  it('is collapsed by default', () => {
    const { getByTestId, queryByTestId, getByText } = renderSummary();
    expect(queryByTestId('route-timeline')).toBeNull();
    expect(getByTestId('route-summary-toggle').props.accessibilityState).toEqual({ expanded: false });
    expect(getByText('경로 보기')).toBeTruthy();
  });

  it('expands on press and collapses on a second press', () => {
    const { getByTestId, queryByTestId, getByText } = renderSummary();
    const toggle = getByTestId('route-summary-toggle');
    fireEvent.press(toggle);
    expect(getByTestId('route-timeline')).toBeTruthy();
    expect(getByTestId('route-summary-toggle').props.accessibilityState).toEqual({ expanded: true });
    expect(getByText('접기')).toBeTruthy();
    fireEvent.press(getByTestId('route-summary-toggle'));
    expect(queryByTestId('route-timeline')).toBeNull();
    expect(getByTestId('route-summary-toggle').props.accessibilityState).toEqual({ expanded: false });
  });

  it('labels the toggle as a button with the transfer count', () => {
    const { getByTestId } = renderSummary();
    const toggle = getByTestId('route-summary-toggle');
    expect(toggle.props.accessibilityRole).toBe('button');
    expect(toggle.props.accessibilityLabel).toBe('경로 보기, 환승 2회');
  });
});

describe('routeEndpointMaxWidth', () => {
  it('splits the row width left by the chain and the two 6pt gaps evenly', () => {
    expect(routeEndpointMaxWidth(278, 116)).toBe(75);
    expect(routeEndpointMaxWidth(329, 126)).toBe(95.5);
  });

  it('is unbounded before the row is measured', () => {
    expect(routeEndpointMaxWidth(undefined, 116)).toBeUndefined();
  });

  it('never drops below the node size, even when the chain overfills the row', () => {
    expect(routeEndpointMaxWidth(100, 116)).toBe(36);
    expect(routeEndpointMaxWidth(150, 116)).toBe(36);
  });
});

describe('routeChainCompact', () => {
  const ONE_LEG = [LEGS[2]];

  it('is false until the row is measured', () => {
    expect(routeChainCompact(undefined, LEGS, 1)).toBe(false);
  });

  // Endpoint comfort = 36 node + 8 gap + ceil(2.8·13·fs): 81 @1.0, 92 @1.3 (min-font-13-route: was 12px → 78/88).
  // Full chain minimum (2 + 3 + 신분당): 128 @1.0, 138 @1.3.
  it('is true at 360dp (row 278) and false at 411dp (row 329) for 3 legs incl. 신분당', () => {
    expect(routeChainCompact(278, LEGS, 1)).toBe(true); // 278 − 12 − 162 = 104 < 128
    expect(routeChainCompact(329, LEGS, 1)).toBe(false); // 329 − 12 − 162 = 155 ≥ 128
  });

  it('is never compact for a single leg (no inner rails)', () => {
    expect(routeChainCompact(100, ONE_LEG, 1)).toBe(false);
    expect(routeChainCompact(278, ONE_LEG, 1.3)).toBe(false);
  });

  // min-font-15: boundaries moved to 317/355 (15px time, 15px pill labels).
  it('flips at the fontScale-dependent boundary (1.0: 317, 1.3: 355)', () => {
    expect(routeChainCompact(316, LEGS, 1)).toBe(true);
    expect(routeChainCompact(317, LEGS, 1)).toBe(false);
    expect(routeChainCompact(354, LEGS, 1.3)).toBe(true);
    expect(routeChainCompact(355, LEGS, 1.3)).toBe(false);
    expect(routeChainCompact(278, LEGS, 1.3)).toBe(true);
  });
});

describe('RouteSummary compact outer rails at large font scale', () => {
  it('renders 6dp outer rails at 278·1.0 and 3dp at 278·1.3 (chain min follows)', () => {
    const rn = jest.requireActual('react-native');
    const spy = jest.spyOn(rn, 'useWindowDimensions');
    spy.mockReturnValue({ width: 360, height: 800, scale: 3, fontScale: 1.3 });
    const { getByTestId } = renderSummary();
    fireEvent(getByTestId('route-summary-row'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 278, height: 40 } } });
    ['route-summary-rail-0-a', 'route-summary-rail-2-b'].forEach((id) =>
      expect(StyleSheet.flatten(getByTestId(id).props.style).minWidth).toBe(3),
    );
    // badges 111 + 2·3 + 4·2 = 125; endpoint cap (278 − 125 − 12)/2 = 70.5.
    expect(StyleSheet.flatten(getByTestId('route-summary-badges').props.style).minWidth).toBe(125);
    expect(StyleSheet.flatten(getByTestId('route-summary-origin-endpoint').props.style).maxWidth).toBe(70.5);
  });
});

describe('RouteTimeline', () => {
  const renderTimeline = (times: { departureTime?: string; arrivalTime?: string } = {}) =>
    wrap(<RouteTimeline origin="홍대입구" destination="판교" legs={LEGS} {...times} />);

  it('renders each leg with line label, station count and minutes', () => {
    const { getByTestId } = renderTimeline();
    expect(getByTestId('route-timeline-leg-0')).toHaveTextContent(/2호선 ・ 12개 역/);
    expect(getByTestId('route-timeline-leg-0')).toHaveTextContent(/24분/);
    expect(getByTestId('route-timeline-leg-1')).toHaveTextContent(/3호선 ・ 1개 역/);
  });

  it('renders transfer stations between legs in order', () => {
    const { getByTestId, queryByTestId } = renderTimeline();
    expect(getByTestId('route-timeline-transfer-0')).toHaveTextContent(/교대 환승/);
    expect(getByTestId('route-timeline-transfer-1')).toHaveTextContent(/양재 환승/);
    expect(queryByTestId('route-timeline-transfer-2')).toBeNull();
  });

  it('draws a flexible line-coloured rail per leg (r3: rail was 0pt tall)', () => {
    const { getByTestId } = renderTimeline();
    const { getSubwayLineColor } = jest.requireActual('@/utils/colorUtils');
    LEGS.forEach((leg, i) => {
      const style = StyleSheet.flatten(getByTestId(`route-timeline-rail-${i}`).props.style);
      expect(style.backgroundColor).toBe(getSubwayLineColor(leg.lineId));
      expect(style.flex).toBe(1);
      expect(style.width).toBe(4);
    });
  });

  it('omits per-station times and walk minutes the route model does not have', () => {
    const { queryByText, getByTestId } = renderTimeline();
    expect(queryByText(/도보/)).toBeNull();
    expect(getByTestId('route-timeline-transfer-0')).not.toHaveTextContent(/\d{2}:\d{2}/);
    expect(queryByText(/\d{2}:\d{2}/)).toBeNull();
  });

  it('shows departure/arrival times only when provided', () => {
    const { getByText } = renderTimeline({ departureTime: '08:05', arrivalTime: '09:00' });
    expect(getByText('08:05')).toBeTruthy();
    expect(getByText('09:00')).toBeTruthy();
  });

  it('renders a graph-slug leg with Korean line label and badge (산곡→선릉 실경로)', () => {
    const { getByTestId } = wrap(
      <RouteTimeline
        origin="산곡"
        destination="선릉"
        legs={[
          { lineId: '7', fromStationName: '산곡', toStationName: '강남구청', stationCount: 30, minutes: 70 },
          { lineId: 'bundang', fromStationName: '강남구청', toStationName: '선릉', stationCount: 2, minutes: 4 },
        ]}
      />,
    );
    expect(getByTestId('route-timeline-leg-1')).toHaveTextContent(/수인분당선 ・ 2개 역/);
    expect(getByTestId('route-timeline-leg-1')).toHaveTextContent(/분당/);
    expect(getByTestId('route-timeline-leg-1')).not.toHaveTextContent(/bundang/);
  });

  it('labels graph slugs in Korean (#361)', () => {
    expect(routeLineLabel('2')).toBe('2호선');
    expect(routeLineLabel('bundang')).toBe('수인분당선');
  });
});
