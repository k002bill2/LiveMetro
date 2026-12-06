import { TYPOGRAPHY, WANTED_TOKENS, typeStyle } from '../modernTheme';
import { WANTED_TOKENS_LIGHT_HC, WANTED_TOKENS_DARK_HC } from '../highContrastTokens';

describe('modernTheme typography', () => {
  it('matches the iOS-readable role scale', () => {
    const legacySizes = Object.values(TYPOGRAPHY.fontSize);
    const wantedSizes = Object.values(WANTED_TOKENS.type).map((token) => token.size);

    expect(Math.min(...legacySizes)).toBeGreaterThanOrEqual(12);
    expect(Math.min(...wantedSizes)).toBeGreaterThanOrEqual(12);
    expect(WANTED_TOKENS.type.body1.size).toBe(17);
    expect(WANTED_TOKENS.type.body2.size).toBe(16);
    expect(WANTED_TOKENS.type.label1.size).toBe(17);
    expect(WANTED_TOKENS.type.label2.size).toBe(16);
    expect(WANTED_TOKENS.type.caption1.size).toBe(15);
    expect(typeStyle('caption2').fontSize).toBe(15);
    expect(typeStyle('caption2').lineHeight).toBe(20);
    expect(WANTED_TOKENS.type.title3.size).toBe(24);
    expect(WANTED_TOKENS.type.display2.size).toBe(34);
  });
});

describe('modernTheme semantic tokens (dr-common2)', () => {
  it('uses the design --page value for page backgrounds', () => {
    expect(WANTED_TOKENS.light.bgSubtlePage).toBe('#F7F8FA');
    expect(WANTED_TOKENS.dark.bgSubtlePage).toBe('#0F1115');
  });

  it('exposes design tinted status pairs in both themes', () => {
    expect(WANTED_TOKENS.light.positiveText).toBe('#007A29');
    expect(WANTED_TOKENS.dark.positiveText).toBe('#3DD46C');
    expect(WANTED_TOKENS.light.negativeText).toBe('#C42727');
    expect(WANTED_TOKENS.dark.negativeText).toBe('#FF8080');
    expect(WANTED_TOKENS.light.cautionaryText).toBe('#8A5A00');
    expect(WANTED_TOKENS.dark.cautionaryText).toBe('#FFC233');
    expect(WANTED_TOKENS.light.violetText).toBe('#6541F2');
    expect(WANTED_TOKENS.dark.violetText).toBe('#B79BFF');
    expect(WANTED_TOKENS.light.accentText).toBe('#0066FF');
    expect(WANTED_TOKENS.dark.accentText).toBe('#6FA8FF');
    expect(WANTED_TOKENS.light.sheetBackdrop).toBe('rgba(0,0,0,0.5)');
    expect(WANTED_TOKENS.dark.sheetBackdrop).toBe('rgba(0,0,0,0.5)');
  });

  it('keeps every high-contrast set complete for the new keys', () => {
    const keys = Object.keys(WANTED_TOKENS.light);
    expect(Object.keys(WANTED_TOKENS.dark).sort()).toEqual([...keys].sort());
    expect(Object.keys(WANTED_TOKENS_LIGHT_HC).sort()).toEqual([...keys].sort());
    expect(Object.keys(WANTED_TOKENS_DARK_HC).sort()).toEqual([...keys].sort());
  });
});
