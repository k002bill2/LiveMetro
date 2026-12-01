# QA REPORT — qa-quota-p3 (서울 API 한도 후속 P3 묶음 A·B)

판정: **PASS** (P1·P2 결함 0, P3 관찰 1건)
대상: fix/quota-p3-src, `git diff eb6f37ba..HEAD -- src` (1a781561·82ba0878·59aee240·30ae9e0e)
QA 실행: 2026-12-01 KST, Claude Code QA 레인. 소스·테스트 무수정.

## 수용 기준 표

| # | 기준 | 결과 | 증거 |
|---|------|------|------|
| 1 | A1 판정 함수 경계·KST 계산, 모드 판정, 재렌더 근거 | PASS | `src/utils/serviceEndWindow.ts:23-30` epoch ms+9h → 분 단위(기기 TZ 무관). server 분기는 `isCollectionPausedKst`(`serverFallbackPolicy.ts:23-29`, 60/330분) 위임. `getArrivalSource()`(`arrivalSource.ts`)는 호출마다 env 읽음, 기본 server. `StationDetailScreen.tsx:317`은 렌더마다 `Date.now()` 재판정 — 포커스 중 `setInterval(setNowMs,1000)`(L165-171) 1Hz state tick이 매초 재렌더를 일으키므로 창 진입/이탈은 최대 1초 내 반영(주석의 "30초 refetch"보다 1Hz tick이 실제 근거). 비포커스 시 tick 정지되나 포커스 복귀 시 즉시 setNowMs. 경계 테스트 `serviceEndWindow.test.ts:10-24`(0:59/1:00/5:29/5:30) |
| 2 | 직접 모드 02~05 불변 + 기존 테스트 경계 이동 정당성 | PASS | direct = [120,300)분 = [02:00,05:00) — 구 `getHours() 2..4`와 동치(TZ만 KST 고정). `StationDetailScreen.test.tsx:24`에서 server 모드 고정 후 05:00→05:30 이동은 server 창 종료 경계라 정당. direct 경계는 serviceEndWindow.test가 고정(1:00·1:59·5:00·5:29 false) |
| 3 | A2 `lastUpdated: null` 소비처 null-safe | PASS | `rg lastUpdated src` 전수: ArrivalInfo 소비처 = useRealtimeTrains:142, useRouteSearch:85, dataManager:224·314·89·340, trainArrivalAlertService:429, cache 복원 arrivalService:838 — 모두 `?.`/`??`/삼항 처리. null이 들어가는 경로는 `arrivalService.ts:439` 정지창 빈 결과뿐(arrivals=[]) → `?? new Date()` 앵커는 map/for 대상이 없어 산술 무영향. dataManager:89/340은 null을 `RealtimeTrainData.lastUpdated`(Date\|null)로 전달 → useRealtimeTrains state 타입이 원래 Date\|null(L33). 이 빈 결과는 캐시 저장 안 됨(L440 즉시 return, dataManager는 trains>0만 저장). 캐시 복원은 null 보존. 테스트 fallbackGuard.test:76-98 |
| 4 | B1 리스너 cleanup·mock 영향·루트 1회 등록 | PASS | `userActivity.ts:77-83` keyboardSubscription.remove() cleanup. 등록처는 `App.tsx:125` `useEffect(() => startUserActivityTracking(), [])` 1곳. 테스트 userActivity.test:101은 `jest.spyOn(Keyboard,'addListener')`로 국소 mock — 전역 setup 무변경 |
| 5 | B2 가드 판정 일관성 + 테스트가 가드를 실제 검증 | PASS (P3 관찰 1) | Mutation: scratch 복사본에서 3개 파일의 `if (shouldSkipBackgroundPoll()) return;` 삭제 → `-t "tick guard"` 9건 중 **6 failed / 3 passed**(실패=background·idle skip 케이스 6, 통과=active 실행 케이스 3 — 기대대로). 로그 `logs/mutation-b2.log` 대신 아래 명령 결과 기록. 복사본 삭제 후 `git status --short` 비어 있음. 판정 방식 차이는 P3-1 참고 |
| 6 | 금지 경로 무변경 | PASS | `git diff --name-only eb6f37ba..HEAD -- functions firestore.rules docs/realtime-arrival-contract.md src/services/firebase .github` → 출력 없음 |
| 7 | 프로젝트 규칙 | PASS | error-handling: 서비스 throw 추가 없음. subscription-cleanup: Keyboard 리스너 해제, 기존 interval clear 유지. seoul-api-limits: 폴링 간격 불변(60s), 호출 감소 방향만. typescript-strict: `any` 추가 없음, `as unknown as NodeJS.Timeout`은 기존 코드 |

