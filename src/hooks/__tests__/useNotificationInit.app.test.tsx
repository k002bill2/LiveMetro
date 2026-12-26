/**
 * App launch → notification initialization → line delay alert.
 *
 * Renders the real App with the real useNotificationInit, usePushRegistration,
 * useCommuteDelayAlerts and notificationService. Unrelated app-wide hooks,
 * providers and navigation are stubbed.
 */
import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { act, render } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { officialDelayService } from '@services/delay/officialDelayService';
import { notificationService } from '@services/notification/notificationService';
import { useAuth } from '@services/auth/AuthContext';
import App from '../../../App';

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  AndroidImportance: { MAX: 5, HIGH: 4, DEFAULT: 3 },
  AndroidNotificationPriority: { HIGH: 'high', DEFAULT: 'default', LOW: 'low' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: () => Promise.resolve(),
  hideAsync: () => Promise.resolve(),
}));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@react-navigation/native', () => ({
  NavigationContainer: ({ children }: { children: React.ReactNode }) => children,
  DarkTheme: {},
  DefaultTheme: {},
}));
jest.mock('@/navigation/RootNavigator', () => ({ RootNavigator: () => null }));
jest.mock('@services/auth/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: jest.fn(),
}));
jest.mock('@/contexts/FavoritesContext', () => ({
  FavoritesProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/contexts/AccessibilityContext', () => ({
  AccessibilityProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@services/i18n', () => ({
  I18nProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@services/theme', () => ({
  ThemeProvider: ({ children }: { children: React.ReactNode }) => children,
  useTheme: () => ({ isDark: false }),
}));
jest.mock('@/components/common/ErrorBoundary', () => ({
  ErrorBoundary: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@hooks/useFavorites', () => {
  const favorites = [{ stationId: 's1', lineId: '2' }];
  return { useFavorites: () => ({ favorites, favoritesWithDetails: favorites }) };
});
jest.mock('@hooks/useCommuteReminderSync', () => ({ useCommuteReminderSync: jest.fn() }));
jest.mock('@hooks/useGuidanceCommuteLogSync', () => ({ useGuidanceCommuteLogSync: jest.fn() }));
jest.mock('@hooks/useCommuteSettingsAutoLog', () => ({ useCommuteSettingsAutoLog: jest.fn() }));
jest.mock('@hooks/useGuidanceBackgroundLocationSync', () => ({
  useGuidanceBackgroundLocationSync: jest.fn(),
}));
jest.mock('@hooks/useGuidanceAlertCleanupSync', () => ({ useGuidanceAlertCleanupSync: jest.fn() }));
jest.mock('@services/guidance/guidanceBackgroundLocationTask', () => ({}));
jest.mock('@services/guidance/guidanceSessionStore', () => ({
  hydrateGuidanceSession: () => Promise.resolve(),
  getGuidanceSession: () => null,
}));
jest.mock('@services/activity/userActivity', () => ({
  recordUserActivity: jest.fn(),
  startUserActivityTracking: () => () => undefined,
}));
jest.mock('@/services/notification', () => ({
  pushTokenService: jest.requireActual('@/services/notification/pushTokenService').pushTokenService,
}));
jest.mock('@/services/firebase/config', () => ({ firestore: {} }));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn(),
  setDoc: jest.fn(() => Promise.resolve()),
  deleteDoc: jest.fn(),
  serverTimestamp: jest.fn(),
}));
jest.mock('@services/delay/officialDelayService', () => ({
  officialDelayService: { getActiveDelays: jest.fn() },
}));

const mocks = Notifications as jest.Mocked<typeof Notifications>;
const POLL_MS = 90_000;
const GRANTED = { status: 'granted' } as never;
const DENIED = { status: 'denied' } as never;

const appStateListeners = new Set<(state: AppStateStatus) => void>();

const changeAppState = async (state: AppStateStatus): Promise<void> => {
  await act(async () => {
    appStateListeners.forEach((listener) => listener(state));
    await jest.advanceTimersByTimeAsync(0);
  });
};

const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
};

const signIn = (user: { id: string } | null): void => {
  (useAuth as jest.Mock).mockReturnValue({
    user: user && {
      ...user,
      preferences: {
        notificationSettings: {
          enabled: true,
          quietHours: { enabled: false, startTime: '22:00', endTime: '07:00' },
          weekdaysOnly: false,
          alertTypes: { delays: true, suspensions: true, serviceUpdates: true },
        },
      },
    },
  });
};

const launch = async (): Promise<ReturnType<typeof render>> => {
  const app = render(<App />);
  await advance(0);
  return app;
};

const sentTitles = (): unknown[] =>
  mocks.scheduleNotificationAsync.mock.calls.map(([request]) => request.content.title);

