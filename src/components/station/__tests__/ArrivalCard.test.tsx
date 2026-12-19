/**
 * ArrivalCard Tests — Wanted Design System single arrival card.
 */
import React from 'react';
import { fireEvent, render, act } from '@testing-library/react-native';
import { ArrivalCard } from '../ArrivalCard';

jest.mock('@/services/theme/themeContext', () => ({
  useTheme: () => ({ isDark: false }),
}));

describe('ArrivalCard', () => {
  // Use line "9" so the badge text doesn't collide with the minutes value.
  const base = {
    line: '9',
    destination: '잠실',
    minutes: 4,
    seconds: 30,
  } as const;

  it('renders destination as "OO 방면" title', () => {
    const { getByText } = render(<ArrivalCard {...base} />);
    expect(getByText('잠실 방면')).toBeTruthy();
  });

  it('renders the minute and second values separately within the last 60s', () => {
    const { getByText } = render(<ArrivalCard {...base} minutes={0} seconds={5} />);
    expect(getByText('0')).toBeTruthy();
    expect(getByText('분')).toBeTruthy();
    // seconds padded to 2 digits + 초 unit
    expect(getByText('05초')).toBeTruthy();
  });

  // timer-adaptive: above 60s the display clock wakes only on minute boundaries,
  // so a seconds digit would go stale — show minutes only.
  it('shows minutes only when more than 60 seconds remain', () => {
    const { getByText, queryByText, rerender } = render(<ArrivalCard {...base} />);
    expect(getByText('4')).toBeTruthy();
    expect(getByText('분')).toBeTruthy();
    expect(queryByText('30초')).toBeNull();
    rerender(<ArrivalCard {...base} minutes={1} seconds={0} />);
    expect(getByText('00초')).toBeTruthy(); // exactly 60s → seconds shown
  });

  describe('unknown ETA (hasEta=false)', () => {
    it('renders "운행 중" instead of a countdown or "곧 도착"', () => {
      const { getByText, queryByText } = render(
        <ArrivalCard {...base} minutes={0} seconds={0} hasEta={false} />
      );
      expect(getByText('운행 중')).toBeTruthy();
      expect(queryByText('곧 도착')).toBeNull();
      expect(queryByText('분')).toBeNull();
    });

    it('never shows the "곧 도착" badge on the first card', () => {
      const { queryByText } = render(
        <ArrivalCard {...base} minutes={0} seconds={0} hasEta={false} isFirst />
      );
      expect(queryByText('곧 도착')).toBeNull();
    });
  });

  it('does not show "곧 도착" on a non-first card even when imminent', () => {
    const { queryByText } = render(<ArrivalCard {...base} minutes={0} seconds={30} />);
    expect(queryByText('곧 도착')).toBeNull();
  });

  it('shows "곧 도착" on the first card only when under 60 seconds remain', () => {
    const { queryByText } = render(<ArrivalCard {...base} minutes={0} seconds={59} isFirst />);
    expect(queryByText('곧 도착')).toBeTruthy();
    // countdown stays visible alongside the badge
    expect(queryByText('59초')).toBeTruthy();
  });

  it('hides "곧 도착" on the first card when 60 seconds or more remain', () => {
    const { queryByText, rerender } = render(
      <ArrivalCard {...base} minutes={1} seconds={0} isFirst />
    );
    expect(queryByText('곧 도착')).toBeNull();
    // regression: 11분 53초 used to carry the badge just for being first
    rerender(<ArrivalCard {...base} minutes={11} seconds={53} isFirst />);
    expect(queryByText('곧 도착')).toBeNull();
  });

  it('omits seconds row when totalSeconds is 0 — shows "곧 도착" placeholder', () => {
    const { getByText, queryByText } = render(
      <ArrivalCard {...base} minutes={0} seconds={0} isFirst />
    );
    expect(getByText('곧 도착')).toBeTruthy();
    expect(queryByText('분')).toBeNull();
  });

  it('renders the per-car congestion strip when carCongestion is provided', () => {
    const { getByTestId, getAllByTestId } = render(
      <ArrivalCard
        {...base}
        carCongestion={[10, 30, 50, 70, 90, 60, 40, 20, 80, 95]}
        testID="arr"
      />
    );
    expect(getByTestId('arr-congestion')).toBeTruthy();
    const bars = getAllByTestId(/^arr-car-bar-/);
    expect(bars.length).toBe(10);
  });

  it('hides congestion strip when carCongestion is omitted', () => {
    const { queryByTestId } = render(<ArrivalCard {...base} testID="arr" />);
    expect(queryByTestId('arr-congestion')).toBeNull();
  });

  it('shows delay subtitle when delayMinutes > 0', () => {
    const { getByText } = render(<ArrivalCard {...base} delayMinutes={3} />);
    expect(getByText(/지연 3분/)).toBeTruthy();
  });

  describe('empty congestion placeholder (Phase 55)', () => {
    it('hides placeholder by default when carCongestion is omitted', () => {
      const { queryByTestId } = render(<ArrivalCard {...base} testID="arr" />);
      expect(queryByTestId('arr-congestion')).toBeNull();
      expect(queryByTestId('arr-congestion-empty')).toBeNull();
    });

    it('shows the one-line "측정 열차 아님" caption when showEmptyCongestion is true and no data', () => {
      const { getByTestId, getByLabelText, queryByText, queryByTestId } = render(
        <ArrivalCard {...base} showEmptyCongestion testID="arr" />
      );
      const caption = getByTestId('arr-congestion-empty');
      expect(caption).toHaveTextContent('이 열차는 혼잡도 측정 열차가 아니에요');
      expect(caption.props.accessibilityRole).toBe('text');
      expect(getByLabelText('이 열차는 혼잡도 측정 열차가 아니에요')).toBeTruthy();
      expect(queryByText('실시간 혼잡도 없음')).toBeNull();
      expect(queryByText(/아직/)).toBeNull();
      // Bars section should NOT render in empty state
      expect(queryByTestId('arr-congestion')).toBeNull();
    });

    it('shows bars (not placeholder) when carCongestion is provided', () => {
      const { getByTestId, queryByTestId } = render(
        <ArrivalCard
          {...base}
          showEmptyCongestion
          carCongestion={[10, 30, 50, 70, 90, 60, 40, 20, 80, 95]}
          testID="arr"
        />
      );
      expect(getByTestId('arr-congestion')).toBeTruthy();
      expect(queryByTestId('arr-congestion-empty')).toBeNull();
    });
  });

  describe('long-press tooltip (Phase 53b)', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it('shows tooltip with car number, level, and percentage on long-press', () => {
      // Bar 9 has pct=80 → "혼잡" band per congFromPct (<88 high)
      const { getByTestId, queryByTestId, getByText } = render(
        <ArrivalCard
          {...base}
          carCongestion={[10, 30, 50, 70, 90, 60, 40, 20, 80, 95]}
          testID="arr"
        />
      );
      // Tooltip not visible before interaction
      expect(queryByTestId('arr-car-tooltip')).toBeNull();
      fireEvent(getByTestId('arr-car-bar-9'), 'longPress');
      expect(getByTestId('arr-car-tooltip')).toBeTruthy();
      expect(getByText('9호차 · 혼잡 · 80%')).toBeTruthy();
    });

    it('auto-dismisses tooltip after 2.5s', () => {
      const { getByTestId, queryByTestId } = render(
        <ArrivalCard
          {...base}
          carCongestion={[10, 20, 30, 40, 50, 60, 70, 80, 90, 95]}
          testID="arr"
        />
      );
      fireEvent(getByTestId('arr-car-bar-1'), 'longPress');
      expect(queryByTestId('arr-car-tooltip')).toBeTruthy();
      // Advance past TOOLTIP_DISMISS_MS (2500ms)
      act(() => {
        jest.advanceTimersByTime(2600);
      });
      expect(queryByTestId('arr-car-tooltip')).toBeNull();
    });

    it('replaces tooltip when another bar is long-pressed (re-trigger resets timer)', () => {
      const { getByTestId, getByText } = render(
        <ArrivalCard
          {...base}
          carCongestion={[10, 20, 30, 40, 50, 60, 70, 80, 90, 95]}
          testID="arr"
        />
      );
      fireEvent(getByTestId('arr-car-bar-1'), 'longPress');
      expect(getByText('1호차 · 여유 · 10%')).toBeTruthy();
      fireEvent(getByTestId('arr-car-bar-10'), 'longPress');
      // pct=95 → vhigh "매우혼잡"
      expect(getByText('10호차 · 매우혼잡 · 95%')).toBeTruthy();
    });
  });
});
