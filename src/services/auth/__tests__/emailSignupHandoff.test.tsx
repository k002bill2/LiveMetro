/**
 * Email signup handoff — the nickname must reach local state, the Auth profile
 * and the user document whatever order the auth listener and signup finish in,
 * and the stashed password must never outlive or change its account.
 *
 * Every async Firebase step is a gate the test opens itself; no timers.
 */
import React from 'react';
import { Alert, Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AuthProvider, useAuth } from '@/services/auth/AuthContext';
import { SignUpScreen } from '@/screens/auth/SignUpScreen';
import { SignupStep3Screen } from '@/screens/auth/SignupStep3Screen';
import {
  consumePendingBiometricCredentials,
  setPendingBiometricCredentials,
} from '@/services/auth/pendingBiometricSetup';

interface FakeUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  isAnonymous: boolean;
  photoURL: null;
  providerData: { providerId: string }[];
}
type Step = 'createUser' | 'getDoc' | 'createDoc' | 'updateProfile' | 'lastActive';

const mockGates: Partial<Record<Step, Promise<void>>> = {};
const mockDocs: Record<string, Record<string, unknown>> = {};
const mockFb: {
  listener: (user: FakeUser | null) => Promise<void>;
  current: FakeUser | null;
  /** Like the SDK, the listener only fires when the signed-in uid changes. */
  notify: (user: FakeUser | null) => Promise<void>;
  lastNotifiedUid: string | null;
  account: FakeUser;
  listenerFiresLate: boolean;
  mergeError: Error | null;
  signOutError: Error | null;
} = {
  listener: async () => undefined,
  current: null,
  notify: async (user) => {
    mockFb.current = user;
    const uid = user?.uid ?? null;
    if (mockFb.lastNotifiedUid === uid) return;
    mockFb.lastNotifiedUid = uid;
    await mockFb.listener(user);
  },
  lastNotifiedUid: null,
  account: {} as FakeUser,
  listenerFiresLate: false,
  mergeError: null,
  signOutError: null,
};
const mockEnable = jest.fn((..._args: unknown[]) => Promise.resolve(true));

