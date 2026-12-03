# guidance-power REPORT — 미완료 (시간 예산 25분 소진)

## 상태 요약
- [x] 1. 적응형 시계 훅 `src/hooks/useAdaptiveNow.ts` + 테스트 6건 (PASS 단독 실행 확인)
- [x] 2. useGuidanceProgress 분리 — 표시 시계=useAdaptiveNow, 스텝 경계=anchor 기반 one-shot setTimeout(AppState 무관), etaMs 분 양자화. 훅 테스트 31/31 PASS(연쇄 FAIL 원인=jest RN mock의 addEventListener가 undefined 반환 → `sub?.remove()`로 방어)
- [ ] 3. 정확도 보호(nowMsRef→Date.now, 15초 상한 전용 setTimeout, nowMs 소비처 전수) — BLOCKED: 시간 소진, 미착수
- [ ] 4. keep-awake 축소 — BLOCKED: 시간 소진, 미착수
- [ ] 5. memo 복구 — BLOCKED: 시간 소진, 미착수
- [ ] GuidanceNowCard/대기 문구 분 단위 표기 — 미착수
- [ ] 커밋 — **하지 않음**(테스트 FAIL 상태로 커밋 금지 규칙). 변경은 워킹트리에 미커밋으로 남김

## 변경 파일 (미커밋)
- 신규: `src/hooks/useAdaptiveNow.ts`, `src/hooks/__tests__/useAdaptiveNow.test.ts`
- 수정: `src/hooks/useGuidanceProgress.ts`, `src/hooks/__tests__/useGuidanceProgress.test.ts`

## 설계 (구현된 부분)
- useAdaptiveNow({enabled, countdownTargetsMs, minuteTargetsMs, secondsWindows}):
  - 카운트다운 대상까지 ≤60초 또는 secondsWindow 안 → setInterval 1000
  - 그 외 → 다음 분 경계(벽시계 분·대상까지의 분 경계·window 시작) 1회 setTimeout, (1001ms, 60000ms]로 clamp
  - AppState background/inactive → 타이머 0, active 복귀 시 즉시 Date.now()
- useGuidanceProgress: anchor로부터 절대 타임라인(hop 도착=카운트다운 대상, ride 종료=스텝 경계, 환승 도보=초 단위 window) 계산. 스텝 경계는 AppState와 무관한 setTimeout. nowMs = max(표시시계, 경계 동기 시각).
- 주의: 이 설계로 화면의 대기 칩("N분 SS초") 등 nowMs 소비처는 아직 1Hz를 전제 — 3번 작업 없이 병합하면 대기 칩이 분 경계에서만 갱신되고 15초 선호 상한·출발 감지 시각이 낡을 수 있다. **현 상태로 병합 금지.**

## 검증
- `npx jest src/hooks/__tests__/useAdaptiveNow.test.ts --watchman=false` → 6/6 PASS
- `npx jest src/hooks/__tests__/useGuidanceProgress.test.ts src/hooks/__tests__/useAdaptiveNow.test.ts --watchman=false` → 31/31 PASS (sub?.remove 수정 후)
- `npx jest src/hooks src/screens/guidance src/components/guidance --watchman=false --maxWorkers=3` → 23 FAIL / 1109 PASS (수정 전 실행, 로그: `dev/active/guidance-power/logs/jest.log`). 훅 쪽 FAIL은 이후 해소, 남은 FAIL은 useGuidanceProgress.test.ts(16, 대부분 연쇄)와 RouteGuidanceScreen.test.tsx(7, 1Hz 전제 기대값)
- type-check·eslint: 미실행
- 변이 확인: 미실행

## 기존 실패
- 확인 안 함(베이스 실행 생략)

## 사용 스킬: 없음 — 25분 예산 내 구현 우선(react-native-development·TDD 스킬 미로드)
## 테스트: useAdaptiveNow 6건 신규(PASS), useGuidanceProgress 2건 추가·1건 기대값 변경(분 해상도 — 비임박 구간은 분 경계에서만 갱신) — 현재 FAIL 포함

