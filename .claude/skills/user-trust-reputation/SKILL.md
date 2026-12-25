---
name: user-trust-reputation
description: "사용자 신뢰도 및 평판 시스템. 신뢰도 점수 관리, 뱃지 시스템, 사기 탐지, 리포트 검증. Use when: (1) 신뢰도 점수 계산/업데이트, (2) 뱃지 획득 조건, (3) 부정행위 탐지, (4) 사용자 평판 표시. 트리거: 신뢰도, trust, 평판, reputation, 뱃지, badge, 사기탐지, fraud, 검증, verification. 단, 지연 제보 저장/조회 자체는 delayReportService(subway-data-processor 인접) 소관이며, 이 스킬은 신뢰도 점수·뱃지·사기탐지 로직에만 해당."
---

# User Trust & Reputation System

## Overview

사용자의 지연 제보 정확도를 기반으로 신뢰도 점수(0-100)를 관리하고, 뱃지를 수여하며, 부정행위를 탐지하는 시스템. 트러스트 프로필은 **AsyncStorage 전용**으로 저장된다 (`userTrustService`는 Firestore에 쓰지 않음).

> **주의 — 미배선(unwired):** `userTrustService`/`fraudDetectionService`는 현재 production 진입점에 연결되어 있지 않다. `DelayReportForm`은 `delayReportService`만 사용한다. 아래 Architecture/통합 코드는 **권장 패턴이며 아직 배선되지 않았다** — 살아있다고 가정해 수정하면 실효가 없다.

## Architecture

```
# 권장 통합 패턴 — 아직 미배선(unwired). 실제 DelayReportForm은 delayReportService만 사용.
DelayReportForm → userTrustService.recordReportSubmission()
                → fraudDetectionService.analyzeReport()
                     ↓
              Firestore: delayReports (status: pending)

# 서버 검증 파이프라인(reportVerification/autoVerifyReports/onDelayReportCreated/
# verifyDelayReport)은 #221에서 제거됨 — processVerification()을 자동 호출하던 서버 경로 없음.
# userTrustService.processVerification()은 여전히 존재하나 수동 호출용.
                ├── 점수 갱신 → TrustLevel 재계산
                ├── 뱃지 확인 → 신규 뱃지 수여
                └── notificationTriggers.onBadgeEarned()
```

## TrustLevel 구조

| Level | 점수 범위 | 한국어 | 색상 | maxPending | 쿨다운 |
|-------|----------|--------|------|------------|--------|
| `new` | 0-19 | 신규 사용자 | `#9E9E9E` | 2 | 5분 |
| `basic` | 20-39 | 일반 사용자 | `#2196F3` | 3 | 2분 |
| `trusted` | 40-59 | 신뢰할 수 있는 사용자 | `#4CAF50` | 5 | 없음 |
| `verified` | 60-79 | 검증된 사용자 | `#FF9800` | 10 | 없음 |
| `expert` | 80-100 | 전문가 | `#9C27B0` | 20 | 없음 |
| `suspended` | < 0 | 이용 정지 | `#F44336` | 0 | 차단 |

```typescript
// src/services/user/userTrustService.ts
export type TrustLevel =
  | 'new' | 'basic' | 'trusted' | 'verified' | 'expert' | 'suspended';
```

신규 사용자 초기 점수는 **10점** (`new` 레벨).

## 점수 변동 규칙

| 이벤트 | 점수 변화 | 비고 |
|--------|----------|------|
| 제보 검증됨 | +5 | `REPORT_VERIFIED` |
| 제보 거부됨 | -10 | `REPORT_REJECTED` |
| 첫 제보 | +2 | `FIRST_REPORT` |
| 연속 3회+ 검증 | +3 (보너스) | `CONSECUTIVE_VERIFIED` |
| 도움됨 투표 | +1 | `HELPFUL_VOTE` (상수만 있고 적용 코드 없음) |
| 스팸 감지 | -20 | `SPAM_DETECTED` |
| 허위 제보 감지 | -30 | `FRAUD_DETECTED` |
| 계정 나이 보너스 | +0.5/월 (max 10) | `ACCOUNT_AGE_BONUS` |

