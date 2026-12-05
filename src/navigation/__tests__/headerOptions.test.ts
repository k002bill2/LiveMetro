/**
 * buildStackHeaderOptions — shared native-stack header look (dr2-shell N1/A1).
 * Design .top/.tt/.ib: page-colour bar, no hairline, 17pt 600 labelStrong
 * title, labelNeutral back chevron. Root and Settings stacks both use it.
 */
import { buildStackHeaderOptions } from '@/navigation/headerOptions';
import { WANTED_TOKENS, weightToFontFamily } from '@/styles/modernTheme';

describe('buildStackHeaderOptions', () => {
  it.each([
    ['light', WANTED_TOKENS.light],
    ['dark', WANTED_TOKENS.dark],
  ] as const)('maps %s tokens onto the header (page bg, no shadow, 600 title)', (_name, semantic) => {
    const options = buildStackHeaderOptions(semantic);

    expect(options.headerStyle).toEqual({ backgroundColor: semantic.bgSubtlePage });
    expect(options.headerShadowVisible).toBe(false);
    expect(options.headerTintColor).toBe(semantic.labelNeutral);
    expect(options.headerTitleStyle).toEqual({
      fontSize: WANTED_TOKENS.type.headline2.size,
      fontWeight: '600',
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelStrong,
    });
  });

  it('keeps the centred title; back button is the custom headerLeft (no native back title keys)', () => {
    const options = buildStackHeaderOptions(WANTED_TOKENS.light);

    expect(options.headerTitleAlign).toBe('center');
    expect(options.headerBackButtonDisplayMode).toBeUndefined();
    expect(options.headerBackTitle).toBeUndefined();
  });
});
