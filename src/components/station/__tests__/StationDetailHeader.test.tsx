/**
 * StationDetailHeader Tests — Wanted Design System hero/top bar.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { StationDetailHeader } from '../StationDetailHeader';

jest.mock('@/services/theme/themeContext', () => ({
  useTheme: () => ({ isDark: false }),
}));

describe('StationDetailHeader', () => {
  const baseProps = {
    stationName: '강남',
    subtitle: 'Gangnam · 222 · 신분당 D07',
    lines: ['2', 'sb'] as const,
    isFavorite: false,
    onBack: jest.fn(),
    onShare: jest.fn(),
    onToggleFavorite: jest.fn(),
  };

  beforeEach(() => {
    baseProps.onBack.mockClear();
    baseProps.onShare.mockClear();
    baseProps.onToggleFavorite.mockClear();
  });

  it('renders station name and subtitle', () => {
    const { getByText } = render(<StationDetailHeader {...baseProps} />);
    expect(getByText('강남')).toBeTruthy();
    expect(getByText('Gangnam · 222 · 신분당 D07')).toBeTruthy();
  });

  it('does not render a centered "역 상세정보" top-bar title (design: back + actions only)', () => {
    const { queryByText } = render(<StationDetailHeader {...baseProps} />);
    expect(queryByText('역 상세정보')).toBeNull();
  });

  it('renders one LineBadge per line provided', () => {
    const { getAllByTestId } = render(
      <StationDetailHeader {...baseProps} testID="hdr" />
    );
    const badges = getAllByTestId(/^hdr-line-/);
    expect(badges.length).toBe(2);
  });

  it('invokes onBack when the back affordance is pressed', () => {
    const { getByTestId } = render(
      <StationDetailHeader {...baseProps} testID="hdr" />
    );
    fireEvent.press(getByTestId('hdr-back'));
    expect(baseProps.onBack).toHaveBeenCalledTimes(1);
  });

  it('invokes onShare and onToggleFavorite for the action icons', () => {
    const { getByTestId } = render(
      <StationDetailHeader {...baseProps} testID="hdr" />
    );
    fireEvent.press(getByTestId('hdr-share'));
    fireEvent.press(getByTestId('hdr-favorite'));
    expect(baseProps.onShare).toHaveBeenCalledTimes(1);
    expect(baseProps.onToggleFavorite).toHaveBeenCalledTimes(1);
  });

  it('reflects favorite state through accessibilityState.selected on the favorite button', () => {
    const { getByTestId, rerender } = render(
      <StationDetailHeader {...baseProps} testID="hdr" />
    );
    expect(getByTestId('hdr-favorite').props.accessibilityState.selected).toBe(false);
    rerender(<StationDetailHeader {...baseProps} isFavorite testID="hdr" />);
    expect(getByTestId('hdr-favorite').props.accessibilityState.selected).toBe(true);
  });
});


describe('StationDetailHeader — line switch tabs', () => {
  const base = {
    stationName: '선릉',
    isFavorite: false,
    onBack: jest.fn(),
    onShare: jest.fn(),
    onToggleFavorite: jest.fn(),
    testID: 'hdr',
  };

  it('renders transfer-station badges as selectable tabs with a11y state', () => {
    const onSelectLine = jest.fn();
    const { getByTestId } = render(
      <StationDetailHeader
        {...base}
        lines={['2', '분당']}
        selectedLine="2"
        onSelectLine={onSelectLine}
        getLineName={(l) => (l === '2' ? '2호선' : '수인분당선')}
      />
    );
    const tab0 = getByTestId('hdr-line-tab-0');
    const tab1 = getByTestId('hdr-line-tab-1');
    expect(tab0.props.accessibilityRole).toBe('tab');
    expect(tab0.props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
    expect(tab1.props.accessibilityState).toEqual(expect.objectContaining({ selected: false }));
    expect(tab0.props.accessibilityLabel).toBe('2호선 선택');
    expect(tab1.props.accessibilityLabel).toBe('수인분당선 선택');
    fireEvent.press(tab1);
    expect(onSelectLine).toHaveBeenCalledWith('분당');
  });

  it('dims unselected badges (opacity 0.4) and keeps the selected one opaque', () => {
    const { getByTestId } = render(
      <StationDetailHeader {...base} lines={['2', '분당']} selectedLine="분당" onSelectLine={jest.fn()} />
    );
    const flat = (id: string) => {
      const s = getByTestId(id).props.style;
      return Object.assign({}, ...(Array.isArray(s) ? s.flat() : [s]));
    };
    expect(flat('hdr-line-tab-0').opacity).toBe(0.4);
    expect(flat('hdr-line-tab-1').opacity).toBe(1);
  });

  it('keeps single-line stations as non-interactive badges', () => {
    const { queryByTestId, getByTestId } = render(
      <StationDetailHeader {...base} lines={['2']} selectedLine="2" onSelectLine={jest.fn()} />
    );
    expect(queryByTestId('hdr-line-tab-0')).toBeNull();
    expect(getByTestId('hdr-line-0')).toBeTruthy();
  });
});
