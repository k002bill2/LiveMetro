/**
 * route-rail-unstack — single-row full ↔ compact layout choice and RouteSummary render.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { RouteSummary } from '@/components/design/RouteSummary';
import { chooseRouteLayout } from '@/components/design/routeSummaryLayout';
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
  it('is full until measured and for a single leg', () => {
    expect(chooseRouteLayout(undefined, LEGS4, 1.3)).toBe('full');
    expect(chooseRouteLayout(100, LEGS3.slice(2), 1.3)).toBe('full');
  });

  // min-font-13: 13px time → endpoint comfort 81 @1.0, 92 @1.3, so 411·1.3 is compact (329 − 12 − 184 = 133 < 138).
  it('3 legs 7·3·신분당: 360 compact at both scales, 411·1.0 full, 411·1.3 compact', () => {
    expect(chooseRouteLayout(278, LEGS3, 1)).toBe('compact');
    expect(chooseRouteLayout(278, LEGS3, 1.3)).toBe('compact');
    expect(chooseRouteLayout(329, LEGS3, 1)).toBe('full');
    expect(chooseRouteLayout(329, LEGS3, 1.3)).toBe('compact');
  });

  it('4 legs 7·2·경의중앙·GTX-A: compact at 360 for both font scales', () => {
    expect(chooseRouteLayout(278, LEGS4, 1)).toBe('compact');
    expect(chooseRouteLayout(278, LEGS4, 1.3)).toBe('compact');
  });

  it('pill-heavy 4 legs at 360 stay compact (no second row)', () => {
    expect(chooseRouteLayout(278, LEGS_WIDE, 1.3)).toBe('compact');
  });

  it('2 legs 7·3 at 360·1.3 is compact or full, never anything else', () => {
    expect(['full', 'compact']).toContain(chooseRouteLayout(278, LEGS2, 1.3));
  });

  it('flips full ↔ compact at the comfort boundary', () => {
    const widths = [200, 250, 278, 300, 329, 400];
    const modes = widths.map((w) => chooseRouteLayout(w, LEGS3, 1));
    expect(modes.every((m) => m === 'full' || m === 'compact')).toBe(true);
    expect(modes.indexOf('full')).toBeGreaterThan(modes.lastIndexOf('compact'));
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
    [278, 1.3, 'compact'],
  ] as const)('row %s · fontScale %s → %s wrapper', (width, scale, mode) => {
    mockScale(scale);
    const { getByTestId, queryByTestId } = renderAt(LEGS3, width);
    expect(getByTestId(`route-summary-layout-${mode}`)).toBeTruthy();
    (['full', 'compact'] as const)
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

  it('measures on the mode-independent summary row: compacting does not change it (no oscillation)', () => {
    mockScale(1.3);
    const full = renderAt(LEGS3, 329);
    const fullRow = StyleSheet.flatten(full.getByTestId('route-summary-row').props.style);
    full.unmount();
    const compact = renderAt(LEGS3, 278);
    const row = compact.getByTestId('route-summary-row');
    expect(StyleSheet.flatten(row.props.style)).toEqual(fullRow);
    expect(typeof row.props.onLayout).toBe('function');
    // Re-reporting the same width keeps the same mode.
    fireEvent(row, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 278, height: 80 } } });
    expect(compact.getByTestId('route-summary-layout-compact')).toBeTruthy();
  });
});
