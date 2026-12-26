---
name: notification-system
description: Expo Notifications 기반 푸시 알림 시스템. Use when 도착 리마인더 스케줄링, 장애/지연 알림 발사, quietHours severity override(긴급 장애는 무음 우회), dedup/쿨다운, 알림 권한·preferences(alertTypes·perEventSound) 처리. 단, Seoul API 원시 응답 정규화는 subway-data-processor, 외부 API fetch/rate-limit은 api-integration, 이메일 발송은 emailService 소관.
---

# Notification System Guidelines

## When to Use
- Setting up push notifications
- Scheduling arrival alerts
- Handling notification permissions
- Managing notification preferences

설정 정본은 `app.json` 의 `expo-notifications` 플러그인 항목, 구현 정본은 `src/services/notification/notificationService.ts` 다. `expo-device` 는 쓰지 않는다.

## Core Patterns

### Configure Handler
```typescript
import * as Notifications from 'expo-notifications';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});
```

### Request Permission
```typescript
const requestPermission = async (): Promise<boolean> => {
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
};
```

### Schedule Notification
```typescript
const scheduleArrivalNotification = async (
  stationName: string,
  arrivalTime: number
): Promise<string> => {
  return await Notifications.scheduleNotificationAsync({
    content: {
      title: `Train Arriving Soon!`,
      body: `Your train to ${stationName} arrives in ${arrivalTime} minutes`,
      data: { stationName, arrivalTime },
      sound: true,
    },
    trigger: arrivalTime > 2
      ? { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: (arrivalTime - 2) * 60 }
      : null, // 2분 이하면 즉시
  });
};
```

### Cancel Notification
```typescript
await Notifications.cancelScheduledNotificationAsync(notificationId);
await Notifications.cancelAllScheduledNotificationsAsync();
```

### Send Immediate
```typescript
await Notifications.scheduleNotificationAsync({
  content: { title, body, data },
  trigger: null, // Send immediately
  // Android 채널 지정 + 즉시 발송: trigger: { channelId: 'delay_alerts' }
});
```

## Notification Categories

| Category | Android Importance | Use Case |
|----------|-------------------|----------|
| `delay_alerts`, `emergency_alerts`, `general_notifications` | `notificationService.ts` 의 채널 설정 참조 | 지연, 운행 중단·긴급, 일반 |

