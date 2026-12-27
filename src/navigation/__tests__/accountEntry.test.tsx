/**
 * From the login screen to the first signed-in screen, with the REAL
 * RootNavigator, AuthProvider, OnboardingProvider and auth screens. Firebase
 * and storage are fakes whose completion order the test controls.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { useOnboarding } from '@/contexts/OnboardingContext';
import { RootNavigator, type RootStackParamList } from '@/navigation/RootNavigator';
import { AuthProvider, useAuth } from '@/services/auth/AuthContext';
import { clearBrowsingStart } from '@/services/auth/termsConsent';

interface FakeUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  isAnonymous: boolean;
  photoURL: null;
  providerData: { providerId: string }[];
}
type Step = 'createUser' | 'getDoc' | 'lastActive' | 'saveDoc';

/** Every signup screen that was rendered, even for one frame. */
const mockSeen: string[] = [];
const mockOnboarding: { current: ReturnType<typeof useOnboarding> | null } = { current: null };
const mockGates: Partial<Record<Step, Promise<void>>> = {};
const mockFb: {
  listener: (user: FakeUser | null) => unknown;
  current: FakeUser | null;
  notifiedUid: string | null;
  /** The account that the next sign-in or signup returns. */
  next: FakeUser;
  signOutError: Error | null;
  signOuts: number;
  /** Like the SDK, the listener only fires when the signed-in uid changes. */
  setSession: (user: FakeUser | null) => void;
} = {
  listener: () => undefined,
  current: null,
  notifiedUid: null,
  next: {} as FakeUser,
  signOutError: null,
  signOuts: 0,
  setSession: (user) => {
    mockFb.current = user;
    const uid = user?.uid ?? null;
    if (mockFb.notifiedUid === uid) return;
    mockFb.notifiedUid = uid;
    void mockFb.listener(user);
  },
};
const mockSocial = async (): Promise<{ status: string }> => {
  mockFb.setSession(mockFb.next);
  return { status: 'success' };
};

