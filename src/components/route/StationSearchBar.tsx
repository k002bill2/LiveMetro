import React from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowUpDown } from 'lucide-react-native';

import { WANTED_TOKENS, weightToFontFamily, type WantedSemanticTheme } from '@/styles/modernTheme';

interface StationLite {
  id: string;
  name: string;
}

interface Props {
  fromStation: StationLite | null;
  toStation: StationLite | null;
  onPressFrom: () => void;
  onPressTo: () => void;
  onSwap: () => void;
}

export const StationSearchBar: React.FC<Props> = ({
  fromStation,
  toStation,
  onPressFrom,
  onPressTo,
  onSwap,
}) => {
  const semantic = useSemanticTokens();
  const styles = createStyles(semantic);

  return (
    <View style={styles.card} testID="search-bar-card">
      <Pressable
        style={styles.row}
        onPress={onPressFrom}
        testID="search-bar-from-row"
        accessibilityRole="button"
        accessibilityLabel="출발역 선택"
      >
        <View style={[styles.dot, styles.ring, { borderColor: semantic.labelStrong }]} />
        <Text
          style={[styles.field, !fromStation && { color: semantic.labelAlt }]}
          numberOfLines={1}
        >
          {fromStation ? fromStation.name : '출발역을 입력하세요'}
        </Text>
        <Text style={styles.endpointLabel}>출발</Text>
      </Pressable>

      <View style={[styles.divider, { backgroundColor: semantic.lineSubtle }]} />

      <Pressable
        style={styles.row}
        onPress={onPressTo}
        testID="search-bar-to-row"
        accessibilityRole="button"
        accessibilityLabel="도착역 선택"
      >
        <View style={[styles.dot, { backgroundColor: semantic.primaryNormal }]} />
        <Text
          style={[styles.field, !toStation && { color: semantic.labelAlt }]}
          numberOfLines={1}
        >
          {toStation ? toStation.name : '도착역을 입력하세요'}
        </Text>
        <Text style={styles.endpointLabel}>도착</Text>
        <Pressable
          onPress={onSwap}
          style={styles.swap}
          testID="search-bar-swap"
          accessibilityRole="button"
          accessibilityLabel="출발역과 도착역 바꾸기"
        >
          <ArrowUpDown size={20} color={semantic.labelStrong} strokeWidth={1.8} />
        </Pressable>
      </Pressable>
    </View>
  );
};

StationSearchBar.displayName = 'StationSearchBar';

const createStyles = (semantic: WantedSemanticTheme): ReturnType<typeof StyleSheet.create> =>
  StyleSheet.create({
    card: {
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      overflow: 'hidden',
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: WANTED_TOKENS.spacing.s1,
      gap: WANTED_TOKENS.spacing.s3,
    },
    dot: {
      width: 12,
      height: 12,
      borderRadius: 6,
      marginHorizontal: WANTED_TOKENS.spacing.s1,
    },
    ring: {
      borderWidth: 3,
    },
    field: {
      flex: 1,
      fontSize: WANTED_TOKENS.type.body2.size,
      lineHeight: WANTED_TOKENS.type.body2.lh,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    endpointLabel: {
      fontSize: WANTED_TOKENS.type.caption1.size,
      lineHeight: WANTED_TOKENS.type.caption1.lh,
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelAlt,
    },
    swap: {
      width: 44,
      height: 44,
      marginRight: -WANTED_TOKENS.spacing.s2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    divider: {
      height: 1,
    },
  });
