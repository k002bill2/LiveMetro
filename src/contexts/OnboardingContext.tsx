/**
 * Onboarding Context
 * Manages onboarding state across the app
 */

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const ONBOARDING_COMPLETE_KEY = '@livemetro/onboarding_complete';
const SIGNUP_CELEBRATION_SEEN_KEY = '@livemetro/signup_celebration_seen';
const SIGNUP_TERMS_AGREED_KEY = '@livemetro/signup_terms_agreed';

interface OnboardingContextType {
  hasCompletedOnboarding: boolean | null;
  hasSeenSignupCelebration: boolean | null;
  /**
   * Tracks whether the current user has accepted the legally required
   * agreements (이용약관, 개인정보 처리방침, 만 14세 이상). Users without an
   * email (Kakao) land on SignupStep2 before SignupStep3 to collect these. `null` while
   * the AsyncStorage check is in flight; `false` for new users; `true`
   * after `markTermsAgreed`.
   */
  hasAgreedToTerms: boolean | null;
  /** True until the records of the current user have been read. */
  isCheckingStatus: boolean;
  completeOnboarding: () => Promise<void>;
  skipOnboarding: () => Promise<void>;
  resetOnboarding: () => Promise<void>;
  /**
   * Resets ALL signup-related flags (onboarding completion, celebration
   * seen, terms agreed) for the current userId. Used by the dev-only
   * "Reset Onboarding" / "Delete Account" shortcuts so the next sign-in
   * re-runs the full SignupStep2 → SignupStep3 → Onboarding flow.
   * Distinct from `resetOnboarding` which only clears the completion flag.
   */
  resetSignupFlow: () => Promise<void>;
  markCelebrationSeen: () => Promise<void>;
  markTermsAgreed: () => Promise<void>;
}

const OnboardingContext = createContext<OnboardingContextType | undefined>(undefined);

/** Signup records, tagged with the user they were read for. */
interface OnboardingRecord {
  userId: string;
  hasCompletedOnboarding: boolean;
  hasSeenSignupCelebration: boolean;
  hasAgreedToTerms: boolean;
}

interface OnboardingProviderProps {
  children: React.ReactNode;
  userId: string | undefined;
}

