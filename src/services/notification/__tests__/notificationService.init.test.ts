/**
 * notificationService initialization + Android channel routing.
 *
 * The service is a stateful singleton, so every test loads a fresh copy.
 */
import type * as NotificationsModule from 'expo-notifications';
import type * as ServiceModule from '../notificationService';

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
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));

let service: typeof ServiceModule.notificationService;
let types: typeof ServiceModule.NotificationType;
let notifications: jest.Mocked<typeof NotificationsModule>;

const load = (os: 'android' | 'ios'): void => {
  jest.resetModules();
  jest.requireMock('react-native').Platform.OS = os;
  notifications = jest.requireMock('expo-notifications');
  notifications.getPermissionsAsync.mockReset().mockResolvedValue({ status: 'granted' } as never);
  notifications.requestPermissionsAsync.mockReset().mockResolvedValue({ status: 'granted' } as never);
  notifications.getExpoPushTokenAsync.mockReset().mockResolvedValue({ type: 'expo', data: 'token' });
  notifications.setNotificationChannelAsync.mockReset().mockResolvedValue(null);
  notifications.scheduleNotificationAsync.mockReset().mockResolvedValue('id');
  const module: typeof ServiceModule = require('../notificationService');
  service = module.notificationService;
  types = module.NotificationType;
};

const send = (channelId?: string): Promise<string | null> =>
  service.sendLocalNotification({ type: types.DELAY_ALERT, title: 't', body: 'b', channelId });

const channelCalls = (id: string): number =>
  notifications.setNotificationChannelAsync.mock.calls.filter(([channel]) => channel === id).length;

describe('notificationService initialization', () => {
  beforeEach(() => {
    load('android');
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('runs once and asks once when initialize() is called concurrently', async () => {
    notifications.getPermissionsAsync.mockResolvedValue({ status: 'undetermined' } as never);

    const results = await Promise.all([
      service.initialize(),
      service.initialize(),
      service.initialize(),
    ]);

    expect(results).toEqual([true, true, true]);
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(1);
    expect(channelCalls('delay_alerts')).toBe(1);
  });

  it('asks once when requestPermissions() overlaps initialize()', async () => {
    notifications.getPermissionsAsync.mockResolvedValue({ status: 'undetermined' } as never);

    const [permission, initialized] = await Promise.all([
      service.requestPermissions(),
      service.initialize(),
    ]);

    expect(permission.granted).toBe(true);
    expect(initialized).toBe(true);
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('can succeed on the next call after a failed attempt', async () => {
    notifications.getPermissionsAsync.mockRejectedValueOnce(new Error('native error'));

    await expect(service.initialize()).resolves.toBe(false);
    await expect(service.initialize()).resolves.toBe(true);
    await expect(send()).resolves.toBe('id');
  });

  it('sends local notifications while the push token request is still pending', async () => {
    let resolveToken: (token: NotificationsModule.ExpoPushToken) => void = () => undefined;
    notifications.getExpoPushTokenAsync.mockReturnValue(
      new Promise((resolve) => {
        resolveToken = resolve;
      })
    );

    await expect(service.initialize()).resolves.toBe(true);
    await expect(send()).resolves.toBe('id');
    expect(service.getPushToken()).toBeNull();

    resolveToken({ type: 'expo', data: 'late-token' });
    await expect(service.waitForPushToken()).resolves.toBe('late-token');
    expect(service.getPushToken()).toBe('late-token');
  });

  it('sends local notifications when the push token request fails', async () => {
    notifications.getExpoPushTokenAsync.mockRejectedValue(new Error('offline'));

    await expect(service.initialize()).resolves.toBe(true);
    await expect(send()).resolves.toBe('id');
    await expect(service.waitForPushToken()).resolves.toBeNull();
  });

  describe('refreshPermission', () => {
    const denied = { status: 'denied' } as never;

    it('finishes initialization without asking once the user allowed notifications in settings', async () => {
      notifications.getPermissionsAsync.mockResolvedValue(denied);
      notifications.requestPermissionsAsync.mockResolvedValue(denied);
      await expect(service.initialize()).resolves.toBe(false);
      await expect(send()).resolves.toBeNull();

      notifications.getPermissionsAsync.mockResolvedValue({ status: 'granted' } as never);
      await expect(service.refreshPermission()).resolves.toBe(true);

      await expect(send('delay_alerts')).resolves.toBe('id');
      expect(channelCalls('delay_alerts')).toBe(1);
      expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    });

    it('never asks when the permission is still missing', async () => {
      notifications.getPermissionsAsync.mockResolvedValue(denied);

      await expect(service.refreshPermission()).resolves.toBe(false);
      expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    });

    it('stops sending when the permission was revoked', async () => {
      await service.initialize();
      notifications.getPermissionsAsync.mockResolvedValue(denied);

      await service.refreshPermission();
      await expect(send()).resolves.toBeNull();
    });

    it('keeps the known permission when it cannot be read', async () => {
      await service.initialize();
      notifications.getPermissionsAsync.mockRejectedValue(new Error('native error'));

      await expect(service.refreshPermission()).resolves.toBe(true);
      await expect(send()).resolves.toBe('id');
    });
  });
});

describe('sendLocalNotification trigger', () => {
  const content = {
    title: 't',
    body: 'b',
    data: {},
    priority: 'default',
    sound: 'default',
    badge: 0,
  };

  it.each([
    ['android', 'emergency_alerts', { channelId: 'emergency_alerts' }],
    ['android', undefined, null],
    ['ios', 'emergency_alerts', null],
    ['ios', undefined, null],
  ] as const)('%s with channelId %s', async (os, channelId, trigger) => {
    load(os);
    await service.initialize();
    await send(channelId);
    expect(notifications.scheduleNotificationAsync.mock.calls).toEqual([[{ content, trigger }]]);
  });
});
