/**
 * Setting Picker Component
 * Custom modal-based picker for settings selection.
 *
 * Phase 45 — Wanted Design System migration.
 */

import React, { useMemo, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { View, Text, TouchableOpacity, Modal, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, X, Check } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { WANTED_TOKENS, weightToFontFamily, type WantedSemanticTheme, MIN_FONT_SIZE } from '@/styles/modernTheme';

export interface PickerOption {
  label: string;
  value: string;
  description?: string;
}

interface SettingPickerProps {
  label: string;
  options: PickerOption[];
  value: string;
  onValueChange: (value: string) => void;
  icon?: LucideIcon;
}

export const SettingPicker: React.FC<SettingPickerProps> = ({
  label,
  options,
  value,
  onValueChange,
  icon: IconComponent,
}) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);
  const [modalVisible, setModalVisible] = useState(false);

  const selectedOption = options.find((opt) => opt.value === value);

  const handleSelect = (newValue: string): void => {
    onValueChange(newValue);
    setModalVisible(false);
  };

  return (
    <>
      <TouchableOpacity
        style={styles.container}
        onPress={() => setModalVisible(true)}
      >
        <View style={styles.leftContent}>
          {IconComponent && (
            <View style={styles.iconContainer}>
              <IconComponent size={20} color={semantic.labelStrong} strokeWidth={2} />
            </View>
          )}
          <View style={styles.textContainer}>
            <Text style={styles.label}>{label}</Text>
          </View>
        </View>
        {/* 시안 27 .val — 선택값은 행 우측(chevron 앞)에 정렬 */}
        {selectedOption && (
          <Text style={styles.selectedValue} numberOfLines={1}>
            {selectedOption.label}
          </Text>
        )}
        <ChevronRight size={20} color={semantic.labelAlt} />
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
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{label}</Text>
                <TouchableOpacity
                  onPress={() => setModalVisible(false)}
                  style={styles.closeButton}
                >
                  <X size={24} color={semantic.labelStrong} />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.optionsList}>
                {options.map((option) => (
                  <TouchableOpacity
                    key={option.value}
                    style={styles.optionItem}
                    onPress={() => handleSelect(option.value)}
                  >
                    <View style={styles.optionContent}>
                      <Text style={styles.optionLabel}>{option.label}</Text>
                      {option.description && (
                        <Text style={styles.optionDescription}>
                          {option.description}
                        </Text>
                      )}
                    </View>
                    {value === option.value && (
                      <Check size={24} color={WANTED_TOKENS.blue[500]} />
                    )}
                  </TouchableOpacity>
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
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: WANTED_TOKENS.spacing.s4,
      borderBottomWidth: 1,
      borderBottomColor: semantic.lineSubtle,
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
      // 시안 27 .ico: 36×36 radius 10 (SettingToggle과 동일)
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
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelStrong,
    },
    // 시안 27 .val 13/600 labelAlt
    selectedValue: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelAlt,
      marginRight: WANTED_TOKENS.spacing.s1,
      textAlign: 'right',
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: semantic.sheetBackdrop,
      justifyContent: 'flex-end',
    },
    modalContent: {
      backgroundColor: semantic.bgBase,
      borderTopLeftRadius: WANTED_TOKENS.radius.r10,
      borderTopRightRadius: WANTED_TOKENS.radius.r10,
      maxHeight: '80%',
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: WANTED_TOKENS.spacing.s4,
      borderBottomWidth: 1,
      borderBottomColor: semantic.lineSubtle,
    },
    modalTitle: {
      fontSize: 16,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    closeButton: {
      padding: WANTED_TOKENS.spacing.s2,
    },
    optionsList: {
      paddingVertical: WANTED_TOKENS.spacing.s3,
    },
    optionItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: WANTED_TOKENS.spacing.s4,
      borderBottomWidth: 1,
      borderBottomColor: semantic.lineSubtle,
    },
    optionContent: {
      flex: 1,
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    optionLabel: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelStrong,
    },
    optionDescription: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      marginTop: 4,
    },
  });

export default SettingPicker;
