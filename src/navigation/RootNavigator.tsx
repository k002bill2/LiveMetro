/**
 * Root Navigator Component
 * Main navigation structure for the app
 */

import React from 'react';
import { useSemanticTokens } from '@/services/theme';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, Star, Route as RouteIcon, Megaphone, Settings, CircleHelp } from 'lucide-react-native';

import { useAuth } from '../services/auth/AuthContext';
import { useTranslation } from '../services/i18n';

import { WANTED_TOKENS, weightToFontFamily } from '../styles/modernTheme';
import { LoadingScreen } from '../components/common/LoadingScreen';
import { OnboardingProvider, useOnboarding } from '../contexts/OnboardingContext';

// Import screens
import { AuthScreen } from '../screens/auth/AuthScreen';
import { EmailLoginScreen } from '../screens/auth/EmailLoginScreen';
import { SignUpScreen } from '../screens/auth/SignUpScreen';
import { SignupStep2Screen } from '../screens/auth/SignupStep2Screen';
import { TermsConsentScreen } from '../screens/auth/TermsConsentScreen';
import { SignupStep3Screen } from '../screens/auth/SignupStep3Screen';
import { HomeScreen } from '../screens/home/HomeScreen';
import { SubwayMapScreen } from '../screens/map/SubwayMapScreen';
import { CurrentLocationMapScreen } from '../screens/map/CurrentLocationMapScreen';
import { FavoritesScreen } from '../screens/favorites/FavoritesScreen';
import { AlertsScreen } from '../screens/alerts/AlertsScreen';
import { SettingsNavigator } from './SettingsNavigator';
import { OnboardingNavigator } from './OnboardingNavigator';
import StationNavigatorScreen from '../screens/station/StationNavigatorScreen';
import StationDetailScreen from '../screens/station/StationDetailScreen';
import TrainSelectionScreen from '../screens/station/TrainSelectionScreen';
import TrainPositionScreen from '../screens/station/TrainPositionScreen';
import { DelayCertificateScreen } from '../screens/delays/DelayCertificateScreen';
import { DelayFeedScreen } from '../screens/delays/DelayFeedScreen';
import { ReportDetailScreenAdapter } from '../screens/delays/ReportDetailScreenAdapter';
import { ReportFeedbackScreenAdapter } from '../screens/delays/ReportFeedbackScreenAdapter';
import { AlternativeRoutesScreen } from '../screens/route/AlternativeRoutesScreen';
import { RouteGuidanceScreen } from '../screens/guidance/RouteGuidanceScreen';
import { RoutesTabScreen } from '../screens/route/RoutesTabScreen';
import { WeeklyPredictionScreen } from '../screens/prediction';
import { PrivacyPolicyScreen } from '@/screens/settings/PrivacyPolicyScreen';
import { TermsOfServiceScreen } from '@/screens/settings/TermsOfServiceScreen';
import type { RouteSearchInitialParams } from './types';
import { ROOT_STACK_ID } from './types';
import { buildStackScreenOptions } from '@/navigation/headerOptions';

// DEBUG: Set to true to always show onboarding screen during development
const DEBUG_FORCE_ONBOARDING = __DEV__ && false;

// Navigation types
//
// NOTE: This `RootStackParamList` describes the OUTER (root) navigator —
// Welcome, Auth, Onboarding, Main, plus the modal stack (StationDetail,
// DelayCertificate, AlternativeRoutes, EmailLogin, SignUp). The INNER
// authenticated stack (MainTabs, etc.) lives in `./types.ts` as
// `AppStackParamList`. The two stacks have overlapping but non-identical
// route sets (e.g. this file uses `Main`, types.ts uses `MainTabs`), so
// they intentionally remain separate.
export type RootStackParamList = {
  Auth: undefined;
  EmailLogin: undefined;
  SignUp: undefined;
  SignupStep2: undefined;
  TermsConsent: undefined;
  SignupStep3: undefined;
  EmailLink: undefined;
  PrivacyPolicy: undefined;
  TermsOfService: undefined;
  Main: undefined;
  Onboarding: undefined;
  StationNavigator: {
    stationId: string;
    lineId: string;
    mode?: 'departure' | 'arrival';
  };
  StationDetail: {
    stationId: string;
    stationName: string;
    lineId: string;
    entrySource?: 'nearby';
  };
  TrainSelection: {
    stationId: string;
    stationName: string;
    lineId: string;
  };
  // 실시간 열차 위치 — 노선 전체 타임라인. focusStationId는 진입한 역으로
  // 초기 스크롤/지선 선택을 맞추는 데 사용 (lines.json station id).
  TrainPosition: {
    lineId: string;
    focusStationId?: string;
  };
  DelayCertificate: undefined;
  DelayFeed: {
    lineId?: string;
  } | undefined;
  ReportDetail: { reportId: string };
  ReportFeedback: { reportId: string };
  AlternativeRoutes: {
    fromStationId: string;
    toStationId: string;
    fromStationName: string;
    toStationName: string;
  };
  // 실시간 길안내 — RoutesTabScreen CTA에서 진입. Route payload는 param이
  // 아닌 guidanceSessionStore(모듈 싱글톤)로 전달 (30+ segment 직렬화 회피).
  RouteGuidance: undefined;
  // Phase 56 — moved out of MainTabs (TabBar v3 = 5 tabs without Map/Alerts).
  // QuickActionsGrid '노선도' button + HomeTopBar Bell still navigate here,
  // so they must remain reachable through the outer Stack.
  SubwayMap: undefined;
  CurrentLocationMap: undefined;
  Alerts: undefined;
  WeeklyPrediction: undefined;
};