## 후속 1초 타이머 목록 (범위 밖, 브리프·Buzz A 기준)
- `HomeFavoriteRow.tsx:70-74`(1Hz, isFocused 게이트), StationDetail·TrainSelection·LiveClock(브리프 언급, 위치 미확인)

## 실기기 확인 항목
- Instruments Time Profiler로 승차 스텝 `RCTDisplayLink _jsThreadUpdate` 빈도(수정 전/후)
- 잠금 중 스텝 경계 전이·하차 알림

검증: 위 jest 2회만 실행. type-check·lint·변이 미실행.
위험·영향 범위: 미커밋 워킹트리 변경 — useGuidanceProgress 표시 시계가 분 해상도로 바뀌어 RouteGuidanceScreen 대기 칩·감지 시각·15초 상한이 영향. 현재 테스트 FAIL.
되돌리는 법: `git checkout -- src/hooks/useGuidanceProgress.ts src/hooks/__tests__/useGuidanceProgress.test.ts && rm src/hooks/useAdaptiveNow.ts src/hooks/__tests__/useAdaptiveNow.test.ts`


## CONT1 (2026-12-03)

### nowMs 소비처 표 (RouteGuidanceScreen.tsx)
| 소비처 | 종류 | 조치 |
|---|---|---|
| 출발 감지 detectDeparture/collectDepartures/appendDepartedTrains (구 nowMsRef) | 판정 | `Date.now()`(detectedAtMs)로 교체, nowMsRef 삭제 |
| destinationPreferencesPending 15초 상한 | 판정(알림 게이트) | 전용 one-shot setTimeout(settleExpiredFor) |
| 열차 선택 시트 출발 기록 필터(retention) | 판정 | 읽는 순간 `Date.now()` + departedLogVersion 재계산 트리거 |
| 탑승 확정 waitedSec 계측 | 판정(계측) | anchor 파생 stepStartMs 기준 `(atMs - stepStart)` — 낡은 elapsedInStepSec 제거 |
| earliestTrain(칩·알림 예약 대상) | 판정+표시 | 대기 표시 시계 waitNowMs(≤60초 1Hz) 사용 — 알림 fireAt 자체는 arrivalTime이라 시계 무관 |
| liveWaitText / waitPreview / destinationOptions | 표시 | waitNowMs(대기 전용 useAdaptiveNow) |
| rideAlightAtMs(하차 알림 예약 시각) | 판정 | 유지 — nowMs - elapsed*1000은 anchor 파생 상수라 시계 주기 무관 |
| GuidanceNowCard/Header(elapsedInStepSec, etaMs) | 표시 | 유지(훅의 적응형 시계) |

### 변경 요약
- `RouteGuidanceScreen.tsx`: 위 표 조치 + 대기 전용 표시 시계(`useAdaptiveNow`, 목표=진행 방향 도착 열차 ETA) + 대기 칩 60초 초과 분 단위 표기.
- `GuidanceNowCard.tsx`: 승차 카운트다운 60초 초과 시 "N분"(초 생략), ≤60초는 기존 "N초"/"1분 00초". 환승 도보는 1Hz 창이라 "M분 SS초" 유지.
- 훅(`useAdaptiveNow`, `useGuidanceProgress`)은 직전 실행분 그대로 + 테스트 lint(Array<T>→T[]) 1줄.

### UX 변화
- 대기 칩: "OO행 3분 24초 후 도착" → 60초 초과 시 "OO행 3분 후 도착", 60초 이하에서 초 단위 1Hz.
- 승차 카운트다운: 다음 정차까지 60초 초과 시 "N분". 환승 도보·임박 구간은 기존과 동일.

### 바꾼 테스트 (RouteGuidanceScreen.test.tsx)
- 칩 기대값 7곳("1분 30초"/"5분 00초"/"2분 00초" → "N분"): 새 계약상 60초 초과는 분 단위 표기.
- 환승 도보 테스트: 2분+1초를 한 act → 2분 act + 1초 act로 분리. 이유: 표시 시계가 one-shot→1Hz를 effect로 재무장하므로 한 act 안에서는 재무장이 일어나지 않음(실기기는 무관). 기대 문구("3분 59초"/"2분 59초")는 유지.
- 나머지 실패(retention 2, sheet 1, waitedSec 2, 15초 상한 1)는 테스트를 고치지 않고 코드를 고쳐 통과.

