/**
 * SubwayMapScreen — line chip coverage. Every line that has stations in the
 * bundled seoulStations.json must be reachable from the chip row (real-device
 * report 2026-12-02: 경춘선 had no chip).
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SubwayMapScreen } from '@screens/map/SubwayMapScreen';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@hooks/useFavorites', () => ({
  useFavorites: () => ({
    toggleFavorite: jest.fn(),
    isFavorite: () => false,
    addFavorite: jest.fn(),
    removeFavoriteByStationId: jest.fn(),
  }),
}));
jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() =>
    jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light,
  ),
}));

describe('SubwayMapScreen line chips', () => {
  it('shows a 경춘 chip for 경춘선', () => {
    const { getByLabelText } = render(<SubwayMapScreen />);
    expect(getByLabelText('경춘 선택')).toBeTruthy();
  });

  it('selecting the 경춘 chip lists the bundled 경춘선 stations (25 in seoulStations.json)', () => {
    const { getByLabelText, getByText } = render(<SubwayMapScreen />);
    fireEvent.press(getByLabelText('경춘 선택'));
    expect(getByLabelText('경춘 선택').props.accessibilityState).toEqual({ selected: true });
    expect(getByText('총 25개 역')).toBeTruthy();
    expect(getByText('상봉')).toBeTruthy();
  });
});