// Phase 56 — TabBar v3 alignment with Wanted bundle (`main.jsx` HomeScreen
// + `atoms.jsx` TabBar). Replaces (Home/Map/Favorites/Alerts/Settings) with
// the design's 5-tab layout. Map and Alerts remain reachable as outer-stack
// routes (see RootStackParamList).
export type MainTabParamList = {
  Home: undefined;
  Favorites: undefined;
  Routes: RouteSearchInitialParams | undefined;
  DelayFeed: undefined;
  Profile: undefined;
};

// native-stack (not @react-navigation/stack): the JS stack's Card creates
// InteractionManager handles on every transition, which RN 0.83 deprecates
// (warns on access). Settings/Onboarding stacks were already native-stack.
const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

const MainTabNavigator: React.FC = () => {
  const semantic = useSemanticTokens();
  const t = useTranslation();
  // targetSdk 36 forces Android edge-to-edge, so the tab bar now draws behind the
  // system navigation bar. A fixed height/paddingBottom overrides the navigator's
  // own inset handling — add the bottom inset to the designed 60/8 instead.
  const { bottom: bottomInset } = useSafeAreaInsets();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarIcon: ({ color, size, focused }) => {
          // Phase 4: stroke weight follows focus (active 2.2 / inactive 1.7)
          // matching the design handoff TabBar atom.
          const strokeWidth = focused ? 2.2 : 1.7;
          switch (route.name) {
            case 'Home':
              return <Home size={size} color={color} strokeWidth={strokeWidth} fill="none" />;
            case 'Favorites':
              return <Star size={size} color={color} strokeWidth={strokeWidth} fill="none" />;
            case 'Routes':
              return <RouteIcon size={size} color={color} strokeWidth={strokeWidth} fill="none" />;
            case 'DelayFeed':
              return <Megaphone size={size} color={color} strokeWidth={strokeWidth} fill="none" />;
            case 'Profile':
              return <Settings size={size} color={color} strokeWidth={strokeWidth} fill="none" />;
            default:
              return <CircleHelp size={size} color={color} strokeWidth={strokeWidth} fill="none" />;
          }
        },
        // Phase 4 — Wanted-aligned tint: primaryNormal active, labelAlt inactive
        tabBarActiveTintColor: semantic.primaryNormal,
        tabBarInactiveTintColor: semantic.labelAlt,
        tabBarStyle: {
          backgroundColor: semantic.bgBase,
          borderTopWidth: 1,
          borderTopColor: semantic.lineSubtle,
          // Design tab bar (~75pt): padding 6/8, caption2 labels. Content box =
          // 75 - 6 - 8 - 1(border) = 60pt. bottom-tabs uikit item button adds
          // its own padding 5×2 (+ web <a> border), leaving 50pt for the icon
          // wrapper (28pt) + caption2 label line (20pt) = 48pt. No extra
          // item padding (tabBarItemStyle) so nothing stacks on top.
          // bottomInset is added to both height and paddingBottom so the
          // content box stays 60pt on iOS (home indicator) and Android
          // (gesture/3-button nav) alike.
          height: 75 + bottomInset,
          paddingBottom: 8 + bottomInset,
          paddingTop: 6,
        },
        tabBarItemStyle: {
          paddingVertical: 0,
        },
        tabBarAllowFontScaling: true,
        tabBarLabelStyle: {
          fontSize: WANTED_TOKENS.type.caption2.size,
          lineHeight: WANTED_TOKENS.type.caption2.lh,
          // '600' matches WANTED_TOKENS.type.caption1 weight; '700' was a
          // mismatch noted in cross-review.
          fontWeight: '600',
          fontFamily: weightToFontFamily('600'),
          letterSpacing: 0,
        },
        // Tab screens render their own in-screen titles (e.g. FavoritesScreen's
        // "즐겨찾기" header row), so the duplicate native top header is hidden.
        // Profile already sets headerShown:false to defer to SettingsNavigator.
        headerShown: false,
      })}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          title: t.navigation.home,
          tabBarLabel: t.navigation.home,
        }}
      />
      <Tab.Screen
        name="Favorites"
        component={FavoritesScreen}
        options={{
          title: t.navigation.favorites,
          tabBarLabel: t.navigation.favorites,
        }}
      />
      <Tab.Screen
        name="Routes"
        component={RoutesTabScreen}
        options={{
          title: t.navigation.routes,
          tabBarLabel: t.navigation.routes,
        }}
      />
      <Tab.Screen
        name="DelayFeed"
        component={DelayFeedScreen}
        options={{
          title: t.navigation.reports,
          tabBarLabel: t.navigation.reports,
        }}
      />
      <Tab.Screen
        name="Profile"
        component={SettingsNavigator}
        options={{
          title: t.navigation.settings,
          tabBarLabel: t.navigation.settings,
          headerShown: false, // SettingsNavigator has its own header
        }}
      />
    </Tab.Navigator>
  );
};

