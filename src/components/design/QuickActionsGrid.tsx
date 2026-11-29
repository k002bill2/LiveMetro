/**
 * QuickActionsGrid — 4-button quick-action grid for the redesigned HomeScreen.
 *
 * Mirrors main.jsx HomeScreen lines 71–88: equal-width tiles in one row,
 * each with a centered Lucide icon above a short Korean label.
 */
import React, { memo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

import { WANTED_TOKENS, typeStyle } from '@/styles/modernTheme';

export interface QuickAction {
  /** Stable id for keying & testID */
  id: string;
  Icon: LucideIcon;
  label: string;
  onPress?: () => void;
}

interface QuickActionsGridProps {
  actions: QuickAction[];
  testID?: string;
}

const QuickActionsGridImpl: React.FC<QuickActionsGridProps> = ({ actions, testID }) => {
  const semantic = useSemanticTokens();

  return (
    <View testID={testID ?? 'quick-actions-grid'} style={styles.row}>
      {actions.map((action) => {
        const { Icon } = action;
        return (
          <Pressable
            key={action.id}
            testID={`quick-action-${action.id}`}
            onPress={action.onPress}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            style={({ pressed }) => [
              styles.tile,
              {
                backgroundColor: semantic.bgBase,
                borderColor: semantic.lineSubtle,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Icon size={20} color={semantic.labelNeutral} strokeWidth={1.8} />
            <Text style={[styles.label, { color: semantic.labelNeutral }]}>{action.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
};

export const QuickActionsGrid = memo(QuickActionsGridImpl);
QuickActionsGrid.displayName = 'QuickActionsGrid';

const styles = StyleSheet.create({
  // Design (01 홈 바로가기): 72pt tiles, radius 16, 1px line-subtle, gap 8, caption1 600.
  row: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    flexDirection: 'row',
    gap: WANTED_TOKENS.spacing.s2,
  },
  tile: {
    flex: 1,
    minHeight: 72,
    paddingHorizontal: WANTED_TOKENS.spacing.s1,
    borderRadius: WANTED_TOKENS.radius.r8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  label: {
    ...typeStyle('caption1', '600'),
    textAlign: 'center',
  },
});
