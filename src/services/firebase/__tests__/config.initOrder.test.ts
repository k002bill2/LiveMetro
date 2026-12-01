/**
 * 초기화 순서: App Check 등록이 Auth·Firestore·Functions 생성보다 먼저여야 한다.
 */
const mockCalls: string[] = [];

jest.mock('firebase/app', () => ({
  initializeApp: jest.fn(() => {
    mockCalls.push('initializeApp');
    return { name: '[DEFAULT]' };
  }),
}));
jest.mock('@/services/firebase/appCheck', () => ({
  registerAppCheck: jest.fn(() => {
    mockCalls.push('registerAppCheck');
    return null;
  }),
}));
jest.mock('firebase/auth', () => ({
  initializeAuth: jest.fn(() => {
    mockCalls.push('initializeAuth');
    return {};
  }),
  getAuth: jest.fn(() => ({})),
  getReactNativePersistence: jest.fn(() => ({})),
  browserLocalPersistence: {},
}));
jest.mock('firebase/firestore', () => ({
  getFirestore: jest.fn(() => {
    mockCalls.push('getFirestore');
    return {};
  }),
}));
jest.mock('firebase/functions', () => ({
  getFunctions: jest.fn(() => {
    mockCalls.push('getFunctions');
    return {};
  }),
}));

describe('firebase config 초기화 순서', () => {
  it('initializeApp 직후, Auth·Firestore·Functions 전에 App Check를 등록한다', () => {
    jest.isolateModules(() => {
      jest.requireActual('@/services/firebase/config');
    });
    expect(mockCalls.slice(0, 2)).toEqual(['initializeApp', 'registerAppCheck']);
    const appCheckIdx = mockCalls.indexOf('registerAppCheck');
    for (const svc of ['initializeAuth', 'getFirestore', 'getFunctions']) {
      expect(mockCalls.indexOf(svc)).toBeGreaterThan(appCheckIdx);
    }
  });
});
