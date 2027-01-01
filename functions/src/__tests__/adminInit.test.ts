/**
 * Loads the real modules without mocks: `getFirestore()` at load time throws
 * when no Firebase Admin app exists, which would break every deployed function.
 */

beforeEach(() => jest.resetModules());

describe('Firebase Admin initialization', () => {
  it.each(['../index', '../triggers/notificationTriggers'])('loading %s first creates the app', async (modulePath) => {
    const admin = await import('firebase-admin/app');
    expect(admin.getApps()).toHaveLength(0);

    await import(modulePath);

    expect(admin.getApps()).toHaveLength(1);
  });
});

export {};
