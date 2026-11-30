# fix-quota-guard — REPORT

브랜치: fix/seoul-api-quota-guard (base 08b87521)
커밋: 504a71ee fix(api) — 키 중복 제거·일일 카운터 / c62d75db fix(polling) — 유휴·백그라운드 정지·경로 탭 게이트 (서브에이전트 7a15e42f를 cherry-pick)

## 변경 파일
- API 계층(메인 직접): src/services/api/apiKeyManager.ts(생성자 trim+Set 중복 제거), src/services/api/dailyCallCounter.ts(신규, KST 날짜별 카운터·5초 디바운스 저장·500/800/950 __DEV__ warn 1회), src/services/api/seoulSubwayApi.ts(realtimeStationArrival·realtimePosition fetch 직전 record, getDailyCallStats() export)
- 폴링 계층(서브에이전트 worker, worktree 격리): App.tsx(루트 View onStartShouldSetResponderCapture → 항상 false), src/services/activity/userActivity.ts(신규, IDLE_PAUSE_MS=10*60_000), arrivalService.ts, useTrainPositions.ts, useDelayDetection.ts, useRouteSearch.ts(enabled&&fromId&&toId, 300_000), AlternativeRoutesScreen.tsx(300_000)
- 테스트(신규): api/__tests__/dailyCallCounter.test.ts, apiKeyManager.dedupe.test.ts, seoulSubwayApi.dailyCalls.test.ts, activity/__tests__/userActivity.test.ts, arrival/__tests__/arrivalService.idle.test.ts, hooks/__tests__/useTrainPositions.idle.test.ts, useDelayDetection.idle.test.ts / useRouteSearch.test.ts 케이스 2건 추가
- 기존 테스트 기대값 변경: 없음

## 수용 기준
- [x] 유휴 10분 후 3개 대상 호출 0, 터치 후 즉시 1회 — *.idle.test.ts
- [x] keepPollingInBackground 구독은 유휴 중에도 폴링 — arrivalService.idle.test.ts
- [x] 경로 탭 from/to 미설정 → getArrivals 0 — useRouteSearch.test.ts (주의: useDelayDetection을 mock한 상태에서 enabled:false 인자로 증명. enabled:false 시 미조회는 기존 useDelayDetection 테스트가 덮음)
- [x] background → 0, active → 재개 — useTrainPositions/useDelayDetection.idle.test.ts
- [x] ApiKeyManager 중복 키 1개 — apiKeyManager.dedupe.test.ts
- [x] 일일 카운터 KST 자정 리셋·endpoint별 집계·디바운스·hydrate·임계 warn — dailyCallCounter.test.ts
- [x] RED 확인 — logs/red-api.log, logs/red-polling.log (dev/active는 gitignore라 로그는 로컬에만)

## 사용자에게 보이는 모습 (UI 변경 없음)
- 홈 즐겨찾기: arrivalFreshness.isEtaFresh(ETA+60초 유예)로 30초마다 재판정 → 유휴 정지 중 남은 시간이 줄다가 ETA가 60초 지난 열차는 목록에서 빠짐. 다음 터치 때 즉시 갱신.
- 노선도 열차 위치: 마지막 위치 유지, isStale은 fetch 실패 때만 켜지므로 유휴 중 "오래됨" 표시는 없음(확인 필요 항목).

## 전체 jest
`CI=1 npx jest --watchman=false --silent --maxWorkers=2` (통합 후, logs/full-jest.log): Test Suites 392 passed, 1 skipped / Tests 7086 passed, 25 skipped / EXIT=0. 기존 실패: 없음

검증: npm run type-check EXIT 0(통합 후 재실행) / eslint --no-eslintrc -c .eslintrc.js 변경 파일 EXIT 0(API 6파일 메인, 폴링 11파일 서브에이전트 보고) / CI=1 npx jest --watchman=false --silent src/services/api 7 suites 154 tests 통과 / 폴링 관련 11 suites 150 tests·findRelatedTests 40 suites 통과(서브에이전트 보고) / 전체 jest는 위 요약. 미검증: 실기기·시뮬레이터에서 10분 방치 후 호출 0 실측, Codex 리뷰.
위험·영향 범위: 루트 터치 캡처가 키보드 입력·연속 스크롤을 활동으로 못 잡으면 10분 후 실시간 갱신이 멈춰 보일 수 있음(다음 터치에 즉시 복구). 앱 시작 후 10분 무터치면 유휴(모듈 로드 기준). useTrainPositions·useDelayDetection은 백그라운드에서 더 이상 갱신 안 함. 카운터는 관측 전용이라 호출 차단 없음.
되돌리는 법: git revert c62d75db 504a71ee (폴링/API 각각 독립 revert 가능)

사용 스킬: test-driven-development 계열 절차(RED→GREEN, 로그 저장) — Skill 도구는 시간 예산(15분)상 호출 생략; api-integration 미호출(라우팅 훅 권고, 시간 예산으로 생략 — seoul-api-limits.md 직접 준수: 30초·재시도·ERROR-337 미변경)
테스트: 위 신규 8개 파일. RED→GREEN: logs/red-api.log(모듈 없음·getTotalKeyCount 없음 → 통과), logs/red-polling.log·green-polling.log
기존 실패: 전체 jest 결과 참조
확인 필요: App.tsx 신규 import는 루트 App.tsx 기존 관례(./src/...) 상대경로 — path-aliases 규칙과 충돌, 루트 파일 관례 우선함. 노선도 유휴 중 stale 미표시.
서브에이전트: worker(폴링 계층, worktree agent-a294ee492a8e48712) — 완료, 커밋 7a15e42f → c62d75db로 통합.
