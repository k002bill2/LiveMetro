import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { HeaderBackButton } from '@/components/common/HeaderBackButton';

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
}));

jest.mock('lucide-react-native', () => {
  const { View } = jest.requireActual('react-native');
  return {
    ChevronLeft: (props: Record<string, unknown>) => <View testID="chevron-left" {...props} />,
  };
});

describe('HeaderBackButton', () => {
  const light = jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light;

  it('renders an icon-only chevron in labelNeutral (native back tint parity)', () => {
    const { getByTestId } = render(<HeaderBackButton onPress={jest.fn()} />);
    const icon = getByTestId('chevron-left');
    expect(icon.props.color).toBe(light.labelNeutral);
    expect(icon.props.size).toBe(24);
    expect(icon.props.strokeWidth).toBe(2);
  });

  it('exposes button role, 뒤로 label and a ≥44pt touch target', () => {
    const { getByRole } = render(<HeaderBackButton onPress={jest.fn()} />);
    const button = getByRole('button', { name: '뒤로' });
    const { top, bottom, left, right } = button.props.hitSlop;
    expect(24 + top + bottom).toBeGreaterThanOrEqual(44);
    expect(24 + left + right).toBeGreaterThanOrEqual(44);
  });

  it('calls onPress when tapped', () => {
    const onPress = jest.fn();
    const { getByRole } = render(<HeaderBackButton onPress={onPress} />);
    fireEvent.press(getByRole('button', { name: '뒤로' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