### 검증
- `npx jest src/hooks src/screens/guidance src/components/guidance --watchman=false --maxWorkers=3` → 66 suites / 1132 tests PASS (logs/cont1-jest-final.log)
- `npm run type-check` → exit 0 (logs/cont1-tsc.log)
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 7파일> --max-warnings 0` → exit 0
- 미검증: 실기기(Time Profiler·잠금 중 전이), 전체 jest 스위트(대상 디렉터리만 실행).

### 변이
- 15초 상한 전용 타이머의 setState 제거 → `-t "상한"`:       ✕ 미확정이 상한(15초)을 넘기면 게이트를 열고 예약한다 (168 ms) / Tests:       1 failed, 82 skipped, 83 total (logs/cont1-mutation.log). 원복 후: Tests:       82 skipped, 1 passed, 83 total

### 위험·영향 범위
- 대기 칩·승차 카운트다운 표기가 분 단위로 바뀜(사용자 체감 변화). 표시 시계가 틀리면 칩이 최대 60초 낡을 수 있음 — 판정 로직은 Date.now()라 알림·감지에는 영향 없음.
- departedLogVersion은 출발이 있을 때마다 재렌더 1회 추가(폴링 주기 ≥30초라 미미).

### 되돌리는 법
- 이 섹션의 커밋 3개를 `git revert` (SHA는 git log의 perf(hooks)/perf(guidance)/test(guidance) CONT1 커밋).

### 남은 항목 (CONT2)
- keep-awake 축소, memo 복구 — 범위 밖, 미착수.
- 실기기 확인.

사용 스킬: 없음 — 20분 예산·브리프 직접 수행(react-native-development·TDD 스킬 미로드). 
테스트: 신규 단언 없음(15초 상한 기존 테스트가 "tick 없이 풀림"을 단언 — 변이로 확인). 기대값 변경 8곳 위 표.
기존 실패: 없음(대상 디렉터리 기준).


## CONT2 — keep-awake 축소 + memo 복구 (2026-12-03)

커밋: `88060bae`(keep-awake), `bb6e49c4`(memo). 베이스 `2d848f79`.

### 변경 요약
- `src/screens/guidance/RouteGuidanceScreen.tsx`
  - keep-awake 조건 = `isFocused && isAppActive && isGuidanceActive && !isAtEnd && (isWaitingStep || 승차 경계 3분 창)`.
    - 경계 = 기존 `rideAlightAtMs`(anchor 파생, 열차 갱신 무관) − `KEEP_AWAKE_LEAD_MS`(3분).
    - 창 진입은 경계 시각 one-shot `setTimeout`으로 재평가(1Hz tick 미의존). 창 종료는 스텝 전환(→transfer 대기는 on 유지, →alight는 isAtEnd로 off).
    - AppState는 기존 `useIsAppActive`(useAdaptiveNow.ts, `sub?.remove()` 방어 포함) 재사용. 훅 변경 없음.
    - 웹 no-op·activate 실패 무시·태그는 그대로. effect가 RouteGuidance 뒤쪽(rideAlightAtMs 이후)으로 이동.
  - memo 복구: `DestinationFilterSheet.options`는 시트가 열렸을 때만 계산(`useMemo`), 닫힘=모듈 상수. `trainSelectEntries` 닫힘=모듈 상수. `selectedDestinations`의 빈 값도 모듈 상수(30초 뒤 liveSession 갱신 시 새 [] 때문에 시트가 재렌더되던 것을 테스트로 발견). `listHeader`를 `useMemo`(hook 순서상 early return 위, 세션 부재 시 null)로 감쌈 — 의존성은 eslint exhaustive-deps 통과.
  - GuidanceHeader ETA: 이미 `useGuidanceProgress.ts:183`에서 분 단위 양자화(CONT1) → 변경 없음.
- `src/screens/guidance/__tests__/RouteGuidanceScreen.test.tsx`: keep-awake 상태 테스트 5건 + 시트 렌더 카운터 테스트 1건, `@/components/guidance` 부분 mock(실제 시트를 memo 래퍼로 감싸 렌더 수 계수).

### UX 변화 (자동 잠금 허용 구간)
- 이제 화면이 켜져 있는 구간: 승강장 대기(board/transfer), 승차 중 하차·환승 3분 전부터 스텝 전환까지.
- OS 자동 잠금 허용: 승차 중 경계 3분 밖, 앱 background, 도착 후, 화면 blur/언마운트.
- 3분 창은 anchor 기준이라 보정(goNext/rebase)이 없으면 늘어나지 않는다.

### 검증
- `npx jest src/hooks src/screens/guidance src/components/guidance --watchman=false --maxWorkers=3` → 66 suites / 1138 tests PASS, exit 0 (logs/cont2-jest-final.log; 커밋1 시점 1137 PASS logs/cont2-jest-1.log)
- `npm run type-check` → exit 0 (logs/cont2-tsc-final.log)
- `npx eslint --no-eslintrc -c .eslintrc.js src/screens/guidance/RouteGuidanceScreen.tsx src/screens/guidance/__tests__/RouteGuidanceScreen.test.tsx --max-warnings 0` → exit 0 (logs/cont2-eslint-final.log)
- RED: keep-awake 3건 FAIL(logs/cont2-red-keepawake.log), memo 1건 FAIL Expected 1 / Received 3(logs/cont2-red-memo.log).
- 미검증: 실기기, 전체 jest 스위트(대상 디렉터리만), Codex 리뷰(이 레인에서 미실행 — Jarvis 게이트).

### 변이 (logs/cont2-mutation-*.log)
- M1 AppState 조건 제거 → ✕ background/active 테스트 FAIL. 원복 → 13 passed.
- M2 경계 one-shot 타이머 제거 → ✕ 3분 창 진입·✕ 도착 off 2건 FAIL. 원복 → 13 passed.
- M3 시트 options 인라인 계산 복귀 → ✕ 시트 memo FAIL. 원복 → PASS.

### 위험·영향 범위
- 승차 중 3분 창 밖에서 화면이 잠긴다 → 사용자가 지도를 계속 보던 습관이면 잠금 해제 필요. 하차 알림(alightAlert)은 절대시각 예약이라 영향 없음.
- 3분 창 경계가 `rideAlightAtMs` 계산에 의존 — ride→ride 연속 스텝(현 경로 모델상 드묾)은 각 ride 끝 3분 전마다 켜진다.
- listHeader memo 의존성 누락 시 헤더가 낡을 수 있음(현재 exhaustive-deps 통과·기존 테스트 전부 PASS).

### 되돌리는 법
- `git revert bb6e49c4 88060bae` (memo → keep-awake 순).

### 실기기 확인 항목
1. 대기 중 화면 유지, 승차 후(경계 3분 밖) 자동 잠금 시간 경과 시 잠기는지.
2. 하차 3분 전 화면이 다시 켜진 채 유지되는지(이미 잠긴 화면을 켜지는 않음 — keep-awake는 잠금 방지일 뿐).
3. 홈으로 나갔다 돌아왔을 때 대기 중이면 다시 유지되는지.
4. 종점행 시트 열기/선택·열차 선택 시트 정상 동작.

사용 스킬: 없음 — 20분 예산으로 브리프 직접 수행(react-native-development·TDD 스킬 미로드, TDD 절차는 RED→GREEN→변이로 수동 준수).
테스트: 추가 6건(keep-awake 5·시트 memo 1). RED→GREEN 위 로그. 기존 테스트 기대값 변경 없음.
기존 실패: 없음(대상 디렉터리 기준).
선택: ★기존 `useIsAppActive` export 재사용(훅 무변경·브리프 패턴과 동일) / ★경계는 화면의 기존 `rideAlightAtMs` 재사용(훅 export 추가 불필요).