export const OnboardingProvider: React.FC<OnboardingProviderProps> = ({
  children,
  userId,
}) => {
  const [record, setRecord] = useState<OnboardingRecord | null>(null);
  // Derived in render, so the first render after a user change is already "checking".
  const current = record !== null && record.userId === userId ? record : null;
  const isCheckingStatus = Boolean(userId) && current === null;

  useEffect(() => {
    setRecord(null);
    if (!userId) return undefined;

    let cancelled = false;
    const readRecord = async (): Promise<OnboardingRecord> => {
      try {
        const [onboardingValue, celebrationValue, termsValue] = await Promise.all([
          AsyncStorage.getItem(`${ONBOARDING_COMPLETE_KEY}_${userId}`),
          AsyncStorage.getItem(`${SIGNUP_CELEBRATION_SEEN_KEY}_${userId}`),
          AsyncStorage.getItem(`${SIGNUP_TERMS_AGREED_KEY}_${userId}`),
        ]);
        return {
          userId,
          hasCompletedOnboarding: onboardingValue === 'true',
          hasSeenSignupCelebration: celebrationValue === 'true',
          hasAgreedToTerms: termsValue === 'true',
        };
      } catch (error) {
        console.error('Error checking onboarding status:', error);
        return {
          userId,
          hasCompletedOnboarding: false,
          hasSeenSignupCelebration: false,
          hasAgreedToTerms: false,
        };
      }
    };

    void readRecord().then((next) => {
      if (!cancelled) setRecord(next);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // A save can finish after the user changed; it must not touch the next user's record.
  const updateRecord = useCallback((changes: Partial<Omit<OnboardingRecord, 'userId'>>): void => {
    setRecord((prev) => (prev !== null && prev.userId === userId ? { ...prev, ...changes } : prev));
  }, [userId]);

  const completeOnboarding = useCallback(async (): Promise<void> => {
    if (!userId) return;
    try {
      const key = `${ONBOARDING_COMPLETE_KEY}_${userId}`;
      await AsyncStorage.setItem(key, 'true');
      updateRecord({ hasCompletedOnboarding: true });
    } catch (error) {
      console.error('Error saving onboarding status:', error);
    }
  }, [userId, updateRecord]);

  const skipOnboarding = useCallback(async (): Promise<void> => {
    if (!userId) return;
    try {
      const key = `${ONBOARDING_COMPLETE_KEY}_${userId}`;
      await AsyncStorage.setItem(key, 'true');
      updateRecord({ hasCompletedOnboarding: true });
    } catch (error) {
      console.error('Error saving onboarding status:', error);
    }
  }, [userId, updateRecord]);

  const resetOnboarding = useCallback(async (): Promise<void> => {
    if (!userId) return;
    try {
      const key = `${ONBOARDING_COMPLETE_KEY}_${userId}`;
      await AsyncStorage.removeItem(key);
      updateRecord({ hasCompletedOnboarding: false });
    } catch (error) {
      console.error('Error resetting onboarding status:', error);
    }
  }, [userId, updateRecord]);

  const resetSignupFlow = useCallback(async (): Promise<void> => {
    if (!userId) return;
    try {
      const onboardingKey = `${ONBOARDING_COMPLETE_KEY}_${userId}`;
      const celebrationKey = `${SIGNUP_CELEBRATION_SEEN_KEY}_${userId}`;
      const termsKey = `${SIGNUP_TERMS_AGREED_KEY}_${userId}`;
      await Promise.all([
        AsyncStorage.removeItem(onboardingKey),
        AsyncStorage.removeItem(celebrationKey),
        AsyncStorage.removeItem(termsKey),
      ]);
      updateRecord({
        hasCompletedOnboarding: false,
        hasSeenSignupCelebration: false,
        hasAgreedToTerms: false,
      });
    } catch (error) {
      console.error('Error resetting signup flow:', error);
    }
  }, [userId, updateRecord]);

  const markTermsAgreed = useCallback(async (): Promise<void> => {
    if (!userId) return;
    try {
      const key = `${SIGNUP_TERMS_AGREED_KEY}_${userId}`;
      await AsyncStorage.setItem(key, 'true');
      updateRecord({ hasAgreedToTerms: true });
    } catch (error) {
      console.error('Error saving terms agreement:', error);
    }
  }, [userId, updateRecord]);

  const markCelebrationSeen = useCallback(async (): Promise<void> => {
    if (!userId) return;
    try {
      const key = `${SIGNUP_CELEBRATION_SEEN_KEY}_${userId}`;
      await AsyncStorage.setItem(key, 'true');
      updateRecord({ hasSeenSignupCelebration: true });
    } catch (error) {
      console.error('Error saving signup celebration flag:', error);
    }
  }, [userId, updateRecord]);

  return (
    <OnboardingContext.Provider
      value={{
        hasCompletedOnboarding: current?.hasCompletedOnboarding ?? null,
        hasSeenSignupCelebration: current?.hasSeenSignupCelebration ?? null,
        hasAgreedToTerms: current?.hasAgreedToTerms ?? null,
        isCheckingStatus,
        completeOnboarding,
        skipOnboarding,
        resetOnboarding,
        resetSignupFlow,
        markCelebrationSeen,
        markTermsAgreed,
      }}
    >
      {children}
    </OnboardingContext.Provider>
  );
};

export const useOnboarding = (): OnboardingContextType => {
  const context = useContext(OnboardingContext);
  if (context === undefined) {
    throw new Error('useOnboarding must be used within an OnboardingProvider');
  }
  return context;
};

export default OnboardingContext;
