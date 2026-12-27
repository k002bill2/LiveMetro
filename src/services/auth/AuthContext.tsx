/**
 * Authentication Context
 * Provides user authentication state and methods throughout the app
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  User as FirebaseUser,
  signInAnonymously,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
  sendPasswordResetEmail,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  linkWithCredential,
  deleteUser,
} from 'firebase/auth';
import { doc, setDoc, getDoc, onSnapshot } from 'firebase/firestore';

import { auth, firestore } from '../firebase/config';
import { User, UserPreferences, SubscriptionStatus } from '../../models/user';
import { SocialSignInResult } from '@/services/auth/social/types';
import { signInWithGoogle as googleSignInService } from '@/services/auth/social/googleSignIn';
import { signInWithApple as appleSignInService } from '@/services/auth/social/appleSignIn';
import { signInWithKakao as kakaoSignInService } from '@/services/auth/social/kakaoSignIn';
import {
  clearSocialSdkSessions,
  getSocialRevocationTargets,
} from '@/services/auth/social/socialSdkSessions';
import { purgeLegacyPlaintextCredentials } from '@/services/auth/legacyCredentialPurge';
import { UserDocumentError, UserLoadError } from '@/services/auth/userDocumentError';
import { markBrowsingStart, saveTermsConsent } from '@/services/auth/termsConsent';
import { dropPendingBiometricCredentialsUnlessFor } from '@/services/auth/pendingBiometricSetup';

interface AuthContextType {
  user: User | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  signInAnonymously: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  // Rejects with UserDocumentError when the account exists but its document failed.
  // `agreedToTerms`: the form collected the required agreements; they are
  // recorded for the new account before it becomes the current user.
  signUpWithEmail: (
    email: string,
    password: string,
    displayName?: string,
    options?: { agreedToTerms: boolean },
  ) => Promise<void>;
  // Social sign-in. On failure these reject with a SocialAuthError (Korean
  // userMessage); user cancellation resolves to { status: 'cancelled' } instead
  // of throwing so callers can no-op silently.
  // Every signIn* method rejects with UserLoadError when the sign-in worked but the
  // user document could not be read; calling it again retries.
  signInWithGoogle: () => Promise<SocialSignInResult>;
  signInWithApple: () => Promise<SocialSignInResult>;
  signInWithKakao: () => Promise<SocialSignInResult>;
  signOut: () => Promise<void>;
  // preferences is banned here on purpose: profile writes go through
  // setDoc(merge) with whatever rides in `updates`, so a stale
  // user.preferences snapshot would clobber server-side favoriteStations.
  // Use updateUserPreferences for preference fields instead.
  updateUserProfile: (updates: Partial<Omit<User, 'preferences'>>) => Promise<void>;
  // Preference-only partial write. favoriteStations is excluded at the type
  // level: that array is owned by FavoritesContext/favoritesService, and a
  // whole-preferences write from a stale in-memory snapshot would clobber it
  // (Firestore merge deep-merges maps but replaces arrays wholesale).
  updateUserPreferences: (
    updates: Partial<Omit<UserPreferences, 'favoriteStations'>>
  ) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  // Link an email/password credential onto the currently signed-in user.
  // Used after a sign-in without an email (Kakao) to attach email + displayName, yielding
  // a single Firebase user with both providers.
  linkEmailToCurrentUser: (
    email: string,
    password: string,
    displayName?: string
  ) => Promise<void>;
  // Permanently deletes the currently signed-in Firebase user. Caller is
  // responsible for clearing local data (SecureStore credentials,
  // AsyncStorage flags) since deleteUser only touches the Auth record.
  // Throws a Korean user-facing message — including a "최근 로그인 필요"
  // hint when Firebase rejects with `auth/requires-recent-login`.
  deleteCurrentUser: () => Promise<void>;
}

interface UserDocumentLoad {
  uid: string;
  ready: Promise<User>;
  /** The user was not shown because of an error; the session is still there. */
  failed: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

