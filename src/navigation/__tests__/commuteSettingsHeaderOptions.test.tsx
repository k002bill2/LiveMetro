import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { buildCommuteSettingsOptions } from '@/navigation/SettingsNavigator';

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
}));

type Nav = Parameters<typeof buildCommuteSettingsOptions>[0]['navigation'];

const makeNav = (canGoBack: boolean): { nav: Nav; goBack: jest.Mock } => {
  const goBack = jest.fn();
  const nav = { canGoBack: jest.fn(() => canGoBack), goBack } as unknown as Nav;
  return { nav, goBack };
};

const renderLeft = (nav: Nav) => {
  const options = buildCommuteSettingsOptions({ navigation: nav });
  const headerLeft = options.headerLeft;
  if (!headerLeft) throw new Error('headerLeft missing');
  return render(<>{headerLeft({ canGoBack: true, tintColor: '#000' })}</>);
};

describe('CommuteSettings header options', () => {
  it('hides the iOS 26 glass capsule behind both header items', () => {
    const { nav } = makeNav(true);
    const options = buildCommuteSettingsOptions({ navigation: nav });
    expect(options.title).toBe('출퇴근 설정');
    expect(options.headerLeftBackgroundVisible).toBe(false);
    expect(options.headerRightBackgroundVisible).toBe(false);
  });

  it('custom headerLeft goes back when the stack can go back', () => {
    const { nav, goBack } = makeNav(true);
    fireEvent.press(renderLeft(nav).getByRole('button', { name: '뒤로' }));
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('custom headerLeft is a no-op when there is nothing to go back to', () => {
    const { nav, goBack } = makeNav(false);
    fireEvent.press(renderLeft(nav).getByRole('button', { name: '뒤로' }));
    expect(goBack).not.toHaveBeenCalled();
  });
});