## 결함

- **[P3] `src/services/activity/userActivity.ts:92-93` — `shouldSkipBackgroundPoll`의 AppState 판정이 #451 폴러와 다름**
  - 현상: `AppState.currentState !== 'active'`로 판정 → `'inactive'`·`'unknown'`도 skip. 반면 `useDelayDetection.ts:233-249`("'inactive'는 무시 — arrivalService와 같은 규칙"), `useTrainPositions.ts:246`, `arrivalService.ts:762`(`=== 'background'`)는 background만 정지.
  - 근거: 위 코드 인용(grep `AppState.currentState`).
  - 영향: iOS 제어센터/알림센터 끌어내림·전화 수신 중 등 'inactive' 동안 60초 tick 1회가 건너뛰어짐 → 지연 알림 최대 60초 늦어질 수 있음. 한도 절약 방향이라 데이터·안전 위험 없음. 'unknown'은 앱 시작 직후뿐이고 첫 tick이 60초 후라 사실상 무영향. 이전 QA의 "AppState 판정 방식 불일치" P3와 같은 계열이 새 헬퍼에 그대로 남음.
  - 권고: 의도적이면 헬퍼 JSDoc에 "inactive도 skip(보수적)" 명시, 아니면 `=== 'background'`로 통일. 어느 쪽이든 'inactive' 케이스 테스트 1건 추가.

(관찰·결함 아님) `StationDetailScreen.tsx:316` 주석 "30초 refetch가 재렌더를 일으킨다"보다 실제 근거는 1Hz `nowMs` tick — 동작엔 영향 없음.

## 실행한 명령과 결과
1. `CI=1 npx jest --watchman=false --silent --maxWorkers=2 src/utils src/services/activity src/services/arrival src/screens/station src/hooks/__tests__/useNotifications.test.ts src/services/notification/__tests__/integratedAlertService.test.ts src/services/monitoring src/services/data` → **Test Suites 56 passed / Tests 1037 passed, 1 skipped / EXIT=0** (로그 `logs/jest.log`, 미커밋)
2. Mutation(B2, scratch `~/.hermes/profiles/jarvis/cache/scratch/qa-mut-quota-p3`, sandbox off): 가드 3줄 삭제 후 `npx jest ... -t "tick guard"` → **Test Suites 3 failed, Tests 6 failed / 3 passed / 79 skipped**. 복사본 `rm -rf` 확인(ls: No such file), worktree `git status --short` 빈 출력.
3. 금지 경로 diff: 출력 없음.
4. 정적 검토: `rg -n lastUpdated src`, `rg -n "AppState.currentState|isUserIdle|shouldSkipBackgroundPoll" src`, `rg startUserActivityTracking`.

검증: 위 1~4 실행. 전체 jest·tsc·eslint는 브리프 지시대로 재실행하지 않음(Jarvis gate of record: tsc 0, eslint 0, 7232 passed — 본 QA가 재확인한 수치 아님). 실기기·시뮬레이터에서 01:00~05:30 KST 실제 화면은 미검증.
위험·영향 범위: 본 QA는 문서만 추가. 대상 변경이 틀릴 경우 영향 = 역 상세 빈 상태 문구·재시도 버튼 노출(01:00~05:30 KST), 도착 ETA 앵커(정지창 빈 결과 한정), 지연 알림/통합 알림/헬스체크 60초 tick 빈도.
되돌리는 법: 이 REPORT 커밋 `git revert <본 커밋 SHA>`. 대상 변경 자체는 1a781561·59aee240·30ae9e0e revert.

사용 스킬:
- 없음(로드 생략) — 기능은 순수 로직·단위 테스트 범위이고 기기 실행이 브리프에 없어 mobile-service-qa/verification 미사용. 원칙(prove-it-works: 각 PASS에 명령/코드 근거)은 규칙대로 적용.

미검증:
- 실기기/시뮬레이터 런타임(정지창 시간대 실제 화면, iOS 'inactive' 중 tick 동작) — 브리프 범위 외·장치 미기동.
- 전체 jest·tsc·eslint 재실행 — 브리프가 금지.
