/**
 * VibrationPatternGlyph — a small visual glyph representing a vibration pattern.
 *
 * Renders a rounded tinted pill containing one or more vertical bars whose
 * count/height encode the pattern (Wanted "진동 패턴" sheet). When `selected`,
 * the pill takes the primary tint and the bars the primary colour.
 *
 * Visual-only: this glyph carries no semantics of its own — the parent row
 * provides the accessibility label — so it is hidden from assistive tech.
 */
import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { WANTED_TOKENS, type WantedSemanticTheme } from '@/styles/modernTheme';
import { useSemanticTokens } from '@/services/theme';
import type { VibrationPatternId } from '@/models/user';

interface VibrationPatternGlyphProps {
  patternId: VibrationPatternId;
  /** Optional: highlight the glyph for the currently selected pattern. */
  selected?: boolean;
}

/** Bar shape variants (keyed into the StyleSheet bar styles). */
type BarVariant = 'tall' | 'medium' | 'pair' | 'trio' | 'short' | 'dash';

/** Per-pattern bar specification: list of bar variants to render left→right. */
const PATTERN_BARS: Record<VibrationPatternId, readonly BarVariant[]> = {
  default: ['medium'],
  short: ['short'],
  long: ['tall'],
  double: ['pair', 'pair'],
  triple: ['trio', 'trio', 'trio'],
  none: ['dash'],
};

const VibrationPatternGlyphComponent: React.FC<VibrationPatternGlyphProps> = ({
  patternId,
  selected = false,
}) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  // PATTERN_BARS is keyed by the full VibrationPatternId union, so this lookup
  // is always defined — no fallback branch needed.
  const bars = PATTERN_BARS[patternId];

  return (
    <View
      style={[styles.box, selected && styles.boxSelected]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {bars.map((variant, index) => (
        <View
          key={`${patternId}-bar-${index}`}
          testID="vib-bar"
          style={[styles.bar, styles[variant], selected && styles.barSelected]}
        />
      ))}
    </View>
  );
};

VibrationPatternGlyphComponent.displayName = 'VibrationPatternGlyph';

export const VibrationPatternGlyph = React.memo(VibrationPatternGlyphComponent);

const createStyles = (
  semantic: WantedSemanticTheme,
): ReturnType<typeof StyleSheet.create> =>
  StyleSheet.create({
    box: {
      width: 56,
      height: 36,
      borderRadius: WANTED_TOKENS.radius.r5,
      backgroundColor: semantic.bgSubtle,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
    },
    boxSelected: {
      backgroundColor: semantic.primaryBg,
    },
    bar: {
      width: 4,
      borderRadius: 2,
      backgroundColor: semantic.labelNeutral,
    },
    barSelected: {
      backgroundColor: semantic.primaryNormal,
    },
    tall: {
      height: 24,
    },
    medium: {
      height: 16,
    },
    pair: {
      height: 10,
    },
    trio: {
      height: 8,
    },
    short: {
      height: 7,
    },
    dash: {
      width: 16,
      height: 2,
    },
  });

export default VibrationPatternGlyph;
