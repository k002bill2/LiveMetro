import { Platform } from 'react-native';
import { autoShrinkProps } from '@/utils/fontFloor';
import { MIN_FONT_SIZE } from '@/styles/modernTheme';

const setOS = (os: typeof Platform.OS): void => {
  jest.replaceProperty(Platform, 'OS', os);
};

describe('autoShrinkProps', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('iOS + base > 13: scale 을 올림해 축소 후에도 13 이상', () => {
    setOS('ios');
    expect(autoShrinkProps(16)).toEqual({ adjustsFontSizeToFit: true, minimumFontScale: 0.82 });
    expect(autoShrinkProps(20)).toEqual({ adjustsFontSizeToFit: true, minimumFontScale: 0.65 });
    expect(autoShrinkProps(26)).toEqual({ adjustsFontSizeToFit: true, minimumFontScale: 0.5 });
  });

  it.each([14, 15, 16, 17, 18, 20, 22, 24, 28, 32])('iOS base %i: base × scale ≥ MIN_FONT_SIZE', (base) => {
    setOS('ios');
    const { minimumFontScale } = autoShrinkProps(base);
    expect(minimumFontScale).toBeDefined();
    expect(base * (minimumFontScale ?? 0)).toBeGreaterThanOrEqual(MIN_FONT_SIZE);
    expect(minimumFontScale).toBeLessThan(1);
  });

  it('iOS + base ≤ 13: 자동 축소 끔', () => {
    setOS('ios');
    expect(autoShrinkProps(13)).toEqual({});
    expect(autoShrinkProps(12)).toEqual({});
  });

  it('Android: minimumFontScale 무시(4dp까지 축소) → 자동 축소 끔', () => {
    setOS('android');
    expect(autoShrinkProps(16)).toEqual({});
    expect(autoShrinkProps(24)).toEqual({});
  });
});