describe('notifications after app launch', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    // The service is a singleton; each test starts from a cold launch.
    Object.assign(notificationService, {
      isInitialized: false,
      permissionStatus: null,
      expoPushToken: null,
    });
    appStateListeners.clear();
    (AppState as unknown as { currentState: string }).currentState = 'active';
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      appStateListeners.add(listener);
      return { remove: () => appStateListeners.delete(listener) } as never;
    });
    mocks.getPermissionsAsync.mockReset().mockResolvedValue(GRANTED);
    mocks.requestPermissionsAsync.mockReset().mockResolvedValue(GRANTED);
    mocks.getExpoPushTokenAsync.mockReset().mockResolvedValue({ type: 'expo', data: 'token' });
    mocks.scheduleNotificationAsync.mockReset().mockResolvedValue('id');
    (officialDelayService.getActiveDelays as jest.Mock).mockResolvedValue([
      { lineId: '2', lineName: '2호선', status: 'delayed', updatedAt: new Date(0), source: 'seoul_metro' },
    ]);
    signIn({ id: 'user-1' });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('alerts an ongoing line delay exactly once without opening the settings screen', async () => {
    const app = await launch();
    await advance(POLL_MS);
    await advance(POLL_MS);
    expect(sentTitles()).toEqual(['🚇 2호선 지연']);
    app.unmount();
  });

  it('delivers a delay detected before initialization finished on the next poll', async () => {
    let grant: (value: never) => void = () => undefined;
    mocks.getPermissionsAsync.mockResolvedValue({ status: 'undetermined' } as never);
    mocks.requestPermissionsAsync.mockReturnValue(
      new Promise((resolve) => {
        grant = resolve;
      })
    );
    const app = await launch();
    expect(officialDelayService.getActiveDelays).toHaveBeenCalledTimes(1);
    expect(sentTitles()).toEqual([]);

    grant(GRANTED);
    await advance(0);
    expect(sentTitles()).toEqual([]);
    await advance(POLL_MS);
    await advance(POLL_MS);
    expect(sentTitles()).toEqual(['🚇 2호선 지연']);
    app.unmount();
  });

  it('asks for permission once although push registration asks at the same time', async () => {
    mocks.getPermissionsAsync.mockResolvedValue({ status: 'undetermined' } as never);
    const app = await launch();
    await advance(POLL_MS);
    expect(mocks.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(sentTitles()).toEqual(['🚇 2호선 지연']);
    app.unmount();
  });

  it('alerts after the user allows notifications in system settings, without asking again', async () => {
    mocks.getPermissionsAsync.mockResolvedValue(DENIED);
    mocks.requestPermissionsAsync.mockResolvedValue(DENIED);
    const app = await launch();
    expect(sentTitles()).toEqual([]);

    await changeAppState('background');
    mocks.getPermissionsAsync.mockResolvedValue(GRANTED);
    await changeAppState('active');
    await advance(POLL_MS);

    expect(sentTitles()).toEqual(['🚇 2호선 지연']);
    expect(mocks.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    app.unmount();
  });

  it('does not ask again when the user returns without allowing notifications', async () => {
    mocks.getPermissionsAsync.mockResolvedValue(DENIED);
    mocks.requestPermissionsAsync.mockResolvedValue(DENIED);
    const app = await launch();
    await changeAppState('background');
    await changeAppState('active');
    expect(mocks.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    app.unmount();
  });

  it.each([
    ['never resolves', () => new Promise<never>(() => undefined)],
    ['fails', () => Promise.reject(new Error('offline'))],
  ])('alerts when the push token request %s', async (_name, request) => {
    mocks.getExpoPushTokenAsync.mockImplementation(request);
    const app = await launch();
    await advance(POLL_MS);
    expect(sentTitles()).toEqual(['🚇 2호선 지연']);
    app.unmount();
  });

  it('does not initialize or read the permission while signed out', async () => {
    signIn(null);
    const initialize = jest.spyOn(notificationService, 'initialize');
    const app = await launch();
    await changeAppState('background');
    await changeAppState('active');
    expect(initialize).not.toHaveBeenCalled();
    expect(mocks.getPermissionsAsync).not.toHaveBeenCalled();
    app.unmount();
  });

  it('initializes once per signed-in user and stops listening after sign-out', async () => {
    const initialize = jest.spyOn(notificationService, 'initialize');
    const app = await launch();
    signIn({ id: 'user-1' });
    app.rerender(<App />);
    await advance(0);
    expect(initialize).toHaveBeenCalledTimes(1);

    signIn(null);
    app.rerender(<App />);
    await advance(0);
    mocks.getPermissionsAsync.mockClear();
    await changeAppState('active');
    expect(mocks.getPermissionsAsync).not.toHaveBeenCalled();
    app.unmount();
  });
});
