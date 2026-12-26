/**
 * Push Notification Service
 * Handles real-time delay alerts, emergency notifications, and personalized commute alerts
 */

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { NotificationSettings } from '../../models/user';
import { getGuidanceSession } from '@/services/guidance/guidanceSessionStore';

// Configure notification handler.
// 길안내 세션이 활성인 동안 포그라운드로 도착한 출퇴근 리마인더("지금
// 출발하세요" 주간 알림 등)는 이미 이동 중인 사용자에게 순수 소음 — 배너와
// 사운드를 억제한다. 주간 반복 트리거는 OS 큐에서 '오늘 발사분'만 선별
// 취소할 수 없어, 포그라운드 표출 시점이 유일한 억제 지점이다.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const dataType = notification?.request?.content?.data?.type;
    const suppress =
      dataType === NotificationType.COMMUTE_REMINDER && getGuidanceSession() !== null;
    // shouldShowAlert (deprecated in SDK 53) meant banner + notification list.
    return {
      shouldShowBanner: !suppress,
      shouldShowList: !suppress,
      shouldPlaySound: !suppress,
      shouldSetBadge: false,
    };
  },
});

export enum NotificationType {
  DELAY_ALERT = 'delay_alert',
  EMERGENCY_ALERT = 'emergency_alert',
  ARRIVAL_REMINDER = 'arrival_reminder',
  SERVICE_UPDATE = 'service_update',
  COMMUTE_REMINDER = 'commute_reminder'
}

interface NotificationPayload {
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, any>;
  priority?: 'low' | 'normal' | 'high';
  channelId?: string;
}

// expo-notifications 0.29 dropped CalendarNotificationTrigger from the declared
// NotificationTrigger union, but iOS still returns that shape at runtime.
const isCalendarNotificationTrigger = (
  trigger: unknown
): trigger is Notifications.CalendarNotificationTrigger =>
  typeof trigger === 'object' &&
  trigger !== null &&
  'type' in trigger &&
  trigger.type === 'calendar' &&
  'dateComponents' in trigger;

/**
 * True when a scheduled trigger is a WEEKLY reminder. Android reports it as
 * `'weekly'`; iOS collapses the same input into a `'calendar'` trigger carrying
 * a `weekday` but no concrete calendar `day`. The ML departure alert uses a date
 * trigger (a concrete day), so this predicate deliberately excludes it.
 */
const isWeeklyTrigger = (trigger: Notifications.NotificationTrigger | null): boolean => {
  if (!trigger || !('type' in trigger)) return false;
  if (trigger.type === 'weekly') return true;
  // Widen first: narrowing the declared union to the runtime shape yields never.
  const runtimeTrigger: unknown = trigger;
  if (isCalendarNotificationTrigger(runtimeTrigger)) {
    const components = runtimeTrigger.dateComponents;
    return components?.weekday != null && components.day == null;
  }
  return false;
};

class NotificationService {
  private expoPushToken: string | null = null;
  private isInitialized: boolean = false;
  private permissionStatus: Notifications.PermissionResponse | null = null;
  private initializing: Promise<boolean> | null = null;
  private permissionRequest: Promise<Notifications.PermissionResponse> | null = null;
  private pushTokenRequest: Promise<string | null> | null = null;

  /**
   * Initialize notification service, asking for permission when it is missing.
   * Overlapping calls share one run; a failed run can be retried by calling again.
   * Resolves without waiting for the push token — see {@link waitForPushToken}.
   */
  initialize(): Promise<boolean> {
    return this.runInitialization(() => this.requestPermissions());
  }

  /**
   * Re-read the OS permission without ever asking the user, and finish
   * initialization if it was granted meanwhile (e.g. in system settings).
   */
  async refreshPermission(): Promise<boolean> {
    try {
      await this.initializing;
      const { status } = await Notifications.getPermissionsAsync();
      const permission = this.storePermission(status);
      if (!permission.granted || this.isInitialized) return permission.granted;
      return await this.runInitialization(async () => permission);
    } catch (error) {
      console.error('Error refreshing notification permission:', error);
      return this.permissionStatus?.granted ?? false;
    }
  }

