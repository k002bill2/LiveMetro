/**
 * First screen after sign-in, with the REAL RootNavigator, OnboardingProvider
 * and AuthProvider. The test opens every storage read and server write itself.
 */
import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
import { RootNavigator } from '@/navigation/RootNavigator';
import { AuthProvider } from '@/services/auth/AuthContext';

interface FakeUser {
  uid: string;
  email: string | null;
  displayName: null;
  isAnonymous: boolean;
  photoURL: null;
}

/** Every signed-in screen that was rendered, even for one frame. */
const mockSeen: string[] = [];
const mockFb: {
  listener: (user: FakeUser | null) => Promise<void>;
  current: FakeUser | null;
  lastActive: () => Promise<void>;
} = {
  listener: async () => undefined,
  current: null,
  lastActive: () => Promise.resolve(),
};

jest.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, cb: typeof mockFb.listener) => {
    mockFb.listener = cb;
    return () => undefined;
  },
}));
jest.mock('firebase/firestore', () => ({
  doc: (_db: unknown, name: string, id: string) => name + '/' + id,
  getDoc: async () => ({ exists: () => false }),
  setDoc: async (_ref: string, _data: unknown, options?: { merge: boolean }) => {
    if (options?.merge) await mockFb.lastActive();
  },
  onSnapshot: () => () => undefined,
}));
jest.mock('@/services/firebase/config', () => ({
  auth: {
    get currentUser() {
      return mockFb.current;
    },
  },
  firestore: {},
}));
jest.mock('@/services/auth/social/googleSignIn', () => ({ signInWithGoogle: jest.fn() }));
jest.mock('@/services/auth/social/appleSignIn', () => ({ signInWithApple: jest.fn() }));
jest.mock('@/services/auth/social/kakaoSignIn', () => ({ signInWithKakao: jest.fn() }));
jest.mock('@/services/auth/social/socialSdkSessions', () => ({
  clearSocialSdkSessions: jest.fn(),
  getSocialRevocationTargets: jest.fn(),
}));
jest.mock('@/services/auth/legacyCredentialPurge', () => ({
  purgeLegacyPlaintextCredentials: () => Promise.resolve(),
}));
jest.mock('@/services/theme', () => ({
  useSemanticTokens: () => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light,
  useTheme: () => ({ isDark: false }),
}));
jest.mock('@/services/i18n', () => ({
  useTranslation: () => jest.requireActual('@/services/i18n/translations').translations.ko,
}));
jest.mock('@/components/common/LoadingScreen', () => ({ LoadingScreen: () => 'LOADING' }));
jest.mock('@/screens/auth/AuthScreen', () => ({ AuthScreen: () => null }));
jest.mock('@/screens/auth/EmailLoginScreen', () => ({ EmailLoginScreen: () => null }));
jest.mock('@/screens/auth/SignUpScreen', () => ({ SignUpScreen: () => null }));
jest.mock('@/screens/auth/SignupStep2Screen', () => ({ SignupStep2Screen: () => { mockSeen.push('terms'); return null; } }));
jest.mock('@/screens/auth/TermsConsentScreen', () => ({ TermsConsentScreen: () => { mockSeen.push('terms-with-email'); return null; } }));
jest.mock('@/screens/auth/SignupStep3Screen', () => ({ SignupStep3Screen: () => { mockSeen.push('celebration'); return null; } }));
jest.mock('@/navigation/OnboardingNavigator', () => ({ OnboardingNavigator: () => { mockSeen.push('onboarding'); return null; } }));
jest.mock('@/screens/home/HomeScreen', () => ({ HomeScreen: () => { mockSeen.push('main'); return null; } }));
jest.mock('@/screens/map/SubwayMapScreen', () => ({ __esModule: true, default: () => null, SubwayMapScreen: () => null }));
jest.mock('@/screens/map/CurrentLocationMapScreen', () => ({ __esModule: true, default: () => null, CurrentLocationMapScreen: () => null }));
jest.mock('@/screens/favorites/FavoritesScreen', () => ({ __esModule: true, default: () => null, FavoritesScreen: () => null }));
jest.mock('@/screens/alerts/AlertsScreen', () => ({ __esModule: true, default: () => null, AlertsScreen: () => null }));
jest.mock('@/screens/station/StationNavigatorScreen', () => ({ __esModule: true, default: () => null, StationNavigatorScreen: () => null }));
jest.mock('@/screens/station/StationDetailScreen', () => ({ __esModule: true, default: () => null, StationDetailScreen: () => null }));
jest.mock('@/screens/station/TrainSelectionScreen', () => ({ __esModule: true, default: () => null, TrainSelectionScreen: () => null }));
jest.mock('@/screens/station/TrainPositionScreen', () => ({ __esModule: true, default: () => null, TrainPositionScreen: () => null }));
jest.mock('@/screens/delays/DelayCertificateScreen', () => ({ __esModule: true, default: () => null, DelayCertificateScreen: () => null }));
jest.mock('@/screens/delays/DelayFeedScreen', () => ({ __esModule: true, default: () => null, DelayFeedScreen: () => null }));
jest.mock('@/screens/delays/ReportDetailScreenAdapter', () => ({ __esModule: true, default: () => null, ReportDetailScreenAdapter: () => null }));
jest.mock('@/screens/delays/ReportFeedbackScreenAdapter', () => ({ __esModule: true, default: () => null, ReportFeedbackScreenAdapter: () => null }));
jest.mock('@/screens/route/AlternativeRoutesScreen', () => ({ __esModule: true, default: () => null, AlternativeRoutesScreen: () => null }));
jest.mock('@/screens/guidance/RouteGuidanceScreen', () => ({ __esModule: true, default: () => null, RouteGuidanceScreen: () => null }));
jest.mock('@/screens/route/RoutesTabScreen', () => ({ __esModule: true, default: () => null, RoutesTabScreen: () => null }));
jest.mock('@/screens/prediction', () => ({ __esModule: true, default: () => null, WeeklyPredictionScreen: () => null }));
jest.mock('@/navigation/SettingsNavigator', () => ({ SettingsNavigator: () => null }));

