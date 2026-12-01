# REPORT — qa-fallback-guard (서버 모드 직접 조회 가드 독립 검증)

판정: **PASS** (결함 P1·P2 0건, P3 2건 — 머지 차단 사유 아님)
범위: `git diff c6e6414e..HEAD -- src` (608aea69, b1ca1bb6), worktree fix/server-mode-fallback-guard. 소스·테스트 무수정.

## 수용 기준 표
| # | 항목 | 결과 | 근거 |
|---|------|------|------|
| 1 | 정지창 상수 = schedule.ts night, KST 변환 기기 TZ 무관 | PASS | schedule.ts `isNight`: `mod >= at(1,0) && mod < at(5,30)` = [60, 330). serverFallbackPolicy.ts:23-30 동일 상수·동일 반열림 경계. 변환은 `(nowMs + 9h)/60000 % 1440` — epoch 산술만 사용, `getHours` 없음 → 기기 TZ 무관. 단위 테스트가 00:59/01:00/05:29/05:30 고정(serverFallbackPolicy.test.ts) |
| 2 | 정지창 사용자 영향 | PASS(위험 기재) | 아래 「정지창 UX 추적」 |
| 3 | `ServerStationResult` 사용처 전수 처리 | PASS | rg 결과 사용처는 arrivalService.ts 1파일뿐(15·18·19·161·462-480·518·552). handleServerSnapshot(:552)은 marker를 serverSnapshots에 저장만 하고 `freshSnapshot`(:480)이 marker→null이라 notifySubscribers에 도달하지 않음. readServerStation(:462)은 marker를 fetchArrivals로 넘겨 `isServerStationMissing && isFresh`로 판정 |
| 4 | negative cache | PASS | 직접 결과 행>0이면 mark 안 함(:440 `rows.length === 0` 조건). 서버가 그 역 키를 신선하게 가지면 fetchArrivals가 freshSnapshot 경로를 먼저 타서 억제 검사 자체를 거치지 않음(:430-432). 버킷이 오래되면 stationMissing=false → 억제 무시하고 직접 조회(낮 fallback 유지). 메모리: Map<역명, ms>, 키 상한=조회한 역 수(~600, 역명 표기 변형 '강남'/'강남역'은 별 키지만 무해), 만료 시 isSuppressed에서 delete |
| 5 | REPORT 「확인 필요」 4항목 | 판정 완료 | 아래 |
| 6 | 기존 테스트 변경 3건 정당성 | PASS | serverArrivalSource.test.ts:127 — 계약이 의도적으로 바뀜(키 없음→marker), 문서 없음은 여전히 null 단언 유지 → 정당. arrivalService.server / useTrainPositions.server — 실시계 사용 테스트를 정지창 false로 고정하는 `requireActual` 부분 mock. 정지창 동작은 별도 fallbackGuard 테스트가 검증하므로 커버리지 손실 아님, KST 새벽 CI 오탐 방지로 정당 |
| 7 | 프로젝트 규칙 | PASS | error-handling: 신규 throw 없음, 정지창·억제는 빈 ArrivalInfo/빈 위치+error null 반환. subscription-cleanup: 신규 구독·타이머 없음(useCallback만 추가, deps 배열 갱신 확인). seoul-api-limits: 호출 감소 방향만, 30초 간격·inflight 공유 경로(fetchShared) 불변 |
| — | 지정 jest | PASS | 아래 검증 |

## 정지창 UX 추적 (항목 2)
- 경로: fetchArrivals → `createEmptyArrivalInfo`(arrivals [], source 'cache') → 예외 아님 → getArrivals `throwOnError`여도 catch로 안 감 → StationDetailScreen.tsx:527 빈 상태 패널 「현재 운행 중인 열차가 없습니다」(Moon 아이콘). 오류 UI 아님.
- 시간표: StationTimetableSection(첫차·막차)은 별도 컴포넌트로 실시간 도착 빈 상태와 독립 — 공존(코드상, 렌더 미검증).
- 01:00 전환: 00:58 수집분은 SERVER_FRESHNESS_MS 180s로 ~01:01까지 신선 → 그때까지 서버 데이터 표시, 이후 빈 도착.
- **막차 위험**: StationDetailScreen.tsx:55 주석 자체가 "막차 ≤ 01:00(자정 후 약간)"이라 기술. 노선 종착 구간에서 01:00~01:30 사이 도착하는 막차가 있으면 서버 모드에서는 더 이상 보이지 않는다(이전엔 01:03 이후 직접 fallback으로 보였음). 판단: 수집기 자체가 01:00에 멈추는 설계의 연장선이고 공유 일일 한도 보호가 의도라 **결함 아닌 허용된 위험**. 완화는 시간표 막차 표기. 실제 막차 시각 데이터 대조는 미검증.

