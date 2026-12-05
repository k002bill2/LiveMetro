/**
 * HomeTopBar — date + greeting + bell icon for the redesigned HomeScreen.
 *
 * Mirrors main.jsx HomeScreen lines 21–34: tiny date/time row, big greeting,
 * borderless bell icon (24pt, same as header icons) on the right with a red
 * "unread" dot.
 */
import React, { memo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Bell } from 'lucide-react-native';

import { WANTED_TOKENS, typeStyle } from '@/styles/modernTheme';

interface HomeTopBarProps {
  /** "지수님" — preferred display name */
  userName?: string;
  /** Pre-formatted date/time line, e.g. "2026.05.03 (수) · 오전 8:32" */
  dateTime?: string;
  /** Whether to show the unread alert dot */
  hasUnread?: boolean;
  /** Localized greeting. Defaults to the Korean copy used before i18n wiring. */
  greeting?: string;
  /** Localized accessibility label for the bell button. */
  alertLabel?: string;
  onBellPress?: () => void;
  testID?: string;
}

const HomeTopBarImpl: React.FC<HomeTopBarProps> = ({
  userName,
  dateTime,
  hasUnread = false,
  greeting,
  alertLabel = '알림',
  onBellPress,
  testID,
}) => {
  const semantic = useSemanticTokens();

  const greetingText = greeting ?? (userName ? `안녕하세요, ${userName}님` : '안녕하세요');

  return (
    <View testID={testID ?? 'home-top-bar'} style={styles.row}>
      <View style={styles.left}>
        {dateTime && (
          <Text style={[styles.date, { color: semantic.labelAlt }]}>{dateTime}</Text>
        )}
        <Text style={[styles.greeting, { color: semantic.labelStrong }]}>{greetingText}</Text>
      </View>

      <Pressable
        onPress={onBellPress}
        accessibilityRole="button"
        accessibilityLabel={alertLabel}
        style={({ pressed }) => [
          styles.bellWrap,
          { opacity: pressed ? 0.7 : 1 },
        ]}
        testID="home-top-bar-bell"
      >
        <Bell size={24} color={semantic.labelNormal} strokeWidth={2} />
        {hasUnread && (
          <View
            testID="home-top-bar-unread-dot"
            style={[
              styles.unreadDot,
              { borderColor: semantic.bgSubtlePage, backgroundColor: semantic.statusNegative },
            ]}
          />
        )}
      </Pressable>
    </View>
  );
};

export const HomeTopBar = memo(HomeTopBarImpl);
HomeTopBar.displayName = 'HomeTopBar';

const styles = StyleSheet.create({
  // Design (01 홈 header): padding 20/20/16, date label2 600, greeting heading1 700, 44pt bell.
  row: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingTop: WANTED_TOKENS.spacing.s5,
    paddingBottom: WANTED_TOKENS.spacing.s4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  left: {
    flex: 1,
    rowGap: 2,
  },
  date: {
    ...typeStyle('label2', '600'),
  },
  greeting: {
    ...typeStyle('heading1', '700'),
  },
  bellWrap: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: WANTED_TOKENS.spacing.s3,
  },
  unreadDot: {
    position: 'absolute',
    // 44pt box, 24pt icon centered → icon spans 10..34 on both axes. Dot (8pt)
    // centre at (31,13): 3pt inside the icon's right edge, 3pt below its top.
    top: 9,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 2,
  },
});
