# Firebase Architecture — Service Layer · Caching · Security · Ops

Firebase 통합의 상위 구조 결정 가이드. SKILL.md의 "When to use this skill"에서 캐싱·보안·서비스 계층 결정이 필요할 때 이 파일을 참조한다.

## 1. Service Layer Pattern (Module Instance)

LiveMetro의 모든 Firebase 접근은 service 클래스의 단일 모듈 인스턴스를 거친다. 직접 firestore 호출 금지. (getInstance 싱글톤 보일러플레이트는 쓰지 않는다 — 파일 끝에서 `new`로 한 번 인스턴스화해 export.)

```typescript
class TrainService {
  private unsubscribeCallbacks: Map<string, () => void> = new Map();

  async getStationsByLine(lineId: string): Promise<Station[]> {
    // Implementation
  }

  subscribeToTrainUpdates(
    stationId: string,
    callback: (trains: Train[]) => void
  ): () => void {
    // Implementation with cleanup
  }
}

export const trainService = new TrainService();
```

## 2. Multi-tier Fallback (캐싱 전략)

실시간 도착은 `arrivalService.getArrivals(stationName)` 을 거친다. 순서는 서버가 수집한 Firestore 캐시 → Seoul API 직접 호출 → AsyncStorage 이며, 정본은 `src/services/arrival/arrivalSource.ts` 다. 새 폴백을 따로 만들지 않는다.

## 3. Firestore Security Rules

정본은 `firestore.rules` 다. 공용 데이터도 로그인한 사용자만 읽고, 클라이언트는 쓰지 못한다. `users` 는 create·update 에서 보호 필드를 검사하고 delete 를 금지한다. 예제를 베끼지 말고 해당 파일의 기존 패턴을 따른다.

> Rules 변경 시 `npm run test:rules` (에뮬레이터 실행 포함) 통과 필수.

## 4. Batch Operations

여러 문서 동시 쓰기는 반드시 `writeBatch` 사용 — atomic guarantee + 트래픽 절감.

```typescript
import { writeBatch } from 'firebase/firestore';

const batch = writeBatch(firestore);
batch.set(docRef1, data1);
batch.update(docRef2, data2);
await batch.commit();
```

## 5. Offline Persistence

이 앱은 `getFirestore(app)` 만 쓰므로 디스크에 남는 Firestore 캐시가 없다. 재시작 뒤에도 필요한 데이터는 AsyncStorage 에 따로 저장한다.

## Common Pitfalls (PR 차단 사유)

| 패턴 | 결과 | 대체 |
|------|------|------|
| 구독 cleanup 누락 | 메모리 누수 | `useEffect` return + `unsubscribe()` |
| 인덱스 없는 쿼리 | 슬로우 + Firebase 콘솔 경고 | `where + orderBy` 조합 검증 후 `firestore.indexes.json` 등록 |
| 클라이언트에 Firebase config 노출 | 보안 사고 | `.env`로 분리 + Rules로 권한 통제 |
| permission-denied 미처리 | 사용자 혼란 | catch 후 `console.error` + 빈 배열(`[]`)/`null` 반환 (`references/patterns.md` §4) |
| 페이지네이션 없이 컬렉션 전체 fetch | 비용 폭증 | `limit + startAfter` 강제 |