## 결함
- [P3] src/screens/station/StationDetailScreen.tsx:63 — 정지창 01:00–01:59·05:00–05:29에 빈 상태 부문구가 「잠시 후 다시 확인해주세요」로 나옴 / 근거: `isOperatingEndHours`는 2≤h<5만 "운행 종료 시간대"로 보며 새 정지창 [01:00,05:30)과 불일치, 또 `getHours()`는 기기 TZ 의존(기존 코드) / 영향: 이 구간엔 다시 확인해도 정지창이 끝날 때까지 결과가 안 바뀌어 안내가 오도적. 「다시 불러오기」(:545) 탭도 억제되어 효과 없음 / 권고: 후속으로 화면 휴리스틱을 `isCollectionPausedKst`(서버 모드)와 맞추거나 문구 조정. 이번 diff 범위 밖이라 후속.
- [P3] src/services/arrival/arrivalService.ts:435 — 정지창에 `useTrainPositions`는 `lastUpdated: null`, 도착은 `lastUpdated: new Date()`로 두 경로 표기가 다름 / 영향: 도착 화면 "업데이트 시각"이 새벽에도 현재 시각으로 갱신되어 실데이터처럼 보일 수 있음(source 'cache'로는 구분 가능) / 권고: 후속 정리. 기능 결함 아님.

## REPORT 「확인 필요」 4항목 판정
1. `stations` 맵 자체 없음 → station-missing: **허용**. 수집기는 `stations: grouped.get(id) ?? {}`(functions/src/services/realtimeArrival/collector.ts:93)로 항상 맵을 쓰므로 실데이터에선 빈 맵={} 경우가 같은 의미. 억제는 직접 결과가 비었을 때만이라 위험 낮음.
2. 역 키가 `[]`로 존재 → null(낮 매 폴링 직접): **허용(실발생 없음)**. 같은 collector.ts:93이 행 있는 역만 그룹핑하므로 `[]` 키는 생성되지 않음. 계약 문서에 "빈 역은 키 생략" 명시는 후속 권고.
3. REPORT 선작성 규칙 미준수: **허용(절차 사항)** — 코드 품질 무관, 기록됨.
4. 05:30~05:32 첫 수집 전 직접 조회: **허용** — 낮 fallback 규칙 불변이 의도(BRIEF 유지 항목). 최대 1~2폴링/활성 화면.

## 검증
- `CI=1 npx jest --watchman=false --silent src/services/arrival src/hooks/__tests__/useTrainPositions.fallbackGuard.test.ts src/hooks/__tests__/useTrainPositions.server.test.ts` → EXIT=0, Test Suites 12 passed/12, Tests 167 passed/167 (로그 logs/jest.log, 미커밋).
- 코드 추적: rg 사용처, schedule.ts 대조, StationDetailScreen 빈 상태, collector.ts 쓰기 형태.
- 미검증: 전체 jest(BRIEF 지시로 생략 — Jarvis gate of record), tsc/eslint(재실행 안 함), 실기기·실제 KST 새벽 렌더, 운영 Firestore 역 키 누락 빈도, 실제 막차 시각 대조, 뮤테이션 검사(시간 예산상 생략).

위험·영향 범위: 서버 모드의 도착·열차 위치. 정지창 판정 오류 시 새벽 빈 화면 또는 직접 조회 잔존, negative cache 과적용 시 해당 역이 앱 재시작 전 최대 6h 빈 도착. 이 QA는 문서만 추가 — 앱 동작 영향 없음.
되돌리는 법: 이 REPORT 커밋 revert(`git revert <이 커밋 SHA>`). 대상 변경은 `git revert b1ca1bb6 608aea69` 또는 `EXPO_PUBLIC_ARRIVAL_SOURCE=direct`.

사용 스킬: 없음 — 단일 범위 코드 추적+지정 jest 1회라 라우팅 표의 해당 스킬(브라우저·모바일·liveness)이 필요 없음, prove-it-works 원칙(각 PASS에 명령/줄 근거)은 수동 적용.
서브에이전트: 사용 안 함(BRIEF: 불필요).