  private runInitialization(
    resolvePermission: () => Promise<Notifications.PermissionResponse>
  ): Promise<boolean> {
    if (!this.initializing) {
      this.initializing = this.performInitialization(resolvePermission).finally(() => {
        this.initializing = null;
      });
    }
    return this.initializing;
  }

  private async performInitialization(
    resolvePermission: () => Promise<Notifications.PermissionResponse>
  ): Promise<boolean> {
    try {
      const permission = await resolvePermission();
      if (!permission.granted) {
        console.warn('Notification permissions not granted');
        return false;
      }

      // Needs the network, and local notifications work without it.
      this.pushTokenRequest = this.getExpoPushToken().then((token) => {
        this.expoPushToken = token;
        return token;
      });

      // Set up notification channels (Android)
      if (Platform.OS === 'android') {
        await this.setupAndroidChannels();
      }

      this.isInitialized = true;
      return true;
    } catch (error) {
      console.error('Failed to initialize notification service:', error);
      return false;
    }
  }

  /**
   * Request notification permissions. Overlapping calls share one request, so
   * the system dialog is shown at most once.
   */
  requestPermissions(): Promise<Notifications.PermissionResponse> {
    if (!this.permissionRequest) {
      this.permissionRequest = this.performPermissionRequest().finally(() => {
        this.permissionRequest = null;
      });
    }
    return this.permissionRequest;
  }

  private storePermission(
    status: Notifications.PermissionResponse['status']
  ): Notifications.PermissionResponse {
    this.permissionStatus = {
      status,
      granted: status === 'granted',
      canAskAgain: status !== 'denied',
      expires: 'never'
    } as Notifications.PermissionResponse;
    return this.permissionStatus;
  }