점수 범위: `-100 ~ 100` (Math.max/min 클램핑)

### 점수 업데이트 코드 패턴

```typescript
import { userTrustService } from '@/services/user';

// 제보 제출 시
await userTrustService.recordReportSubmission(userId);

// 검증 결과 처리
const change = await userTrustService.processVerification({
  reportId: 'report-id',
  userId: 'user-id',
  verified: true,
  verifiedBy: 'system', // 'system' | 'admin' | 'community'
  confidence: 0.9,
  reason: 'Matches official data',
  timestamp: new Date(),
});
// change: { previousScore, newScore, change, reason }

// 페널티 적용
const penalty = await userTrustService.applyPenalty(
  userId,
  'fraud', // 'spam' | 'fraud'
  '허위 지연 제보'
);
```

## 뱃지 시스템

| ID | 이름 | 획득 조건 | 아이콘 |
|----|------|----------|--------|
| `first_report` | 첫 제보자 | 첫 번째 제보 제출 | 🎉 |
| `verified_10` | 신뢰할 수 있는 제보자 | 검증된 제보 10건 | ✅ |
| `verified_50` | 베테랑 제보자 | 검증된 제보 50건 | 🏆 |
| `early_reporter` | 신속 제보자 | 공식 발표 전 제보 | ⚡ |
| `consistent` | 꾸준한 제보자 | 30일 연속 정확한 제보 | 📊 |
| `expert` | 전문가 | 신뢰도 80점 달성 | 👑 |

```typescript
// TrustBadge 인터페이스
interface TrustBadge {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly earnedAt: Date;
  readonly icon: string;
}
```

뱃지 수여는 `processVerification()` 내부에서 `checkAndAwardBadges()`를 통해 자동 처리됨. 단 `early_reporter`·`consistent` 는 정의만 있고 수여하는 코드가 없다. `recordReportSubmission()`에서는 `first_report` 뱃지만 처리.

## 사기 탐지 (FraudDetectionService)

### 탐지 규칙

| 플래그 | 심각도 | 점수 | 조건 |
|--------|--------|------|------|
| `rapid_reporting` | medium | +20 | 10분 내 3건 이상 제보 |
| `inconsistent_delay` | high | +25 | 다른 제보 대비 15분+ 차이 |
| `extreme_delay` | medium | +15 | 60분 초과 지연 제보 |
| `repeat_offender` | high | +20 | 3건+ 플래그 & trustScore < 50 |
| `time_anomaly` | low | +10 | 새벽 1-5시 제보 |

### 판정 기준 (fraudScore 합산)

| fraudScore | recommendation | isSuspicious |
|------------|---------------|-------------|
| 0-24 | `accept` | false |
| 25-49 | `review` | true |
| 50+ | `reject` | true |

```typescript
import { fraudDetectionService } from '@/services/delay/fraudDetectionService';

const result = await fraudDetectionService.analyzeReport(report, otherReports);
// result: { isSuspicious, fraudScore, flags, recommendation }

if (result.recommendation === 'reject') {
  await userTrustService.applyPenalty(userId, 'fraud', 'Auto-detected');
}
```

## 제보 제출 권한 (Rate Limiting)

```typescript
const { allowed, reason, cooldownMinutes } = await userTrustService.canSubmitReport(userId);

if (!allowed) {
  Alert.alert('제보 불가', reason);
  return;
}
```

실제로 작동하는 제한은 `firestore.rules` 의 `reportLimits/{uid}` 다 (1시간 5건). 위 `canSubmitReport` 는 미배선이다.

**`canSubmitReport` 의 차단 조건:**
1. `suspended` 레벨 → 완전 차단
2. pending 제보 수 >= maxPending (레벨별 상이) → 대기 필요
3. `new`/`basic` 레벨 쿨다운 미경과 → 시간 대기

