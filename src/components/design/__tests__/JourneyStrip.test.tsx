import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { JourneyStrip } from '../JourneyStrip';

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
  useTheme: () => ({ isDark: false }),
}));

jest.mock('lucide-react-native', () => ({
  ArrowRight: () => null,
  Footprints: () => null,
}));

jest.mock('../LineBadge', () => ({
  getLineShortLabel: (line: string) => line,
}));

describe('JourneyStrip', () => {
  const layout = (width: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width, height: 28 } } });

  it('falls back to minutes-only when the leg pill is too narrow for "label · N분" (D2)', () => {
    const { getByText, queryByText, getByTestId } = render(
      <JourneyStrip legs={[{ type: 'train', lineId: '신분당', minutes: 6 }]} />
    );
    // Before layout: full label.
    expect(getByText('신분당')).toBeTruthy();
    fireEvent(getByTestId('journey-strip-leg-0'), 'layout', layout(36));
    expect(queryByText('신분당')).toBeNull();
    expect(getByText('6분')).toBeTruthy();
  });

  it('keeps the full label when the leg pill is wide enough', () => {
    const { getByText, getByTestId } = render(
      <JourneyStrip legs={[{ type: 'train', lineId: '신분당', minutes: 6 }]} />
    );
    fireEvent(getByTestId('journey-strip-leg-0'), 'layout', layout(200));
    expect(getByText('신분당')).toBeTruthy();
    expect(getByText('6분')).toBeTruthy();
  });

  it('uses dark text on light line colours for contrast (경의 #77C4A3)', () => {
    const { getByText } = render(
      <JourneyStrip legs={[{ type: 'train', lineId: 'gj', label: '경의', minutes: 12 }]} />
    );
    const flat = Object.assign({}, ...[getByText('12분').props.style].flat(Infinity).filter(Boolean));
    expect(flat.color).not.toBe('#FFFFFF');
  });

  it('truncates a float train-leg minute for display (36.4 → 36분)', () => {
    const { getByText } = render(
      <JourneyStrip legs={[{ type: 'train', lineId: '2', minutes: 36.4 }]} />
    );
    expect(getByText('36분')).toBeTruthy();
  });

  it('truncates a float walk-leg minute for display (7.8 → 7)', () => {
    const { getByText } = render(
      <JourneyStrip legs={[{ type: 'walk', minutes: 7.8 }]} />
    );
    expect(getByText('7')).toBeTruthy();
  });

  it('renders the line label and minutes inside a 28pt pill bar (artboard 17)', () => {
    const { getByText } = render(
      <JourneyStrip legs={[{ type: 'train', lineId: '2', minutes: 18 }]} />
    );
    const minutes = getByText('18분');
    expect(getByText('2')).toBeTruthy();
    const bar = minutes.parent?.parent;
    const flat = Object.assign({}, ...[bar?.props.style].flat(Infinity).filter(Boolean));
    expect(flat.height).toBe(28);
    expect(flat.borderRadius).toBe(9999);
  });
});