jest.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, cb: typeof mockFb.listener) => {
    mockFb.listener = cb;
    return () => undefined;
  },
  createUserWithEmailAndPassword: async () => {
    mockFb.current = mockFb.account;
    if (!mockFb.listenerFiresLate) void mockFb.notify(mockFb.account);
    await mockGates.createUser;
    return { user: mockFb.account };
  },
  updateProfile: async (user: FakeUser, profile: Partial<FakeUser>) => {
    await mockGates.updateProfile;
    Object.assign(user, profile);
  },
  signInWithEmailAndPassword: async () => {
    void mockFb.notify(mockFb.account);
    return { user: mockFb.account };
  },
  linkWithCredential: async (user: FakeUser) => {
    user.email = 'link@test.com';
  },
  signOut: async () => {
    if (mockFb.signOutError) throw mockFb.signOutError;
    await mockFb.notify(null);
  },
  EmailAuthProvider: { PROVIDER_ID: 'password', credential: jest.fn() },
}));
jest.mock('firebase/firestore', () => ({
  doc: (_db: unknown, name: string, id: string) => name + '/' + id,
  getDoc: async (ref: string) => {
    await mockGates.getDoc;
    const data = mockDocs[ref];
    return {
      exists: () => data !== undefined,
      // Firestore returns dates as Timestamps.
      data: () => ({ ...data, createdAt: { toDate: () => data?.createdAt } }),
    };
  },
  setDoc: async (ref: string, data: Record<string, unknown>, options?: { merge: boolean }) => {
    if (!options?.merge) {
      await mockGates.createDoc;
      mockDocs[ref] = { ...data };
      return;
    }
    if (!('displayName' in data)) await mockGates.lastActive;
    if (mockFb.mergeError && 'displayName' in data) throw mockFb.mergeError;
    mockDocs[ref] = { ...mockDocs[ref], ...data };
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
jest.mock('@/services/auth/social/googleSignIn', () => ({ signInWithGoogle: jest.fn() }));
jest.mock('@/services/auth/social/appleSignIn', () => ({ signInWithApple: jest.fn() }));
jest.mock('@/services/auth/social/kakaoSignIn', () => ({ signInWithKakao: jest.fn() }));
jest.mock('@/services/auth/social/socialSdkSessions', () => ({
  clearSocialSdkSessions: () => Promise.resolve(),
  getSocialRevocationTargets: jest.fn(),
}));
jest.mock('@/services/auth/legacyCredentialPurge', () => ({
  purgeLegacyPlaintextCredentials: () => Promise.resolve(),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true }),
}));
jest.mock('@/services/theme/themeContext', () => ({ useTheme: () => ({ isDark: false }) }));
jest.mock('@/contexts/AccessibilityContext', () => ({ useShouldReduceMotion: () => true }));
jest.mock('@/contexts/OnboardingContext', () => ({
  useOnboarding: () => ({ markCelebrationSeen: () => Promise.resolve() }),
}));
jest.mock('@/services/auth/biometricService', () => ({
  isBiometricAvailable: () => Promise.resolve(true),
  isBiometricLoginEnabled: () => Promise.resolve(false),
  getBiometricTypeName: () => Promise.resolve('Face ID'),
  enableBiometricLogin: (...args: unknown[]) => mockEnable(...args),
}));

// Generated per run: letters, digits and a symbol satisfy the form's rules.
const typed = `Aa1!${Date.now()}`;
const fakeUser = (uid: string, email: string | null, displayName: string | null = null): FakeUser => ({
  uid, email, displayName, isAnonymous: false, photoURL: null, providerData: [],
});

const failures: Partial<Record<Step, () => Promise<void>>> = {};
/** Blocks a Firebase step until the returned function (or failures[step]) is called. */
const hold = (step: Step): (() => Promise<void>) => {
  let open: () => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  const gate = new Promise<void>((resolve, reject) => {
    open = resolve;
    fail = reject;
  });
  gate.catch(() => undefined);
  mockGates[step] = gate;
  failures[step] = async () => act(async () => fail(new Error(`${step} failed`)));
  return async () => act(async () => open());
};

let auth: ReturnType<typeof useAuth>;
const Probe = (): React.ReactElement => {
  auth = useAuth();
  return <Text testID="probe">{auth.user?.id ?? 'none'}</Text>;
};
const emit = async (user: FakeUser | null): Promise<void> =>
  act(async () => {
    mockFb.current = user;
    mockFb.lastNotifiedUid = user?.uid ?? null;
    await mockFb.listener(user);
  });
const submitSignUpForm = async (): Promise<void> => {
  render(<AuthProvider><Probe /><SignUpScreen /></AuthProvider>);
  fireEvent.changeText(screen.getByTestId('email-input'), 'A@Test.com');
  fireEvent.changeText(screen.getByTestId('nickname-input'), '지수');
  fireEvent.changeText(screen.getByTestId('password-input'), typed);
  fireEvent.changeText(screen.getByTestId('password-confirm-input'), typed);
  fireEvent.press(screen.getByTestId('agreement-all'));
  await act(async () => {
    fireEvent.press(screen.getByTestId('submit-button'));
  });
};
const showCompletionScreen = (): void =>
  screen.rerender(<AuthProvider><Probe /><SignupStep3Screen /></AuthProvider>);
const names = (): unknown => ({
  screen: auth.user?.displayName,
  profile: mockFb.account.displayName,
  document: mockDocs['users/A']?.displayName,
});
const ALL_SAVED = { screen: '지수', profile: '지수', document: '지수' };

beforeEach(() => {
  consumePendingBiometricCredentials();
  mockEnable.mockClear();
  for (const key of Object.keys(mockGates)) delete mockGates[key as Step];
  for (const key of Object.keys(mockDocs)) delete mockDocs[key];
  Object.assign(mockFb, {
    current: null, account: fakeUser('A', 'a@test.com'), listenerFiresLate: false, mergeError: null,
    signOutError: null, lastNotifiedUid: null,
  });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
    void buttons?.[buttons.length - 1]?.onPress?.();
  });
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('nickname after email signup', () => {
  it('profile saved before the document is read', async () => {
    const openRead = hold('getDoc');
    await submitSignUpForm();
    await openRead();
    expect(names()).toEqual(ALL_SAVED);
  });

  it('document created before the profile is saved', async () => {
    const openProfile = hold('updateProfile');
    await submitSignUpForm();
    await openProfile();
    expect(names()).toEqual(ALL_SAVED);
  });

  it('document write already carries the default name and lands after the profile is saved', async () => {
    const openCreateUser = hold('createUser');
    const openCreateDoc = hold('createDoc');
    await submitSignUpForm();
    await openCreateUser();
    await openCreateDoc();
    expect(names()).toEqual(ALL_SAVED);
  });

  it('document fully created before the signup call returns', async () => {
    const openCreateUser = hold('createUser');
    await submitSignUpForm();
    expect(mockDocs['users/A']?.displayName).toBe('익명 사용자');
    await openCreateUser();
    expect(names()).toEqual(ALL_SAVED);
  });

  it('listener fires only after signup returned and while the profile is still saving', async () => {
    mockFb.listenerFiresLate = true;
    const openProfile = hold('updateProfile');
    await submitSignUpForm();
    await emit(mockFb.account);
    await openProfile();
    expect(names()).toEqual(ALL_SAVED);
  });

  it('keeps the signup successful when only the profile save fails, and recovers the name on next login', async () => {
    hold('updateProfile');
    await submitSignUpForm();
    await failures.updateProfile?.();
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(names()).toEqual({ screen: '지수', profile: null, document: '지수' });

    await emit(null);
    await emit(mockFb.account);
    expect(auth.user?.displayName).toBe('지수');
  });

  it('keeps the signup successful when only the document name save fails', async () => {
    mockFb.mergeError = new Error('unavailable');
    const openCreateUser = hold('createUser');
    await submitSignUpForm();
    await openCreateUser();
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(auth.user?.displayName).toBe('지수');
    expect(mockFb.account.displayName).toBe('지수');
  });

  it('does not create a partial document when the listener could not create one', async () => {
    hold('getDoc');
    await submitSignUpForm();
    await failures.getDoc?.();
    expect(mockDocs).toEqual({});
    expect(auth.user).toBeNull();
  });

  it('a later rename is not overwritten by the signup nickname on re-login', async () => {
    await submitSignUpForm();
    await act(async () => auth.updateUserProfile({ displayName: '새이름' }));
    await emit(null);
    await emit(mockFb.account);
    expect(auth.user?.displayName).toBe('새이름');
  });
});

describe('nickname after linking an email to a signed-in user', () => {
  beforeEach(async () => {
    mockFb.account = fakeUser('A', null);
    render(<AuthProvider><Probe /></AuthProvider>);
    await emit(mockFb.account);
  });

  it('reaches the user document too', async () => {
    await act(async () => auth.linkEmailToCurrentUser('link@test.com', typed, '지수'));
    expect(names()).toEqual(ALL_SAVED);
  });

  it('does not report a linked email as failed when only the profile save fails', async () => {
    hold('updateProfile');
    let outcome = 'pending';
    await act(async () => {
      void auth.linkEmailToCurrentUser('link@test.com', typed, '지수').then(
        () => { outcome = 'linked'; },
        () => { outcome = 'failed'; },
      );
    });
    await failures.updateProfile?.();
    expect(outcome).toBe('linked');
    expect(names()).toEqual({ screen: '지수', profile: null, document: '지수' });
  });
});

describe('user document failure right after email signup', () => {
  const NOTICE = [
    '가입은 완료됐어요',
    '계정은 만들어졌지만 정보를 불러오지 못했습니다. 잠시 후 이메일로 로그인해 주세요.',
  ];

  it.each<['getDoc' | 'createDoc', string]>([
    ['getDoc', 'before'], ['getDoc', 'after'], ['createDoc', 'before'], ['createDoc', 'after'],
  ])('%s failing %s the profile save tells the user once', async (step, when) => {
    hold(step);
    const openProfile = hold('updateProfile');
    await submitSignUpForm();
    if (when === 'after') await openProfile();
    await failures[step]?.();
    if (when === 'before') await openProfile();

    expect((Alert.alert as jest.Mock).mock.calls).toEqual([NOTICE]);
    expect(auth.user).toBeNull();
  });

  it('logging in again with the email continues normally', async () => {
    hold('createDoc');
    await submitSignUpForm();
    await failures.createDoc?.();
    delete mockGates.createDoc;

    await act(async () => auth.signInWithEmail('a@test.com', typed));
    expect(auth.user?.id).toBe('A');
    expect(auth.loading).toBe(false);
    expect(names()).toEqual(ALL_SAVED);
  });

  it('still tells the user when the sign-out fails', async () => {
    mockFb.signOutError = new Error('unavailable');
    hold('getDoc');
    await submitSignUpForm();
    await failures.getDoc?.();
    expect((Alert.alert as jest.Mock).mock.calls).toEqual([NOTICE]);
  });

  it('drops the stashed password before the signup call returns', async () => {
    hold('createDoc');
    hold('updateProfile');
    await submitSignUpForm();
    await failures.createDoc?.();
    expect(consumePendingBiometricCredentials()).toBeNull();
  });
});

describe('work of A that finishes after B signed in', () => {
  const startAThenB = async (step: 'getDoc' | 'createDoc'): Promise<() => Promise<void>> => {
    render(<AuthProvider><Probe /></AuthProvider>);
    const open = hold(step);
    await act(async () => {
      void mockFb.notify(mockFb.account);
    });
    delete mockGates[step];
    await emit(fakeUser('B', 'b@test.com', '비'));
    return open;
  };

  it.each(['getDoc', 'createDoc'] as const)('%s success does not replace B', async (step) => {
    const open = await startAThenB(step);
    await open();
    expect(auth.user?.id).toBe('B');
    expect(auth.firebaseUser?.uid).toBe('B');
  });

  it.each(['getDoc', 'createDoc'] as const)('%s failure neither signs B out nor drops the password of B', async (step) => {
    await startAThenB(step);
    setPendingBiometricCredentials({ email: 'b@test.com', password: typed });
    await failures[step]?.();
    expect(auth.user?.id).toBe('B');
    expect(consumePendingBiometricCredentials()).not.toBeNull();
  });

  it.each(['getDoc', 'lastActive'] as const)('%s does not end the loading state of B', async (step) => {
    render(<AuthProvider><Probe /></AuthProvider>);
    const openA = hold(step);
    await act(async () => {
      void mockFb.notify(mockFb.account);
    });
    const openB = hold('getDoc');
    await act(async () => {
      void mockFb.notify(fakeUser('B', 'b@test.com'));
    });
    await openA();
    expect(auth.loading).toBe(true);
    await openB();
    expect(auth.loading).toBe(false);
    expect(auth.user?.id).toBe('B');
  });

  it('email linking does not put the email and nickname of A on B', async () => {
    render(<AuthProvider><Probe /></AuthProvider>);
    await emit(mockFb.account);
    const openProfile = hold('updateProfile');
    await act(async () => {
      void auth.linkEmailToCurrentUser('link@test.com', typed, '지수');
    });
    await emit(fakeUser('B', 'b@test.com', '비'));
    await openProfile();
    expect(auth.user).toMatchObject({ id: 'B', email: 'b@test.com', displayName: '비' });
  });
});

describe('credentials stashed for the biometric offer', () => {
  it('normal signup still offers biometric login with the new account', async () => {
    await submitSignUpForm();
    showCompletionScreen();
    await act(async () => {
      fireEvent.press(screen.getByTestId('signup-step3-cta'));
    });
    expect(mockEnable.mock.calls).toEqual([['A@Test.com', typed]]);
    expect(consumePendingBiometricCredentials()).toBeNull();
  });

  it('P1: user document failure drops them and the next account is not offered them', async () => {
    hold('getDoc');
    await submitSignUpForm();
    await failures.getDoc?.();
    expect(screen.getByTestId('probe')).toHaveTextContent('none');

    delete mockGates.getDoc;
    showCompletionScreen();
    await emit(fakeUser('B', null));
    expect(screen.getByTestId('probe')).toHaveTextContent('B');
    await act(async () => {
      fireEvent.press(screen.getByTestId('signup-step3-cta'));
    });
    expect(mockEnable).not.toHaveBeenCalled();
    expect(consumePendingBiometricCredentials()).toBeNull();
  });

  it('P2: finishing the completion screen before the profile save leaves nothing behind', async () => {
    const openProfile = hold('updateProfile');
    await submitSignUpForm();
    expect(screen.getByTestId('probe')).toHaveTextContent('A');
    showCompletionScreen();
    await act(async () => {
      fireEvent.press(screen.getByTestId('signup-step3-cta'));
    });
    expect(mockEnable).toHaveBeenCalledTimes(1);

    await openProfile();
    expect(consumePendingBiometricCredentials()).toBeNull();
  });

  it('are dropped when account creation fails', async () => {
    mockFb.listenerFiresLate = true;
    hold('createUser');
    await submitSignUpForm();
    await failures.createUser?.();
    expect(Alert.alert).toHaveBeenCalledWith('계정 생성 실패', '계정 생성에 실패했습니다.');
    expect(consumePendingBiometricCredentials()).toBeNull();
  });

  it('are dropped on sign-out', async () => {
    render(<AuthProvider><Probe /></AuthProvider>);
    await emit(mockFb.account);
    setPendingBiometricCredentials({ email: 'a@test.com', password: typed });
    await act(async () => auth.signOut());
    expect(consumePendingBiometricCredentials()).toBeNull();
  });

  it('are dropped when another account signs in', async () => {
    render(<AuthProvider><Probe /></AuthProvider>);
    await emit(mockFb.account);
    setPendingBiometricCredentials({ email: 'a@test.com', password: typed });
    await emit(fakeUser('B', 'b@test.com'));
    expect(consumePendingBiometricCredentials()).toBeNull();
  });
});
