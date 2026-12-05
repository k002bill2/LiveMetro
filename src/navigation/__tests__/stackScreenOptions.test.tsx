/**
 * buildStackScreenOptions — every native-stack header (Root + Settings) gets a
 * custom back chevron so the iOS 26 Liquid Glass capsule behind both header
 * items can be turned off (*BackgroundVisible only applies to custom items).
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { buildStackScreenOptions } from '@/navigation/headerOptions';
import { WANTED_TOKENS } from '@/styles/modernTheme';

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
}));

type Nav = Parameters<ReturnType<typeof buildStackScreenOptions>>[0]['navigation'];

const makeNav = (canGoBack: boolean): { nav: Nav; goBack: jest.Mock } => {
  const goBack = jest.fn();
  const nav = { canGoBack: jest.fn(() => canGoBack), goBack } as unknown as Nav;
  return { nav, goBack };
};

const optionsFor = (nav: Nav) =>
  buildStackScreenOptions(WANTED_TOKENS.light)({ navigation: nav });

const renderLeft = (nav: Nav, canGoBack: boolean) => {
  const headerLeft = optionsFor(nav).headerLeft;
  if (!headerLeft) throw new Error('headerLeft missing');
  return render(<>{headerLeft({ canGoBack, tintColor: '#000' })}</>);
};

describe('buildStackScreenOptions', () => {
  it('hides the iOS 26 glass capsule behind both header items', () => {
    const options = optionsFor(makeNav(true).nav);
    expect(options.headerLeftBackgroundVisible).toBe(false);
    expect(options.headerRightBackgroundVisible).toBe(false);
  });

  it('keeps the shared header look (page bg, labelNeutral tint, no shadow)', () => {
    const semantic = WANTED_TOKENS.light;
    const options = optionsFor(makeNav(true).nav);
    expect(options.headerStyle).toEqual({ backgroundColor: semantic.bgSubtlePage });
    expect(options.headerTintColor).toBe(semantic.labelNeutral);
    expect(options.headerShadowVisible).toBe(false);
    expect(options.headerTitleAlign).toBe('center');
  });

  it('renders a back button that goes back when the stack can go back', () => {
    const { nav, goBack } = makeNav(true);
    fireEvent.press(renderLeft(nav, true).getByRole('button', { name: '뒤로' }));
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('renders no back button on the first screen (canGoBack false)', () => {
    const headerLeft = optionsFor(makeNav(false).nav).headerLeft;
    if (!headerLeft) throw new Error('headerLeft missing');
    expect(headerLeft({ canGoBack: false, tintColor: '#000' })).toBeNull();
  });

  it('press is a no-op if navigation can no longer go back', () => {
    const { nav, goBack } = makeNav(false);
    fireEvent.press(renderLeft(nav, true).getByRole('button', { name: '뒤로' }));
    expect(goBack).not.toHaveBeenCalled();
  });
});