jest.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, cb: typeof mockFb.listener) => {
    mockFb.listener = cb;
    mockFb.notifiedUid = mockFb.current?.uid ?? null;
    void Promise.resolve().then(() => cb(mockFb.current));
    return () => undefined;
  },
  createUserWithEmailAndPassword: async () => {
    const account = mockFb.next;
    if (account.uid === '') throw new Error('auth/email-already-in-use');
    mockFb.setSession(account);
    await mockGates.createUser;
    return { user: account };
  },
  signInWithEmailAndPassword: async () => mockFb.setSession(mockFb.next),
  signInAnonymously: async () => {
    if (!mockFb.current?.isAnonymous) mockFb.setSession(mockFb.next);
  },
  updateProfile: async (user: FakeUser, profile: Partial<FakeUser>) => {
    Object.assign(user, profile);
  },
  linkWithCredential: async (user: FakeUser) => {
    user.email = 'link@test.com';
  },
  signOut: async () => {
    if (mockFb.signOutError) throw mockFb.signOutError;
    mockFb.signOuts += 1;
    mockFb.setSession(null);
  },
  EmailAuthProvider: { PROVIDER_ID: 'password', credential: jest.fn() },
}));
jest.mock('firebase/firestore', () => ({
  doc: (_db: unknown, name: string, id: string) => name + '/' + id,
  getDoc: async () => {
    await mockGates.getDoc;
    return { exists: () => false };
  },
  setDoc: async (_ref: string, data: Record<string, unknown>, options?: { merge: boolean }) => {
    if (!options?.merge) return;
    await (Object.keys(data).length === 1 && 'lastActiveAt' in data ? mockGates.lastActive : mockGates.saveDoc);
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
  validateFirebaseConfig: () => true,
}));
jest.mock('@/services/auth/social/googleSignIn', () => ({ signInWithGoogle: () => mockSocial() }));
jest.mock('@/services/auth/social/appleSignIn', () => ({ signInWithApple: () => mockSocial() }));
jest.mock('@/services/auth/social/kakaoSignIn', () => ({ signInWithKakao: () => mockSocial() }));
jest.mock('@/services/auth/social/socialSdkSessions', () => ({
  clearSocialSdkSessions: () => Promise.resolve(),
  getSocialRevocationTargets: jest.fn(),
}));
jest.mock('@/services/auth/legacyCredentialPurge', () => ({
  purgeLegacyPlaintextCredentials: () => Promise.resolve(),
}));
jest.mock('@/services/auth/biometricService', () => ({
  isBiometricAvailable: () => Promise.resolve(false),
  isBiometricLoginEnabled: () => Promise.resolve(false),
  getBiometricTypeName: () => Promise.resolve('Face ID'),
}));
jest.mock('@/hooks/useAppleAuthAvailability', () => ({ useAppleAuthAvailability: () => true }));
jest.mock('@/components/auth/AppleSignInButton', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    AppleSignInButton: ({ onPress, testID }: { onPress: () => void; testID: string }) => (
      <Text onPress={onPress} testID={testID}>Apple</Text>
    ),
  };
});
jest.mock('@/components/auth/SignupHeader', () => ({
  SignupHeader: ({ testID }: { testID: string }) => {
    mockSeen.push(testID);
    return null;
  },
}));
jest.mock('@/services/theme', () => ({
  useSemanticTokens: () => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light,
  useTheme: () => ({ isDark: false }),
}));
jest.mock('@/services/i18n', () => ({
  useTranslation: () => jest.requireActual('@/services/i18n/translations').translations.ko,
}));
jest.mock('@/components/common/LoadingScreen', () => ({ LoadingScreen: () => 'LOADING' }));
jest.mock('@/screens/auth/SignupStep3Screen', () => ({ SignupStep3Screen: () => { mockSeen.push('celebration'); return null; } }));
jest.mock('@/navigation/OnboardingNavigator', () => ({ OnboardingNavigator: () => { mockSeen.push('onboarding'); return null; } }));
jest.mock('@/screens/home/HomeScreen', () => ({
  HomeScreen: () => {
    mockSeen.push('main');
    mockOnboarding.current = jest.requireActual('@/contexts/OnboardingContext').useOnboarding();
    return null;
  },
}));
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

const TERMS_KEY = '@livemetro/signup_terms_agreed_';
const DONE_KEY = '@livemetro/onboarding_complete_';
const BROWSING_KEY = '@livemetro/started_browsing_';
const LONG_EMAIL = `${'very.long.address.'.repeat(6)}@example.com`;
const typed = `Aa1!${Date.now()}`;

const store = new Map<string, string>();
let heldWrite: { key: string; open: () => void } | null = null;
let writeError: Error | null = null;
let auth: ReturnType<typeof useAuth>;
const navigationRef = createNavigationContainerRef<RootStackParamList>();

const fakeUser = (uid: string, email: string | null, isAnonymous = false): FakeUser => ({
  uid, email, displayName: null, isAnonymous, photoURL: null, providerData: [],
});
/** Blocks a Firebase step until `open` or `fail` is called. */
const hold = (step: Step): { open: () => Promise<void>; fail: () => Promise<void> } => {
  let resolve: () => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const gate = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
  gate.catch(() => undefined);
  mockGates[step] = gate;
  const release = (): void => { delete mockGates[step]; };
  return {
    open: async () => act(async () => { release(); resolve(); }),
    fail: async () => act(async () => { release(); reject(new Error(`${step} failed`)); }),
  };
};
const failDocuments = (): void => {
  const gate = Promise.reject(new Error('document unavailable'));
  gate.catch(() => undefined);
  mockGates.getDoc = gate;
};
const switchTo = async (user: FakeUser | null): Promise<void> =>
  act(async () => mockFb.setSession(user));
const press = async (testID: string): Promise<void> =>
  act(async () => { fireEvent.press(screen.getByTestId(testID)); });
