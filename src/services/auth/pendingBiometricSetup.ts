/**
 * pendingBiometricSetup — transient password handoff for the signup wizard.
 *
 * The biometric login feature stores email + password in SecureStore so the
 * user can later sign in with Face ID / fingerprint. EmailLoginScreen has
 * password in scope when prompting; SignupStep3 (the celebration screen)
 * does NOT — password was entered on a different screen (SignUpScreen,
 * step 1/2) and must not flow through navigation params (visible in dev
 * tools / state persistence).
 *
 * This module is the minimal in-memory bridge: SignUpScreen.handleSubmit
 * sets credentials before the signup call (a slow call must not stash them
 * after SignupStep3 is already done) and clears them if it fails;
 * SignupStep3.handleCta consumes (read + clear). The credentials live only in
 * JS heap for the few seconds between submit and the user tapping the Step3 CTA.
 *
 * Safety:
 * - No persistence (no AsyncStorage / SecureStore writes from this module).
 * - `consume()` always clears, so a successful read can only happen once.
 * - They are only handed to the account they belong to; AuthContext drops them
 *   on sign-out, account switch, and user-document failure.
 * - On app foreground/background or unmount, the module-level ref drops
 *   with the JS context.
 */

interface PendingBiometricCredentials {
  email: string;
  password: string;
}

let pending: PendingBiometricCredentials | null = null;

/**
 * Stash credentials for a one-time biometric prompt downstream.
 * Subsequent calls overwrite the previous value.
 */
export const setPendingBiometricCredentials = (creds: PendingBiometricCredentials): void => {
  pending = { ...creds };
};

const isPendingFor = (email: string | null | undefined): boolean =>
  pending !== null && pending.email.trim().toLowerCase() === email?.trim().toLowerCase();

/**
 * Drop stashed credentials unless they belong to `email` (case-insensitive).
 * With no email, always drops them.
 */
export const dropPendingBiometricCredentialsUnlessFor = (email?: string | null): void => {
  if (!isPendingFor(email)) pending = null;
};

/**
 * Clear stashed credentials and return them only if they belong to `email`.
 */
export const consumePendingBiometricCredentialsFor = (
  email: string | null | undefined,
): PendingBiometricCredentials | null => {
  dropPendingBiometricCredentialsUnlessFor(email);
  return consumePendingBiometricCredentials();
};

/**
 * Read and clear stashed credentials. Returns null if nothing pending.
 */
export const consumePendingBiometricCredentials = (): PendingBiometricCredentials | null => {
  if (!pending) return null;
  const creds = pending;
  pending = null;
  return creds;
};

/**
 * Test-only helper to reset state between specs.
 */
export const __resetPendingBiometricCredentials = (): void => {
  pending = null;
};
