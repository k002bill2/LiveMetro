import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { Switch, View, StyleSheet } from 'react-native';
import { SettingToggle } from '../SettingToggle';

// Phase 45 — component now consumes useTheme().isDark to pick the
// Wanted Design System semantic theme (light/dark variants of
// WANTED_TOKENS). Force light in tests for stable assertions.
jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
  useTheme: () => ({ isDark: false }),
}));

describe('SettingToggle', () => {
  const mockOnValueChange = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders label text', () => {
    const { getByText } = render(
      <SettingToggle label="알림" value={false} onValueChange={mockOnValueChange} />,
    );
    expect(getByText('알림')).toBeTruthy();
  });

  it('renders subtitle when provided', () => {
    const { getByText } = render(
      <SettingToggle
        label="알림"
        subtitle="알림을 켜거나 끕니다"
        value={false}
        onValueChange={mockOnValueChange}
      />,
    );
    expect(getByText('알림을 켜거나 끕니다')).toBeTruthy();
  });

  it('subtitle uses hangul-word line breaking on iOS (no single-syllable wrap)', () => {
    const { getByText } = render(
      <SettingToggle
        label="알림"
        subtitle="출발 전 미리 알려드려요"
        value={false}
        onValueChange={mockOnValueChange}
      />,
    );
    expect(getByText('출발 전 미리 알려드려요').props.lineBreakStrategyIOS).toBe('hangul-word');
  });

  it('does not render subtitle when not provided', () => {
    const { queryByText } = render(
      <SettingToggle label="알림" value={false} onValueChange={mockOnValueChange} />,
    );
    expect(queryByText('알림을 켜거나 끕니다')).toBeNull();
  });

  it('calls onValueChange when switch is toggled', () => {
    const { UNSAFE_getByType } = render(
      <SettingToggle label="알림" value={false} onValueChange={mockOnValueChange} />,
    );
    fireEvent(UNSAFE_getByType(Switch), 'valueChange', true);
    expect(mockOnValueChange).toHaveBeenCalledWith(true);
  });

  it('passes disabled prop to Switch', () => {
    const { UNSAFE_getByType } = render(
      <SettingToggle
        label="알림"
        value={false}
        onValueChange={mockOnValueChange}
        disabled={true}
      />,
    );
    expect(UNSAFE_getByType(Switch).props.disabled).toBe(true);
  });

  it('renders with value true', () => {
    const { UNSAFE_getByType } = render(
      <SettingToggle label="알림" value={true} onValueChange={mockOnValueChange} />,
    );
    expect(UNSAFE_getByType(Switch).props.value).toBe(true);
  });

  // 30 이벤트별: iconTint가 아이콘 타일 배경·글리프 색을 바꾼다(생략 시 중립).
  it('applies iconTint to the icon tile and glyph', () => {
    const Icon = jest.fn((_props: { color?: string }) => null);
    const { UNSAFE_getAllByType } = render(
      <SettingToggle
        label="지연 발생"
        value={false}
        onValueChange={mockOnValueChange}
        icon={Icon as never}
        iconTint={{ bg: 'tint-bg', fg: 'tint-fg' }}
      />,
    );
    expect(Icon.mock.calls[0]?.[0]?.color).toBe('tint-fg');
    const tinted = UNSAFE_getAllByType(View).filter(
      (v) => StyleSheet.flatten(v.props.style)?.backgroundColor === 'tint-bg',
    );
    expect(tinted).toHaveLength(1);
  });

  it('keeps the neutral icon tile when iconTint is omitted', () => {
    const Icon = jest.fn((_props: { color?: string }) => null);
    render(
      <SettingToggle label="열차 도착" value={false} onValueChange={mockOnValueChange} icon={Icon as never} />,
    );
    expect(Icon.mock.calls[0]?.[0]?.color).toBe(
      jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light.labelStrong,
    );
  });
});
