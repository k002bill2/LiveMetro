/**
 * Pill — small status / label chip.
 *
 * Mirrors the design handoff's `Pill` atom with 6 tones × 3 sizes. Used for
 * "검증됨", "곧 도착", nicknames, route tags, etc.
 *
 * Theme-aware: tone colors come from the active Wanted semantic set
 * (`useSemanticTokens`), so light / dark / high-contrast all resolve to the
 * design `.lm` --pos/--neg/--warn/--accent pairs.
 */
import React, { memo, ReactNode } from 'react';
import { Text, View, ViewStyle, TextStyle } from 'react-native';
import { useSemanticTokens } from '@/services/theme';
import {
  WANTED_TOKENS,
  weightToFontFamily,
  type WantedSemanticTheme,
  MIN_FONT_SIZE,
} from '@/styles/modernTheme';

export type PillTone = 'neutral' | 'primary' | 'pos' | 'neg' | 'warn' | 'cool';
export type PillSize = 'sm' | 'md' | 'lg';
export type PillShape = 'pill' | 'rect';

interface PillProps {
  children: ReactNode;
  tone?: PillTone;
  size?: PillSize;
  /** 'pill' (default) = fully rounded. 'rect' = 24pt tall, r6 rounded rectangle. */
  shape?: PillShape;
  style?: ViewStyle;
  testID?: string;
}

// Cyan has no design text/bg pair; keep the prior 10% tint of statusInfo.
const COOL_BG = `${WANTED_TOKENS.status.cyan500}1A`;
// Neutral tint: design labelAlt grayscale at 10% (bgSubtle is 8%).
const NEUTRAL_BG = 'rgba(112,115,124,0.10)';
const RECT_HEIGHT = 24;
const RECT_RADIUS = 6;

function toneColors(
  tone: PillTone,
  semantic: WantedSemanticTheme,
): { bg: string; fg: string } {
  // Light sets (incl. high contrast) carry labelStrong #000000; derived from the
  // token set itself so Pill needs no extra theme hook (screen test mocks of
  // '@/services/theme' often provide only useSemanticTokens).
  const isLightSet = semantic.labelStrong === WANTED_TOKENS.light.labelStrong;
  switch (tone) {
    case 'primary':
      // Light accentText (#0066FF) on primaryBg is 4.29:1 — below 4.5:1 for
      // 12pt text — so light keeps the pressed blue (as before); dark uses
      // the design accent (6.16:1).
      return { bg: semantic.primaryBg, fg: isLightSet ? semantic.primaryPress : semantic.accentText };
    case 'pos':
      return { bg: semantic.positiveBg, fg: semantic.positiveText };
    case 'neg':
      return { bg: semantic.negativeBg, fg: semantic.negativeText };
    case 'warn':
      return { bg: semantic.cautionaryBg, fg: semantic.cautionaryText };
    case 'cool':
      return { bg: COOL_BG, fg: semantic.statusInfo };
    case 'neutral':
    default:
      return { bg: NEUTRAL_BG, fg: semantic.labelNeutral };
  }
}

const SIZES: Record<PillSize, { paddingV: number; paddingH: number; fontSize: number; height: number }> = {
  sm: { paddingV: 2, paddingH: 8,  fontSize: MIN_FONT_SIZE, height: 20 },
  md: { paddingV: 4, paddingH: 10, fontSize: MIN_FONT_SIZE, height: 24 },
  lg: { paddingV: 6, paddingH: 12, fontSize: MIN_FONT_SIZE, height: 28 },
};

const PillImpl: React.FC<PillProps> = ({
  children,
  tone = 'neutral',
  size = 'md',
  shape = 'pill',
  style,
  testID,
}) => {
  const semantic = useSemanticTokens();
  const t = toneColors(tone, semantic);
  const s = SIZES[size];
  const isRect = shape === 'rect';

  const containerStyle: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    // 13pt·lineHeight 18 글자가 잘리지 않게 고정 높이 대신 하한만 둔다.
    minHeight: isRect ? RECT_HEIGHT : s.height,
    paddingVertical: isRect ? 0 : s.paddingV,
    paddingHorizontal: s.paddingH,
    borderRadius: isRect ? RECT_RADIUS : 9999,
    backgroundColor: t.bg,
    alignSelf: 'flex-start',
    gap: 4,
  };

  const textStyle: TextStyle = {
    color: t.fg,
    fontSize: s.fontSize,
    fontFamily: weightToFontFamily('700'),
    lineHeight: Math.max(20, s.fontSize + 2),
  };

  return (
    <View testID={testID} style={[containerStyle, style]}>
      {typeof children === 'string' ? <Text style={textStyle}>{children}</Text> : children}
    </View>
  );
};

export const Pill = memo(PillImpl);
Pill.displayName = 'Pill';
