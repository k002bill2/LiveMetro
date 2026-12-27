import AsyncStorage from '@react-native-async-storage/async-storage';

const SIGNUP_TERMS_AGREED_KEY = '@livemetro/signup_terms_agreed';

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