  private async performPermissionRequest(): Promise<Notifications.PermissionResponse> {
    try {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'default',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#FF231F7C',
        });
      }

      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;

      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      return this.storePermission(finalStatus);
    } catch (error) {
      console.error('Error requesting notification permissions:', error);
      throw error;
    }
  }

  /**
   * Get Expo push token for remote notifications
   */
  private async getExpoPushToken(): Promise<string | null> {
    try {
      if (!this.permissionStatus?.granted) {
        console.warn('Cannot get push token without permissions');
        return null;
      }

      const token = (await Notifications.getExpoPushTokenAsync()).data;
      return token;
    } catch (error) {
      console.error('Error getting Expo push token:', error);
      return null;
    }
  }

  /**
   * Setup Android notification channels
   */
  private async setupAndroidChannels(): Promise<void> {
    const channels = [
      {
        id: 'delay_alerts',
        name: '지연 알림',
        importance: Notifications.AndroidImportance.HIGH,
        description: '지하철 지연 및 운행 중단 알림',
        sound: 'default',
        vibrate: [0, 250, 250, 250],
      },
      {
        id: 'emergency_alerts',
        name: '긴급 알림',
        importance: Notifications.AndroidImportance.MAX,
        description: '긴급 상황 및 서비스 중단 알림',
        sound: 'default',
        vibrate: [0, 500, 200, 500],
      },
      {
        id: 'general_notifications',
        name: '일반 알림',
        importance: Notifications.AndroidImportance.DEFAULT,
        description: '일반적인 앱 알림',
        sound: 'default',
        vibrate: [0, 250],
      },
    ];

    for (const channel of channels) {
      await Notifications.setNotificationChannelAsync(channel.id, {
        name: channel.name,
        importance: channel.importance,
        description: channel.description,
        sound: channel.sound,
        vibrationPattern: channel.vibrate,
        lightColor: '#2563eb',
      });
    }
  }

  /**
   * Send local notification
   */
  async sendLocalNotification(payload: NotificationPayload): Promise<string | null> {
    try {
      if (!this.isInitialized) {
        console.warn('Notification service not initialized');
        return null;
      }

      if (!this.permissionStatus?.granted) {
        console.warn('No notification permissions');
        return null;
      }

      const identifier = await Notifications.scheduleNotificationAsync({
        content: {
          title: payload.title,
          body: payload.body,
          data: payload.data || {},
          priority: this.convertPriority(payload.priority),
          sound: 'default',
          badge: 0,
        },
        // Both forms send immediately; only Android has channels.
        trigger:
          Platform.OS === 'android' && payload.channelId
            ? { channelId: payload.channelId }
            : null,
      });

      return identifier;
    } catch (error) {
      console.error('Error sending local notification:', error);
      return null;
    }
  }

  /**
   * Send delay alert notification
   */
  async sendDelayAlert(
    stationName: string,
    lineName: string,
    delayMinutes: number,
    reason?: string
  ): Promise<string | null> {
    const payload: NotificationPayload = {
      type: NotificationType.DELAY_ALERT,
      title: `🚇 ${lineName} 지연 알림`,
      body: `${stationName}역에서 ${delayMinutes}분 지연이 발생했습니다.${reason ? ` 사유: ${reason}` : ''}`,
      priority: 'high',
      channelId: 'delay_alerts',
      data: {
        stationName,
        lineName,
        delayMinutes,
        reason,
        timestamp: new Date().toISOString(),
      }
    };

    return this.sendLocalNotification(payload);
  }

  /**
   * Send emergency alert notification
   */
  async sendEmergencyAlert(
    title: string,
    message: string,
    affectedLines: string[]
  ): Promise<string | null> {
    const payload: NotificationPayload = {
      type: NotificationType.EMERGENCY_ALERT,
      title: `🚨 ${title}`,
      body: message,
      priority: 'high',
      channelId: 'emergency_alerts',
      data: {
        affectedLines,
        timestamp: new Date().toISOString(),
      }
    };

    return this.sendLocalNotification(payload);
  }

  /**
   * Send arrival reminder notification
   */
  async sendArrivalReminder(
    stationName: string,
    lineName: string,
    arrivalMinutes: number
  ): Promise<string | null> {
    if (arrivalMinutes > 5) return null; // Only send for imminent arrivals

    const payload: NotificationPayload = {
      type: NotificationType.ARRIVAL_REMINDER,
      title: `🚇 ${lineName} 도착 안내`,
      body: `${stationName}역에 ${arrivalMinutes}분 후 도착합니다.`,
      priority: 'normal',
      channelId: 'general_notifications',
      data: {
        stationName,
        lineName,
        arrivalMinutes,
        timestamp: new Date().toISOString(),
      }
    };

    return this.sendLocalNotification(payload);
  }

  /**
   * Schedule commute reminder notification
   */
  async scheduleCommuteReminder(
    title: string,
    body: string,
    scheduledTime: Date
  ): Promise<string | null> {
    try {
      const identifier = await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          data: { type: NotificationType.COMMUTE_REMINDER },
          sound: 'default',
        },
        // SDK 49 parsed `{ date, repeats: true }` as a one-shot date trigger
        // (repeats was ignored); keep that behavior with the explicit type.
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: scheduledTime,
        },
      });

      return identifier;
    } catch (error) {
      console.error('Error scheduling commute reminder:', error);
      return null;
    }
  }

  /**
   * Schedule a one-shot LOCAL notification firing `secondsBefore` seconds before
   * `arrivalTime`. Powers the "탑승 열차 30초 전 도착 알림".
   *
   * Uses a `{ seconds }` interval trigger (not `{ date }`): when the fire moment
   * is already past (train arriving within `secondsBefore` — Seoul realtime
   * arrivalTime can be 0/near-0) it degrades to an immediate notification
   * (`trigger: null`) instead of rejecting on a past date. Returns the
   * identifier for later cancellation, or null on error. Does NOT gate on
   * permission — the caller requests permission first.
   */
  async scheduleArrivalAlert(
    arrivalTime: Date,
    opts: {
      secondsBefore?: number;
      title?: string;
      body?: string;
      data?: Record<string, unknown>;
    } = {}
  ): Promise<string | null> {
    try {
      const {
        secondsBefore = 30,
        title = '곧 도착',
        body = '승강장으로 이동하세요',
        data = {},
      } = opts;
      const fireAtMs = arrivalTime.getTime() - secondsBefore * 1000;
      const secondsFromNow = Math.round((fireAtMs - Date.now()) / 1000);
      // 과거/임박(<1s) → 즉시 발송(null). 그 외 → N초 후 트리거.
      const trigger: Notifications.NotificationTriggerInput =
        secondsFromNow >= 1
          ? { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: secondsFromNow }
          : null;

      const identifier = await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          data: { type: NotificationType.ARRIVAL_REMINDER, ...data },
          sound: 'default',
        },
        trigger,
      });

      return identifier;
    } catch (error) {
      console.error('Error scheduling arrival alert:', error);
      return null;
    }
  }

  /**
   * Schedule a repeating WEEKLY local notification at a given weekday/time.
   * weekday는 expo 규약(1=일..7=토). 출근 시각 자동 리마인더를 위해 사용.
   * Returns the identifier for later cancellation, or null on error.
   */
  async scheduleWeeklyReminder(
    weekday: number,
    hour: number,
    minute: number,
    title: string,
    body: string,
  ): Promise<string | null> {
    try {
      const identifier = await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          data: { type: NotificationType.COMMUTE_REMINDER },
          sound: 'default',
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday, hour, minute },
      });
      return identifier;
    } catch (error) {
      console.error('Error scheduling weekly reminder:', error);
      return null;
    }
  }

  /**
   * Cancel every WEEKLY commute reminder currently scheduled on the OS queue —
   * including "orphans" whose ids we no longer track (left behind by an earlier
   * reconcile race or app version). Scoped to weekly triggers so it never
   * cancels the ML departure alert, which shares the COMMUTE_REMINDER type but
   * fires on a date trigger. Never throws.
   */
  async cancelScheduledCommuteReminders(): Promise<void> {
    try {
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      for (const request of scheduled) {
        const isCommuteReminder =
          request.content?.data?.type === NotificationType.COMMUTE_REMINDER;
        if (isCommuteReminder && isWeeklyTrigger(request.trigger)) {
          await Notifications.cancelScheduledNotificationAsync(request.identifier);
        }
      }
    } catch (error) {
      console.error('Error cancelling scheduled commute reminders:', error);
    }
  }

  /**
   * Cancel the scheduled ML departure alert(s) — COMMUTE_REMINDER entries on a
   * concrete DATE trigger. Exact complement of
   * {@link cancelScheduledCommuteReminders}: weekly reminders are preserved.
   * 길안내 시작 시 호출 — 사용자가 이미 출발했으므로 오늘 예약된 "출발
   * 알림"은 발사 전에 제거한다. Never throws.
   */
  async cancelScheduledMlDepartureAlerts(): Promise<void> {
    try {
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      for (const request of scheduled) {
        const isCommuteReminder =
          request.content?.data?.type === NotificationType.COMMUTE_REMINDER;
        if (isCommuteReminder && !isWeeklyTrigger(request.trigger)) {
          await Notifications.cancelScheduledNotificationAsync(request.identifier);
        }
      }
    } catch (error) {
      console.error('Error cancelling scheduled ML departure alerts:', error);
    }
  }

  /**
   * Cancel notification by identifier
   */
  async cancelNotification(identifier: string): Promise<void> {
    try {
      await Notifications.cancelScheduledNotificationAsync(identifier);
    } catch (error) {
      console.error('Error canceling notification:', error);
    }
  }

  /**
   * Cancel all notifications
   */
  async cancelAllNotifications(): Promise<void> {
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch (error) {
      console.error('Error canceling all notifications:', error);
    }
  }

  /**
   * Check if notifications should be sent based on user settings
   */
  shouldSendNotification(
    settings: NotificationSettings,
    type: NotificationType,
    currentTime: Date = new Date()
  ): boolean {
    if (!settings.enabled || !this.permissionStatus?.granted) {
      return false;
    }

    // A suspension has to reach the rider at any time, so it skips the silent
    // times below. The on/off settings still apply to it.
    const ignoresSilentTimes = type === NotificationType.EMERGENCY_ALERT;

    // Check quiet hours
    if (settings.quietHours.enabled && !ignoresSilentTimes) {
      const currentHour = currentTime.getHours();
      const currentMinute = currentTime.getMinutes();
      const currentTimeMinutes = currentHour * 60 + currentMinute;

      const [startHour = 0, startMinute = 0] = settings.quietHours.startTime
        .split(':')
        .map(Number);
      const [endHour = 0, endMinute = 0] = settings.quietHours.endTime
        .split(':')
        .map(Number);
      const startTimeMinutes = startHour * 60 + startMinute;
      const endTimeMinutes = endHour * 60 + endMinute;

      // Handle overnight quiet hours
      if (startTimeMinutes > endTimeMinutes) {
        if (currentTimeMinutes >= startTimeMinutes || currentTimeMinutes <= endTimeMinutes) {
          return false;
        }
      } else {
        if (currentTimeMinutes >= startTimeMinutes && currentTimeMinutes <= endTimeMinutes) {
          return false;
        }
      }
    }

    // Check weekdays only setting
    if (settings.weekdaysOnly && !ignoresSilentTimes) {
      const dayOfWeek = currentTime.getDay();
      if (dayOfWeek === 0 || dayOfWeek === 6) { // Sunday or Saturday
        return false;
      }
    }

    // Per-event override gates (Wanted handoff "이벤트별" toggles). These let
    // users silence specific event categories without flipping alertTypes
    // globally. Mappings:
    //   - ARRIVAL_REMINDER ↔ perEventSound.trainArrival (열차 도착)
    //   - DELAY_ALERT      ↔ perEventSound.delayDetected (지연 발생)
    // perEventSound.communityReport has no NotificationType yet (community
    // reports do not flow through this service); reserved for a future
    // notification path.
    if (settings.perEventSound) {
      if (type === NotificationType.ARRIVAL_REMINDER && !settings.perEventSound.trainArrival) {
        return false;
      }
      if (type === NotificationType.DELAY_ALERT && !settings.perEventSound.delayDetected) {
        return false;
      }
    }

    // Check specific alert type settings
    switch (type) {
      case NotificationType.DELAY_ALERT:
        return settings.alertTypes.delays;
      case NotificationType.EMERGENCY_ALERT:
        return settings.alertTypes.suspensions;
      case NotificationType.SERVICE_UPDATE:
        return settings.alertTypes.serviceUpdates;
      default:
        return true;
    }
  }

  /**
   * Resolves with the push token once the request started by the latest
   * initialization settles, or null when there is none.
   */
  async waitForPushToken(): Promise<string | null> {
    return this.pushTokenRequest;
  }

  /**
   * Get current push token. Null until the token request has settled.
   */
  getPushToken(): string | null {
    return this.expoPushToken;
  }

  /**
   * Get permission status
   */
  getPermissionStatus(): Notifications.PermissionResponse | null {
    return this.permissionStatus;
  }

  /**
   * Convert priority to Expo priority
   */
  private convertPriority(priority?: string): Notifications.AndroidNotificationPriority {
    switch (priority) {
      case 'high':
        return Notifications.AndroidNotificationPriority.HIGH;
      case 'low':
        return Notifications.AndroidNotificationPriority.LOW;
      default:
        return Notifications.AndroidNotificationPriority.DEFAULT;
    }
  }

  /**
   * Add notification listener
   */
  addNotificationListener(callback: (notification: Notifications.Notification) => void) {
    return Notifications.addNotificationReceivedListener(callback);
  }

  /**
   * Add notification response listener (when user taps notification)
   */
  addNotificationResponseListener(callback: (response: Notifications.NotificationResponse) => void) {
    return Notifications.addNotificationResponseReceivedListener(callback);
  }
}

// Export singleton instance
export const notificationService = new NotificationService();
export type { NotificationPayload };