## Firebase 저장 구조

### 클라이언트 (AsyncStorage)

| 키 | 내용 |
|----|------|
| `@livemetro:user_trust_profiles` | `Map<userId, UserTrustProfile>` JSON |
| `@livemetro:trust_score_history` | `Map<userId, TrustScoreChange[]>` JSON (최대 100건/user) |
| `@livemetro:fraud_profiles` | `Map<userId, UserFraudProfile>` JSON |

### 서버 (Firestore)

| 컬렉션 | 문서 ID | 주요 필드 |
|--------|---------|----------|
| `user_trust_profiles` | `{userId}` | trustScore, trustLevel, totalReports, verifiedReports, rejectedReports, badges[] **(현재 writer 없음 — `userTrustService`는 AsyncStorage만 씀)** |
| `delayReports` | auto | userId, lineId, stationId, delayMinutes, status, verifiedBy, verifiedAt |

### Cloud Functions (asia-northeast3)

| 함수 | 트리거 | 역할 |
|------|--------|------|
| `onBadgeEarned` | Firestore onUpdate (`user_trust_profiles/{userId}`) | 새 뱃지 → 푸시 알림. **현재 미발화** — `userTrustService`가 `user_trust_profiles`를 Firestore에 쓰지 않아 onUpdate 이벤트가 발생하지 않는다. |

> 서버 측 검증 함수(`verifyDelayReport`/`autoVerifyReports`/`onDelayReportCreated`)는 #221에서 제거됨 — 현재 제보 검증을 호출하는 Cloud Function 없음.

### 자동 검증 (제거됨)

`autoVerifyReports`(5분 스케줄 자동 검증)는 #221에서 서버 검증 파이프라인과 함께 제거되었다. 현재 제보는 클라이언트 `userTrustService` 경로만 거치며, **서버 측 자동 검증은 없다**. 자동 검증을 재도입하려면 Cloud Function을 새로 구현해야 한다.

## 테스트 패턴

```typescript
// jest.mock 패턴
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
}));

// 사용자 정지 테스트
for (let i = 0; i < 5; i++) {
  await userTrustService.applyPenalty(userId, 'fraud', 'violation');
}
const result = await userTrustService.canSubmitReport(userId);
expect(result.allowed).toBe(false);
```

## 관련 파일

| 파일 | 역할 |
|------|------|
| `src/services/user/userTrustService.ts` | 신뢰도 점수/뱃지 관리 핵심 서비스 |
| `src/services/user/index.ts` | 타입/서비스 재Export |
| `src/services/delay/fraudDetectionService.ts` | 부정행위 탐지 엔진 |
| `src/models/user.ts` | User, UserPreferences 모델 (trust 타입은 서비스에 정의) |
| `functions/src/triggers/notificationTriggers.ts` | 뱃지 알림 트리거 (`onBadgeEarned`) |
| `src/services/user/__tests__/userTrustService.test.ts` | Trust 서비스 테스트 |
| `src/services/delay/__tests__/fraudDetectionService.test.ts` | Fraud 서비스 테스트 |

## 주의사항

1. **타입 위치**: `UserTrustProfile`, `TrustLevel`, `TrustBadge`는 `src/models/user.ts`가 아닌 `src/services/user/userTrustService.ts`에 정의됨
2. **이중 저장**: 클라이언트(AsyncStorage)와 서버(Firestore)가 독립적으로 저장 — 동기화 로직은 미구현
3. **싱글톤**: `userTrustService`, `fraudDetectionService` 모두 클래스 인스턴스 싱글톤 Export
4. **초기화**: 첫 호출 시 `initialize()`가 lazy하게 실행 (AsyncStorage 로드)
5. **Immutability**: 모든 인터페이스 필드에 `readonly` 적용, 업데이트 시 spread로 새 객체 생성
6. **히스토리 제한**: 사용자당 최대 100건, 초과 시 오래된 것부터 삭제
