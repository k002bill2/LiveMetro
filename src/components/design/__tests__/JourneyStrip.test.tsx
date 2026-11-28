import React from 'react';
import { render } from '@testing-library/react-native';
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
