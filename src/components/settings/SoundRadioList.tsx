/**
 * Sound Radio List Component
 * Inline radio list for selecting notification sounds with per-row preview.
 * Replaces the modal-based SoundPicker (시안 4번 섹션).
 *
 * Each row: circular avatar (Play preview) + label/description + radio button.
 * Row tap = select; avatar tap = preview the sound.
 */

import React, { useMemo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Play } from 'lucide-react-native';
import { WANTED_TOKENS, weightToFontFamily, type WantedSemanticTheme, MIN_FONT_SIZE } from '@/styles/modernTheme';
import { NotificationSoundId } from '@/models/user';
import { SoundOption, soundService } from '@/services/sound/soundService';

interface SoundRadioListProps {
  options: readonly SoundOption[];
  value: NotificationSoundId;
  volume: number;
  onValueChange: (id: NotificationSoundId) => void;
  disabled?: boolean;
}

const SoundRadioListComponent: React.FC<SoundRadioListProps> = ({
  options,
  value,
  volume,
  onValueChange,
  disabled = false,
}) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  return (
    <View style={[disabled && styles.containerDisabled]}>
      {options.map((option, index) => {
        const selected = option.id === value;
        return (
          <View key={option.id} style={[styles.row, index > 0 && styles.rowDivider]}>
            <TouchableOpacity
              testID={`sound-preview-${option.id}`}
              style={styles.avatar}
              accessibilityRole="button"
              accessibilityLabel={`${option.label} 미리듣기`}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              disabled={disabled}
              onPress={() => {
                if (disabled) return;
                void soundService.previewSound(option.id, volume);
              }}
            >
              <Play
                size={16}
                color={semantic.primaryNormal}
                strokeWidth={2}
                fill={semantic.primaryNormal}
              />
            </TouchableOpacity>

            <TouchableOpacity
              testID={`sound-row-${option.id}`}
              style={styles.content}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={option.label}
              disabled={disabled}
              onPress={() => {
                if (disabled) return;
                onValueChange(option.id);
              }}
            >
              <View style={styles.textContainer}>
                <Text style={styles.label}>{option.label}</Text>
                <Text style={styles.description}>{option.description}</Text>
              </View>
              <View
                style={[
                  styles.radioOuter,
                  selected ? styles.radioOuterSelected : styles.radioOuterUnselected,
                ]}
              />
            </TouchableOpacity>
          </View>
        );
      })}
    </View>
  );
};

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    containerDisabled: {
      opacity: 0.5,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
    },
    // Divider only between rows — the card border closes the last row.
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
    avatar: {
      width: 36,
      height: 36,
      borderRadius: WANTED_TOKENS.radius.pill,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: WANTED_TOKENS.spacing.s3,
      backgroundColor: semantic.primaryBg,
    },
    content: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 56,
      paddingVertical: 14,
    },
    textContainer: {
      flex: 1,
      marginRight: WANTED_TOKENS.spacing.s3,
      gap: 2,
    },
    label: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 22,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    description: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
    },
    radioOuter: {
      width: 22,
      height: 22,
      borderRadius: WANTED_TOKENS.radius.pill,
      backgroundColor: semantic.bgBase,
    },
    // Selected = thick primary ring around a bgBase centre (no inner dot).
    radioOuterSelected: {
      borderWidth: 6,
      borderColor: semantic.primaryNormal,
    },
    radioOuterUnselected: {
      borderWidth: 2,
      borderColor: semantic.lineNormal,
    },
  });

export const SoundRadioList = React.memo(SoundRadioListComponent);
SoundRadioList.displayName = 'SoundRadioList';

export default SoundRadioList;
