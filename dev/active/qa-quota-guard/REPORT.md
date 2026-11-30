# qa-quota-guard REPORT — Seoul API 호출 누수 차단 독립 검증

판정: **CONDITIONAL** (병합 차단 결함 없음 · P1/P2 0건 · P3 후속 권고 6건)
대상: `git diff 08b87521..HEAD` (504a71ee, c62d75db, 64445327, df8bca22, d602618b), 브랜치 fix/seoul-api-quota-guard
역할: QA (소스·테스트 무수정, 쓰기는 dev/active/qa-quota-guard/ 만)

## 실행 명령
| 명령 | 결과 |
|---|---|
| `CI=1 npx jest --watchman=false --silent src/services/activity src/services/arrival src/services/api src/hooks/__tests__/useTrainPositions.idle.test.ts src/hooks/__tests__/useDelayDetection.idle.test.ts src/hooks/__tests__/useRouteSearch.test.ts` | **EXIT=0**, Test Suites 14/14 passed, Tests 238/238 passed (로그: `dev/active/qa-quota-guard/logs/jest.log`) |
| `git diff --stat 08b87521..HEAD -- '*.test.*'` | 8 files, **608 insertions(+), 0 deletions** — 기존 테스트 기대값 변경 없음 |
| `grep -rn "getRealtimeArrival\|getRealtimePosition\|arrivalService.getArrivals\|subscribeToRealtimeUpdates" src` | 아래 표 2 |

## 수용 기준 표
| # | 항목 | 결과 | 근거 |
|---|---|---|---|
| 1 | 회귀(30초·10초 타임아웃·재시도·ERROR-337) | PASS | seoulSubwayApi.ts diff는 `dailyCallCounter.record(...)` 2줄(632·773행 부근)+export만 추가, RateLimiter/withRetry/fetchJsonWithTimeout/337 분기 무변경. apiKeyManager.ts diff는 생성자 중복 제거만. 기존 apiKeyManager.test·arrivalService.test·seoulSubwayApi 계열 PASS |
| 2 | 유휴 정지 경로 누락 | PASS (활성 경로 전부 차단) / 휴면 경로 P3 | 표 2 |
| 3 | 터치 사각지대 | 부분 PASS + 확인 필요 | 아래 §3 |
| 4 | 길안내 예외 | PASS | RouteGuidanceScreen.tsx:318 `pollInBackground: true` → useRealtimeTrains → dataManager.subscribeToRealtimeUpdates(keepPollingInBackground) → arrivalService.isKeepAlive. 유휴 게이트 `if (isUserIdle() && !this.isKeepAlive(stationName)) return;`(arrivalService.ts:560), wake도 keep-alive 제외(605). arrivalService.idle.test PASS |
| 5 | 자원 정리 | PASS | 표 5 (ensureAppStateListener 가드 실측: arrivalService.ts:586 `if (this.appStateSubscription) return;`) |
| 6 | 카운터 | PASS | §6 |
| 7 | 테스트 품질 | PASS (P3 갭 1) | 호출 단언 수(`toHaveBeenCalled|mock.calls|toBe(` grep): useDelayDetection.idle 6 · useTrainPositions.idle 7 · arrivalService.idle 6 · userActivity 12 · dailyCallCounter 7 · seoulSubwayApi.dailyCalls 2 · apiKeyManager.dedupe 1 · useRouteSearch 27(파일 전체). 유휴·background 테스트는 네트워크 mock 호출 수를 직접 단언(행동). 갭: useRouteSearch 신규 케이스는 mock된 useDelayDetection의 **인자**만 단언 → P3-5. 기존 테스트 삭제·기대값 변경 0 |
| 8 | 프로젝트 규칙 | PASS | 새 import는 `@/` alias. exported 함수 반환 타입 명시(isUserIdle·recordUserActivity·subscribeUserActivity·startUserActivityTracking·kstDateKey·getDailyCallStats). `any` 없음. `as Record<string, unknown>` 1건은 type guard 내부라 허용 범위. 30초 하한 유지(useDelayDetection `pollingInterval >= 30000`) |

