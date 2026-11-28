/**
 * FaceIDButton — primary biometric CTA (Wanted Design System).
 *
 * Mirrors the Wanted handoff: blue-500 bg, white fg, custom Face ID glyph,
 * pulse indicator on the right edge that toggles every 1.4s.
 */
import React, { memo, useEffect, useRef } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Animated, Easing, Text, TouchableOpacity, View, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { Fingerprint } from 'lucide-react-native';
import { WANTED_TOKENS, typeStyle } from '@/styles/modernTheme';

import { useShouldReduceMotion } from '@/contexts/AccessibilityContext';

export type FaceIDVariant = 'face' | 'touch';

interface FaceIDButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  variant?: FaceIDVariant;
  testID?: string;
}

const PULSE_PERIOD_MS = 1400;

const FaceIDGlyph: React.FC<{ color: string }> = ({ color }) => (
  <View style={[styles.glyphFrame, { borderColor: color }]}>
    <View style={[styles.corner, styles.cornerTL, { borderColor: color }]} />
    <View style={[styles.corner, styles.cornerTR, { borderColor: color }]} />
    <View style={[styles.corner, styles.cornerBL, { borderColor: color }]} />
    <View style={[styles.corner, styles.cornerBR, { borderColor: color }]} />
    <View style={[styles.eye, styles.eyeLeft, { backgroundColor: color }]} />
    <View style={[styles.eye, styles.eyeRight, { backgroundColor: color }]} />
    <View style={[styles.mouth, { borderColor: color }]} />
  </View>
);

const FaceIDButtonImpl: React.FC<FaceIDButtonProps> = ({
  label,
  onPress,
  loading = false,
  variant = 'face',
  testID,
}) => {
  const semantic = useSemanticTokens();
  const shouldReduceMotion = useShouldReduceMotion();
  const pulseAnim = useRef(new Animated.Value(0.4)).current;
  const animationRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    // Reduce motion: hold the glow fully visible (no pulsing) instead of looping.
    if (shouldReduceMotion) {
      pulseAnim.setValue(1);
      return undefined;
    }
    animationRef.current = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: PULSE_PERIOD_MS / 2,
          easing: Easing.ease,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.4,
          duration: PULSE_PERIOD_MS / 2,
          easing: Easing.ease,
          useNativeDriver: true,
        }),
      ]),
    );
    animationRef.current.start();
    return () => {
      animationRef.current?.stop();
      animationRef.current = null;
    };
  }, [pulseAnim, shouldReduceMotion]);

  const buttonStyle: ViewStyle = {
    height: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    backgroundColor: semantic.primaryNormal,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: WANTED_TOKENS.spacing.s2,
    paddingHorizontal: WANTED_TOKENS.spacing.s6,
    opacity: loading ? 0.7 : 1,
  };

  const labelStyle: TextStyle = {
    color: '#FFFFFF',
    ...typeStyle('label2', '700'),
  };

  return (
    <TouchableOpacity
      testID={testID}
      onPress={onPress}
      disabled={loading}
      style={buttonStyle}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: loading }}
      activeOpacity={0.9}
    >
      {variant === 'face' ? (
        <FaceIDGlyph color="#FFFFFF" />
      ) : (
        <Fingerprint size={20} color="#FFFFFF" strokeWidth={2} />
      )}
      <Text style={labelStyle} numberOfLines={1}>
        {label}
      </Text>
      <Animated.View
        testID={testID ? `${testID}-pulse` : undefined}
        style={[
          styles.pulse,
          { opacity: pulseAnim },
        ]}
      />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  glyphFrame: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 0,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: 6,
    height: 6,
  },
  cornerTL: { top: 0, left: 0, borderTopWidth: 2, borderLeftWidth: 2 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 2, borderRightWidth: 2 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 2, borderLeftWidth: 2 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 2, borderRightWidth: 2 },
  eye: { position: 'absolute', width: 3, height: 3, borderRadius: 2, top: 6 },
  eyeLeft: { left: 5 },
  eyeRight: { right: 5 },
  mouth: {
    position: 'absolute',
    bottom: 5,
    left: 6,
    right: 6,
    height: 2,
    borderBottomWidth: 2,
    borderRadius: 2,
  },
  pulse: {
    position: 'absolute',
    right: 18,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
});

export const FaceIDButton = memo(FaceIDButtonImpl);
FaceIDButton.displayName = 'FaceIDButton';