// The logged-out and signup stacks have no tab bar, so legal documents must clear the system
// navigation bar themselves (the Settings stack gets that from the tab bar).
const NoTabBarLegalLayout: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const semantic = useSemanticTokens();
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: semantic.bgSubtlePage }}>
      {children}
    </SafeAreaView>
  );
};

// `layout` is called as a plain function, so hooks must live in the component above.
const renderNoTabBarLegalLayout = ({ children }: { children: React.ReactElement }): React.ReactElement => (
  <NoTabBarLegalLayout>{children}</NoTabBarLegalLayout>
);

const legalDocumentScreens = (
  <>
    <Stack.Screen
      name="TermsOfService"
      component={TermsOfServiceScreen}
      layout={renderNoTabBarLegalLayout}
      options={{ headerShown: true, title: '서비스이용약관' }}
    />
    <Stack.Screen
      name="PrivacyPolicy"
      component={PrivacyPolicyScreen}
      layout={renderNoTabBarLegalLayout}
      options={{ headerShown: true, title: '개인정보처리방침' }}
    />
  </>
);

// Inner navigator component that uses onboarding context
const RootNavigatorContent: React.FC = () => {
  const { user, loading } = useAuth();
  // Called before the early returns below (hook order invariant).
  const semantic = useSemanticTokens();
  const {
    hasCompletedOnboarding,
    hasSeenSignupCelebration,
    hasAgreedToTerms,
    hasStartedBrowsing,
    isCheckingStatus,
    completeOnboarding,
    skipOnboarding,
  } = useOnboarding();

  if (loading || (user && isCheckingStatus)) {
    return <LoadingScreen message="앱을 로딩중입니다..." />;
  }

  // Each stack has its own key: without it React reuses the previous stack and
  // `initialRouteName` is ignored.

  // Not authenticated - show welcome/auth flow
  if (!user) {
    return (
      <Stack.Navigator
        key="auth"
        screenOptions={(props) => ({
          ...buildStackScreenOptions(semantic)(props),
          headerShown: false,
        })}
      >
        <Stack.Screen name="Auth" component={AuthScreen} />
        <Stack.Screen name="EmailLogin" component={EmailLoginScreen} />
        <Stack.Screen name="SignUp" component={SignUpScreen} />
        {legalDocumentScreens}
      </Stack.Navigator>
    );
  }

  // A linked browsing account keeps its onboarding record but was never asked for the
  // terms. Other users who finished onboarding are not asked again.
  const needsTerms =
    !user.isAnonymous &&
    hasAgreedToTerms === false &&
    (!hasCompletedOnboarding || hasStartedBrowsing === true);

  // Authenticated but still needs the terms or onboarding (or DEBUG mode).
  //
  // Possible first screens, in priority order:
  //   1. Terms — signed-in user without an agreement record on this device.
  //      Required by 정보통신망법 (Terms of Service) + 개인정보보호법
  //      §22-2 (만 14세 이상 확인). SignupStep2 (also offers to add an email)
  //      without an email (e.g. Kakao), TermsConsent with one. Email signup
  //      collects the agreements in SignUpScreen and AuthContext records them
  //      before the user reaches this point.
  //   2. SignupStep3 — fresh signup celebration (once per user, gated by
  //      `hasSeenSignupCelebration`).
  //   3. Onboarding — returning user who hasn't completed onboarding.
  //
  // We use `initialRouteName` rather than `navigation.navigate` from the
  // unauth stack to avoid the race where the unauth stack unmounts before
  // a navigate call lands.
  if (!hasCompletedOnboarding || needsTerms || DEBUG_FORCE_ONBOARDING) {
    const termsScreen = user.email ? 'TermsConsent' : 'SignupStep2';
    const showCelebration = hasSeenSignupCelebration === false;
    const initial: 'SignupStep2' | 'TermsConsent' | 'SignupStep3' | 'Onboarding' = needsTerms
      ? termsScreen
      : showCelebration
        ? 'SignupStep3'
        : 'Onboarding';
    return (
      <Stack.Navigator
        key="signup"
        screenOptions={(props) => ({
          ...buildStackScreenOptions(semantic)(props),
          headerShown: false,
        })}
        initialRouteName={initial}
      >
        <Stack.Screen name="EmailLink">
          {() => <SignUpScreen mode="link" />}
        </Stack.Screen>
        <Stack.Screen name="SignupStep2" component={SignupStep2Screen} />
        <Stack.Screen name="TermsConsent" component={TermsConsentScreen} />
        <Stack.Screen name="SignupStep3" component={SignupStep3Screen} />
        {legalDocumentScreens}
        <Stack.Screen name="Onboarding">
          {() => (
            <OnboardingNavigator
              onComplete={completeOnboarding}
              onSkip={skipOnboarding}
            />
          )}
        </Stack.Screen>
      </Stack.Navigator>
    );
  }

  // Authenticated and completed onboarding - show main app
  return (
    <Stack.Navigator
      key="main"
      id={ROOT_STACK_ID}
      // Pushed screens that show the native header (04·24·32 …) share the
      // Settings stack look: page-colour bar, no hairline, 600 title,
      // labelNeutral chevron — instead of the system font / iOS blue default.
      // Custom back chevron + no glass capsule behind back/right items.
      screenOptions={(props) => ({
        ...buildStackScreenOptions(semantic)(props),
        headerShown: false,
      })}
    >
      <Stack.Screen name="Main" component={MainTabNavigator} />
      <Stack.Screen
        name="StationNavigator"
        component={StationNavigatorScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen
        name="StationDetail"
        component={StationDetailScreen}
        options={{
          // StationDetailHeader renders its own "역 상세정보" title + back/share/
          // favorite row, so the duplicate native header is hidden.
          headerShown: false,
        }}
      />
      <Stack.Screen
        name="TrainSelection"
        component={TrainSelectionScreen}
        options={{
          headerShown: true,
          title: '탑승 열차 선택',
        }}
      />
      <Stack.Screen
        name="TrainPosition"
        component={TrainPositionScreen}
        options={{
          headerShown: true,
          title: '실시간 열차 위치',
          // Screen paints bgBase — match the bar so no seam shows.
          headerStyle: { backgroundColor: semantic.bgBase },
        }}
      />
      <Stack.Screen
        name="DelayCertificate"
        component={DelayCertificateScreen}
        options={{
          headerShown: true,
          title: '지연증명서',
        }}
      />
      <Stack.Screen
        name="DelayFeed"
        component={DelayFeedScreen}
        options={{
          headerShown: true,
          // Pushed variant (from Settings): title lives in the native header
          // like other pushed screens; DelayFeedScreen adds headerRight and
          // drops its in-screen 28px title.
          title: '실시간 제보',
        }}
      />
      <Stack.Screen
        name="ReportDetail"
        component={ReportDetailScreenAdapter}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="ReportFeedback"
        component={ReportFeedbackScreenAdapter}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AlternativeRoutes"
        component={AlternativeRoutesScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen
        name="RouteGuidance"
        component={RouteGuidanceScreen}
        options={{
          headerShown: false,
        }}
      />
      {/* Phase 56 — moved out of MainTabs but still reachable from
          QuickActionsGrid '노선도' (HomeScreen) and HomeTopBar Bell. */}
      <Stack.Screen
        name="SubwayMap"
        component={SubwayMapScreen}
        options={{
          headerShown: true,
          title: '노선도',
        }}
      />
      <Stack.Screen
        name="CurrentLocationMap"
        component={CurrentLocationMapScreen}
        options={{
          headerShown: true,
          title: '내 위치 노선도',
          // Screen paints bgBase — match the bar so no seam shows.
          headerStyle: { backgroundColor: semantic.bgBase },
        }}
      />
      <Stack.Screen
        name="Alerts"
        component={AlertsScreen}
        // Native header off: AlertsScreen draws its own back + large-title
        // row (design 25) — the native "알림" bar duplicated that title.
        options={{
          headerShown: false,
          title: '알림',
        }}
      />
      <Stack.Screen
        name="WeeklyPrediction"
        component={WeeklyPredictionScreen}
        options={{
          headerShown: false,
          title: '주간 예측',
        }}
      />
    </Stack.Navigator>
  );
};

// Root Navigator with OnboardingProvider
export const RootNavigator: React.FC = () => {
  const { user } = useAuth();

  return (
    <OnboardingProvider userId={user?.id}>
      <RootNavigatorContent />
    </OnboardingProvider>
  );
};
