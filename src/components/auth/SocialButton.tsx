/**
 * SocialButton — provider-styled OAuth login button (Wanted Design System).
 *
 * Variants:
 *   apple  — labelStrong bg, bgBase fg (inverts in dark mode)
 *   google — bgBase bg, lineNormal border
 *   kakao  — yellow bg, dark fg (Kakao brand)
 * Text-only per design refresh 2026-11-29 (artboard 06).
 */
import React, { memo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Text, TouchableOpacity, ViewStyle, TextStyle } from 'react-native';
import { WANTED_TOKENS, typeStyle } from '@/styles/modernTheme';

export type SocialProvider = 'apple' | 'google' | 'kakao';

interface SocialButtonProps {
  provider: SocialProvider;
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
}

interface ProviderStyle {
  bg: string;
  fg: string;
  borderColor?: string;
}

const SocialButtonImpl: React.FC<SocialButtonProps> = ({
  provider,
  label,
  onPress,
  loading = false,
  disabled = false,
  testID,
}) => {
  const semantic = useSemanticTokens();
  const isDisabled = loading || disabled;

  const variants: Record<SocialProvider, ProviderStyle> = {
    apple: { bg: semantic.labelStrong, fg: semantic.bgBase },
    google: {
      bg: semantic.bgBase,
      fg: semantic.labelNormal,
      borderColor: semantic.lineNormal,
    },
    kakao: { bg: '#FEE500', fg: '#191919' },
  };

  const v = variants[provider];

  const buttonStyle: ViewStyle = {
    width: '100%',
    height: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    backgroundColor: v.bg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: WANTED_TOKENS.spacing.s2,
    opacity: isDisabled ? 0.7 : 1,
    ...(v.borderColor ? { borderWidth: 1, borderColor: v.borderColor } : {}),
  };

  const labelStyle: TextStyle = {
    color: v.fg,
    ...typeStyle('label2', '700'),
  };

  return (
    <TouchableOpacity
      testID={testID}
      onPress={onPress}
      disabled={isDisabled}
      style={buttonStyle}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled }}
      activeOpacity={0.85}
    >
      <Text style={labelStyle} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
};

export const SocialButton = memo(SocialButtonImpl);
SocialButton.displayName = 'SocialButton';
