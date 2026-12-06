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

  it('iOS + base > 15: scale 을 올림해 축소 후에도 15 이상', () => {
    setOS('ios');
    expect(autoShrinkProps(16)).toEqual({ adjustsFontSizeToFit: true, minimumFontScale: 0.94 });
    expect(autoShrinkProps(20)).toEqual({ adjustsFontSizeToFit: true, minimumFontScale: 0.75 });
    expect(autoShrinkProps(26)).toEqual({ adjustsFontSizeToFit: true, minimumFontScale: 0.58 });
  });

  it.each([16, 17, 18, 20, 22, 24, 28, 32])('iOS base %i: base × scale ≥ MIN_FONT_SIZE', (base) => {
    setOS('ios');
    const { minimumFontScale } = autoShrinkProps(base);
    expect(minimumFontScale).toBeDefined();
    expect(base * (minimumFontScale ?? 0)).toBeGreaterThanOrEqual(MIN_FONT_SIZE);
    expect(minimumFontScale).toBeLessThan(1);
  });

  it('iOS + base ≤ 15: 자동 축소 끔', () => {
    setOS('ios');
    expect(autoShrinkProps(15)).toEqual({});
    expect(autoShrinkProps(14)).toEqual({});
  });

  it('Android: minimumFontScale 무시(4dp까지 축소) → 자동 축소 끔', () => {
    setOS('android');
    expect(autoShrinkProps(16)).toEqual({});
    expect(autoShrinkProps(24)).toEqual({});
  });

  it('Android 하한(14) 모듈 로드: 하한 이하·이상 모두 자동 축소 끔', () => {
    jest.isolateModules(() => {
      const rn = require('react-native') as typeof import('react-native');
      jest.replaceProperty(rn.Platform, 'OS', 'android');
      const theme = require('@/styles/modernTheme') as typeof import('@/styles/modernTheme');
      const floor = require('@/utils/fontFloor') as typeof import('@/utils/fontFloor');
      expect(theme.MIN_FONT_SIZE).toBe(14);
      expect(floor.autoShrinkProps(14)).toEqual({});
      expect(floor.autoShrinkProps(15)).toEqual({});
      expect(floor.autoShrinkProps(20)).toEqual({});
    });
  });
});