> 왜 장애 알림을 따로 다루는가: 장애(운행중단·중대지연)는 이 앱 사용자의 핵심 요구("장애 빠른 정보")다. 도착 알림과 본문 규격·우선순위·묵음 정책이 다르다 — 아래 [Service Disruption Alerts](#service-disruption-alerts-정확성-규격) 참조. **happy-path 도착 알림만 만들고 끝내지 말 것.**

## Service Disruption Alerts (정확성 규격)

장애 알림은 이 도메인의 최저 성숙도이자 사용자 핵심 요구의 정중앙이다. 도착 알림과 **별개의 3가지 규칙**을 반드시 지킨다. 이 셋은 함께 동작한다 — 하나만 구현하면 모순된다.

### (a) quietHours vs 긴급 장애 — severity-gated override

**현재 동작:** `notificationService.shouldSendNotification()` 은 `EMERGENCY_ALERT` 만 quietHours 와 `weekdaysOnly` 를 건너뛴다. 전체 끔(`enabled`), 권한 없음, `alertTypes.suspensions` 끔은 그대로 막는다. 중대지연 예외는 **구현하지 않았다** — 설정 화면이 "방해 금지 시간과 무음 주말에는 지연 알림을 보내지 않아요"라고 안내하므로, 넣으려면 문구와 함께 사용자 결정이 필요하다. `perEventSound` 는 그 뒤에서 지연·도착 알림을 따로 막는다. 노선 상태 → 알림 종류는 `lineAlertType.ts` 한 곳에서 정한다.

**규칙:** quietHours gate에 **심각도 기준 carve-out**을 둔다. "장애는 무조건 override"가 아니다 — 그러면 2분 지연으로 새벽 3시에 깨운다.

| 이벤트 | quietHours override? | 근거 |
|--------|---------------------|------|
| 운행중단/긴급 (`NotificationType.EMERGENCY_ALERT`) | **항상 override** (MAX) | 사용자가 지금 알아야 갈아탄다 |
| 중대지연 (`DELAY_ALERT` && `maxDelayMinutes >= 주요지연 임계`) | override | 통근 불가 수준만 |
| 경미지연 (`DELAY_ALERT` && 임계 미만) | **묵음 유지** | 새벽 스팸 방지 |
| 도착 알림 (`ARRIVAL_REMINDER`) | override 없음 | 묵음 그대로 |

```typescript
// quietHours 차단 직전, 심각도 예외를 먼저 통과시킨다.
const isMajorDisruption =
  type === NotificationType.EMERGENCY_ALERT ||
  (type === NotificationType.DELAY_ALERT &&
    maxDelayMinutes >= MAJOR_DELAY_THRESHOLD_MINUTES);

if (settings.quietHours.enabled && !isMajorDisruption) {
  // ... 기존 overnight 시간대 계산 후 return false
}
// isMajorDisruption이면 quietHours를 건너뛰고 (b)·(c) 게이트로 진행
```

`delayResponseAlertService.ts`는 이미 `MIN_DELAY_THRESHOLD_MINUTES`와 `maxDelayMinutes`로 지연 심각도를 판정한다. 같은 어휘를 재사용하고, override 임계는 그보다 높게(주요 지연) 잡는다.

### (b) 장애/지연 알림 본문 정확성 규격

도착 알림("곧 도착")과 달리, 장애 본문은 **행동 가능한 3요소**를 포함해야 한다. 현 실코드는 일부만 충족 — 강화 대상이다.

| 요소 | 필수 | 현황 |
|------|------|------|
| **영향 노선** | O | `sendDelayAlert`는 `lineName`, `sendEmergencyAlert`는 `affectedLines`를 `data`에만 둠 — 본문 문장에 노출 필요 |
| **지연 분(分)** | O | `sendDelayAlert` body에 `${delayMinutes}분 지연` 있음. `EMERGENCY_ALERT`는 누락 |
| **'대체경로' CTA** | O | **현재 어느 본문에도 없음** — 핵심 갭. 탭하면 대체경로로 이동하는 CTA를 본문/`data.type='disruption'`에 추가 |

```typescript
// 도착(happy-path): body = `${stationName}역에 ${n}분 후 도착합니다.` — CTA 없음
// 장애: 영향 노선 + 지연 분 + 대체경로 CTA를 모두 담는다
body: `${affectedLines.join('·')} ${maxDelayMinutes}분 지연. 대체경로를 확인하세요.`,
data: { type: 'disruption', lineId, affectedLines, action: 'showAlternativeRoute' },
```

탭하면 갈 화면은 `src/navigation/RootNavigator.tsx` 의 파라미터 타입을 확인하고 정한다. `Alerts` 는 파라미터를 받지 않는다.

### (c) 쿨다운/중복억제 — 실재 모듈로 강제

override가 quietHours를 건너뛰더라도 dedup·쿨다운은 **여전히 적용된다**. 그러지 않으면 장애가 이어지는 동안 폴링할 때마다 알림이 간다. 새로 만들지 말고 아래 모듈의 패턴을 쓴다.

| 모듈 (`src/services/notification/`) | 패턴 |
|------|------|
| `delayAlertDedup.ts` | 노선 지연: 새로 지연되거나 상태가 심해질 때만 재알림, 해소되면 초기화 |
| `lineDelayAlert.ts` | 노선 단위 지연·중단 문구 |
| `trainArrivalAlertService.ts` | `alertsSent` 복합키 dedup |
| `currentStationAlertService.ts` | `notificationHistory` + `cooldownMinutes: 30` |
| `delayResponseAlertService.ts` | `session.lastAlert` + `ALERT_COOLDOWN_MINUTES = 30` |

> `notificationOptimizer.ts`는 쿨다운이 **아니다** — lead-time/dismiss-rate **학습** 서비스다. 중복억제를 여기서 찾지 말 것.

**조합 순서:** severity override (a) → dedup/cooldown 통과 (c) → 정확한 본문 (b) → 발송. override는 quietHours만 우회하고, dedup·cooldown은 그대로 통과해야 한다.

## User Preferences Pattern

```typescript
interface NotificationPreferences {
  enabled: boolean;
  arrivalAlerts: boolean;
  serviceDisruptions: boolean;
  reminderMinutes: number;
  quietHours: {
    enabled: boolean;
    startTime: string; // "22:00"
    endTime: string;   // "07:00"
  };
}
```

## Best Practices

1. **Request Permission at Right Time**
   ```tsx
   // ❌ Bad: On app launch
   // ✅ Good: When user enables alerts
   const handleEnableAlerts = async () => {
     const hasPermission = await requestPermission();
     if (hasPermission) { /* enable */ }
   };
   ```

2. **Respect User Preferences**
   - Check `enabled` and `quietHours` before sending
   - Allow granular control (arrivals vs disruptions)
   - **예외**: 긴급 장애(운행중단·중대지연)는 quietHours를 override 한다 — [(a) severity-gated override](#a-quiethours-vs-긴급-장애--severity-gated-override). 경미 지연·도착 알림은 묵음 유지

3. **Clean Up Old Notifications**
   - Cancel outdated scheduled notifications
   - Clear badge when app opens

4. **Handle Notification Taps**
   - Parse `data` from notification
   - Navigate to relevant screen

## Important Notes

- 원격 푸시는 실기기에서 확인한다
- Always clean up listeners in useEffect return
- Use appropriate channels on Android
- Test notification tap handling thoroughly
- Monitor delivery rates in production
