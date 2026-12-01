# REPORT — fix-server-mode-fallback-guard

상태: 구현·검증 완료 (push 없음). 브랜치 fix/server-mode-fallback-guard, base c6e6414e.
선택: ★서브에이전트 분할 안 함(변경 4파일·순차 의존 — 정책 모듈과 serverArrivalSource 타입이 양 경로 공통이라 분할 시 재적재 비용이 더 큼).

## 변경 파일
- 신규 `src/services/arrival/serverFallbackPolicy.ts` — KST [01:00, 05:30) 정지창(`isCollectionPausedKst`, 상수 60/330분, schedule.ts 주석 참조), 6시간 메모리 negative cache(`createStationMissingCache`).
- `src/services/arrival/serverArrivalSource.ts` — 버킷 문서는 읽혔으나 역 키가 없으면 `null` 대신 `{ stationMissing: true, fetchedAt }`(`ServerStationMissing`) 반환. 문서 없음·행 전부 불량·읽기 실패는 기존대로 null.
- `src/services/arrival/arrivalService.ts` — `fetchArrivals`: 신선 행 → 서버, 아니면 서버 모드에서 (a) 정지창이면 빈 도착(createEmptyArrivalInfo, 에러 없음), (b) 신선 버킷+역 키 없음+negative cache 유효면 빈 도착, 그 외 직접 조회. 역 키 없음 상태에서 직접 결과가 `[]`(INFO-200은 seoulSubwayApi가 [] 반환)면 6시간 mark. 행이 오면 mark 안 함.
- `src/hooks/useTrainPositions.ts` — `applyCollectionPause`: 서버 모드+정지창이면 빈 위치·error null·loading false, 직접 호출 없음. syncPositions·refetch·refetchGuarded 세 경로 모두 적용.
- 테스트: 신규 `serverFallbackPolicy.test.ts`, `arrivalService.fallbackGuard.test.ts`, `useTrainPositions.fallbackGuard.test.ts`; 수정 `serverArrivalSource.test.ts`(역 키 없음 → marker 기대), `arrivalService.server.test.ts`·`useTrainPositions.server.test.ts`(실시계 사용 → 정지창 false 고정 mock, KST 01~05:30 CI 실행 시 오탐 방지).

## 수용 기준
- [x] 서버 모드 + KST 02:00 + 서버 null → getRealtimeArrival 0회, 빈 도착, throwOnError에도 에러 없음
- [x] 서버 모드 + KST 02:00 → getRealtimePosition 0회 (stale·missing 문서, 30s 틱 4회, refetch 포함)
- [x] 서버 모드 + KST 12:00 + 오래됨 → 직접 1회 (arrival·positions 둘 다)
- [x] 신선 버킷 + 역 키 없음 + 빈 결과 → 1회 후 6h-1ms까지 0회, 6h에 1회
- [x] 같은 조건 직접 결과 행 반환 → 다음 폴링(31초 후) 직접 재조회
- [x] 직접 모드 + KST 02:00 → 직접 조회 (arrival·positions)
- [x] 경계 00:59(1회)/01:00(0)/05:29(0)/05:30(1) — 서비스 테스트 + 정책 단위 테스트
- [x] RED 먼저 — `logs/red.log` (3 suites FAIL, 5 failed / 13; 정책 모듈 미존재)

## 검증 (worktree에서 실행)
- `npm run type-check` → EXIT=0 (`logs/type-check.log`)
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 10파일>` → EXIT=0 (`logs/eslint.log`)
- `CI=1 npx jest --watchman=false --silent src/services/arrival src/hooks` → EXIT=0, Test Suites 61 passed, Tests 1024 passed (`logs/jest-targeted.log`)
- 전체 `CI=1 npx jest --watchman=false --silent --maxWorkers=2` → EXIT=0, Test Suites 401 passed / 1 skipped (402), Tests 7214 passed / 25 skipped (7239) (`logs/jest-full.log`)
- 미검증: 실기기·실제 KST 새벽 시간대 동작, Firestore 실데이터에서 역 키 없음 빈도.

검증: 위 4개 명령 실행(결과 위). 실기기·운영 Firestore 미검증.
위험·영향 범위: 서버 모드 도착/열차 위치. 정지창 판정이 틀리면 새벽에 빈 화면(직접 조회 안 함)이 되거나 반대로 직접 조회가 남는다. 역 키 없음 negative cache가 과하게 걸리면 해당 역이 최대 6시간(앱 재시작 전까지) 빈 도착으로 보인다 — 직접 결과가 비었을 때만 걸리므로 행이 있는 역에는 영향 없음. 서버가 다시 그 역 키를 신선하게 가지면 서버 경로가 우선이라 즉시 해소. ServerStationCallback 타입이 확장됨(사용처는 arrivalService 1곳뿐 확인).
되돌리는 법: `git revert b1ca1bb6 608aea69` (또는 직접 모드 kill switch `EXPO_PUBLIC_ARRIVAL_SOURCE=direct` — 이 경우 가드 전체 비활성).

사용 스킬: 없음 — 15분 예산상 스킬 로드 생략, TDD(RED→GREEN)·blast-radius(호출처 rg 확인: subscribeServerStation/fetchServerStation는 arrivalService만 사용) 절차는 수동 적용.
테스트: 신규 3파일(정책 11 케이스, arrivalService 9, useTrainPositions 3) + 기존 3파일 수정. RED: logs/red.log 5 failed → GREEN: logs/green-targeted.log 181 passed / jest-targeted 1024 passed.
기존 실패: 없음 (전체 jest EXIT=0)
서브에이전트: 사용 안 함(위 선택 사유).

## 계약 문서 반영 제안 (docs/realtime-arrival-contract.md — 수정하지 않음)
1. 「클라이언트 fallback」 절: "서버 데이터가 없거나 오래되면 직접 조회"에 예외 2개 추가 — (a) KST [01:00, 05:30) 수집 정지창에는 서버 모드에서 직접 조회하지 않고 빈 결과(도착·위치 모두), 값은 functions/src/services/realtimeArrival/schedule.ts와 동일해야 함(클라이언트 사본: src/services/arrival/serverFallbackPolicy.ts). (b) 신선 버킷에 역 키가 없고 직접 결과가 빈 배열/INFO-200이면 해당 역 직접 조회 6시간 억제(메모리, 앱 재시작 시 초기화).
2. 「역 키 없음」 의미 명시: 버킷 문서가 신선한데 키가 없는 것은 "수집기가 그 역 행을 받지 못함"이며 '오래됨/읽기 실패'와 구분된다.
3. 정지창 상수 변경 시 schedule.ts와 serverFallbackPolicy.ts를 함께 바꾼다는 동기화 규칙.

## 확인 필요
- `extractStation`이 `stations` 맵 자체가 없는(그러나 fetchedAt 유효) 문서도 station-missing으로 본다(이전엔 null). 직접 결과가 빈 역만 6h 억제되므로 위험은 낮지만 의미가 넓어졌다.
- 역 키가 `[]`로 존재하면 여전히 null(오래됨 취급) → 낮 시간에 폴링마다 직접 조회. 수집기가 빈 배열을 쓰는지 계약 확인 필요.
- REPORT 초안을 구현 전에 먼저 쓰라는 규칙은 지키지 못함(구현 후 작성).
- 정지창 직후(05:30~05:32) 첫 수집 전에는 버킷이 오래돼 낮 fallback 규칙이 적용되어 직접 조회가 잠깐 발생할 수 있음(범위 3 "변경 없음"에 따름).
