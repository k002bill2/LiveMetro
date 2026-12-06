/**
 * route-rail-stack §2 — full → compact → stacked layout choice and the stacked
 * (two-row) RouteSummary render.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';
import { RouteSummary } from '@/components/design/RouteSummary';
import { chooseRouteLayout, routeTimeFloor } from '@/components/design/routeSummaryLayout';
import type { RouteDisplayLeg } from '@/components/design/RouteTimeline';
import { ThemeProvider } from '@/services/theme';

const leg = (lineId: string, from: string, to: string): RouteDisplayLeg => ({
  lineId,
  fromStationName: from,
  toStationName: to,
  stationCount: 3,
  minutes: 5,
});

/** 7 · 3 · 신분당 (환승 2회). */
const LEGS3: readonly RouteDisplayLeg[] = [leg('7', '가', '나'), leg('3', '나', '다'), leg('sinbundang', '다', '라')];
/** 7 · 2 · 경의중앙(배지 「경의」) · GTX-A (환승 3회). */
const LEGS4: readonly RouteDisplayLeg[] = [
  leg('7', '가', '나'),
  leg('2', '나', '다'),
  leg('gyeongui', '다', '라'),
  leg('gtx_a', '라', '마'),
];
/** Pill-heavy worst case: 신분당 · GTX-A · 경의 · 신분당. */
const LEGS_WIDE: readonly RouteDisplayLeg[] = [
  leg('sinbundang', '가', '나'),
  leg('gtx_a', '나', '다'),
  leg('gyeongui', '다', '라'),
  leg('sinbundang', '라', '마'),
];
/** 7 · 3 (환승 1회). */
const LEGS2: readonly RouteDisplayLeg[] = [leg('7', '가', '나'), leg('3', '나', '다')];

// Row widths: 360dp screen → 278, 411dp → 329 (card padding as on device).
describe('chooseRouteLayout', () => {
  it('derives the time floor from the 75% shrink limit, or 2 Hangul glyphs without times', () => {
    expect(routeTimeFloor(1, true)).toBe(26); // ceil(2.8·12·0.75)
    expect(routeTimeFloor(1.3, true)).toBe(33); // ceil(32.76)
    expect(routeTimeFloor(1, false)).toBe(24); // ceil(2·0.9·13)
  });

  it('is full until measured and for a single leg', () => {
    expect(chooseRouteLayout(undefined, LEGS4, 1.3, true)).toBe('full');
    expect(chooseRouteLayout(100, LEGS3.slice(2), 1.3, true)).toBe('full');
  });

  it('3 legs 7·3·신분당: 360·1.0 compact, 360·1.3 stacked, 411 full', () => {
    expect(chooseRouteLayout(278, LEGS3, 1, true)).toBe('compact'); // text (278−114−12)/2−44 = 32 ≥ 26
    expect(chooseRouteLayout(278, LEGS3, 1.3, true)).toBe('stacked'); // (278−124−12)/2−44 = 27 < 33
    expect(chooseRouteLayout(329, LEGS3, 1, true)).toBe('full');
    expect(chooseRouteLayout(329, LEGS3, 1.3, true)).toBe('full');
  });

  it('4 legs 7·2·경의중앙·GTX-A: stacked at 360 for both font scales', () => {
    expect(chooseRouteLayout(278, LEGS4, 1, true)).toBe('stacked');
    expect(chooseRouteLayout(278, LEGS4, 1.3, true)).toBe('stacked');
  });

  it('2 legs 7·3 at 360·1.3 stays on one row', () => {
    expect(chooseRouteLayout(278, LEGS2, 1.3, true)).not.toBe('stacked');
  });

  it('flips compact ↔ stacked at the floor boundary (±1dp)', () => {
    expect(chooseRouteLayout(266, LEGS3, 1, true)).toBe('compact'); // text 26
    expect(chooseRouteLayout(265, LEGS3, 1, true)).toBe('stacked'); // text 25.5
    expect(chooseRouteLayout(290, LEGS3, 1.3, true)).toBe('compact'); // text 33
    expect(chooseRouteLayout(289, LEGS3, 1.3, true)).toBe('stacked');
  });

  it('uses the 2-glyph floor when neither time is shown', () => {
    expect(chooseRouteLayout(262, LEGS3, 1, false)).toBe('compact'); // text 24
    expect(chooseRouteLayout(261, LEGS3, 1, false)).toBe('stacked');
    expect(chooseRouteLayout(265, LEGS3, 1, false)).toBe('compact'); // stacked with times
  });
});