const route = (): string | undefined => navigationRef.getCurrentRoute()?.name;
const isLoading = (): boolean => JSON.stringify(screen.toJSON()).includes('LOADING');
const seen = (): string[] => [...new Set(mockSeen)];
const checked = (id: string): unknown => screen.getByTestId(id).props.accessibilityState.checked;

const Probe = (): null => {
  auth = useAuth();
  return null;
};
const start = async (session: FakeUser | null = null): Promise<void> => {
  mockFb.current = session;
  render(
    <AuthProvider>
      <Probe />
      <NavigationContainer ref={navigationRef}>
        <RootNavigator />
      </NavigationContainer>
    </AuthProvider>,
  );
  await act(async () => undefined);
};
const signIn = async (button: string, user: FakeUser): Promise<void> => {
  mockFb.next = user;
  await press(button);
};
const openSignUp = async (): Promise<void> => {
  await press('email-cta');
  await press('goto-signup');
  mockSeen.length = 0;
};
const submitSignUp = async (account: FakeUser): Promise<void> => {
  mockFb.next = account;
  fireEvent.changeText(screen.getByTestId('email-input'), 'A@Test.com');
  fireEvent.changeText(screen.getByTestId('nickname-input'), '지수');
  fireEvent.changeText(screen.getByTestId('password-input'), typed);
  fireEvent.changeText(screen.getByTestId('password-confirm-input'), typed);
  fireEvent.press(screen.getByTestId('agreement-all'));
  mockSeen.length = 0;
  await press('submit-button');
};

/** Closes the app and opens it again: only what was stored survives. */
const restart = async (session: FakeUser): Promise<void> => {
  screen.unmount();
  const stored = [...store];
  await clearBrowsingStart(session.uid);
  stored.forEach(([key, value]) => store.set(key, value));
  mockSeen.length = 0;
  mockFb.notifiedUid = null;
  await start(session);
};

beforeEach(async () => {
  mockSeen.length = 0;
  await clearBrowsingStart('A');
  store.clear();
  heldWrite = null;
  writeError = null;
  for (const key of Object.keys(mockGates)) delete mockGates[key as Step];
  Object.assign(mockFb, { current: null, notifiedUid: null, signOutError: null, signOuts: 0 });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key) => store.get(key) ?? null);
  jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(async (key) => { store.delete(key); });
  jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (key, value) => {
    if (writeError) throw writeError;
    if (heldWrite?.key === key) {
      await new Promise<void>((resolve) => { if (heldWrite) heldWrite.open = resolve; });
    }
    store.set(key, value);
  });
});
afterEach(() => {
  jest.mocked(console.error).mockRestore();
});