type Flag = 'onboarding_complete' | 'signup_celebration_seen' | 'signup_terms_agreed' | 'started_browsing';
type Step = Flag | 'server';
const FLAGS: readonly Flag[] = ['onboarding_complete', 'signup_celebration_seen', 'signup_terms_agreed', 'started_browsing'];

const reads: Record<string, { resolve: (value: string | null) => void; reject: (error: Error) => void }> = {};
let openServer: () => void = () => undefined;

const fakeUser = (uid: string, email: string | null): FakeUser => ({
  uid, email, displayName: null, isAnonymous: false, photoURL: null,
});
const emit = async (user: FakeUser | null): Promise<void> =>
  act(async () => {
    mockFb.current = user;
    void mockFb.listener(user);
  });
const finish = async (step: Step, uid: string, value: string | null = null): Promise<void> =>
  act(async () => {
    if (step === 'server') openServer();
    else reads[`@livemetro/${step}_${uid}`]?.resolve(value);
  });
const finishReads = async (uid: string, value: string | null): Promise<void> => {
  for (const flag of FLAGS) await finish(flag, uid, value);
};
const seen = (): string[] => [...new Set(mockSeen)];

const permutations = (steps: readonly Step[]): Step[][] =>
  steps.length === 0
    ? [[]]
    : steps.flatMap((step) => permutations(steps.filter((s) => s !== step)).map((rest) => [step, ...rest]));
// 'server' (the last-active save) stays pending in these: nothing waits for it.
const ORDERS = permutations(FLAGS).map((order) => [order.join(' > '), order] as const);

beforeEach(async () => {
  mockSeen.length = 0;
  for (const key of Object.keys(reads)) delete reads[key];
  mockFb.current = null;
  mockFb.lastActive = () => new Promise<void>((resolve) => { openServer = resolve; });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(AsyncStorage, 'getItem').mockImplementation(
    (key) => new Promise((resolve, reject) => { reads[key] = { resolve, reject }; }),
  );
  render(
    <AuthProvider>
      <NavigationContainer>
        <RootNavigator />
      </NavigationContainer>
    </AuthProvider>,
  );
  await emit(null);
});
afterEach(() => {
  jest.mocked(console.error).mockRestore();
});

describe.each(ORDERS)('%s', (_name, order) => {
  it.each([
    ['new Kakao user starts at the terms', null, null, 'terms'],
    ['new Google user starts at the terms', 'a@test.com', null, 'terms-with-email'],
    ['onboarded Kakao user goes straight to main', null, 'true', 'main'],
    ['onboarded email user goes straight to main', 'a@test.com', 'true', 'main'],
  ])('%s', async (_case, email, stored, expected) => {
    await emit(fakeUser('A', email));
    for (const step of order) {
      expect(seen()).toEqual([]);
      await finish(step, 'A', stored);
    }
    expect(seen()).toEqual([expected]);
  });
});

it('treats unreadable records as not agreed', async () => {
  await emit(fakeUser('A', null));
  await finish('server', 'A');
  expect(seen()).toEqual([]);
  expect(JSON.stringify(screen.toJSON())).toContain('LOADING');
  await act(async () => reads['@livemetro/signup_terms_agreed_A']?.reject(new Error('read failed')));
  expect(seen()).toEqual(['terms']);
});

describe('switching from A to a new Kakao user B', () => {
  it('ignores the records of A after a sign-out', async () => {
    await emit(fakeUser('A', null));
    await finish('server', 'A');
    await finishReads('A', 'true');
    expect(seen()).toEqual(['main']);
    mockSeen.length = 0;

    await emit(null);
    await emit(fakeUser('B', null));
    await finish('server', 'B');
    expect(seen()).toEqual([]);
    await finishReads('B', null);
    expect(seen()).toEqual(['terms']);
  });

  it.each([
    ['before', ['A', 'B']],
    ['after', ['B', 'A']],
  ])('ignores reads of A that finish %s the reads of B', async (_name, uids) => {
    await emit(fakeUser('A', null));
    await finish('server', 'A');
    await emit(null);
    await emit(fakeUser('B', null));
    await finish('server', 'B');

    for (const uid of uids) await finishReads(uid, uid === 'A' ? 'true' : null);
    expect(seen()).toEqual(['terms']);
    expect(JSON.stringify(screen.toJSON())).not.toContain('LOADING');
  });

  it('ignores the records of A without a sign-out in between', async () => {
    await emit(fakeUser('A', null));
    await finish('server', 'A');
    await finishReads('A', 'true');
    mockSeen.length = 0;

    await emit(fakeUser('B', null));
    await finish('server', 'B');
    expect(seen()).toEqual([]);
    await finishReads('B', null);
    expect(seen()).toEqual(['terms']);
  });
});
