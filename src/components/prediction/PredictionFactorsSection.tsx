/**
 * PredictionFactorsSection — Section 8 of the weekly prediction screen.
 *
 * Renders the list of prediction factors (weather, congestion, delay, pattern)
 * produced by usePredictionFactors as a vertical stack of icon + label + value
 * rows. Each row's icon and value text are colored according to the factor's
 * impact (negative / positive / neutral) using the WANTED_TOKENS semantic
 * palette via useTheme().isDark — same theming pattern as
 * SegmentBreakdownSection.
 */

import React, { memo, useMemo } from 'react';
import { View, Text, StyleSheet, type ViewStyle, type TextStyle } from 'react-native';

import { useSemanticTokens } from '@/services/theme';
import {
  WANTED_TOKENS,
  typeStyle,
  weightToFontFamily,
  type WantedSemanticTheme,
  MIN_FONT_SIZE,
} from '@/styles/modernTheme';
import type { PredictionFactor, FactorImpact } from '@/hooks/usePredictionFactors';

// ============================================================================
// Types
// ============================================================================

export interface PredictionFactorsSectionProps {
  readonly factors: readonly PredictionFactor[];
}

// ============================================================================
// Helpers
// ============================================================================

/**
 * Map a FactorImpact to a WANTED_TOKENS semantic color.
 * Negative → statusNegative, positive → statusPositive, neutral → labelAlt.
 */
const impactColor = (semantic: WantedSemanticTheme, impact: FactorImpact): string => {
  if (impact === 'negative') return semantic.statusNegative;
  if (impact === 'positive') return semantic.statusPositive;
  return semantic.labelAlt;
};

const ICON_SIZE = 20;
const SECTION_TITLE = '예측에 반영된 요소';

// ============================================================================
// Component
// ============================================================================

const PredictionFactorsSectionComponent: React.FC<PredictionFactorsSectionProps> = ({
  factors,
}) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  return (
    <View>
      <Text style={styles.title}>{SECTION_TITLE}</Text>
      <View style={styles.card}>
        {factors.map((f, i) => {
          const color = impactColor(semantic, f.impact);
          const Icon = f.icon;
          return (
            <View
              key={f.id}
              style={[styles.row, i > 0 && styles.rowDivider]}
              testID={`factor-row-${f.id}`}
            >
              <Icon size={ICON_SIZE} color={color} />
              <Text style={styles.label}>{f.label}</Text>
              <Text style={[styles.value, { color }]}>{f.value}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
};

// ============================================================================
// Styles
// ============================================================================

const createStyles = (semantic: WantedSemanticTheme): {
  title: TextStyle;
  card: ViewStyle;
  row: ViewStyle;
  rowDivider: ViewStyle;
  label: TextStyle;
  value: TextStyle;
} =>
  StyleSheet.create({
    // Design: section title sits above a white bordered card (18/26 bold).
    title: {
      ...typeStyle('headline1', '700'),
      color: semantic.labelStrong,
      marginBottom: WANTED_TOKENS.spacing.s3,
    },
    card: {
      backgroundColor: semantic.bgBase,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      borderRadius: WANTED_TOKENS.radius.r8,
      overflow: 'hidden',
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 14,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      gap: WANTED_TOKENS.spacing.s3,
    },
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
    label: {
      flex: 1,
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelNeutral,
    },
    value: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('700'),
    },
  });

export const PredictionFactorsSection = memo(PredictionFactorsSectionComponent);
PredictionFactorsSection.displayName = 'PredictionFactorsSection';
