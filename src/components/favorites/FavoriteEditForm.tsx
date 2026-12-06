/**
 * Favorite Edit Form Component
 * Expandable inline form for editing favorite station properties
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Switch,
  ActivityIndicator,
} from 'react-native';
import { ArrowUp, ArrowDown, ArrowUpDown, Briefcase, Check } from 'lucide-react-native';
import { WANTED_TOKENS, weightToFontFamily, type WantedSemanticTheme, MIN_FONT_SIZE } from '@/styles/modernTheme';
import { useSemanticTokens } from '@/services/theme';
import { FavoriteWithDetails } from '../../hooks/useFavorites';

interface FavoriteEditFormProps {
  favorite: FavoriteWithDetails;
  isExpanded: boolean;
  onSave: (updates: {
    alias?: string | null;
    direction?: 'up' | 'down' | 'both';
    isCommuteStation?: boolean;
  }) => Promise<void>;
  onCancel: () => void;
}

export const FavoriteEditForm: React.FC<FavoriteEditFormProps> = ({
  favorite,
  isExpanded,
  onSave,
  onCancel,
}) => {
  const semantic = useSemanticTokens();
  const styles = createStyles(semantic);
  // Form state
  const [alias, setAlias] = useState(favorite.alias || '');
  const [direction, setDirection] = useState<'up' | 'down' | 'both'>(favorite.direction);
  const [isCommute, setIsCommute] = useState(favorite.isCommuteStation);
  const [saving, setSaving] = useState(false);

  // Animation — fade only. The form is conditionally mounted, so no
  // height/maxHeight animation is needed; the old fixed 350pt maxHeight cap
  // (with overflow:hidden) clipped the lower controls / save button under
  // large font scaling or narrow screens (Codex review).
  const opacityAnim = useRef(new Animated.Value(0)).current;

  /**
   * Fade in/out on expand toggle.
   */
  useEffect(() => {
    Animated.timing(opacityAnim, {
      toValue: isExpanded ? 1 : 0,
      duration: 300,
      useNativeDriver: false,
    }).start();
  }, [isExpanded, opacityAnim]);

  /**
   * Reset form when favorite changes
   */
  useEffect(() => {
    setAlias(favorite.alias || '');
    setDirection(favorite.direction);
    setIsCommute(favorite.isCommuteStation);
  }, [favorite]);

  /**
   * Handle save with validation
   */
  const handleSave = async () => {
    setSaving(true);
    try {
      const trimmedAlias = alias.trim();
      const updates = {
        alias: trimmedAlias.length > 0 ? trimmedAlias : null,
        direction,
        isCommuteStation: isCommute,
      };

      await onSave(updates);
    } catch {
      // Error saving favorite
    } finally {
      setSaving(false);
    }
  };

  /**
   * Handle cancel
   */
  const handleCancel = () => {
    // Reset to original values
    setAlias(favorite.alias || '');
    setDirection(favorite.direction);
    setIsCommute(favorite.isCommuteStation);
    onCancel();
  };

  return (
    <Animated.View
      testID="favorite-edit-form"
      style={[styles.container, { opacity: opacityAnim }]}
      pointerEvents={isExpanded ? 'auto' : 'none'}
    >
      <View style={styles.content}>
        {/* Alias Input */}
        <View style={styles.formGroup}>
          <View style={styles.labelRow}>
            <Text style={styles.label}>별칭 (선택사항)</Text>
            <Text style={styles.helperText}>{alias.length}/20</Text>
          </View>
          <TextInput
            style={styles.input}
            placeholder="예: 집, 회사, 학교"
            placeholderTextColor={semantic.labelAlt}
            value={alias}
            onChangeText={setAlias}
            maxLength={20}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        {/* Direction Selector */}
        <View style={styles.formGroup}>
          <Text style={styles.label}>방향</Text>
          <View style={styles.segmentedControl}>
            <TouchableOpacity
              style={[
                styles.segment,
                direction === 'up' && styles.segmentActive,
              ]}
              onPress={() => setDirection('up')}
            >
              <ArrowUp
                size={16}
                color={direction === 'up' ? semantic.labelStrong : semantic.labelAlt}
              />
              <Text
                style={[
                  styles.segmentText,
                  direction === 'up' && styles.segmentTextActive,
                ]}
              >
                상행
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.segment,
                direction === 'both' && styles.segmentActive,
              ]}
              onPress={() => setDirection('both')}
            >
              <ArrowUpDown
                size={16}
                color={direction === 'both' ? semantic.labelStrong : semantic.labelAlt}
              />
              <Text
                style={[
                  styles.segmentText,
                  direction === 'both' && styles.segmentTextActive,
                ]}
              >
                양방향
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.segment,
                direction === 'down' && styles.segmentActive,
              ]}
              onPress={() => setDirection('down')}
            >
              <ArrowDown
                size={16}
                color={direction === 'down' ? semantic.labelStrong : semantic.labelAlt}
              />
              <Text
                style={[
                  styles.segmentText,
                  direction === 'down' && styles.segmentTextActive,
                ]}
              >
                하행
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Commute Toggle */}
        <View style={styles.formGroup}>
          <View style={styles.switchRow}>
            <View style={styles.switchLabel}>
              <Briefcase size={20} color={semantic.labelNeutral} />
              <Text style={styles.switchText}>출퇴근 역으로 설정</Text>
            </View>
            <Switch
              value={isCommute}
              onValueChange={setIsCommute}
              trackColor={{ false: semantic.lineNormal, true: semantic.primaryNormal }}
              thumbColor={semantic.labelOnColor}
              ios_backgroundColor={semantic.lineNormal}
            />
          </View>
          <Text style={styles.helperText}>
            출퇴근 역으로 설정하면 알림 설정에서 활용할 수 있습니다
          </Text>
        </View>

        {/* Action Buttons */}
        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.cancelButton}
            onPress={handleCancel}
            disabled={saving}
          >
            <Text style={styles.cancelButtonText}>취소</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.saveButton, saving && styles.saveButtonDisabled]}
            onPress={handleSave}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator size="small" color={semantic.labelOnColor} />
            ) : (
              <>
                <Check size={18} color={semantic.labelOnColor} />
                <Text style={styles.saveButtonText}>저장</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
};

