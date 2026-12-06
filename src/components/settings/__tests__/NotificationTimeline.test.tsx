/**
 * NotificationTimeline test — pure band math + conditional hatch overlay.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import NotificationTimeline, {
  parseTime,
  computeQuietBands,
  timelineLabelPlacement,
  outsideLabelLeft,
  layoutOutsideLabels,
  outsideLabelBoxWidth,
  outsideLabelRowHeight,
  OUTSIDE_LABEL_GAP,
  TIMELINE_LABEL_MIN_WIDTH,
} from '../NotificationTimeline';

/** Fire onLayout so the measured-width hatch overlay can render. */
const layoutTrack = (getByTestId: (id: string) => unknown): void => {
  fireEvent(getByTestId('timeline-track') as never, 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 48 } },
  });
};

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() =>
    jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light
  ),
}));

// SVG passthrough — forward testID so the hatch overlay is queryable.
jest.mock('react-native-svg', () => {
  const { View } = jest.requireActual('react-native');
  const passthrough = ({
    children,
    testID,
  }: {
    children?: React.ReactNode;
    testID?: string;
  }) => <View testID={testID}>{children}</View>;
  return {
    __esModule: true,
    default: passthrough,
    Svg: passthrough,
    Defs: passthrough,
    Pattern: passthrough,
    Line: passthrough,
    Rect: passthrough,
  };
});

describe('parseTime', () => {
  it('parses HH:MM to decimal hours', () => {
    expect(parseTime('08:30')).toBe(8.5);
    expect(parseTime('00:00')).toBe(0);
    expect(parseTime('24:00')).toBe(24);
    expect(parseTime('23:15')).toBe(23.25);
  });

  it('returns 0 on parse failure', () => {
    expect(parseTime('not-a-time')).toBe(0);
    expect(parseTime('')).toBe(0);
  });
});

describe('computeQuietBands', () => {
  it('returns empty when disabled', () => {
    expect(computeQuietBands(23, 7, false)).toEqual([]);
  });

  it('returns a single band for a same-day range', () => {
    expect(computeQuietBands(13, 15, true)).toEqual([{ left: 13, width: 2 }]);
  });

  it('splits into two bands when the range wraps past midnight', () => {
    expect(computeQuietBands(23, 7, true)).toEqual([
      { left: 23, width: 1 },
      { left: 0, width: 7 },
    ]);
  });

  it('returns empty for a zero-width range', () => {
    expect(computeQuietBands(10, 10, true)).toEqual([]);
  });
});

describe('NotificationTimeline rendering', () => {
  const baseProps = {
    morningTime: '08:00',
    eveningTime: '18:00',
    quietStart: '23:00',
    quietEnd: '07:00',
  };

  it('renders the card, commute labels and hour ticks', () => {
    const { getByTestId, getByText } = render(
      <NotificationTimeline {...baseProps} quietEnabled={false} />
    );
    expect(getByTestId('notification-timeline')).toBeTruthy();
    expect(getByText('출근')).toBeTruthy();
    expect(getByText('퇴근')).toBeTruthy();
    expect(getByText('00')).toBeTruthy();
    expect(getByText('24')).toBeTruthy();
  });

  it('draws the hatch overlay (after layout) and quiet legend when enabled', () => {
    const { getByTestId, getByText } = render(
      <NotificationTimeline {...baseProps} quietEnabled />
    );
    // Before layout, the measured-width overlay is not yet rendered.
    layoutTrack(getByTestId);
    expect(getByTestId('timeline-hatch')).toBeTruthy();
    expect(getByTestId('legend-hatch')).toBeTruthy();
    expect(getByText('방해 금지')).toBeTruthy();
  });

  it('omits the hatch overlay and quiet legend when disabled', () => {
    const { getByTestId, queryByTestId, queryByText } = render(
      <NotificationTimeline {...baseProps} quietEnabled={false} />
    );
    layoutTrack(getByTestId);
    expect(queryByTestId('timeline-hatch')).toBeNull();
    expect(queryByTestId('legend-hatch')).toBeNull();
    expect(queryByText('방해 금지')).toBeNull();
  });

  it('omits a commute block/label when that commute is not active', () => {
    const { queryByText } = render(
      <NotificationTimeline
        {...baseProps}
        quietEnabled={false}
        morningActive={false}
        eveningActive
      />
    );
    expect(queryByText('출근')).toBeNull();
    expect(queryByText('퇴근')).toBeTruthy();
  });
});

