/**
 * route-rail-unstack — single-row full ↔ compact layout choice and RouteSummary render.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { RouteSummary } from '@/components/design/RouteSummary';
import { chooseRouteLayout, chooseRouteRow } from '@/components/design/routeSummaryLayout';
import type { RouteDisplayLeg } from '@/components/design/RouteTimeline';
import { ThemeProvider } from '@/services/theme';

// Restore spies only after RNTL's auto-cleanup (registered at import) has unmounted the tree;
// restoring inside describe-level hooks swaps useWindowDimensions' hook shape under live components.
afterEach(() => {
  jest.restoreAllMocks();
});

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

const BOTH = { hasDepartureTime: true, hasArrivalTime: true } as const;
const NONE = { hasDepartureTime: false, hasArrivalTime: false } as const;

// min-font-15: boundaries recomputed for 15px time/name and the 22dp badge floor.
// route-rail-unstack FIX2: one row always; 13px times (no shrink) are hidden from the
// row when even 3dp outer rails leave less than their natural width ceil(2.8·13·fs).
// Compact text = (row − chain(outer) − 12)/2 − 44; chain LEGS3 @1.0: 114 (6dp) / 108 (3dp),
// @1.3: 124 / 118. timeW 37 @1.0, 48 @1.3; nameW ceil(2·0.9·13·fs) 24 @1.0, 31 @1.3.
describe('chooseRouteRow', () => {
  it('is full with times until measured and for a single leg', () => {
    expect(chooseRouteRow(undefined, LEGS4, 1.3, BOTH)).toEqual({ mode: 'full', outerRailMin: 6, showTimes: true });
    expect(chooseRouteRow(100, LEGS3.slice(2), 1.3, BOTH)).toEqual({ mode: 'full', outerRailMin: 6, showTimes: true });
  });

  it.each([
    // [row, fontScale, mode, outerRailMin, showTimes]
    [278, 1, 'compact', 6, false], // text 32 (6dp) / 35 (3dp) < 37 → hide; 32 ≥ nameW 24 → 6
    [278, 1.3, 'compact', 3, false], // text 27 / 30 < 48 → hide; 27 < nameW 31 → 3
    [329, 1, 'full', 6, true], // 329 − 12 − 162 = 155 ≥ 128
    [329, 1.3, 'compact', 6, false], // min-font-15: times hidden below 335 @1.3; text ≥ nameW → 6
  ] as const)('7·3·신분당 row %s · %s → %s, %sdp, showTimes %s', (row, fs, mode, outer, show) => {
    expect(chooseRouteRow(row, LEGS3, fs, BOTH)).toEqual({ mode, outerRailMin: outer, showTimes: show });
  });

  it('flips full ↔ compact at ±1dp (1.0: 317, 1.3: 355)', () => {
    expect(chooseRouteRow(316, LEGS3, 1, BOTH).mode).toBe('compact');
    expect(chooseRouteRow(317, LEGS3, 1, BOTH)).toEqual({ mode: 'full', outerRailMin: 6, showTimes: true });
    expect(chooseRouteRow(354, LEGS3, 1.3, BOTH).mode).toBe('compact');
    expect(chooseRouteRow(355, LEGS3, 1.3, BOTH)).toEqual({ mode: 'full', outerRailMin: 6, showTimes: true });
  });

  it('keeps times with 6dp, then 3dp, then hides them (±1dp, 1.0: 303 / 297)', () => {
    expect(chooseRouteRow(303, LEGS3, 1, BOTH)).toEqual({ mode: 'compact', outerRailMin: 6, showTimes: true });
    expect(chooseRouteRow(302, LEGS3, 1, BOTH)).toEqual({ mode: 'compact', outerRailMin: 3, showTimes: true });
    expect(chooseRouteRow(297, LEGS3, 1, BOTH)).toEqual({ mode: 'compact', outerRailMin: 3, showTimes: true });
    expect(chooseRouteRow(296, LEGS3, 1, BOTH)).toEqual({ mode: 'compact', outerRailMin: 6, showTimes: false });
  });

  it('keeps times with 6dp, then 3dp, then hides them (±1dp, 1.3: 341 / 335), rails by nameW after hiding (303)', () => {
    expect(chooseRouteRow(341, LEGS3, 1.3, BOTH)).toEqual({ mode: 'compact', outerRailMin: 6, showTimes: true });
    expect(chooseRouteRow(340, LEGS3, 1.3, BOTH)).toEqual({ mode: 'compact', outerRailMin: 3, showTimes: true });
    expect(chooseRouteRow(335, LEGS3, 1.3, BOTH)).toEqual({ mode: 'compact', outerRailMin: 3, showTimes: true });
    expect(chooseRouteRow(334, LEGS3, 1.3, BOTH)).toEqual({ mode: 'compact', outerRailMin: 6, showTimes: false });
    expect(chooseRouteRow(303, LEGS3, 1.3, BOTH)).toEqual({ mode: 'compact', outerRailMin: 6, showTimes: false });
    expect(chooseRouteRow(302, LEGS3, 1.3, BOTH)).toEqual({ mode: 'compact', outerRailMin: 3, showTimes: false });
  });

  it('treats one present time like two (same 15px width)', () => {
    expect(chooseRouteRow(278, LEGS3, 1, { hasDepartureTime: true, hasArrivalTime: false }).showTimes).toBe(false);
    expect(chooseRouteRow(303, LEGS3, 1, { hasDepartureTime: false, hasArrivalTime: true }).showTimes).toBe(true);
  });

  it('without times: showTimes stays true and rails follow the 2-glyph name width (1.0: 273)', () => {
    expect(chooseRouteRow(273, LEGS3, 1, NONE)).toEqual({ mode: 'compact', outerRailMin: 6, showTimes: true });
    expect(chooseRouteRow(272, LEGS3, 1, NONE)).toEqual({ mode: 'compact', outerRailMin: 3, showTimes: true });
  });
});

describe('RouteSummary row times (FIX2)', () => {
  const mockScale = (fontScale: number): void => {
    jest
      .spyOn(jest.requireActual('react-native'), 'useWindowDimensions')
      .mockReturnValue({ width: 360, height: 800, scale: 3, fontScale });
  };
  const renderRow = (width: number | undefined) => {
    const utils = render(
      <ThemeProvider>
        <RouteSummary
          origin="가산디지털단지"
          destination="판교"
          departureTime="08:05"
          arrivalTime="09:00"
          legs={LEGS3}
          transferCount={2}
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
  const LABEL = '경로: 08:05 가산디지털단지 출발, 7호선 3개 역, 3호선 3개 역, 신분당선 3개 역, 09:00 판교 도착';

  it.each([
    [278, 1, false],
    [278, 1.3, false],
    [329, 1, true],
    [329, 1.3, false], // min-font-15: 15px times hide below 335 @1.3
    [undefined, 1, true],
  ] as const)('row %s · %s → times shown: %s; names, nodes, badges and a11y label stay', (width, scale, shown) => {
    mockScale(scale);
    const { getByTestId, getByText, queryByText } = renderRow(width);
    ['08:05', '09:00'].forEach((t) => (shown ? expect(getByText(t)).toBeTruthy() : expect(queryByText(t)).toBeNull()));
    expect(getByText('가산디지털단지')).toBeTruthy();
    expect(getByText('판교')).toBeTruthy();
    ['route-summary-origin-node', 'route-summary-badges', 'route-summary-rail-0-a', 'route-summary-rail-2-b'].forEach(
      (id) => expect(getByTestId(id)).toBeTruthy(),
    );
    expect(getByTestId('route-summary-row').props.accessibilityLabel).toBe(LABEL);
  });

  it('hidden times free 6dp outer rails at 278·1.0 (name width 24 ≤ 32)', () => {
    mockScale(1);
    const { getByTestId } = renderRow(278);
    ['route-summary-rail-0-a', 'route-summary-rail-2-b'].forEach((id) =>
      expect(StyleSheet.flatten(getByTestId(id).props.style).minWidth).toBe(6),
    );
  });
});
