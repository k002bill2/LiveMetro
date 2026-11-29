/**
 * Shared native-stack header look for the authenticated root stack and the
 * Settings stack (design .top/.tt/.ib): page-colour bar with no hairline,
 * centred 17pt 600 labelStrong title, icon-only labelNeutral back chevron.
 *
 * native-stack's headerTitleStyle only accepts fontFamily/fontSize/
 * fontWeight/color, so the type step is spelled out instead of spreading
 * typeStyle() (lineHeight would not type-check).
 */
import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';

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
  // Icon-only back button (7.x replacement for headerBackTitleVisible:false).
  headerBackButtonDisplayMode: 'minimal',
  // native-stack 7.21 has no headerBackAccessibilityLabel option; the iOS back
  // button's VoiceOver label comes from the back title (otherwise the route
  // name, e.g. "Main"). 'minimal' keeps the title visually hidden.
  headerBackTitle: '뒤로',
  headerTintColor: semantic.labelNeutral,
});
