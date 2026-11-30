# fix-quota-guard-fix1 REPORT — 포그라운드 복귀를 사용자 활동으로 기록

## 변경 파일
- `src/services/activity/userActivity.ts` — `recordUserActivity(now, { notify })` 옵션 추가, `startUserActivityTracking()` 신설(AppState `background → active`만 활동 기록, wake 알림 없음, cleanup 반환)
- `App.tsx` — `useEffect(() => startUserActivityTracking(), [])` 1회 등록(언마운트 시 해제)
- `src/services/activity/__tests__/userActivity.test.ts` — 2건 추가
- `src/services/arrival/__tests__/arrivalService.idle.test.ts` — 3건 추가

## 설계 선택
선택: ★`notify: false`(포그라운드 복귀 기록 시 wake 리스너를 부르지 않음).
사유: arrivalService·useTrainPositions·useDelayDetection은 이미 자기 AppState 'active' 핸들러에서 1회 갱신한다. 여기서 wake까지 쏘면 같은 순간 갱신 경로가 2개가 된다. 리스너 순서(트래커가 먼저/나중)에 따라 흡수 여부가 달라지는 구조에 기대기보다, 중복 경로 자체를 만들지 않는 쪽이 더 단순하다.
참고 실측: `notify`를 기본(true)으로 돌린 변이 실행에서도 arrivalService 중복 fetch 테스트 2건(트래커 먼저/서비스 먼저)은 통과했다(`logs/mutation-notify-true.log`) — arrivalService는 background 중 interval을 지워 wake 대상이 없거나, getArrivals 최소 간격/inflight 공유가 흡수한다. 즉 arrivalService 기준 중복은 두 경로 모두 막혀 있고, `notify:false`는 훅 쪽 wake 리스너(useTrainPositions·useDelayDetection)까지 포함한 이중 방어다.

## 수용 기준
- [x] 마지막 터치 15분 전 + background→active → 이후 interval tick fetch 계속 발생 (`arrivalService.idle.test.ts` "keeps polling on interval ticks…")
- [x] inactive→active는 활동 기록 안 함 (`userActivity.test.ts` "does not record activity on inactive → active")
- [x] 포그라운드 복귀 직후 같은 역 realtime fetch 1회 (리스너 순서 양방향 2건)
- [x] RED 먼저: `logs/red.log` (4 failed — `startUserActivityTracking` 미구현) → `logs/green.log` (9 passed)

## 검증:
- `npm run type-check` / `npx tsc --noEmit` → EXIT=0 (`logs/typecheck.log`)
- `npx eslint --no-eslintrc -c .eslintrc.js App.tsx src/services/activity/userActivity.ts <테스트 2개>` → EXIT=0, 0 warnings (`logs/lint.log`)
- `CI=1 npx jest --watchman=false --silent src/services/activity src/services/arrival src/hooks` → 53 suites / 914 tests passed (`logs/jest-scoped.log`, 리버스 순서 테스트 추가 전 실행 — 추가분은 green.log에서 통과)
- `CI=1 npx jest --watchman=false --silent --maxWorkers=2` → Test Suites 392 passed, 1 skipped / Tests 7091 passed, 25 skipped, FAIL 0 (`logs/jest-full.log`)
- 미검증: 실기기에서 앱 전환·알림 탭 후 10분+ 화면 주시 시 폴링 지속(실측 안 함). App.tsx useEffect 등록은 단위 테스트 없음(코드 리뷰만).

## 위험·영향 범위:
- 앱이 background에서 돌아올 때마다 유휴 타이머가 리셋된다 → 복귀 후 10분간은 터치 없어도 폴링(의도된 동작). 무조작 10분 후엔 다시 정지.
- `recordUserActivity` 시그니처에 선택 인자 추가 — 기존 호출부(App.tsx 터치 캡처, 테스트)는 영향 없음.
- 잘못되면 영향: 유휴 판정(arrivalService·useTrainPositions·useDelayDetection의 폴링 일시정지).

## 되돌리는 법:
- `git revert df8bca22` (코드 커밋 1개; REPORT 커밋은 문서만이라 되돌릴 필요 없음)

## 사용 스킬:
- 없음 — 15분 예산의 단일 결함 수정. TDD(RED→GREEN)·변이 검증 절차는 수동으로 적용(logs/ 증거).

## 테스트:
- 추가 5건(위). RED 4 failed → GREEN 9 passed. 변이(notify 제거) 시 결과는 위 "참고 실측".

## 기존 실패:
- 없음 (전체 suite FAIL 0)

## 확인 필요
- arrivalService 중복 fetch 테스트는 notify 유무와 무관하게 통과한다(위 설명) — notify:false의 효과를 직접 잡는 테스트는 `userActivity.test.ts`의 "without firing wake listeners" 단언이다.
