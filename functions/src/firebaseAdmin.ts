/**
 * Initializes the default Firebase Admin app.
 *
 * Import this for its side effect from every module that calls `getFirestore()`
 * or `getAuth()` at load time, so that the app exists whichever module loads first.
 */
import { getApps, initializeApp } from 'firebase-admin/app';

if (getApps().length === 0) {
  initializeApp();
}
