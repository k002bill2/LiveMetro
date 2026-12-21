/**
 * Vibration Picker Component
 * Modal-based picker for selecting vibration patterns with preview.
 *
 * Phase 45 — Wanted Design System migration.
 */

import React, { useMemo, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { View, Text, TouchableOpacity, Modal, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, X, Check } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { WANTED_TOKENS, typeStyle, weightToFontFamily, type WantedSemanticTheme, MIN_FONT_SIZE } from '@/styles/modernTheme';

import { VibrationPatternId } from '@/models/user';
import { VibrationOption, soundService } from '@/services/sound/soundService';
import VibrationPatternGlyph from '@/components/settings/VibrationPatternGlyph';

interface VibrationPickerProps {
  label: string;
  subtitle?: string;
  options: readonly VibrationOption[];
  value: VibrationPatternId;
  onValueChange: (value: VibrationPatternId) => void;
  icon?: LucideIcon;
  disabled?: boolean;
}

export const VibrationPicker: React.FC<VibrationPickerProps> = ({
  label,
  subtitle,
  options,
  value,
  onValueChange,
  icon: IconComponent,
  disabled = false,
}) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);
  const [modalVisible, setModalVisible] = useState(false);

  const selectedOption = options.find((opt) => opt.id === value);

  const handleSelect = (newValue: VibrationPatternId): void => {
    onValueChange(newValue);
    setModalVisible(false);
  };

  const handlePreview = (patternId: VibrationPatternId): void => {
    soundService.previewVibration(patternId);
  };

  return (
    <>
      <TouchableOpacity
        style={[styles.container, disabled && styles.disabled]}
        onPress={() => !disabled && setModalVisible(true)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={
          selectedOption
            ? `${label}, 현재 ${selectedOption.label}`
            : label
        }
      >
        <View style={styles.leftContent}>
          {IconComponent && (
            <View style={styles.iconContainer}>
              <IconComponent
                size={20}
                color={disabled ? semantic.labelDisabled : semantic.labelNeutral}
                strokeWidth={2}
              />
            </View>
          )}
          <View style={styles.textContainer}>
            <Text style={[styles.label, disabled && styles.disabledText]}>
              {label}
            </Text>
            {subtitle && (
              <Text
                style={[styles.subtitle, disabled && styles.disabledText]}
                numberOfLines={2}
              >
                {subtitle}
              </Text>
            )}
          </View>
        </View>
        <View style={styles.rightContent}>
          {selectedOption && (
            <Text style={styles.selectedValue}>{selectedOption.label}</Text>
          )}
          <ChevronRight size={18} color={semantic.labelAlt} />
        </View>
      </TouchableOpacity>

      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <SafeAreaView edges={['bottom']} testID="picker-sheet-safe-area">
              <View
                style={styles.grabberRow}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <View style={styles.grabber} />
              </View>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{label}</Text>
                <TouchableOpacity
                  onPress={() => setModalVisible(false)}
                  style={styles.closeButton}
                  accessibilityRole="button"
                  accessibilityLabel="닫기"
                >
                  <X size={22} color={semantic.labelNeutral} />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.optionsList}>
                {options.map((option, index) => (
                  <View
                    key={option.id}
                    style={[styles.optionRow, index > 0 && styles.optionRowDivider]}
                  >
                    <TouchableOpacity
                      style={styles.optionItem}
                      onPress={() => handleSelect(option.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${option.label}, ${option.description}`}
                      accessibilityState={{ selected: value === option.id }}
                    >
                      <View style={styles.optionContent}>
                        <Text style={styles.optionLabel}>{option.label}</Text>
                        <Text style={styles.optionDescription}>
                          {option.description}
                        </Text>
                      </View>
                    </TouchableOpacity>

                    <View style={styles.optionTrailing}>
                      <View style={styles.checkSlot}>
                        {value === option.id && (
                          <Check size={22} color={semantic.primaryNormal} />
                        )}
                      </View>
                      <TouchableOpacity
                        style={styles.glyphButton}
                        onPress={() => handlePreview(option.id)}
                        testID={`vib-preview-${option.id}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${option.label} 진동 미리보기`}
                      >
                        <VibrationPatternGlyph
                          patternId={option.id}
                          selected={value === option.id}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </ScrollView>
            </SafeAreaView>
          </View>
        </View>
      </Modal>
    </>
  );
};

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 56,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: 14,
    },
    disabled: {
      opacity: 0.5,
    },
    leftContent: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    iconContainer: {
      width: 36,
      height: 36,
      backgroundColor: semantic.bgSubtle,
      borderRadius: WANTED_TOKENS.radius.r5,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    textContainer: {
      flex: 1,
    },
    label: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 22,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    subtitle: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      marginTop: 2,
    },
    disabledText: {
      color: semantic.labelDisabled,
    },
    rightContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s2,
    },
    selectedValue: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelAlt,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: semantic.sheetBackdrop,
      justifyContent: 'flex-end',
    },
    modalContent: {
      backgroundColor: semantic.bgElevated,
      borderTopLeftRadius: WANTED_TOKENS.radius.r12,
      borderTopRightRadius: WANTED_TOKENS.radius.r12,
      paddingBottom: WANTED_TOKENS.spacing.s6,
      maxHeight: '80%',
    },
    // Decorative drag handle (visual only — no drag-to-dismiss behaviour).
    grabberRow: {
      alignItems: 'center',
      paddingTop: 10,
      paddingBottom: 2,
    },
    grabber: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: semantic.lineNormal,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: WANTED_TOKENS.spacing.s1,
      paddingBottom: WANTED_TOKENS.spacing.s2,
      paddingLeft: WANTED_TOKENS.spacing.s5,
      paddingRight: WANTED_TOKENS.spacing.s2,
    },
    modalTitle: {
      ...typeStyle('headline1', '700'),
      color: semantic.labelStrong,
    },
    closeButton: {
      width: 44,
      height: 44,
      borderRadius: WANTED_TOKENS.radius.r5,
      alignItems: 'center',
      justifyContent: 'center',
    },
    optionsList: {
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
    optionRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    optionRowDivider: {
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
    optionItem: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: WANTED_TOKENS.spacing.s5,
      paddingVertical: WANTED_TOKENS.spacing.s3,
    },
    optionContent: {
      flex: 1,
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    optionLabel: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 22,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    optionDescription: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      marginTop: 2,
    },
    optionTrailing: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s3,
      paddingRight: WANTED_TOKENS.spacing.s5,
    },
    checkSlot: {
      width: 22,
      alignItems: 'center',
    },
    glyphButton: {
      minWidth: 56,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });

export default VibrationPicker;
