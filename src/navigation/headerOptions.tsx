/**
 * Shared native-stack header look for the authenticated root stack and the
 * Settings stack (design .top/.tt/.ib): page-colour bar with no hairline,
 * centred 17pt 600 labelStrong title, icon-only labelNeutral back chevron.
 *
 * native-stack's headerTitleStyle only accepts fontFamily/fontSize/
 * fontWeight/color, so the type step is spelled out instead of spreading
 * typeStyle() (lineHeight would not type-check).
 */
import React from 'react';
import type {
  NativeStackNavigationOptions,
  NativeStackNavigationProp,
} from '@react-navigation/native-stack';
import type { ParamListBase } from '@react-navigation/native';

import { HeaderBackButton } from '@/components/common/HeaderBackButton';
import {
  WANTED_TOKENS,
  weightToFontFamily,
  type WantedSemanticTheme,
} from '@/styles/modernTheme';

export const buildStackHeaderOptions = (
  semantic: WantedSemanticTheme,
): NativeStackNavigationOptions => ({
  headerStyle: { backgroundColor: semantic.bgSubtlePage },
  headerShadowVisible: false,
  headerTitleAlign: 'center',
  headerTitleStyle: {
    fontSize: WANTED_TOKENS.type.headline2.size,
    fontWeight: '600',
    fontFamily: weightToFontFamily('600'),
    color: semantic.labelStrong,
  },
  headerTintColor: semantic.labelNeutral,
});

type StackScreenNavigation = Pick<NativeStackNavigationProp<ParamListBase>, 'canGoBack' | 'goBack'>;

/**
 * screenOptions for every native-stack navigator with a visible header.
 * The back chevron is a custom headerLeft (HeaderBackButton) because
 * *BackgroundVisible only applies to custom headerLeft/headerRight elements —
 * the native back button always keeps its iOS 26 Liquid Glass capsule.
 * headerLeft returns null when there is no previous screen, so the first
 * screen of a stack shows no back button (same as the native one).
 * iOS swipe-back is unaffected: react-native-screens gates the pop gesture on
 * gestureEnabled, not on back-button visibility.
 */
export const buildStackScreenOptions =
  (semantic: WantedSemanticTheme) =>
  ({ navigation }: { navigation: StackScreenNavigation }): NativeStackNavigationOptions => ({
    ...buildStackHeaderOptions(semantic),
    headerLeft: ({ canGoBack }) =>
      canGoBack ? (
        <HeaderBackButton
          onPress={() => {
            if (navigation.canGoBack()) {
              navigation.goBack();
            }
          }}
        />
      ) : null,
    headerLeftBackgroundVisible: false,
    headerRightBackgroundVisible: false,
  });