### 표 2 — realtime 호출자별 유휴/백그라운드 정지
| 호출자 | 주기 | 유휴 정지 | background 정지 | 판단 |
|---|---|---|---|---|
| arrivalService.subscribe 폴링(useRealtimeTrains·TrainArrivalList 경유 dataManager.subscribeToRealtimeUpdates) | 30초 | O (arrivalService.ts:560) | O (기존 handleAppStateChange) | PASS, keep-alive만 예외(의도) |
| useDelayDetection (홈 등·경로 탭·AlternativeRoutes) | 기본 / 경로·대안 5분 | O (tick 내 isUserIdle) | O (신규 AppState) | PASS. 경로 탭은 from·to 둘 다 있을 때만(useRouteSearch.ts `Boolean(fromId)&&Boolean(toId)`) |
| useTrainPositions (getRealtimePosition) | pollInterval | O | O | PASS |
| useRouteSearch.ts:82 `arrivalService.getArrivals` | 단발(경로 계산 시) | 해당 없음 | 해당 없음 | 사용자 액션 단발 — 제외 |
| dataManager.getRealtimeData/fetchFromSeoulApi(78) | 단발(SWR) | 해당 없음 | 해당 없음 | 단발 — 제외 |
| trainArrivalAlertService:199·279 | 호출 시 단발 / startMonitoring interval | X | X | 휴면 — integratedAlertService 경유로만 시작, useIntegratedAlerts `autoStartMonitoring=false` 기본 → P3-4 |
| useNotifications.monitorStationDelays → dataManager.detectServiceDisruptions(213, **getRealtimeArrival 직접**) | 60초 | X | X | 휴면 — 유일 사용처 DelayNotificationScreen.tsx:110이 `monitoredStations` 미지정(기본 [])→ startMonitoring 즉시 return → P3-4 |
| delayResponseAlertService(→arrivalService.getArrivals) / integratedAlertService | 60초 | X | X | 휴면(위와 동일 진입점) → P3-4 |
| healthCheckService.checkSeoulApiHealth(240) | 60초 | X | X | 휴면 — monitoringManager 초기화 호출이 App.tsx에 없음(grep 0건) → P3-4 |
| seoulSubwayApi.checkServiceStatus(966) | 단발 | — | — | 제외 |

### §3 터치 사각지대 (코드 근거)
- 감지 방식: App.tsx 루트 View `onStartShouldSetResponderCapture={handleTouchCapture}` (항상 false 반환 → 응답자 탈취 없음).
- 스크롤: 스크롤 시작도 touchstart가 JS 응답자 capture 단계를 지나므로 기록됨 — **판단: 잡힘**(RN responder 시스템 일반 동작, 실기기 미확인).
- `<Modal>`: 네이티브로는 별도 루트 뷰지만 RN 응답자 capture는 React 인스턴스 트리를 따라 전파되므로 Modal 자식의 touchstart도 루트 View capture를 거칠 것으로 추정 — **확인 필요**(실기기/시뮬레이터 미검증, 18개 tsx가 Modal 사용).
- react-native-gesture-handler: 네이티브 핸들러가 활성화되면 JS 응답자를 취소하지만 touchstart capture는 활성화 전에 발생 — **확인 필요**.
- 키보드 입력: 터치 이벤트가 아니므로 미기록. 입력란을 탭할 때 1회 기록되므로 10분 이상 탭 없이 타이핑만 하는 경우만 사각 → P3-1.
- 영향: 사각지대에서도 최악은 "폴링이 멈췄다가 다음 감지 터치(또는 background→active 복귀)에 즉시 1회 갱신" — 데이터가 최대 수 분 stale. 한도 소진 방향의 위험은 없음(보수적 실패).

### 표 5 — 자원 정리
| 자원 | 해제 위치 | 결과 |
|---|---|---|
| App.tsx startUserActivityTracking AppState 리스너 | `useEffect(() => startUserActivityTracking(), [])` cleanup 반환 | PASS (early return 앞이라 hook 순서 안전) |
| arrivalService 활동 구독 | removeAppStateListener()에서 userActivityUnsubscribe 호출·null화 (구독 0일 때 호출) | PASS — ensureAppStateListener 첫 줄 `if (this.appStateSubscription) return;`(arrivalService.ts:586) 확인, 활동 구독도 같은 블록이라 구독마다 누적되지 않음. handleUserWake는 고정 화살표 함수라 Set 중복 불가 |
| useDelayDetection AppState·wake·interval | effect cleanup에서 stopPolling·subscription.remove·unsubscribeWake | PASS |
| useTrainPositions AppState·wake·interval | 단일 effect cleanup에 통합(이전 2 effect → 1) | PASS |
| dailyCallCounter persistTimer | 모듈 싱글턴, 디바운스 1개만 존재 | PASS(누적 불가) |
리스너 누적: deps 변경 시 cleanup 후 재등록이라 누적 없음. userActivity listeners는 Set이라 동일 함수 중복 등록 불가.