describe('terms screen for a new account with an email', () => {
  it.each(['social-google', 'social-apple'])('%s asks for the terms before the completion screen', async (button) => {
    await start();
    await signIn(button, fakeUser('A', 'a@test.com'));
    expect(route()).toBe('TermsConsent');
    expect(seen()).toEqual(['terms-consent-header']);

    for (const id of ['agreement-terms', 'agreement-privacy']) {
      await press(id);
      expect(screen.getByTestId('terms-consent-cta')).toBeDisabled();
    }
    await press('agreement-age');
    expect(checked('agreement-all')).toBe(true);
    await press('terms-consent-cta');

    expect(store.get(`${TERMS_KEY}A`)).toBe('true');
    expect(route()).toBe('SignupStep3');
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('shows the approved content only', async () => {
    await start();
    await signIn('social-google', fakeUser('A', LONG_EMAIL));

    for (const text of ['약관에 동의해 주세요', '아래 계정으로 LiveMetro를 시작합니다.', LONG_EMAIL, '전체 동의', '동의하고 계속하기', '다른 계정으로 로그인']) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    for (const id of ['email-input', 'nickname-input', 'password-input', 'agreement-marketing', 'agreement-age-detail']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(screen.getByText(LONG_EMAIL)).toHaveStyle({ flex: 1, minWidth: 0 });
    expect(screen.getByTestId('terms-consent-account-icon')).toHaveStyle({ flexShrink: 0 });
  });

  it.each([
    ['agreement-terms-detail', 'TermsOfService'],
    ['agreement-privacy-detail', 'PrivacyPolicy'],
  ])('%s opens %s and keeps the choices', async (detail, document) => {
    await start();
    await signIn('social-google', fakeUser('A', 'a@test.com'));
    await press('agreement-age');
    await press(detail);
    expect(route()).toBe(document);
    await act(async () => navigationRef.goBack());
    expect(route()).toBe('TermsConsent');
    expect(checked('agreement-age')).toBe(true);
  });

  it('"전체 동의" toggles the three required rows', async () => {
    await start();
    await signIn('social-google', fakeUser('A', 'a@test.com'));
    await press('agreement-all');
    expect(screen.getByTestId('terms-consent-cta')).toBeEnabled();
    await press('agreement-all');
    expect(['terms', 'privacy', 'age'].map((id) => checked(`agreement-${id}`))).toEqual([false, false, false]);
  });

  it('stays and tells the user when the agreement cannot be saved', async () => {
    await start();
    await signIn('social-google', fakeUser('A', 'a@test.com'));
    await press('agreement-all');
    writeError = new Error('disk full');
    await press('terms-consent-cta');
    expect(route()).toBe('TermsConsent');
    expect(Alert.alert).toHaveBeenCalledTimes(1);

    writeError = null;
    await press('terms-consent-cta');
    expect(route()).toBe('SignupStep3');
  });

  it('"다른 계정으로 로그인" signs out to the login screen without a record', async () => {
    await start();
    await signIn('social-google', fakeUser('A', 'a@test.com'));
    await press('agreement-all');
    await press('terms-consent-switch-account');
    expect(mockFb.current).toBeNull();
    expect(route()).toBe('Auth');
    expect(store.size).toBe(0);
  });

  it('tells the user when the sign-out fails', async () => {
    await start();
    await signIn('social-google', fakeUser('A', 'a@test.com'));
    mockFb.signOutError = new Error('offline');
    await press('terms-consent-switch-account');
    expect(route()).toBe('TermsConsent');
    expect(Alert.alert).toHaveBeenCalledWith('오류', '로그아웃에 실패했습니다.');
  });

  it('a late save of A leaves B on the terms screen without a record', async () => {
    await start();
    await signIn('social-google', fakeUser('A', 'a@test.com'));
    await press('agreement-all');
    heldWrite = { key: `${TERMS_KEY}A`, open: () => undefined };
    await press('terms-consent-cta');
    await switchTo(fakeUser('B', 'b@test.com'));
    await act(async () => heldWrite?.open());
    expect(route()).toBe('TermsConsent');
    expect(screen.getByText('b@test.com')).toBeTruthy();
    expect([...store.keys()]).toEqual([`${TERMS_KEY}A`]);
  });
});

describe('who is asked', () => {
  it.each([
    ['agreed before', fakeUser('A', 'a@test.com'), 'signup_terms_agreed', 'SignupStep3'],
    ['finished onboarding', fakeUser('A', 'a@test.com'), 'onboarding_complete', 'Home'],
    ['browses without an account', fakeUser('A', null, true), 'unrelated', 'SignupStep3'],
    ['has no email', fakeUser('A', null), 'unrelated', 'SignupStep2'],
  ])('a user who %s', async (_name, user, flag, expected) => {
    store.set(`@livemetro/${flag}_A`, 'true');
    await start(user);
    expect(route()).toBe(expected);
    expect(seen()).not.toContain('terms-consent-header');
  });

  it('a Kakao user who adds an email keeps the same screen until the completion screen', async () => {
    await start();
    await signIn('social-kakao', fakeUser('K', null));
    fireEvent.changeText(screen.getByTestId('email-input'), 'link@test.com');
    fireEvent.changeText(screen.getByTestId('nickname-input'), '지수');
    fireEvent.changeText(screen.getByTestId('password-input'), typed);
    fireEvent.changeText(screen.getByTestId('password-confirm-input'), typed);
    await press('agreement-all');
    await press('signup-step2-cta');
    expect(route()).toBe('SignupStep3');
    expect(seen()).toEqual(['signup-step2-header', 'celebration']);
  });
});

describe('a browsing user who finished onboarding and then links an account', () => {
  const linked = fakeUser('A', 'a@test.com');
  /** The user document cannot be read at first, so the login screen appears with the session kept. */
  const startBrowsingOffline = async (): Promise<void> => {
    store.set(`${DONE_KEY}A`, 'true');
    failDocuments();
    await start(fakeUser('A', null, true));
    expect(route()).toBe('Auth');
    delete mockGates.getDoc;
    mockSeen.length = 0;
  };

  it.each(['social-google', 'social-apple'])('%s: asks for the terms, then opens main without onboarding', async (button) => {
    await startBrowsingOffline();
    await signIn(button, linked);
    expect(route()).toBe('TermsConsent');
    expect(auth.user?.id).toBe('A');

    await press('agreement-all');
    await press('terms-consent-cta');
    expect(route()).toBe('Home');
    expect(seen()).toEqual(['terms-consent-header', 'main']);
    expect(console.error).toHaveBeenCalledTimes(1); // the failed document read

    await restart(linked);
    expect(seen()).toEqual(['main']);
  });

  it('asks again after a restart before agreeing', async () => {
    await startBrowsingOffline();
    await signIn('social-google', linked);
    await restart(linked);
    expect(seen()).toEqual(['terms-consent-header']);
  });

  it('saves the mark at the first sight of the anonymous user, before the document is read', async () => {
    store.set(`${DONE_KEY}A`, 'true');
    const documentRead = hold('getDoc');
    await start(fakeUser('A', null, true));
    expect(store.get(`${BROWSING_KEY}A`)).toBe('true');

    await documentRead.fail();
    expect(route()).toBe('Auth');
    expect(store.get(`${BROWSING_KEY}A`)).toBe('true');
  });

  it('asks after a restart when only the save at linking failed', async () => {
    await startBrowsingOffline();
    writeError = new Error('disk full');
    await signIn('social-google', linked);
    writeError = null;
    await restart(linked);
    expect(seen()).toEqual(['terms-consent-header']);
  });

  it('asks when the mark is still being saved', async () => {
    heldWrite = { key: `${BROWSING_KEY}A`, open: () => undefined };
    await startBrowsingOffline();
    await signIn('social-google', linked);
    expect(route()).toBe('TermsConsent');
  });

  it('asks when the mark cannot be saved', async () => {
    writeError = new Error('disk full');
    await startBrowsingOffline();
    await signIn('social-google', linked);
    expect(route()).toBe('TermsConsent');
  });

  it('saves the mark at linking if the first save failed', async () => {
    writeError = new Error('disk full');
    await startBrowsingOffline();
    writeError = null;
    await signIn('social-google', linked);
    await restart(linked);
    expect(route()).toBe('TermsConsent');
  });

  it('never asks while still browsing', async () => {
    store.set(`${DONE_KEY}A`, 'true');
    await start(fakeUser('A', null, true));
    expect(seen()).toEqual(['main']);
    await restart(fakeUser('A', null, true));
    expect(seen()).toEqual(['main']);
  });

  it('without an email uses the Kakao screen, reports a failed save and opens main', async () => {
    await startBrowsingOffline();
    await signIn('social-google', fakeUser('A', null));
    expect(route()).toBe('SignupStep2');
    await press('agreement-all');
    writeError = new Error('disk full');
    await press('signup-step2-cta');
    expect(route()).toBe('SignupStep2');
    expect(Alert.alert).toHaveBeenCalledTimes(1);

    writeError = null;
    await press('signup-step2-cta');
    expect(route()).toBe('Home');
    expect(seen()).toEqual(['signup-step2-header', 'main']);
  });

  it('without an email can add one and opens main', async () => {
    await startBrowsingOffline();
    await signIn('social-google', fakeUser('A', null));
    fireEvent.changeText(screen.getByTestId('email-input'), 'link@test.com');
    fireEvent.changeText(screen.getByTestId('nickname-input'), '지수');
    fireEvent.changeText(screen.getByTestId('password-input'), typed);
    fireEvent.changeText(screen.getByTestId('password-confirm-input'), typed);
    await press('agreement-all');
    await press('signup-step2-cta');
    expect(route()).toBe('Home');
    expect(seen()).toEqual(['signup-step2-header', 'main']);
  });
});

describe('email signup already collected the agreement', () => {
  const recordOf = (uid: string): string | undefined => store.get(`${TERMS_KEY}${uid}`);

  it.each([
    ['the signup call returns last', ['getDoc', 'createUser', 'write']],
    ['the document is ready last', ['createUser', 'write', 'getDoc']],
    ['the record is saved last', ['createUser', 'getDoc', 'write']],
  ])('goes straight to the completion screen when %s', async (_name, order) => {
    await start();
    await openSignUp();
    const gates = { getDoc: hold('getDoc'), createUser: hold('createUser') };
    heldWrite = { key: `${TERMS_KEY}A`, open: () => undefined };
    await submitSignUp(fakeUser('A', 'a@test.com'));
    mockSeen.length = 0;
    for (const step of order) {
      expect(seen()).toEqual([]);
      expect(isLoading()).toBe(true);
      if (step === 'write') await act(async () => heldWrite?.open());
      else await gates[step as 'getDoc' | 'createUser'].open();
    }
    expect(seen()).toEqual(['celebration']);
    expect(recordOf('A')).toBe('true');
  });

  it('leaves no record when the signup fails', async () => {
    await start();
    await openSignUp();
    await submitSignUp(fakeUser('', null));
    expect(Alert.alert).toHaveBeenCalledWith('계정 생성 실패', '계정 생성에 실패했습니다.');
    expect(store.size).toBe(0);
  });

  it('is not recorded for another account that signs in meanwhile', async () => {
    await start();
    await openSignUp();
    const createUser = hold('createUser');
    await submitSignUp(fakeUser('A', 'a@test.com'));
    await switchTo(fakeUser('B', 'b@test.com'));
    expect(route()).toBe('TermsConsent');
    await createUser.open();
    expect(route()).toBe('TermsConsent');
    expect(recordOf('B')).toBeUndefined();
    expect(recordOf('A')).toBe('true');
  });
});

describe('user document failure at sign-in', () => {
  const MESSAGE = '계정 정보를 불러오지 못했습니다. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.';
  const alerts = (): unknown[] => (Alert.alert as jest.Mock).mock.calls.map(([, message]) => message);
  const emailLogin = async (): Promise<void> => {
    await press('email-cta');
    fireEvent.changeText(screen.getByTestId('email-input'), 'a@test.com');
    fireEvent.changeText(screen.getByTestId('password-input'), typed);
    await press('submit-button');
  };
  const METHODS: [string, () => Promise<void>, FakeUser, string][] = [
    ['Google', () => press('social-google'), fakeUser('A', 'a@test.com'), 'TermsConsent'],
    ['Apple', () => press('social-apple'), fakeUser('A', 'a@test.com'), 'TermsConsent'],
    ['Kakao', () => press('social-kakao'), fakeUser('A', null), 'SignupStep2'],
    ['email', emailLogin, fakeUser('A', 'a@test.com'), 'TermsConsent'],
    ['browsing', () => press('browse-cta'), fakeUser('A', null, true), 'SignupStep3'],
  ];

  it.each(METHODS)('%s: tells the user each time and the same account can retry', async (_name, login, user, expected) => {
    await start();
    mockFb.next = user;
    failDocuments();
    await login();
    expect(route()).toBe('Auth');
    expect(alerts()).toEqual([MESSAGE]);
    await login();
    expect(alerts()).toEqual([MESSAGE, MESSAGE]);

    delete mockGates.getDoc;
    await login();
    expect(route()).toBe(expected);
    expect(alerts()).toHaveLength(2);
    expect(mockFb.signOuts).toBe(0);
  });

  it.each(METHODS)('%s: a session that failed to restore is kept and can be entered', async (_name, login, user, expected) => {
    failDocuments();
    await start(user);
    expect(route()).toBe('Auth');
    expect(mockFb.current?.uid).toBe('A');
    expect(mockFb.signOuts).toBe(0);

    delete mockGates.getDoc;
    mockFb.next = user;
    await login();
    expect(route()).toBe(expected);
    expect(mockFb.signOuts).toBe(0);
  });

  it('a kept browsing session that is linked to Google keeps its uid and signs in', async () => {
    failDocuments();
    await start(fakeUser('A', null, true));
    delete mockGates.getDoc;
    await signIn('social-google', fakeUser('A', 'a@test.com'));
    expect(route()).toBe('TermsConsent');
    expect(auth.user?.id).toBe('A');
  });

  it('a late failure of A is not reported to B', async () => {
    await start();
    const documentOfA = hold('getDoc');
    await signIn('social-google', fakeUser('A', 'a@test.com'));
    delete mockGates.getDoc;
    await switchTo(fakeUser('B', 'b@test.com'));
    await documentOfA.fail();
    expect(auth.user?.id).toBe('B');
    expect(alerts()).toEqual([]);
  });

  it('a failure from before a sign-out does not end the new session of the same account', async () => {
    const first = hold('getDoc');
    await start(fakeUser('A', 'a@test.com'));
    delete mockGates.getDoc;
    await switchTo(null);
    await switchTo(fakeUser('A', 'a@test.com'));
    expect(auth.user?.id).toBe('A');
    await first.fail();
    expect(auth.user?.id).toBe('A');
  });
});

it('enters the app while the last-active save is still pending', async () => {
  hold('lastActive');
  await start(fakeUser('A', 'a@test.com'));
  expect(auth.loading).toBe(false);
  expect(route()).toBe('TermsConsent');
});

describe('a save of A that finishes after B signed in', () => {
  it.each([
    ['profile', () => auth.updateUserProfile({ displayName: 'A의 이름' })],
    ['preferences', () => auth.updateUserPreferences({ language: 'en' })],
  ])('%s does not change B', async (_name, save) => {
    await start(fakeUser('A', 'a@test.com'));
    const pending = hold('saveDoc');
    await act(async () => { void save(); });
    await switchTo(fakeUser('B', 'b@test.com'));
    const before = auth.user;
    await pending.open();
    expect(auth.user?.id).toBe('B');
    expect(auth.user).toEqual(before);
  });
});

describe('resetting the signup records from the main screen', () => {
  beforeEach(() => {
    for (const flag of ['onboarding_complete', 'signup_celebration_seen', 'signup_terms_agreed', 'started_browsing']) {
      store.set(`@livemetro/${flag}_A`, 'true');
    }
  });

  it.each([
    ['resetSignupFlow', 'a@test.com', 'TermsConsent'],
    ['resetSignupFlow', null, 'SignupStep2'],
    ['resetOnboarding', 'a@test.com', 'Onboarding'],
  ] as const)('%s with email %s shows %s', async (reset, email, expected) => {
    await start(fakeUser('A', email));
    expect(route()).toBe('Home');
    await act(async () => mockOnboarding.current?.[reset]());
    expect(route()).toBe(expected);
    expect(navigationRef.getRootState()?.routes).toHaveLength(1);
  });

  it('after a sign-out clears the records of the previous user without showing the terms', async () => {
    await start(fakeUser('A', 'a@test.com'));
    mockSeen.length = 0;
    const reset = mockOnboarding.current?.resetSignupFlow;
    await act(async () => auth.signOut());
    await act(async () => reset?.());
    expect(store.size).toBe(0);
    expect(route()).toBe('Auth');
    expect(seen()).toEqual([]);
  });
});
