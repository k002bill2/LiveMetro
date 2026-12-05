/**
 * Settings Stack Navigator
 * Handles navigation for all settings-related screens
 */

import React, { type ComponentType } from 'react';
import { useSemanticTokens } from '@/services/theme';
import {
  createNativeStackNavigator,
  type NativeStackNavigationOptions,
  type NativeStackNavigationProp,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack';

import { SettingsStackParamList } from './types';

import { buildStackHeaderOptions } from '@/navigation/headerOptions';
import { HeaderBackButton } from '@/components/settings/HeaderBackButton';

// Import screens
import SettingsScreen from '@/screens/settings/SettingsScreen';
import EditProfileScreen from '@/screens/settings/EditProfileScreen';
import CommuteSettingsScreen from '@/screens/settings/CommuteSettingsScreen';
import DelayNotificationScreen from '@/screens/settings/DelayNotificationScreen';
import NotificationTimeScreen from '@/screens/settings/NotificationTimeScreen';
import SoundSettingsScreen from '@/screens/settings/SoundSettingsScreen';
import LanguageSettingsScreen from '@/screens/settings/LanguageSettingsScreen';
import ThemeSettingsScreen from '@/screens/settings/ThemeSettingsScreen';
import LocationPermissionScreen from '@/screens/settings/LocationPermissionScreen';
import HelpScreen from '@/screens/settings/HelpScreen';
import { FeedbackScreen } from '@/screens/feedback/FeedbackScreen';
import PrivacyPolicyScreen from '@/screens/settings/PrivacyPolicyScreen';
import TermsOfServiceScreen from '@/screens/settings/TermsOfServiceScreen';
// In-settings route editor reuses the onboarding CommuteRouteScreen + its
// station picker, both of which branch on `route.name` to know they are
// running inside SettingsNavigator (no OnboardingNavigator context, save
// & goBack semantics instead of forwarding to CommuteTime).
import { CommuteRouteScreen } from '@/screens/onboarding/CommuteRouteScreen';
import { OnboardingStationPickerScreen } from '@/screens/onboarding/OnboardingStationPickerScreen';

const SettingsStack = createNativeStackNavigator<SettingsStackParamList>();

/**
 * CommuteSettings header: drop the iOS 26 Liquid Glass capsule behind both
 * items. *BackgroundVisible only applies to custom headerLeft/headerRight
 * elements (not the native back button), so the back chevron is a custom
 * headerLeft here. headerRight (「저장」) is still registered by the screen's
 * useFocusEffect — this static option just hides its capsule.
 * iOS swipe-back stays: react-native-screens owns the pop gesture delegate
 * and gates it on gestureEnabled, not on back-button visibility.
 */
export const buildCommuteSettingsOptions = ({
  navigation,
}: {
  navigation: Pick<NativeStackNavigationProp<SettingsStackParamList>, 'canGoBack' | 'goBack'>;
}): NativeStackNavigationOptions => ({
  title: '출퇴근 설정',
  headerLeft: () => (
    <HeaderBackButton
      onPress={() => {
        if (navigation.canGoBack()) {
          navigation.goBack();
        }
      }}
    />
  ),
  headerLeftBackgroundVisible: false,
  headerRightBackgroundVisible: false,
});

export const SettingsNavigator: React.FC = () => {
  const semantic = useSemanticTokens();

  return (
    <SettingsStack.Navigator
      // Shared with the root stack: page-colour bar (bgSubtlePage), no
      // hairline, 600 title. `headerBackTitle: ''` let iOS fall back to the
      // previous route's name ("SettingsHome"), so the helper keeps the
      // icon-only back button (headerBackButtonDisplayMode: 'minimal').
      screenOptions={{
        ...buildStackHeaderOptions(semantic),
        headerShown: true,
      }}
    >
      <SettingsStack.Screen
        name="SettingsHome"
        component={SettingsScreen}
        options={{ headerShown: false }} // Hide header for main settings
      />
      <SettingsStack.Screen
        name="EditProfile"
        component={EditProfileScreen}
        // EditProfile paints its page bgBase — match the bar so no seam shows.
        options={{ title: '회원정보 수정', headerStyle: { backgroundColor: semantic.bgBase } }}
      />
      <SettingsStack.Screen
        name="CommuteSettings"
        component={CommuteSettingsScreen}
        options={buildCommuteSettingsOptions}
      />
      {/* Both components carry union Props (Onboarding ∪ Settings); cast
          to this stack's precise Props shape so Stack.Screen's invariant
          `component` prop type-checks. */}
      <SettingsStack.Screen
        name="EditCommuteRoute"
        component={
          CommuteRouteScreen as ComponentType<
            NativeStackScreenProps<SettingsStackParamList, 'EditCommuteRoute'>
          >
        }
        options={{ title: '경로 편집' }}
      />
      <SettingsStack.Screen
        name="EditCommuteStationPicker"
        component={
          OnboardingStationPickerScreen as ComponentType<
            NativeStackScreenProps<SettingsStackParamList, 'EditCommuteStationPicker'>
          >
        }
        // Picker owns its own SafeAreaView+header (slot label, back button),
        // so suppress the stack header to avoid a duplicate top bar.
        options={{ headerShown: false }}
      />
      <SettingsStack.Screen
        name="DelayNotification"
        component={DelayNotificationScreen}
        options={{ title: '지연 알림' }}
      />
      <SettingsStack.Screen
        name="NotificationTime"
        component={NotificationTimeScreen}
        options={{ title: '알림 시간대' }}
      />
      <SettingsStack.Screen
        name="SoundSettings"
        component={SoundSettingsScreen}
        options={{ title: '소리 설정' }}
      />
      <SettingsStack.Screen
        name="LanguageSettings"
        component={LanguageSettingsScreen}
        options={{ title: '언어' }}
      />
      <SettingsStack.Screen
        name="ThemeSettings"
        component={ThemeSettingsScreen}
        options={{ title: '테마' }}
      />
      <SettingsStack.Screen
        name="LocationPermission"
        component={LocationPermissionScreen}
        options={{ title: '위치 권한' }}
      />
      <SettingsStack.Screen
        name="Help"
        component={HelpScreen}
        options={{ title: '도움말' }}
      />
      <SettingsStack.Screen
        name="Feedback"
        component={FeedbackScreen}
        // Native header supplies the back button; FeedbackScreen only draws
        // its own header row when an onClose handler is passed (modal use).
        options={{ title: '의견 보내기' }}
      />
      <SettingsStack.Screen
        name="PrivacyPolicy"
        component={PrivacyPolicyScreen}
        options={{ title: '개인정보처리방침' }}
      />
      <SettingsStack.Screen
        name="TermsOfService"
        component={TermsOfServiceScreen}
        options={{ title: '서비스이용약관' }}
      />
    </SettingsStack.Navigator>
  );
};

export default SettingsNavigator;