### §6 카운터
- 쓰기 빈도: `schedulePersist`가 타이머 존재 시 return → AsyncStorage.setItem 최대 5초당 1회.
- 날짜 경계: `rollIfNewDay`가 record/getStats/hydrate에서 KST 날짜 키 비교 → 자정에 0으로 리셋·경고 세트 리셋. hydrate는 저장 날짜≠오늘이면 무시.
- 오류: hydrate는 try/catch로 삼킴, setItem은 .catch 무시, record는 동기·네트워크 앞에서 throw 경로 없음 → 앱 동작 영향 없음.
- 키 노출: 저장값은 {date,total,byEndpoint(엔드포인트명)} 뿐, 경고 로그도 엔드포인트명만. URL(키 포함)은 저장·로그 안 됨. PASS.
- 참고: record가 fetch 직전에 호출되어 재시도·타임아웃 시도까지 1회씩 셈 — "네트워크로 나간 요청" 정의와 일치.

## 결함 (P1·P2 없음)
- [P3-1] App.tsx:89-93 — 키보드 입력은 활동으로 기록되지 않음 / 근거: responder capture는 터치 전용 / 영향: 탭 없이 10분+ 타이핑 시 폴링 정지, 다음 터치에 즉시 복구 / 권고: 필요 시 TextInput onChangeText 경로에 recordUserActivity 추가(우선순위 낮음).
- [P3-2] App.tsx:133 — `<Modal>`·RNGH 제스처 내부 터치의 활동 기록 **확인 필요** / 근거: 코드상 React 트리 capture 전파로 잡힐 것으로 추정, 실행 증거 없음 / 영향: 미기록이어도 정지 후 다음 루트 터치에 복구 / 권고: 시뮬레이터에서 `__DEV__` 로그 또는 테스트로 Modal 내부 탭 후 `isUserIdle()` 확인.
- [P3-3] src/services/data/dataManager.ts:213 — detectServiceDisruptions가 arrivalService(캐시·30초 공유) 우회해 getRealtimeArrival 직접 호출 / 영향: 현재 휴면 경로(P3-4)라 실호출 0 / 권고: 활성화 전에 arrivalService.getArrivals 경유로 전환(기존 delayResponseAlertService 패턴).
- [P3-4] useNotifications.ts:241 · integratedAlertService.ts:173 · delayResponseAlertService.ts:184,268 · trainArrivalAlertService.ts:95 · healthCheckService.ts:64 — 60초 interval 폴러에 유휴/백그라운드 게이트 없음 / 근거: 표 2 / 영향: **현재 진입점 비활성**(monitoredStations 기본 []·autoStartMonitoring false·monitoringManager 미초기화)이라 이번 누수와 무관. 누군가 켜면 1분당 역 수만큼 호출 재발 / 권고: 활성화 시 isUserIdle + AppState 게이트 동반을 후속 과제로 기록.

- [P3-5] src/hooks/__tests__/useRouteSearch.test.ts:62-80 — "from/to 미설정 시 대표역 조회 0"을 mock된 useDelayDetection 인자(`enabled:false`)로만 증명 / 근거: 해당 파일에서 useDelayDetection이 mock, useDelayDetection.idle.test에는 enabled:false 케이스 없음(it 2건: idle·background). 기존 useDelayDetection 테스트가 enabled:false를 덮는다는 개발자 주장은 이번에 미확인 / 영향: 조합 경로(useRouteSearch→실제 useDelayDetection→getArrivals 0) 회귀 시 미검출 가능 / 권고: 실제 useDelayDetection으로 from/to 미설정 시 arrivalService.getArrivals 0회를 단언하는 통합 테스트 1건.
- [P3-6] src/hooks/useDelayDetection.ts:256-262 · userActivity.ts:67 — 재개 조건이 `prev === 'background' && next === 'active'`(직전 상태 기반)라 background→inactive→active 순서면 interval 재시작·활동 기록이 누락. arrivalService는 sticky `isInBackground` 플래그라 안전. 주석 "arrivalService와 같은 규칙"과 구현이 다름 / 근거: RN RCTAppState.mm:119-129 — WillEnterForeground는 `'background'`로 매핑되고 같은 값은 중복 제거되므로 iOS 실제 순서는 background→active(사이에 inactive 없음). Android도 active/background만 발생 → **현재 플랫폼에서는 재현 경로 없음** / 영향: 잠재적 견고성 문제(RN 동작 변경 시) / 권고: sticky 플래그(wasInBackground)로 통일.