interface AuthProviderProps {
  children: React.ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);

  // Default user preferences
  const getDefaultPreferences = (): UserPreferences => ({
    favoriteStations: [],
    notificationSettings: {
      enabled: true,
      delayThresholdMinutes: 5,
      quietHours: {
        enabled: false,
        startTime: '22:00',
        endTime: '07:00',
        weekendsAlwaysSilent: false,
      },
      weekdaysOnly: false,
      alertTypes: {
        delays: true,
        suspensions: true,
        congestion: false,
        alternativeRoutes: true,
        serviceUpdates: true,
      },
      pushNotifications: true,
      emailNotifications: false,
      soundSettings: {
        soundEnabled: true,
        soundId: 'chime',
        volume: 80,
        vibrationEnabled: true,
        vibrationPattern: 'default',
      },
      lineFilter: [],
      alertSources: {
        official: true,
        community: true,
        urgent: true,
      },
      perEventSound: {
        trainArrival: true,
        delayDetected: true,
        communityReport: false,
      },
    },
    commuteSchedule: {
      weekdays: {
        morningCommute: null,
        eveningCommute: null,
      },
      weekends: null,
      autoDetect: false,
      alertEnabled: true,
      activeDays: [true, true, true, true, true, false, false],
      smartFeatures: {
        mlPredictionEnabled: true,
        autoAlternativeRoutes: true,
        autoDepartureDetection: 'sometimes',
      },
    },
    language: 'ko',
    theme: 'system',
    units: 'metric',
  });

  // Nickname entered at signup. The auth listener builds the user from
  // firebaseUser.displayName, which is still empty while updateProfile runs.
  const signupNameRef = useRef<{ uid: string; displayName: string } | null>(null);
  // The current user-document read/creation.
  const userDocReadyRef = useRef<UserDocumentLoad | null>(null);

  // The latest email signup that collected the agreements. `recorded` settles once
  // they are saved for the new account, or at once if the signup failed.
  const signupConsentRef = useRef<{ email: string; recorded: Promise<unknown> } | null>(null);

  const getSignupName = (uid: string): string | undefined =>
    signupNameRef.current?.uid === uid ? signupNameRef.current.displayName : undefined;

  // Create or get user document
  const createOrGetUserDocument = async (firebaseUser: FirebaseUser): Promise<User> => {
    const userRef = doc(firestore, 'users', firebaseUser.uid);
    const userDoc = await getDoc(userRef);

    if (userDoc.exists()) {
      const userData = userDoc.data();
      return {
        id: firebaseUser.uid,
        email: firebaseUser.email || '',
        // The document name covers a signup whose Auth profile save failed.
        displayName: firebaseUser.displayName || userData.displayName || '익명 사용자',
        isAnonymous: firebaseUser.isAnonymous,
        profilePicture: firebaseUser.photoURL,
        preferences: userData.preferences || getDefaultPreferences(),
        subscription: userData.subscription || SubscriptionStatus.FREE,
        createdAt: userData.createdAt?.toDate() || new Date(),
        lastLoginAt: new Date(),
      };
    } else {
      // Create new user document
      const newUser: User = {
        id: firebaseUser.uid,
        email: firebaseUser.email || '',
        displayName: getSignupName(firebaseUser.uid) || firebaseUser.displayName || '익명 사용자',
        isAnonymous: firebaseUser.isAnonymous,
        profilePicture: firebaseUser.photoURL,
        preferences: getDefaultPreferences(),
        subscription: SubscriptionStatus.FREE,
        createdAt: new Date(),
        lastLoginAt: new Date(),
      };

      await setDoc(userRef, {
        ...newUser,
        createdAt: newUser.createdAt,
        lastLoginAt: newUser.lastLoginAt,
      });

      return newUser;
    }
  };

  // Update user's last active time
  const updateLastActive = async (userId: string): Promise<void> => {
    try {
      const userRef = doc(firestore, 'users', userId);
      await setDoc(userRef, { lastActiveAt: new Date() }, { merge: true });
    } catch (error) {
      console.error('Error updating last active:', error);
    }
  };

  // Realtime user-document listener handle. Kept in a ref (not state) so the
  // auth callback can detach/reattach synchronously across sign-in/out without
  // re-running the effect.
  const userDocUnsubscribeRef = useRef<(() => void) | null>(null);

  const detachUserDocListener = useCallback((): void => {
    if (userDocUnsubscribeRef.current) {
      userDocUnsubscribeRef.current();
      userDocUnsubscribeRef.current = null;
    }
  }, []);

  // Remove plaintext passwords stored by older versions — on every start,
  // since signed-in users never revisit the login screens. Never throws.
  useEffect(() => {
    void purgeLegacyPlaintextCredentials();
  }, []);

  // Loads the signed-in user. On failure the app shows the login screen but the
  // session stays: signing out would lose the data of a browsing (anonymous) user.
  const loadUser = useCallback(async (firebaseUser: FirebaseUser): Promise<void> => {
    setLoading(true);
    const load: UserDocumentLoad = {
      uid: firebaseUser.uid,
      ready: createOrGetUserDocument(firebaseUser),
      failed: false,
    };
    userDocReadyRef.current = load;
    // After a wait another account may be signed in, or a newer load running;
    // that one owns the state then.
    const isStale = (): boolean =>
      userDocReadyRef.current !== load || auth.currentUser?.uid !== firebaseUser.uid;
    try {
      const userData = await load.ready;
      // The first screen depends on the agreement record. Other accounts
      // must not wait for this signup.
      const consent = signupConsentRef.current;
      if (consent !== null && consent.email === firebaseUser.email?.toLowerCase()) {
        await consent.recorded;
      }
      if (isStale()) return;
      // The signup name may have arrived after the document was built.
      setUser({
        ...userData,
        displayName: getSignupName(firebaseUser.uid) || userData.displayName,
      });
      setFirebaseUser(firebaseUser);

      // Subscribe to the user document so server-side writes that bypass
      // this context (e.g. FavoritesContext mutating favoriteStations)
      // keep the in-memory user fresh instead of going stale until the
      // next app launch.
      const userRef = doc(firestore, 'users', firebaseUser.uid);
      userDocUnsubscribeRef.current = onSnapshot(
        userRef,
        (snapshot) => {
          if (!snapshot.exists()) {
            return;
          }
          const data = snapshot.data();
          setUser(prev =>
            prev
              ? {
                  ...prev,
                  preferences: (data.preferences as UserPreferences) || prev.preferences,
                  subscription: data.subscription || prev.subscription,
                }
              : prev,
          );
        },
        (error) => {
          console.error('Error subscribing to user document:', error);
        },
      );

      // Not awaited: Firestore writes stay pending while offline.
      void updateLastActive(firebaseUser.uid);
    } catch (error) {
      console.error('Error creating/getting user document:', error);
      if (isStale()) return;
      load.failed = true;
      dropPendingBiometricCredentialsUnlessFor(null);
      setUser(null);
      setFirebaseUser(null);
    }
    setLoading(false);
    // createOrGetUserDocument is recreated every render but only uses refs and
    // constants; listing it would re-attach the auth listener each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auth state listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setLoading(true);

      // Any auth transition invalidates the previous user's doc subscription.
      detachUserDocListener();
      // A previous account's signup password and nickname must not carry over.
      dropPendingBiometricCredentialsUnlessFor(firebaseUser?.email);
      if (signupNameRef.current?.uid !== firebaseUser?.uid) {
        signupNameRef.current = null;
      }

      if (firebaseUser) {
        // Before the document read: the account can be linked even if that fails.
        if (firebaseUser.isAnonymous) void markBrowsingStart(firebaseUser.uid);
        await loadUser(firebaseUser);
      } else {
        userDocReadyRef.current = null;
        setUser(null);
        setFirebaseUser(null);
        setLoading(false);
      }
    });

    return () => {
      unsubscribe();
      detachUserDocListener();
    };
  }, [detachUserDocListener, loadUser]);

  // Call after a successful sign-in with the load seen before it. Waits until the
  // user is loaded; rejects with UserLoadError otherwise. Firebase does not notify
  // the auth listener when the same uid signs in again, so a load that had already
  // failed is started again here.
  const requireLoadedUser = useCallback(async (before: UserDocumentLoad | null): Promise<void> => {
    const account = auth.currentUser;
    if (!account || userDocReadyRef.current?.uid !== account.uid) return;
    if (before?.failed && userDocReadyRef.current === before) void loadUser(account);
    try {
      await userDocReadyRef.current.ready;
    } catch {
      if (auth.currentUser?.uid === account.uid) throw new UserLoadError();
    }
  }, [loadUser]);

  const handleSignInAnonymously = useCallback(async (): Promise<void> => {
    const before = userDocReadyRef.current;
    try {
      await signInAnonymously(auth);
    } catch (error) {
      console.error('Anonymous sign in error:', error);
      throw new Error('익명 로그인에 실패했습니다.');
    }
    await requireLoadedUser(before);
  }, [requireLoadedUser]);

  const handleSignInWithEmail = useCallback(async (email: string, password: string): Promise<void> => {
    const before = userDocReadyRef.current;
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
      console.error('Email sign in error:', error);
      throw new Error('이메일 로그인에 실패했습니다.');
    }
    await requireLoadedUser(before);
  }, [requireLoadedUser]);

  // Saves a signup nickname to local state, the Auth profile and the user
  // document, whichever of this and the auth listener finishes first. Never
  // throws: the account already exists, so failing the signup here would leave
  // the user unable to retry with the same email.
  const saveSignupName = useCallback(async (
    account: FirebaseUser,
    displayName: string,
  ): Promise<void> => {
    const { uid } = account;
    signupNameRef.current = { uid, displayName };
    setUser((prev) => (prev?.id === uid ? { ...prev, displayName } : prev));

    const saveToDocument = async (): Promise<void> => {
      // If the listener has not started, it creates the document with this name.
      if (userDocReadyRef.current?.uid !== uid) return;
      try {
        // Wait for creation: a merge into a missing document would leave it
        // without preferences, and creation would overwrite the name.
        await userDocReadyRef.current.ready;
        await setDoc(doc(firestore, 'users', uid), { displayName }, { merge: true });
      } catch (error) {
        console.error('Error saving signup name to user document:', error);
      }
    };
    // Not awaited: Firestore writes stay pending while offline.
    void saveToDocument();

    try {
      await updateProfile(account, { displayName });
    } catch (error) {
      console.error('Error saving signup name to auth profile:', error);
    }
  }, []);

  // Rejects with UserDocumentError if the auth listener could not load or create
  // the new account's document.
  const requireUserDocument = useCallback(async (uid: string): Promise<void> => {
    if (userDocReadyRef.current?.uid !== uid) return;
    try {
      await userDocReadyRef.current.ready;
    } catch {
      // Firebase does not notify the auth listener when the same uid signs in
      // again, so without a sign-out the next login would never load the user.
      if (auth.currentUser?.uid === uid) {
        await signOut(auth).catch((error: unknown) => {
          console.error('Sign out after user document failure:', error);
        });
      }
      throw new UserDocumentError();
    }
  }, []);

  const handleSignUpWithEmail = useCallback(async (
    email: string,
    password: string,
    displayName?: string,
    options?: { agreedToTerms: boolean },
  ): Promise<void> => {
    let account: FirebaseUser;
    try {
      const created = createUserWithEmailAndPassword(auth, email, password);
      signupConsentRef.current = options?.agreedToTerms
        ? {
            email: email.toLowerCase(),
            recorded: created.then(({ user: { uid } }) => saveTermsConsent(uid), () => undefined),
          }
        : null;
      ({ user: account } = await created);

      if (displayName) {
        await saveSignupName(account, displayName);
      }
    } catch (error) {
      console.error('Email sign up error:', error);
      throw new Error('계정 생성에 실패했습니다.');
    }
    await requireUserDocument(account.uid);
  }, [saveSignupName, requireUserDocument]);

  // Thin delegates to the social sign-in services. Error/cancel semantics are
  // owned by the services (SocialAuthError / { status: 'cancelled' }); no local
  // try/catch so those semantics reach the screen unchanged.
  const signInWithSocial = useCallback(async (
    service: () => Promise<SocialSignInResult>,
  ): Promise<SocialSignInResult> => {
    const before = userDocReadyRef.current;
    // The service may link this account; save the mark again in case the first save failed.
    if (auth.currentUser?.isAnonymous) void markBrowsingStart(auth.currentUser.uid);
    const result = await service();
    if (result.status === 'success') await requireLoadedUser(before);
    return result;
  }, [requireLoadedUser]);

  const handleSignInWithGoogle = useCallback(
    (): Promise<SocialSignInResult> => signInWithSocial(googleSignInService),
    [signInWithSocial],
  );

  const handleSignInWithApple = useCallback(
    (): Promise<SocialSignInResult> => signInWithSocial(appleSignInService),
    [signInWithSocial],
  );

  const handleSignInWithKakao = useCallback(
    (): Promise<SocialSignInResult> => signInWithSocial(kakaoSignInService),
    [signInWithSocial],
  );

  const handleSignOut = useCallback(async (): Promise<void> => {
    // Native Google/Kakao SDK sessions first (best-effort, bounded, never
    // blocks Firebase sign-out) — otherwise the next Google sign-in silently
    // reuses the cached account with no account chooser.
    await clearSocialSdkSessions().catch(() => undefined);
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Sign out error:', error);
      throw new Error('로그아웃에 실패했습니다.');
    }
  }, []);

  const handleDeleteCurrentUser = useCallback(async (): Promise<void> => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error('삭제할 계정이 없습니다. 로그인 상태를 확인해주세요.');
    }
    // Capture before deleteUser — the deleted account's own provider grant is
    // revoked only after Firebase deletion succeeds.
    const revocation = getSocialRevocationTargets(current);
    try {
      await deleteUser(current);
    } catch (error: unknown) {
      console.error('Delete user error:', error);
      const firebaseError = error as { code?: string };
      if (firebaseError.code === 'auth/requires-recent-login') {
        throw new Error(
          '보안을 위해 최근 인증이 필요합니다. 로그아웃 후 다시 로그인한 뒤 시도해주세요.',
        );
      }
      throw new Error('계정 삭제에 실패했습니다.');
    }
    await clearSocialSdkSessions(revocation).catch(() => undefined);
  }, []);

  const handleUpdateUserProfile = useCallback(async (updates: Partial<Omit<User, 'preferences'>>): Promise<void> => {
    if (!firebaseUser || !user) {
      throw new Error('사용자가 로그인되어 있지 않습니다.');
    }

    try {
      const userRef = doc(firestore, 'users', firebaseUser.uid);
      await setDoc(userRef, { ...updates, lastActiveAt: new Date() }, { merge: true });

      // Update local user state
      setUser(prev => prev?.id === firebaseUser.uid ? { ...prev, ...updates } : prev);

      // Update Firebase Auth profile if needed
      if (updates.displayName !== undefined) {
        await updateProfile(firebaseUser, { displayName: updates.displayName });
      }
    } catch (error) {
      console.error('Error updating user profile:', error);
      throw new Error('프로필 업데이트에 실패했습니다.');
    }
  }, [firebaseUser, user]);

  const handleUpdateUserPreferences = useCallback(
    async (updates: Partial<Omit<UserPreferences, 'favoriteStations'>>): Promise<void> => {
      if (!firebaseUser || !user) {
        throw new Error('사용자가 로그인되어 있지 않습니다.');
      }

      try {
        const userRef = doc(firestore, 'users', firebaseUser.uid);
        // Only the changed preference keys ride in the payload — setDoc(merge)
        // deep-merges maps, so untouched siblings (favoriteStations 포함) stay
        // intact on the server.
        await setDoc(
          userRef,
          { preferences: updates, lastActiveAt: new Date() },
          { merge: true },
        );

        setUser(prev =>
          prev?.id === firebaseUser.uid
            ? { ...prev, preferences: { ...prev.preferences, ...updates } }
            : prev,
        );
      } catch (error) {
        console.error('Error updating user preferences:', error);
        throw new Error('설정 저장에 실패했습니다.');
      }
    },
    [firebaseUser, user],
  );

  const handleResetPassword = useCallback(async (email: string): Promise<void> => {
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (error) {
      console.error('Password reset error:', error);
      throw new Error('비밀번호 재설정 이메일 전송에 실패했습니다.');
    }
  }, []);

  const handleLinkEmailToCurrentUser = useCallback(async (
    email: string,
    password: string,
    displayName?: string
  ): Promise<void> => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error('로그인된 사용자가 없습니다. 다시 로그인해주세요.');
    }

    // CRITICAL: updateProfile()/linkWithCredential 은 onAuthStateChanged 를 발화하지
    // 않으므로, 갱신 후 AuthContext 의 React state 를 now-mutated currentUser 로 직접
    // 보정한다. 그렇지 않으면 SignupStep3 축하 화면이 pre-link 스냅샷(이메일이 없는
    // 계정은 displayName === '익명 사용자'일 수 있다)을 보여준다.
    const syncLocalUser = (): void => {
      setUser((prev) =>
        prev?.id === current.uid
          ? {
              ...prev,
              displayName: displayName || prev.displayName,
              email: current.email || prev.email,
            }
          : prev,
      );
    };

    // 멱등성: 이메일 없이 가입한 user 에 이미 email/password provider 가 연결돼 있으면
    // (재시도·중복 제출) linkWithCredential 재호출이
    // auth/provider-already-linked 로 실패해 가입이 영영 막힌다. 이미 연결돼 있으면
    // link 단계를 건너뛰고 프로필·상태 갱신만 진행한다. (providerData 미보유 user 도
    // 빈 배열로 안전 처리.)
    const emailAlreadyLinked = (current.providerData ?? []).some(
      (p) => p?.providerId === EmailAuthProvider.PROVIDER_ID,
    );

    try {
      if (!emailAlreadyLinked) {
        const credential = EmailAuthProvider.credential(email, password);
        await linkWithCredential(current, credential);
      }
      if (displayName) {
        await saveSignupName(current, displayName);
      }
      syncLocalUser();
    } catch (error: unknown) {
      console.error('Link email credential error:', error);
      const firebaseError = error as { code?: string };
      // 경쟁 상태로 이미 연결됨 — 인증·연결은 완료된 상태이므로 성공으로 간주한다.
      if (firebaseError.code === 'auth/provider-already-linked') {
        if (displayName) {
          await saveSignupName(current, displayName);
        }
        syncLocalUser();
        return;
      }
      if (firebaseError.code === 'auth/email-already-in-use') {
        throw new Error('이미 사용 중인 이메일입니다.');
      }
      if (firebaseError.code === 'auth/credential-already-in-use') {
        throw new Error('이미 다른 계정에 연결된 이메일입니다.');
      }
      if (firebaseError.code === 'auth/weak-password') {
        throw new Error('비밀번호가 너무 약합니다. 6자 이상 입력해주세요.');
      }
      throw new Error('계정 생성에 실패했습니다.');
    }
  }, [saveSignupName]);

  const handleChangePassword = useCallback(async (
    currentPassword: string,
    newPassword: string
  ): Promise<void> => {
    if (!firebaseUser || !firebaseUser.email) {
      throw new Error('로그인된 사용자가 없습니다.');
    }

    try {
      // Re-authenticate user with current password
      const credential = EmailAuthProvider.credential(
        firebaseUser.email,
        currentPassword
      );
      await reauthenticateWithCredential(firebaseUser, credential);

      // Update password
      await updatePassword(firebaseUser, newPassword);
    } catch (error: unknown) {
      console.error('Password change error:', error);
      const firebaseError = error as { code?: string };
      if (firebaseError.code === 'auth/wrong-password') {
        throw new Error('현재 비밀번호가 올바르지 않습니다.');
      } else if (firebaseError.code === 'auth/weak-password') {
        throw new Error('새 비밀번호가 너무 약합니다. 6자 이상 입력해주세요.');
      } else if (firebaseError.code === 'auth/requires-recent-login') {
        throw new Error('보안을 위해 다시 로그인 후 시도해주세요.');
      }
      throw new Error('비밀번호 변경에 실패했습니다.');
    }
  }, [firebaseUser]);

  const value = useMemo<AuthContextType>(() => ({
    user,
    firebaseUser,
    loading,
    signInAnonymously: handleSignInAnonymously,
    signInWithEmail: handleSignInWithEmail,
    signUpWithEmail: handleSignUpWithEmail,
    signInWithGoogle: handleSignInWithGoogle,
    signInWithApple: handleSignInWithApple,
    signInWithKakao: handleSignInWithKakao,
    signOut: handleSignOut,
    updateUserProfile: handleUpdateUserProfile,
    updateUserPreferences: handleUpdateUserPreferences,
    resetPassword: handleResetPassword,
    changePassword: handleChangePassword,
    linkEmailToCurrentUser: handleLinkEmailToCurrentUser,
    deleteCurrentUser: handleDeleteCurrentUser,
  }), [
    user,
    firebaseUser,
    loading,
    handleSignInAnonymously,
    handleSignInWithEmail,
    handleSignUpWithEmail,
    handleSignInWithGoogle,
    handleSignInWithApple,
    handleSignInWithKakao,
    handleSignOut,
    handleUpdateUserProfile,
    handleUpdateUserPreferences,
    handleResetPassword,
    handleChangePassword,
    handleLinkEmailToCurrentUser,
    handleDeleteCurrentUser,
  ]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};