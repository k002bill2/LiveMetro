import AsyncStorage from '@react-native-async-storage/async-storage';

const SIGNUP_TERMS_AGREED_KEY = '@livemetro/signup_terms_agreed';
const STARTED_BROWSING_KEY = '@livemetro/started_browsing';

/** Storage key of a user's agreement to the required terms on this device. */
export const termsConsentKey = (userId: string): string => `${SIGNUP_TERMS_AGREED_KEY}_${userId}`;

/** Records the agreement of `userId`. Never throws; false if it was not saved. */
export const saveTermsConsent = async (userId: string): Promise<boolean> => {
  try {
    await AsyncStorage.setItem(termsConsentKey(userId), 'true');
    return true;
  } catch (error) {
    console.error('Error saving terms agreement:', error);
    return false;
  }
};

const browsingStartKey = (userId: string): string => `${STARTED_BROWSING_KEY}_${userId}`;

// Marks of this run. They count at once, even if the save is slow or fails.
const browsingStarts = new Set<string>();

/**
 * Marks `userId` as started without an account (anonymous). Linking Google or Apple
 * keeps the uid and its onboarding record, so this mark is what tells that the
 * required terms were never asked. Never throws.
 */
export const markBrowsingStart = async (userId: string): Promise<void> => {
  browsingStarts.add(userId);
  try {
    await AsyncStorage.setItem(browsingStartKey(userId), 'true');
  } catch (error) {
    console.error('Error saving browsing start:', error);
  }
};

/** Rejects if the mark cannot be read. */
export const hasBrowsingStart = async (userId: string): Promise<boolean> =>
  browsingStarts.has(userId) || (await AsyncStorage.getItem(browsingStartKey(userId))) === 'true';

/** Rejects if the saved mark cannot be removed. */
export const clearBrowsingStart = async (userId: string): Promise<void> => {
  browsingStarts.delete(userId);
  await AsyncStorage.removeItem(browsingStartKey(userId));
};
