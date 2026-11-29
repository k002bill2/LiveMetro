import React from 'react';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { HeaderSaveLabel } from '../HeaderSaveLabel';

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
}));

describe('HeaderSaveLabel', () => {
  it('renders 저장 in 15px primaryNormal with right inset (27·29)', () => {
    const light = jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light;
    const style = StyleSheet.flatten(render(<HeaderSaveLabel />).getByText('저장').props.style);
    expect(style.color).toBe(light.primaryNormal);
    expect(style.fontSize).toBe(15);
    expect(style.paddingRight).toBe(16);
  });
});
