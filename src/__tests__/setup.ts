/**
 * Test Setup Configuration
 * Global test environment setup and mocks
 */

// Extend global type for test utilities
// Polyfill for Firebase (Firebase expects 'self' to be defined)
import 'react-native-gesture-handler/jestSetup';
import { assertNoRenderErrors, wrapConsoleMethod } from '@/__tests__/renderErrorGuard';

declare global {
  // eslint-disable-next-line no-var
  var mockTrain: {
    id: string;
    stationId: string;
    direction: string;
    arrivalTime: Date;
    delayMinutes: number;
    status: string;
    nextStationId: string;
  };
  // eslint-disable-next-line no-var
  var mockStation: {
    id: string;
    name: string;
    nameEn: string;
    lineId: string;
    coordinates: { latitude: number; longitude: number };
    transfers: string[];
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(global as any).self = global;

// Mock React Native modules
// Reanimated 4.2+ (SDK 55) mock requires react-native-worklets; without its
// mock the worklets native part "isn't initialized" and the suite fails to load.
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => {
  const Reanimated = require('react-native-reanimated/mock');
  Reanimated.default.call = () => {};
  return Reanimated;
});

// Mock React Native AsyncStorage
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

// Mock Expo modules
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(() => 
    Promise.resolve({ status: 'granted' })
  ),
  getCurrentPositionAsync: jest.fn(() =>
    Promise.resolve({
      coords: {
        latitude: 37.5665,
        longitude: 126.9780,
        accuracy: 5,
      },
    })
  ),
  getLastKnownPositionAsync: jest.fn(() => Promise.resolve(null)),
  Accuracy: {
    Balanced: 3,
    High: 6,
    Low: 1,
  },
}));

jest.mock('expo-notifications', () => ({
  // Mirrors expo-notifications' real SchedulableTriggerInputTypes (SDK 52+ triggers need `type`).
  SchedulableTriggerInputTypes: {
    CALENDAR: 'calendar',
    DAILY: 'daily',
    WEEKLY: 'weekly',
    MONTHLY: 'monthly',
    YEARLY: 'yearly',
    DATE: 'date',
    TIME_INTERVAL: 'timeInterval',
  },
  requestPermissionsAsync: jest.fn(() => 
    Promise.resolve({ status: 'granted' })
  ),
  scheduleNotificationAsync: jest.fn(),
  cancelNotificationAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
}));

// Mock Firebase
jest.mock('firebase/firestore', () => ({
  getFirestore: jest.fn(),
  collection: jest.fn(),
  doc: jest.fn(),
  getDoc: jest.fn(),
  setDoc: jest.fn(),
  addDoc: jest.fn(),
  updateDoc: jest.fn(),
  deleteDoc: jest.fn(),
  onSnapshot: jest.fn().mockReturnValue(jest.fn()),
  query: jest.fn(),
  where: jest.fn(),
  orderBy: jest.fn(),
  limit: jest.fn(),
}));

jest.mock('firebase/auth', () => ({
  getAuth: jest.fn(),
  signInAnonymously: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
  createUserWithEmailAndPassword: jest.fn(),
  signOut: jest.fn(),
  onAuthStateChanged: jest.fn(),
}));

// Mock Seoul API
jest.mock('../services/api/seoulSubwayApi', () => ({
  seoulSubwayApi: {
    getRealtimeArrival: jest.fn(() =>
      Promise.resolve([
        {
          stationName: '강남역',
          trainLineNm: '2호선',
          arvlMsg2: '2분 후 도착',
          arvlMsg3: '강남역 도착',
          btrainSttus: '일반',
        },
      ])
    ),
    getStationInfo: jest.fn(),
    getAllStations: jest.fn(() => Promise.resolve([])),
    getStationsByLine: jest.fn(() => Promise.resolve([])),
    getStationTimetable: jest.fn(() => Promise.resolve([])),
    checkServiceStatus: jest.fn(() => Promise.resolve(true)),
    convertToAppTrain: jest.fn((seoulData) => ({
      lineId: seoulData.trainLineNm || '2호선',
      stationId: seoulData.statnId || 'station-1',
      stationName: seoulData.statnNm || seoulData.stationName || '강남역',
      direction: 'up',
      arrivalMessage: seoulData.arvlMsg2 || '도착 예정',
      arrivalTime: 120,
      trainNumber: seoulData.btrainNo || 'train-1',
      destinationStation: seoulData.bstatnNm || '종착역',
      trainType: 'normal',
      lastUpdated: new Date(),
    })),
  },
}));

// Mock performance monitoring in tests
jest.mock('../utils/performanceUtils', () => ({
  performanceMonitor: {
    startMeasure: jest.fn(),
    endMeasure: jest.fn(),
    getMetrics: jest.fn(),
    clearMetrics: jest.fn(),
  },
  debounce: jest.fn((fn) => fn),
  throttle: jest.fn((fn) => {
    const throttledFn = fn;
    throttledFn.cancel = jest.fn();
    return throttledFn;
  }),
  scheduleAfterInteractions: jest.fn((callback) => callback()),
}));

// Global test utilities
global.mockTrain = {
  id: 'test-train-1',
  stationId: 'test-station',
  direction: 'up',
  arrivalTime: new Date(),
  delayMinutes: 0,
  status: 'NORMAL',
  nextStationId: 'next-station',
};

global.mockStation = {
  id: 'test-station',
  name: '테스트역',
  nameEn: 'Test Station',
  lineId: '2',
  coordinates: {
    latitude: 37.5665,
    longitude: 126.9780,
  },
  transfers: ['1', '9'],
};

// Console suppression for tests
global.console = {
  ...console,
  // Suppress console.log in tests
  log: jest.fn(),
  // Keep error and warn for debugging
  error: wrapConsoleMethod(console.error),
  warn: wrapConsoleMethod(console.warn),
};

// An uncaught React render error must fail the test, not just log a warning.
afterEach(() => {
  assertNoRenderErrors();
});

// Realtime source default is 'server' (contract v1.4). Suites that do not
// mock Firestore run the direct path; server-mode suites set 'server' themselves.
process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = process.env.EXPO_PUBLIC_ARRIVAL_SOURCE ?? 'direct';

// Set test timeout
jest.setTimeout(10000);