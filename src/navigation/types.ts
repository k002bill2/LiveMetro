import {
  StationSelection,
  TransferStation,
  CommuteNotifications,
  CommuteRoutePreference,
} from '@/models/commute';

export interface RouteSearchInitialParams {
  fromStationId?: string;
  toStationId?: string;
  fromStationName?: string;
  toStationName?: string;
  preferredLineId?: string;
  source?: 'commute';
}

export type SettingsStackParamList = {
  SettingsHome: undefined;
  EditProfile: undefined;
  CommuteSettings: undefined;
  // In-settings route editor. Reuses CommuteRouteScreen (onboarding) under
  // an `edit` mode: hydrates from `initial`, saves morning+evening via
  // saveCommuteRoutes (`otherLeg` carries the untouched leg), and pops
  // back to CommuteSettings instead of forwarding to CommuteTime.
  EditCommuteRoute: {
    kind: 'morning' | 'evening';
    initial?: OnboardingRouteData;
    otherLeg?: OnboardingRouteData;
    pickedStation?: PickedStationPayload;
  };
  // Picker drill-in from EditCommuteRoute. Mirrors OnboardingStationPicker
  // but returns to EditCommuteRoute via merged params so the two flows
  // don't cross-contaminate stacks.
  EditCommuteStationPicker: {
    selectionType: 'departure' | 'arrival' | 'transfer';
    excludeStationIds: string[];
    currentName?: string;
  };
  DelayNotification: undefined;
  NotificationTime: undefined;
  SoundSettings: undefined;
  LanguageSettings: undefined;
  ThemeSettings: undefined;
  LocationPermission: undefined;
  Help: undefined;
  Feedback: undefined;
  PrivacyPolicy: undefined;
  TermsOfService: undefined;
};

// Route data passed between onboarding screens.
//
// `departureTime` carries the morning leg time. `eveningDepartureTime` is
// optional so the type stays backward-compatible with callers that only
// configure morning; FavoritesOnboarding falls back to a default ('18:30')
// when committing the evening leg if it's missing.
export interface OnboardingRouteData {
  departureTime: string;
  eveningDepartureTime?: string;
  departureStation: StationSelection;
  arrivalStation: StationSelection;
  transferStations: TransferStation[];
  // 같은 노선 직행 선택 보존('direct'). 부재 = 기존 의미(via 또는 최단).
  routePreference?: CommuteRoutePreference;
  // Preserved across the in-settings edit round-trip so user-customized
  // values aren't reset to DEFAULT on save. Onboarding leaves them
  // undefined; the editor reads them from the loaded route and threads
  // them back through saveCommuteRoutes.
  notifications?: CommuteNotifications;
  bufferMinutes?: number;
}

// Phase 52: handoff payload returned from OnboardingStationPicker → CommuteRoute
// via navigation.navigate(..., { merge: true }). Serializable so React Navigation
// doesn't warn; consumed once by CommuteRoute's useEffect then cleared.
export interface PickedStationPayload {
  selectionType: 'departure' | 'arrival' | 'transfer';
  station: StationSelection;
}

export type OnboardingStackParamList = {
  // 5-step onboarding flow (image 17 reintroduces the dedicated time step):
  //   1/5 Welcome (brand + value props, no params)
  //   2/5 CommuteRoute (route picker — defaults departureTime to '08:00')
  //   3/5 CommuteTime (chip-based departure time picker, finalises route data)
  //   4/5 NotificationPermission (OS prompt + alert toggles)
  //   5/5 FavoritesOnboarding (commit + onComplete)
  // OnboardingStationPicker: full-screen drill-in from CommuteRoute — not a
  // numbered step (returns to CommuteRoute via merged params).
  WelcomeOnboarding: undefined;
  CommuteRoute: { pickedStation?: PickedStationPayload } | undefined;
  OnboardingStationPicker: {
    selectionType: 'departure' | 'arrival' | 'transfer';
    excludeStationIds: string[];
    currentName?: string;
  };
  CommuteTime: {
    route: OnboardingRouteData;
  };
  NotificationPermission: {
    route: OnboardingRouteData;
  };
  FavoritesOnboarding: {
    route: OnboardingRouteData;
    notificationGranted: boolean;
    notifications: CommuteNotifications;
  };
};

/**
 * `id` of the authenticated root Stack.Navigator. 'DelayFeed' exists both as a
 * tab and as a root-stack route; a plain navigate() from inside the tabs
 * resolves to the tab, so callers that want the pushed (back-button) version
 * must target this navigator via getParent(ROOT_STACK_ID).
 */
export const ROOT_STACK_ID = 'RootStack';

export type AppStackParamList = {
  // Authenticated screens
  MainTabs: undefined;
  StationDetail: {
    stationId: string;
    stationName: string;
    lineId: string;
    /** 'nearby' = GPS로 찾은 주변 역 카드에서 진입. 이 진입은 자동 통근 기록을 남기지 않는다. */
    entrySource?: 'nearby';
  };
  // 탑승 열차 선택 — drill-in from StationDetail. Same station triplet as
  // StationDetail so the boarding screen can target the identical station+line.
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
  StationNavigator: {
    stationId: string;
    lineId: string;
    mode?: 'departure' | 'arrival';
  };

  // Delay screens
  DelayCertificate: undefined;
  DelayFeed: {
    lineId?: string;
  } | undefined;
  ReportDetail: { reportId: string };
  ReportFeedback: { reportId: string };

  // Route screens
  AlternativeRoutes: {
    fromStationId: string;
    toStationId: string;
    fromStationName: string;
    toStationName: string;
  };
  // 실시간 길안내 — payload는 guidanceSessionStore 경유 (param 직렬화 회피).
  RouteGuidance: undefined;
  // Phase 56: top-level routes still navigable via QuickActionsGrid
  // (노선도) and HomeTopBar (Bell) after their tabs were removed.
  SubwayMap: undefined;
  CurrentLocationMap: undefined;
  Alerts: undefined;

  // ML Prediction screens
  WeeklyPrediction: undefined;
  AlertSettings: undefined;

  // Unauthenticated screens
  Auth: undefined;
  EmailLogin: undefined;
  SignupStep1: undefined;
  SignUp: undefined;
  SignupStep2: undefined;
  SignupStep3: undefined;
  // Post-auth/!hasCompletedOnboarding stack — shown when a phone-only user
  // (created by Step1 OTP verification) needs to attach email + password.
  EmailLink: undefined;
  // Legal documents opened from the login screen footer.
  PrivacyPolicy: undefined;
  TermsOfService: undefined;

  // Onboarding screens
  Onboarding: undefined;
};

// Type alias for code that historically imported `RootStackParamList` from
// here. The OUTER navigator's true definition lives in
// `./RootNavigator.tsx` (it has different route names like `Main` vs the
// `MainTabs` route that lives in `AppStackParamList`). When adding new
// outer-stack routes (Welcome, Auth, EmailLogin, SignUp, Onboarding,
// modals), update both this `AppStackParamList` AND
// `RootNavigator.tsx#RootStackParamList` to keep the two in sync.
export type RootStackParamList = AppStackParamList;