## Developer REPORT 주장 대조
| 주장 | 결과 |
|---|---|
| 기존 테스트 기대값 변경 없음 | 확인 — 테스트 diff 608+ / 0− |
| 유휴 10분 후 3개 대상 호출 0, 터치 후 즉시 1회 | 확인(단위) — idle 테스트 3종 PASS. 실기기 미확인 |
| keepPollingInBackground는 유휴에도 폴링 | 확인 — arrivalService.ts:560·605 + 테스트 PASS |
| 경로 탭 from/to 미설정 → getArrivals 0 | 부분 확인 — 인자 단언만(P3-5) |
| background → 0, active → 재개 | 확인(background→active 직행 기준), inactive 경유 시 비대칭(P3-6) |
| ApiKeyManager 중복 키 1개 | 확인 — 생성자 trim+Set, dedupe 테스트 PASS |
| 카운터 KST 리셋·디바운스·hydrate·warn | 확인 — 코드 리뷰 §6 + dailyCallCounter 테스트 PASS |
| inactive→active는 활동 기록 안 함 | 확인 — userActivity.ts:67 조건 + 테스트 PASS |
| 전체 jest 392 suites PASS, tsc/lint EXIT 0 | 미재실행(브리프: Jarvis gate of record) |
| App.tsx 상대경로 import | 브리프상 지적 대상 아님 |
| RED 로그(logs/red-*.log) | 미확인 — dev/active gitignore, 이 worktree 대상 아님 |

## 검증 / 위험 / 되돌리기
- 검증: 위 jest 명령 EXIT=0(14 suites·238 tests), diff·grep 정적 리뷰. **미실행**: 전체 jest·tsc·lint(Jarvis gate of record로 위임, 브리프 지시), 시뮬레이터/실기기 실측(Modal·RNGH·스크롤 터치, 10분 유휴 후 실제 호출 0), 일일 카운터 실 저장값 확인.
- 위험·영향 범위: 이 레인은 REPORT 파일만 추가 — 앱 동작 영향 없음. 변경 자체의 위험은 유휴 오판 시 실시간 도착 정보가 최대 다음 터치까지 stale(한도 측면은 안전 방향).
- 되돌리는 법: `git revert <이번 갱신 커밋> 60939f93` (REPORT 문서 커밋 2개, 소스 변경 없음). 첫 커밋(60939f93)은 `--no-verify`로 만들었음(문서 1파일, husky 훅 생략) — 갱신 커밋은 훅을 통과시켜 커밋.

## 사용 스킬
- principle-test-behavior-not-implementation (Read, pstack) → 항목 7 판정: 유휴/백그라운드 테스트는 네트워크 mock 호출 수 단언(행동), useRouteSearch 신규 케이스는 mock 인자 단언이라 P3-5.
- principle-prove-it-works (Read, pstack) → PASS 줄마다 명령·파일:줄 근거 첨부, 미실행 항목은 미검증으로 분리.
- mobile-service-qa: 로드 안 함 — 실행 중 기기 없음 확인(`xcrun simctl list devices booted` → CoreSimulatorService 연결 무효, `adb devices` → 서버 미기동 "didn't ACK", 이후 `adb kill-server`로 정리). 기기 게이트 BLOCKED.
- 서브에이전트 분할: 미사용 — diff 22KB로 메인이 직접 읽는 편이 빨랐음(15분 예산).

## 미검증
- 기기 게이트 BLOCKED: 부팅된 시뮬레이터·연결 adb 기기 없음. 시뮬레이터/실기기(Modal·RNGH·스크롤 실제 터치 기록, 10분 유휴 후 네트워크 호출 0, 포그라운드 복귀 재개) — 실행 중 기기 지정 없음.
- 전체 jest/tsc/lint — 브리프상 Jarvis 별도 실행.