const createStyles = (semantic: WantedSemanticTheme) => StyleSheet.create({
  container: {
    marginTop: WANTED_TOKENS.spacing.s2,
  },
  // Design (16): white card, 16 padding, 12 gap between fields.
  content: {
    backgroundColor: semantic.bgBase,
    borderRadius: WANTED_TOKENS.radius.r8,
    borderWidth: 1,
    borderColor: semantic.lineSubtle,
    padding: WANTED_TOKENS.spacing.s4,
    gap: WANTED_TOKENS.spacing.s4,
  },
  formGroup: {
    gap: WANTED_TOKENS.spacing.s2,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s2,
  },
  label: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontFamily: weightToFontFamily('700'),
    color: semantic.labelNeutral,
  },
  input: {
    height: 48,
    backgroundColor: semantic.bgBase,
    borderWidth: 1,
    borderColor: semantic.lineNormal,
    borderRadius: WANTED_TOKENS.radius.r6,
    paddingHorizontal: 14,
    fontSize: MIN_FONT_SIZE,
    fontFamily: weightToFontFamily('500'),
    color: semantic.labelNormal,
  },
  helperText: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontFamily: weightToFontFamily('500'),
    color: semantic.labelAlt,
  },
  // Segmented control: subtle track, raised white thumb on the active option.
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: semantic.bgSubtle,
    borderRadius: WANTED_TOKENS.radius.r6,
    padding: WANTED_TOKENS.spacing.s1,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: WANTED_TOKENS.spacing.s1,
    height: 44,
    borderRadius: WANTED_TOKENS.radius.r5,
    backgroundColor: 'transparent',
  },
  segmentActive: {
    backgroundColor: semantic.bgBase,
    ...WANTED_TOKENS.shadow.flat,
  },
  segmentText: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontFamily: weightToFontFamily('600'),
    color: semantic.labelAlt,
  },
  segmentTextActive: {
    fontFamily: weightToFontFamily('700'),
    color: semantic.labelStrong,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  switchLabel: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s3,
  },
  switchText: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 22,
    fontFamily: weightToFontFamily('700'),
    color: semantic.labelStrong,
  },
  actions: {
    flexDirection: 'row',
    gap: WANTED_TOKENS.spacing.s2,
    paddingTop: WANTED_TOKENS.spacing.s1,
  },
  cancelButton: {
    flex: 1,
    height: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    backgroundColor: semantic.bgSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    fontSize: 16,
    fontFamily: weightToFontFamily('700'),
    color: semantic.labelNormal,
  },
  saveButton: {
    flex: 1.3,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: semantic.primaryNormal,
    borderRadius: WANTED_TOKENS.radius.r6,
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    fontSize: 16,
    fontFamily: weightToFontFamily('700'),
    color: semantic.labelOnColor,
  },
});