describe('timeline label placement (short band → label outside)', () => {
  it('min label width fits two 15px glyphs plus 4dp each side', () => {
    expect(TIMELINE_LABEL_MIN_WIDTH).toBe(2 * 15 + 2 * 4);
  });

  it('keeps the label inside a band at least the label min width', () => {
    expect(timelineLabelPlacement(TIMELINE_LABEL_MIN_WIDTH, 335)).toBe('inside');
    expect(timelineLabelPlacement(42, 335)).toBe('inside');
  });

  it('moves the label outside a band narrower than the label min width', () => {
    expect(timelineLabelPlacement(TIMELINE_LABEL_MIN_WIDTH - 0.1, 335)).toBe('outside');
    expect(timelineLabelPlacement((2 / 24) * 335, 335)).toBe('outside');
  });

  it('stays inside before the track is measured (width 0)', () => {
    expect(timelineLabelPlacement(0, 0)).toBe('inside');
  });

  it('centres the outside label on the band and clamps it to the track', () => {
    expect(outsideLabelLeft(100, 300)).toBe(100 - TIMELINE_LABEL_MIN_WIDTH / 2);
    expect(outsideLabelLeft(5, 300)).toBe(0);
    expect(outsideLabelLeft(298, 300)).toBe(300 - TIMELINE_LABEL_MIN_WIDTH);
  });

  it('renders a 2h morning label outside the track after layout, 3h evening inside', () => {
    const { getByTestId, queryByTestId } = render(
      <NotificationTimeline
        morningTime="08:00"
        eveningTime="18:00"
        quietStart="23:00"
        quietEnd="07:00"
        quietEnabled
      />
    );
    expect(queryByTestId('timeline-label-morning-outside')).toBeNull();
    fireEvent(getByTestId('timeline-track'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 335, height: 36 } },
    });
    expect(getByTestId('timeline-label-morning-outside')).toBeTruthy();
    expect(queryByTestId('timeline-label-evening-outside')).toBeNull();
  });
});

describe('outside label layout (QA P2/P3: no overlap, font scale)', () => {
  const center = (s: number, w: number, track: number): number => ((s + w / 2) / 24) * track;
  const lay = (m: number, e: number, track: number, scale = 1) =>
    layoutOutsideLabels(
      [
        { key: 'morning', centerPx: center(m, 2, track) },
        { key: 'evening', centerPx: center(e, Math.min(3, 24 - e), track) },
      ],
      track,
      scale
    );
  const apart = (a: { left: number; row: number }, b: { left: number; row: number }, scale = 1) =>
    a.row !== b.row ||
    Math.abs(a.left - b.left) >= outsideLabelBoxWidth(scale) + OUTSIDE_LABEL_GAP;

  it.each([
    ['출근 21:00 · 퇴근 22:00 (335)', 21, 22, 335],
    ['출근 23:00 · 퇴근 22:00 (335, 완전 겹침)', 23, 22, 335],
    ['출근 08:00 · 퇴근 09:00 (295)', 8, 9, 295],
  ])('%s → 두 라벨이 같은 행에서 겹치지 않는다', (_n, m, e, track) => {
    const [a, b] = lay(m, e, track);
    expect(apart(a!, b!)).toBe(true);
    expect(a!.row).toBe(0);
    expect(b!.row).toBe(1);
  });

  it('fontScale 1.5에서도 겹치지 않고 행 높이가 커진다', () => {
    const [a, b] = lay(21, 22, 335, 1.5);
    expect(apart(a!, b!, 1.5)).toBe(true);
    expect(outsideLabelRowHeight(1.5)).toBe(30);
    expect(outsideLabelRowHeight(0.8)).toBe(20);
  });

  it('멀리 떨어진 두 라벨은 한 줄 유지', () => {
    const [a, b] = lay(1, 22, 335);
    expect([a!.row, b!.row]).toEqual([0, 0]);
  });

  it('일반 입력(출근 08:00 / 퇴근 18:00)은 출근만 바깥 한 줄', () => {
    const r = layoutOutsideLabels([{ key: 'morning', centerPx: center(8, 2, 335) }], 335, 1);
    expect(r).toHaveLength(1);
    expect(r[0]!.row).toBe(0);
    expect(timelineLabelPlacement((3 / 24) * 335, 335)).toBe('inside');
  });

  it('렌더: 겹치는 입력이면 퇴근 라벨이 두 번째 줄(top>0)', () => {
    const { getByTestId } = render(
      <NotificationTimeline
        morningTime="21:00"
        eveningTime="22:00"
        quietStart="23:00"
        quietEnd="07:00"
        quietEnabled={false}
      />
    );
    fireEvent(getByTestId('timeline-track'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 335, height: 36 } },
    });
    const flat = (id: string): { top: number } =>
      Object.assign({}, ...[getByTestId(id).props.style].flat(Infinity).filter(Boolean));
    expect(flat('timeline-label-morning-outside').top).toBe(0);
    expect(flat('timeline-label-evening-outside').top).toBeGreaterThan(0);
  });
});
