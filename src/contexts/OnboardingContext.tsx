/**
 * Onboarding Context
 * Manages onboarding state across the app
 */

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearBrowsingStart,
  hasBrowsingStart,
  saveTermsConsent,
  termsConsentKey,
} from '@/services/auth/termsConsent';

const ONBOARDING_COMPLETE_KEY = '@livemetro/onboarding_complete';
const SIGNUP_CELEBRATION_SEEN_KEY = '@livemetro/signup_celebration_seen';

interface OnboardingContextType {
  hasCompletedOnboarding: boolean | null;
  hasSeenSignupCelebration: boolean | null;
  /**
   * Tracks whether the current user has accepted the legally required
   * agreements (이용약관, 개인정보 처리방침, 만 14세 이상). Signed-in users
   * without a record are asked before SignupStep3; email signup collects them
   * in its own form. `null` while
   * the AsyncStorage check is in flight; `false` for new users; `true`
   * after `markTermsAgreed`.
   */
  hasAgreedToTerms: boolean | null;
  /**
   * The current user started without an account (anonymous) on this device. If the
   * account is linked later, the terms are asked even after onboarding.
   */
  hasStartedBrowsing: boolean | null;
  /** True until the records of the current user have been read. */
  isCheckingStatus: boolean;
  completeOnboarding: () => Promise<void>;
  skipOnboarding: () => Promise<void>;
  resetOnboarding: () => Promise<void>;
  /**
   * Resets ALL signup-related flags (onboarding completion, celebration
   * seen, terms agreed, browsing start) for the current userId. Used by the dev-only
   * "Reset Onboarding" / "Delete Account" shortcuts so the next sign-in
   * re-runs the full SignupStep2 → SignupStep3 → Onboarding flow.
   * Distinct from `resetOnboarding` which only clears the completion flag.
   */
  resetSignupFlow: () => Promise<void>;
  markCelebrationSeen: () => Promise<void>;
  /** Resolves to false if the agreement could not be saved. */
  markTermsAgreed: () => Promise<boolean>;
}

const OnboardingContext = createContext<OnboardingContextType | undefined>(undefined);

/** Signup records, tagged with the user they were read for. */
interface OnboardingRecord {
  userId: string;
  hasCompletedOnboarding: boolean;
  hasSeenSignupCelebration: boolean;
  hasAgreedToTerms: boolean;
  hasStartedBrowsing: boolean;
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
        const [onboardingValue, celebrationValue, termsValue, hasStartedBrowsing] = await Promise.all([
          AsyncStorage.getItem(`${ONBOARDING_COMPLETE_KEY}_${userId}`),
          AsyncStorage.getItem(`${SIGNUP_CELEBRATION_SEEN_KEY}_${userId}`),
          AsyncStorage.getItem(termsConsentKey(userId)),
          hasBrowsingStart(userId),
        ]);
        return {
          userId,
          hasCompletedOnboarding: onboardingValue === 'true',
          hasSeenSignupCelebration: celebrationValue === 'true',
          hasAgreedToTerms: termsValue === 'true',
          hasStartedBrowsing,
        };
      } catch (error) {
        console.error('Error checking onboarding status:', error);
        return {
          userId,
          hasCompletedOnboarding: false,
          hasSeenSignupCelebration: false,
          hasAgreedToTerms: false,
          hasStartedBrowsing: false,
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
      await Promise.all([
        AsyncStorage.removeItem(onboardingKey),
        AsyncStorage.removeItem(celebrationKey),
        AsyncStorage.removeItem(termsConsentKey(userId)),
        clearBrowsingStart(userId),
      ]);
      updateRecord({
        hasCompletedOnboarding: false,
        hasSeenSignupCelebration: false,
        hasAgreedToTerms: false,
        hasStartedBrowsing: false,
      });
    } catch (error) {
      console.error('Error resetting signup flow:', error);
    }
  }, [userId, updateRecord]);

  const markTermsAgreed = useCallback(async (): Promise<boolean> => {
    if (!userId) return false;
    const saved = await saveTermsConsent(userId);
    if (saved) updateRecord({ hasAgreedToTerms: true });
    return saved;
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
        hasStartedBrowsing: current?.hasStartedBrowsing ?? null,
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