describe('RouteSummary layout modes', () => {
  const mockScale = (fontScale: number): void => {
    jest
      .spyOn(jest.requireActual('react-native'), 'useWindowDimensions')
      .mockReturnValue({ width: 360, height: 800, scale: 3, fontScale });
  };
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const renderAt = (legs: readonly RouteDisplayLeg[], width: number | undefined) => {
    const utils = render(
      <ThemeProvider>
        <RouteSummary
          origin="가산디지털단지"
          destination="판교"
          departureTime="08:05"
          arrivalTime="09:00"
          legs={legs}
          transferCount={legs.length - 1}
        />
      </ThemeProvider>,
    );
    if (width !== undefined) {
      fireEvent(utils.getByTestId('route-summary-row'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width, height: 40 } },
      });
    }
    return utils;
  };
  const A11Y = (legs: readonly RouteDisplayLeg[]): string =>
    `경로: 08:05 가산디지털단지 출발, ${legs.length === 3 ? '7호선 3개 역, 3호선 3개 역, 신분당선 3개 역' : ''}, 09:00 판교 도착`;

  it.each([
    [undefined, 1, 'full'],
    [329, 1, 'full'],
    [278, 1, 'compact'],
    [278, 1.3, 'stacked'],
  ] as const)('row %s · fontScale %s → %s wrapper', (width, scale, mode) => {
    mockScale(scale);
    const { getByTestId, queryByTestId } = renderAt(LEGS3, width);
    expect(getByTestId(`route-summary-layout-${mode}`)).toBeTruthy();
    (['full', 'compact', 'stacked'] as const)
      .filter((m) => m !== mode)
      .forEach((m) => expect(queryByTestId(`route-summary-layout-${m}`)).toBeNull());
    [
      'route-summary-row',
      'route-summary-origin-endpoint',
      'route-summary-destination-endpoint',
      'route-summary-origin-node',
      'route-summary-badges',
      'route-summary-badge-0',
      'route-summary-badge-1',
      'route-summary-badge-2',
      'route-summary-rail-0-a',
      'route-summary-rail-2-b',
    ].forEach((id) => expect(getByTestId(id)).toBeTruthy());
    // One accessible summary element with the same label in every mode.
    expect(getByTestId('route-summary-row').props.accessible).toBe(true);
    expect(getByTestId('route-summary-row').props.accessibilityLabel).toBe(A11Y(LEGS3));
  });

  it('stacked: rail row (node | badges | node) above a text row (origin | destination)', () => {
    mockScale(1.3);
    const { getByTestId, getByText } = renderAt(LEGS3, 278);
    const railRow = getByTestId('route-summary-rail-row');
    const textRow = getByTestId('route-summary-text-row');
    const stack = getByTestId('route-summary-layout-stacked');
    expect(StyleSheet.flatten(stack.props.style).flexDirection).toBe('column');
    expect(StyleSheet.flatten(stack.props.style).rowGap).toBe(4);
    expect(within(railRow).getByTestId('route-summary-origin-node')).toBeTruthy();
    expect(within(railRow).getByTestId('route-summary-badges')).toBeTruthy();
    expect(within(railRow).queryByText('가산디지털단지')).toBeNull();
    expect(within(textRow).getByText('가산디지털단지')).toBeTruthy();
    expect(within(textRow).getByText('판교')).toBeTruthy();
    expect(within(textRow).getByText('08:05')).toBeTruthy();
    expect(within(textRow).getByText('09:00')).toBeTruthy();
    const origin = StyleSheet.flatten(getByTestId('route-summary-origin-endpoint').props.style);
    const dest = StyleSheet.flatten(getByTestId('route-summary-destination-endpoint').props.style);
    [origin, dest].forEach((s) => {
      expect(s).toMatchObject({ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 });
      expect(s.maxWidth).toBeUndefined();
    });
    expect(dest.alignItems).toBe('flex-end');
    // Times keep the same auto-shrink in every mode.
    ['08:05', '09:00'].forEach((t) => {
      expect(getByText(t).props.adjustsFontSizeToFit).toBe(true);
      expect(getByText(t).props.minimumFontScale).toBe(0.75);
    });
  });

  it('stacked: re-applies the rail rule to the width left beside the two nodes', () => {
    // 3 legs at 1.3: 278 − 72 − 12 = 194 ≥ full chain 138 → all rails at 3dp.
    mockScale(1.3);
    const three = renderAt(LEGS3, 278);
    ['0-a', '0-b', '1-a', '1-b', '2-a', '2-b'].forEach((r) =>
      expect(StyleSheet.flatten(three.getByTestId(`route-summary-rail-${r}`).props.style).minWidth).toBe(3),
    );
    expect(StyleSheet.flatten(three.getByTestId('route-summary-badges').props.style).flexWrap).toBeUndefined();
    three.unmount();
    // 4 legs at 1.3: full chain 209 > 194 ≥ compact 185 → compact rails, no wrap.
    const four = renderAt(LEGS4, 278);
    expect(four.getByTestId('route-summary-layout-stacked')).toBeTruthy();
    expect(four.queryByTestId('route-summary-rail-1-a')).toBeNull();
    expect(StyleSheet.flatten(four.getByTestId('route-summary-rail-0-a').props.style).minWidth).toBe(6);
    const chain = StyleSheet.flatten(four.getByTestId('route-summary-badges').props.style);
    expect(chain.minWidth).toBe(185);
    expect(chain.flexWrap).toBeUndefined();
  });

  it('stacked: wraps the badge row instead of overflowing when even compact does not fit', () => {
    // 신분당·GTX-A·경의·신분당 at 1.3: compact chain 239 + 22 > 194 → wrap, no content minWidth.
    mockScale(1.3);
    const { getByTestId } = renderAt(LEGS_WIDE, 278);
    expect(getByTestId('route-summary-layout-stacked')).toBeTruthy();
    const chain = StyleSheet.flatten(getByTestId('route-summary-badges').props.style);
    expect(chain.flexWrap).toBe('wrap');
    expect(chain.minWidth).toBe(0);
  });

  it('measures on the mode-independent summary row: stacking does not change it (no oscillation)', () => {
    mockScale(1.3);
    const full = renderAt(LEGS3, 329);
    const fullRow = StyleSheet.flatten(full.getByTestId('route-summary-row').props.style);
    full.unmount();
    const stacked = renderAt(LEGS3, 278);
    const row = stacked.getByTestId('route-summary-row');
    expect(StyleSheet.flatten(row.props.style)).toEqual(fullRow);
    expect(typeof row.props.onLayout).toBe('function');
    // Re-reporting the same width keeps the same mode.
    fireEvent(row, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 278, height: 80 } } });
    expect(stacked.getByTestId('route-summary-layout-stacked')).toBeTruthy();
  });
});
