/**
 * OnboardingContext Tests
 */

import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { OnboardingProvider, useOnboarding } from '../OnboardingContext';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

const createWrapper = (userId: string | undefined) => {
  return ({ children }: { children: React.ReactNode }) => (
    <OnboardingProvider userId={userId}>{children}</OnboardingProvider>
  );
};

describe('OnboardingContext', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
    (AsyncStorage.removeItem as jest.Mock).mockResolvedValue(undefined);
  });

  it('should throw when used outside provider', () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
    expect(() => {
      renderHook(() => useOnboarding());
    }).toThrow('useOnboarding must be used within an OnboardingProvider');
    consoleSpy.mockRestore();
  });

  it('should initialize with null when no userId', async () => {
    const { result } = renderHook(() => useOnboarding(), {
      wrapper: createWrapper(undefined),
    });

    await waitFor(() => {
      expect(result.current.isCheckingStatus).toBe(false);
    });

    expect(result.current.hasCompletedOnboarding).toBeNull();
  });

  it('should check onboarding status on mount', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue('true');

    const { result } = renderHook(() => useOnboarding(), {
      wrapper: createWrapper('user123'),
    });

    await waitFor(() => {
      expect(result.current.isCheckingStatus).toBe(false);
    });

    expect(result.current.hasCompletedOnboarding).toBe(true);
    expect(AsyncStorage.getItem).toHaveBeenCalledWith(
      '@livemetro/onboarding_complete_user123'
    );
  });

  it('should set false when no saved status', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);

    const { result } = renderHook(() => useOnboarding(), {
      wrapper: createWrapper('user123'),
    });

    await waitFor(() => {
      expect(result.current.isCheckingStatus).toBe(false);
    });

    expect(result.current.hasCompletedOnboarding).toBe(false);
  });

  it('should complete onboarding', async () => {
    const { result } = renderHook(() => useOnboarding(), {
      wrapper: createWrapper('user123'),
    });

    await waitFor(() => {
      expect(result.current.isCheckingStatus).toBe(false);
    });

    await act(async () => {
      await result.current.completeOnboarding();
    });

    expect(result.current.hasCompletedOnboarding).toBe(true);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      '@livemetro/onboarding_complete_user123',
      'true'
    );
  });

  it('should skip onboarding', async () => {
    const { result } = renderHook(() => useOnboarding(), {
      wrapper: createWrapper('user123'),
    });

    await waitFor(() => {
      expect(result.current.isCheckingStatus).toBe(false);
    });

    await act(async () => {
      await result.current.skipOnboarding();
    });

    expect(result.current.hasCompletedOnboarding).toBe(true);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      '@livemetro/onboarding_complete_user123',
      'true'
    );
  });

  it('should reset onboarding', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue('true');

    const { result } = renderHook(() => useOnboarding(), {
      wrapper: createWrapper('user123'),
    });

    await waitFor(() => {
      expect(result.current.hasCompletedOnboarding).toBe(true);
    });

    await act(async () => {
      await result.current.resetOnboarding();
    });

    expect(result.current.hasCompletedOnboarding).toBe(false);
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(
      '@livemetro/onboarding_complete_user123'
    );
  });

  it('should mark terms agreed and persist the flag', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);

    const { result } = renderHook(() => useOnboarding(), {
      wrapper: createWrapper('user123'),
    });

    await waitFor(() => {
      expect(result.current.hasAgreedToTerms).toBe(false);
    });

    await act(async () => {
      await result.current.markTermsAgreed();
    });

    expect(result.current.hasAgreedToTerms).toBe(true);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      '@livemetro/signup_terms_agreed_user123',
      'true',
    );
  });

  it('should reset both onboarding completion AND celebration flags via resetSignupFlow', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue('true');

    const { result } = renderHook(() => useOnboarding(), {
      wrapper: createWrapper('user123'),
    });

    await waitFor(() => {
      expect(result.current.hasCompletedOnboarding).toBe(true);
      expect(result.current.hasSeenSignupCelebration).toBe(true);
    });

    await act(async () => {
      await result.current.resetSignupFlow();
    });

    expect(result.current.hasCompletedOnboarding).toBe(false);
    expect(result.current.hasSeenSignupCelebration).toBe(false);
    expect(result.current.hasAgreedToTerms).toBe(false);
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(
      '@livemetro/onboarding_complete_user123',
    );
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(
      '@livemetro/signup_celebration_seen_user123',
    );
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(
      '@livemetro/signup_terms_agreed_user123',
    );
  });

  it('should not call storage methods without userId', async () => {
    const { result } = renderHook(() => useOnboarding(), {
      wrapper: createWrapper(undefined),
    });

    await waitFor(() => {
      expect(result.current.isCheckingStatus).toBe(false);
    });

    await act(async () => {
      await result.current.completeOnboarding();
    });

    // setItem should not be called (only getItem from initialization check)
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.skipOnboarding();
    });

    expect(AsyncStorage.setItem).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.resetOnboarding();
    });

    expect(AsyncStorage.removeItem).not.toHaveBeenCalled();
  });

  it('should handle storage error on status check', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
    (AsyncStorage.getItem as jest.Mock).mockRejectedValue(new Error('Read error'));

    const { result } = renderHook(() => useOnboarding(), {
      wrapper: createWrapper('user123'),
    });

    await waitFor(() => {
      expect(result.current.isCheckingStatus).toBe(false);
    });

    expect(result.current.hasCompletedOnboarding).toBe(false);
    consoleSpy.mockRestore();
  });

  it('does not apply a save of the previous user to the next user', async () => {
    let finishSave: () => void = () => undefined;
    (AsyncStorage.setItem as jest.Mock).mockReturnValue(
      new Promise<void>((resolve) => { finishSave = resolve; }),
    );
    let userId = 'A';
    const { result, rerender } = renderHook(() => useOnboarding(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <OnboardingProvider userId={userId}>{children}</OnboardingProvider>
      ),
    });
    await waitFor(() => expect(result.current.hasAgreedToTerms).toBe(false));
    let saving: Promise<unknown> = Promise.resolve();
    act(() => { saving = result.current.markTermsAgreed(); });

    userId = 'B';
    rerender({});
    expect(result.current.isCheckingStatus).toBe(true);
    await waitFor(() => expect(result.current.hasAgreedToTerms).toBe(false));
    await act(async () => {
      finishSave();
      await saving;
    });

    expect(result.current.hasAgreedToTerms).toBe(false);
  });

  it('never shows the record of the previous user, not even for one render', async () => {
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) =>
      key.endsWith('_A') ? 'true' : null);
    let userId = 'A';
    const renders: [string, boolean | null, boolean][] = [];
    const { result, rerender } = renderHook(() => {
      const state = useOnboarding();
      renders.push([userId, state.hasAgreedToTerms, state.isCheckingStatus]);
      return state;
    }, {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <OnboardingProvider userId={userId}>{children}</OnboardingProvider>
      ),
    });
    await waitFor(() => expect(result.current.hasAgreedToTerms).toBe(true));

    userId = 'B';
    rerender({});
    await waitFor(() => expect(result.current.hasAgreedToTerms).toBe(false));
    const rendersOfB = renders.filter(([id]) => id === 'B');
    expect(rendersOfB[0]).toEqual(['B', null, true]);
    expect(rendersOfB.map(([, agreed]) => agreed)).not.toContain(true);
  });

  it('should handle storage error on complete', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
    (AsyncStorage.setItem as jest.Mock).mockRejectedValue(new Error('Write error'));

    const { result } = renderHook(() => useOnboarding(), {
      wrapper: createWrapper('user123'),
    });

    await waitFor(() => {
      expect(result.current.isCheckingStatus).toBe(false);
    });

    await act(async () => {
      await result.current.completeOnboarding();
    });

    // Should not crash
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});
