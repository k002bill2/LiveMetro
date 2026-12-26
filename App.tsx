/**
 * LiveMetro App Entry Point
 * Real-time Seoul subway notification app
 */

import React, { useCallback, useEffect } from 'react';
import { View } from 'react-native';
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';

import { AuthProvider } from './src/services/auth/AuthContext';
import { FavoritesProvider } from './src/contexts/FavoritesContext';
import { AccessibilityProvider } from './src/contexts/AccessibilityContext';
import { I18nProvider } from './src/services/i18n';
import { ThemeProvider, useTheme } from './src/services/theme';
import { RootNavigator } from './src/navigation/RootNavigator';
import { useCommuteReminderSync } from './src/hooks/useCommuteReminderSync';
import { useNotificationInit } from './src/hooks/useNotificationInit';
import { usePushRegistration } from './src/hooks/usePushRegistration';
import { useWatchedLineIds } from './src/hooks/useWatchedLineIds';
import { useCommuteDelayAlerts } from './src/hooks/useCommuteDelayAlerts';
import { useGuidanceCommuteLogSync } from './src/hooks/useGuidanceCommuteLogSync';
import { useCommuteSettingsAutoLog } from './src/hooks/useCommuteSettingsAutoLog';
import { useGuidanceBackgroundLocationSync } from './src/hooks/useGuidanceBackgroundLocationSync';
import { useGuidanceAlertCleanupSync } from './src/hooks/useGuidanceAlertCleanupSync';
import { hydrateGuidanceSession } from './src/services/guidance/guidanceSessionStore';
import './src/services/guidance/guidanceBackgroundLocationTask';
import { ErrorBoundary } from './src/components/common/ErrorBoundary';
import { installWebAlertPolyfill } from './src/utils/webAlertPolyfill';
import {
  recordUserActivity,
  startUserActivityTracking,
} from './src/services/activity/userActivity';

// react-native-web's `Alert.alert` is a no-op, so every confirm/notification
// in the app silently fails on Expo Web. Patch it once, before any screen can
// call it. No-op on native.
installWebAlertPolyfill();

// Hold the native splash until fonts are ready — avoids the brief flash of
// system-font UI before Pretendard loads. Errors are swallowed because the
// splash will be hidden manually on the first render anyway.
SplashScreen.preventAutoHideAsync().catch(() => {
  /* no-op — splash already hidden or not yet shown */
});

// Inner component that uses theme
const AppContent: React.FC = () => {
  const { isDark } = useTheme();
  // App-wide reconcile so already-enabled users get commute reminders scheduled
  // on launch (not only on toggle), and edits never leave stale reminders.
  useCommuteReminderSync();
  // Local notifications are dropped until the service is initialized.
  useNotificationInit();
  // Persist the Expo push token + subscribed lines so the server can target
  // real-time push (delay alerts) while the app is closed.
  usePushRegistration();
  // Foreground delay alerts: while the app is open, fire a local notification
  // when one of the user's watched (favorited) lines has an official delay.
  const watchedLineIds = useWatchedLineIds();
  useCommuteDelayAlerts(watchedLineIds);
  // Guidance starts are real commute signals. Persist a departure row even if
  // the app is later backgrounded or restarted before the rider arrives.
  useGuidanceCommuteLogSync();
  useGuidanceBackgroundLocationSync();
  // Cancel guidance boarding/alight alerts when the session actually ends (not
  // when the guidance screen unmounts) + sweep orphaned OS alerts after boot
  // hydration completes.
  useGuidanceAlertCleanupSync();
  // App opens during commute windows are commute signals too — log via the
  // configured commuteSettings route so home-screen-only users (no station
  // detail visits, no guidance sessions) still accumulate commute records.
  useCommuteSettingsAutoLog();
  // Restore an in-progress guidance session (with TTL guard) so a commute
  // survives an app kill mid-journey and the "안내 중" banner reappears.
  useEffect(() => {
    void hydrateGuidanceSession();
  }, []);

  return (
    <NavigationContainer theme={isDark ? DarkTheme : DefaultTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <RootNavigator />
    </NavigationContainer>
  );
};

// Records every touch for the idle auto-pause of realtime polling. Always
// returns false so it never steals the responder from the actual target.
const handleTouchCapture = (): boolean => {
  recordUserActivity();
  return false;
};

const App: React.FC = () => {
  const [fontsLoaded, fontError] = useFonts({
    'Pretendard-Thin': require('./assets/fonts/Pretendard-Thin.otf'),
    'Pretendard-ExtraLight': require('./assets/fonts/Pretendard-ExtraLight.otf'),
    'Pretendard-Light': require('./assets/fonts/Pretendard-Light.otf'),
    'Pretendard-Regular': require('./assets/fonts/Pretendard-Regular.otf'),
    'Pretendard-Medium': require('./assets/fonts/Pretendard-Medium.otf'),
    'Pretendard-SemiBold': require('./assets/fonts/Pretendard-SemiBold.otf'),
    'Pretendard-Bold': require('./assets/fonts/Pretendard-Bold.otf'),
    'Pretendard-ExtraBold': require('./assets/fonts/Pretendard-ExtraBold.otf'),
    'Pretendard-Black': require('./assets/fonts/Pretendard-Black.otf'),
  });

  // Hide splash once fonts load OR after an error (we don't want to block
  // forever on a corrupt font asset — fall back to system fonts).
  const onLayoutRootView = useCallback(async () => {
    if (fontsLoaded || fontError) {
      await SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    if (fontError) {
      // eslint-disable-next-line no-console
      console.warn('[App] Pretendard font load failed; falling back to system fonts.', fontError);
    }
  }, [fontError]);

  // Foreground return (background → active) counts as user activity for the
  // idle auto-pause, so polling resumes for a user who just watches the screen.
  useEffect(() => startUserActivityTracking(), []);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }} onLayout={onLayoutRootView}>
      <View style={{ flex: 1 }} onStartShouldSetResponderCapture={handleTouchCapture}>
        <ErrorBoundary>
          <I18nProvider>
            <AccessibilityProvider>
              <ThemeProvider>
                <AuthProvider>
                  <FavoritesProvider>
                    <AppContent />
                  </FavoritesProvider>
                </AuthProvider>
              </ThemeProvider>
            </AccessibilityProvider>
          </I18nProvider>
        </ErrorBoundary>
      </View>
    </GestureHandlerRootView>
  );
};

export default App;
