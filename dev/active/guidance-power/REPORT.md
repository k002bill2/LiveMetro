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


## FIX1 — 독립 QA FAIL 대응 (2026-12-03)

커밋: `9545f787`(우선순위 1) · `2a91e565`(우선순위 2). base `2c8d4663`. push 안 함.

### 결함별 처리
| 결함 | 처리 | 변경 |
|---|---|---|
| P1-1 탑승 알림 대상이 표시 시계 기준 | **수정** | `RouteGuidanceScreen.tsx` earliestTrain 컷오프 = `Math.max(waitNowMs, Date.now())`. 다른 `waitNowMs` 사용처(liveWaitText·waitPreview·destinationSheetOptions)는 표시 전용이라 유지 |
| P2-1 목표 변경 시 시계 미재계산 | **수정** | `useAdaptiveNow.ts` rising-edge effect deps에 countdownKey·minuteKey·windowsKey 추가 |
| P2-2 출발 감지 Date.now() 테스트 공백 | **테스트 추가** (코드는 이미 맞음) | 늦은 시계+폴링 → departedAtMs === Date.now() |
| P2-3 listHeader deps 테스트 공백 | **테스트 추가, 단 M10은 여전히 생존** | 아래 변이표 참고 |
| P3-1 승차 카운트다운 ceil/floor | **수정** | `GuidanceNowCard.tsx` `Math.floor((totalSec - 1) / 60)` + 경계 4건 테스트 |
| P3-2 anchor 직후 nowMs < anchor | **수정(테스트 없음)** | `useGuidanceProgress.ts` `nowMs = Math.max(displayNowMs, syncMs, anchor.atMs)`. 한 커밋 동안의 글리치라 화면 단위 관측 테스트는 만들지 않음 |
| P3-4 시간 경과 도착 후 표시 시계 깨움 | **수정** | timeline에 `arrivalMs`(hold 없이 도착 스텝에 닿는 시각) 추가, `syncMs >= arrivalMs`면 표시 시계 off. 판정은 경계 one-shot이 갱신하는 syncMs로 함(표시 시계로 판정하면 순환) |
| P3-3 대기 중 헤더 ETA 최대 1분 이름 | 기록만 | P2-1로 폴링 직후에는 시계가 맞춰지므로 오차는 "폴링 사이 + 분 경계 사이" 구간으로 줄어듦. 대기 중 nowMs(진행 시계)는 여전히 분 경계까지 늦을 수 있어 최대 1분 이른 ETA는 남음(대기 스텝 경계 없음) |

### 변이표 (로그: `logs/fix1-mut-*.log`, 대상 `-t FIX1` 또는 해당 테스트)
| 변이 | 결과 |
|---|---|
| M3 `detectedAtMs = nowMs` | **검출** (1 FAIL) |
| M3b 컷오프 → `nowMs` | **검출** (1 FAIL) |
| M3c 컷오프 → `waitNowMs`(수정 전 코드) | **검출** (1 FAIL) — P1-1 Red-Green |
| M10 listHeader deps에서 `liveWaitText` 제거 | **생존** |
| P3-1 `floor(totalSec/60)` 원복 | 검출 |
| P3-4 `atEndByTime` 게이트 제거 | 검출 |
| base (원복 후) | 3/3 PASS |

M10 생존 사유(구조적): `waitPreview` useMemo가 `liveWaitText`의 상류 deps(`trainPools`·`waitNowMs`·`selectedDestinations`)를 모두 공유하고 매번 새 배열을 반환한다. 그래서 `liveWaitText`가 바뀌는 모든 경로에서 `waitPreview` 참조도 바뀌어 listHeader가 재계산되고, deps에서 liveWaitText가 빠져도 관측 가능한 차이가 없다. 즉 현재 코드에서는 M10이 실제 결함을 만들지 못한다. 잡으려면 waitPreview를 내용 키로 안정화해야 하는데(GuidanceNowCard memo 효율에도 이득), 동작 변경이라 이번 범위에서 하지 않았다 → 남은 항목.

### 검증
- `npx jest src/hooks src/screens/guidance src/components/guidance --watchman=false --maxWorkers=3` → Test Suites 66 passed, Tests 1147 passed, EXIT 0 (`logs/fix1-jest-p2.log`; 우선순위 1 시점 1142 passed `logs/fix1-jest.log`)
- `npm run type-check` → EXIT 0 (`logs/fix1-tsc-p2.log`)
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 8파일> --max-warnings 0` → EXIT 0
- RED 증거: 수정 전 P1-1(`Received: arrivalTime T0+20s` 예약됨)·P2-1(`Expected 1700000010000 / Received 1700000000000`) FAIL, P3-1·P3-4 2건 FAIL → 수정 후 PASS
- 미검증: 실기기(잠금 중 탑승 알림, display link 실측), Codex 리뷰(브리프 범위 밖)

### 위험·영향 범위
- 탑승 알림 대상 선택(`earliestTrain`)은 칩 문구에도 쓰인다. 이제 표시 시계보다 Date.now()가 앞서면 이미 지난 열차가 칩에서도 빠진다(정확해지는 방향).
- useAdaptiveNow는 폴링으로 목표가 바뀔 때마다 렌더 1회 추가(30초 폴링 주기, 비용 작음). 호출자는 RouteGuidanceScreen 대기 시계와 useGuidanceProgress 두 곳.
- useGuidanceProgress: anchor 이전 시각으로 nowMs가 내려가지 않게 하한 추가, 도착 후 표시 시계 off. 도착 후 ETA·remainingSeconds는 syncMs로 고정(도착 상태라 변하지 않는 값).

### 되돌리는 법
- 전체: `git revert 2a91e565 9545f787`
- 우선순위 2만: `git revert 2a91e565`

### 남은 항목
- M10: waitPreview 내용 키 안정화 후 "≤60초 1Hz 구간에서 칩 초만 바뀌고 preview는 '곧 도착' 유지" 테스트로 잡을 수 있음(별건).
- P3-3: 대기 중 헤더 ETA 최대 1분 이름 — 기록만.
- 실기기 확인 항목은 QA REPORT의 1~5 그대로.

사용 스킬: 없음 — Skill 호출 없이 브리프의 수정안·QA 재현 절차대로 TDD(RED→GREEN→변이)를 직접 적용. react-native-development·test-automation 미로드(시간 예산 20분).
테스트: `RouteGuidanceScreen.test.tsx` 3건(P1-1·P2-2·P2-3), `useAdaptiveNow.test.ts` 1건(P2-1), `GuidanceNowCard.test.tsx` 4건(P3-1 경계), `useGuidanceProgress.test.ts` 1건(P3-4). red→green은 위 검증 절.
기존 실패: 없음


## FIX2

입력: `input/QA-REPORT.md`(QA2 FAIL) · 기준 HEAD `2bf044f9` · 커밋 `f3d99a5d`(P1-R1), `750b38bf`(P3-R2·M4)

### 결함별 처리
| 결함 | 처리 | 위치 |
|------|------|------|
| P1-R1 (P1) 미확정 게이트 해제 시 낡은 `earliestTrain`(떠난 열차)으로 탑승 알림 예약 | **수정**. 순수 헬퍼 `pickEarliestUpcomingTrain(trains, cutoffMs)` 추출. 표시 메모 `earliestTrain`은 칩·문구 전용으로 남기고, 예약 effect 안에서 `pickEarliestUpcomingTrain(filteredTrains, Date.now())`로 판정 대상을 직접 고름. 후보가 없으면(전부 떠남) 예약하지 않고 다음 폴링을 기다림. deps에 `filteredTrains` 추가(폴링 갱신 시 재판정), `earliestTrain`은 유지(표시 시계가 떠난 열차를 넘길 때 재실행 트리거 + 기존 "추적 0대 → cancel" 분기 그대로) | `src/screens/guidance/RouteGuidanceScreen.tsx` |
| P3-R2 재포커스 후에도 도착 화면에서 표시 시계가 깨어남 | **수정**. `enabled`가 켜질 때 `setSyncMs(Date.now())` 1회. 경계 effect는 `syncMs`를 deps로 가져 그 안에서 부르면 재실행 루프가 되므로 `[enabled]` 전용 effect로 분리 | `src/hooks/useGuidanceProgress.ts` |
| M4 `anchor.atMs` 하한 테스트 부재 | **테스트 추가**. 렌더마다 `nowMs`를 기록하고, 벽시계만 60초 전진 후 `goNextAt(atMs)` 직후 모든 렌더에서 `nowMs >= atMs` 단언 | `src/hooks/__tests__/useGuidanceProgress.test.ts` |
| M10 (P3) | 범위 밖 — QA2가 FIX1 사유 타당으로 판정, `waitPreview` 내용 키 안정화 때 함께 처리 | — |

### 변이표 (전부 원복 확인 — 원복 후 전체 게이트 재실행)
| 변이 | 결과 | 로그 |
|------|------|------|
| effect 판정을 표시 메모로 되돌림 (`const target = earliestTrain`) | 검출 — 3 FAIL (QA2-R1b·R1c·FIX2 전부 떠남) | `logs/fix2-mut-effect-uses-display-memo.log` |
| "후보 없음 → 예약 안 함" 가드 제거 (`?? earliestTrain` 폴백) | 검출 — 1 FAIL (FIX2 전부 떠남) | `logs/fix2-mut-no-candidate-guard-removed.log` |
| `anchor.atMs` 하한 제거 (`Math.max(displayNowMs, syncMs)`) | 검출 — 1 FAIL (M4) | `logs/fix2-mut-m4-floor-removed.log` |
| 재포커스 `setSyncMs` 제거 | 검출 — 1 FAIL (P3-R2) | `logs/fix2-mut-p3r2-sync-removed.log` |

### 검증
- RED: QA2-R1b·R1c·FIX2(전부 떠남) 3 failed — 떠난 열차 `arrivalTime 2026-06-10T23:00:10.000Z`로 예약됨 (`logs/fix2-red.log`). P3-R2 1 failed, M4는 하한이 이미 있어 처음부터 PASS(변이로 유효성 확인) (`logs/fix2-p3-red.log`)
- GREEN: `npx jest RouteGuidanceScreen.test.tsx` 95/95 (`logs/fix2-green.log`), `useGuidanceProgress.test.ts` 28/28
- `npx jest src/hooks src/screens/guidance src/components/guidance --watchman=false --maxWorkers=3` → 66 suites / **1152 passed**, EXIT 0 (`logs/fix2-gates2.log`)
- `npm run type-check` → EXIT 0
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 4파일> --max-warnings 0` → EXIT 0, 출력 없음
- 미검증: 실기기(잠금 중 JS 타이머 생존·실제 알림 발사), Codex 리뷰(이 레인 범위 밖 — Jarvis 게이트)

### 위험·영향 범위
- 탑승 알림 예약 effect: 판정 대상이 표시 메모와 달라질 수 있음(표시가 늦을 때 칩은 A, 알림은 B). 의도된 분리. 전부 떠났을 때는 다음 폴링까지 예약이 비므로, 폴링이 멈춘 상태(background 폴링 중지)에서는 알림이 늦어질 수 있음 — 떠난 열차 오알림보다 안전한 쪽.
- effect deps에 `filteredTrains` 추가 → 폴링마다 `scheduleBoardingAlert` 재호출 빈도가 늘 수 있음. 서비스 dedup(같은 열차 재예약은 교체)이 흡수하는 기존 경로와 동일(이전에도 폴링 → `earliestTrain` 참조 변경으로 재실행됨).
- `useGuidanceProgress`: 재포커스 시 `setSyncMs` 1회 추가 렌더. 마운트 시에도 1회(초기값과 거의 같음).

### 되돌리는 법
- 전체: `git revert 750b38bf f3d99a5d`
- P3-R2·M4만: `git revert 750b38bf`

### 남은 항목
- 실기기 확인: 출퇴근 길안내 시작 직후 잠금 + 15초 안에 첫 열차 출발 → 떠난 열차 알림 없음·다음 열차 알림 도착 (QA2 실기기 항목 1·3)
- M10: `waitPreview` 내용 키 안정화 시 listHeader deps 테스트 추가
- Codex 리뷰 미실행(Jarvis 게이트)

사용 스킬: 없음 — 20분 예산으로 스킬 로드는 생략. TDD 절차(RED 먼저 → GREEN → 변이로 테스트 유효성 확인)는 수동으로 그대로 적용했습니다.
테스트: `RouteGuidanceScreen.test.tsx` +3(QA2-R1b 원문, QA2-R1c, FIX2 전부 떠남), `useGuidanceProgress.test.ts` +2(P3-R2, M4). red→green 위 검증 절 참조.
기존 실패: 없음
서브에이전트: 없음(브리프 "서브에이전트 분할: 불필요").


## FIX3

### 진행 상태
- [x] QA3 잔존 참조 해석·소비처 표, 기준 HEAD·규칙 확인
- [x] 회귀 테스트 추가 및 RED 기록 (6건 중 2건 FAIL, 4건 PASS)
- [x] 표시 메모 가드·keep-awake 시계 분리 수정
- [x] 지정 게이트·독립 변이 2건 실행 및 원복 검증
- [x] 소비처 재조사·최종 결과 기록


### 변경 요약
- 기준 HEAD `664e1e12`. 수정은 화면·화면 테스트·이 보고서의 FIX3 섹션에 한정했습니다. 커밋·push·설치·기기 사용은 하지 않았습니다.
- `RouteGuidanceScreen.tsx:841`: `filteredTrains.some(train => train.arrivalTime !== null)`로 ETA가 있는 추적 대상의 존재를 판정합니다. 추적 대상이 없고 선택 선호가 있으면 기존처럼 취소합니다. ETA가 있지만 전부 떠났으면 `pickEarliestUpcomingTrain(filteredTrains, Date.now())`가 null을 반환하므로 취소·예약 모두 하지 않습니다.
- 예약 effect deps에서 `earliestTrain`을 제거했습니다. 표시 tick만으로 예약하지 않으며, `filteredTrains` 변경과 `destinationPreferencesPending` 해제는 재판정을 유발합니다. 선두 열차 객체가 같은 폴링에서도 재판정하는 테스트를 추가했습니다.
- `RouteGuidanceScreen.tsx:915-928`: keep-awake 창 판정에서 `nowMs`를 제거했습니다. `delay <= 0`이면 전용 시계를 즉시 `Date.now()`로 맞추며, deps에 `isFocused`, `isAppActive`를 추가해 복귀 시에도 재평가합니다. 미래 창의 one-shot 타이머와 cleanup은 유지합니다.

### 판정·표시 시계 참조 재조사
명령: `rg -n 'nowMs|waitNowMs|earliestTrain' src/screens/guidance/RouteGuidanceScreen.tsx`.
원문: `logs/fix3-clock-consumers.log`. QA3의 anchor 상쇄식 해석을 그대로 적용했습니다.

| 잔존 위치 | 해석 / 확인 |
|---|---|
| `:249`, `:362-383` | 표시 시계 수신·대기 시계 합성·표시 메모 선언. 예약 effect의 의존성으로 사용하지 않음 |
| `:395-418`, `:1116-1118` | 칩·보조 목록·종점행 시트 옵션 표시 |
| `:443-444` | `nowMs - elapsedInStepSec * 1000`: 대기 시작 anchor 복원. 시각 비교가 아니라 상쇄식으로, 표시 tick에 불변 |
| `:876` | 같은 상쇄식 + ride duration: 하차 예정 절대시각. 표시 시계 주기에 불변인 anchor 파생 입력 |
| `:482`, `:744`, `:755` | `nowMs:`는 객체의 인자명. 값은 `Date.now()` 또는 effect 안에서 한 번 읽은 `detectedAtMs` |
| `:722`, `:851`, `:871` 등 | 설명 주석. `:799`의 낡은 earliestTrain deps 설명은 filteredTrains 폴링 설명으로 갱신 |

탑승 알림 취소·보류·대상 선택과 keep-awake 창 판정의 **표시 시계·메모 실행 참조는 0건**입니다. 두 영역에서 주석을 제외한 `nowMs|waitNowMs|earliestTrain` 식별자 검사도 빈 결과입니다(`logs/fix3-final-checks.json`). 전체 rg가 0건이라는 뜻은 아닙니다. 표시 소비처와 QA3에서 구분한 anchor 상쇄식은 남습니다.

### 테스트 및 RED → GREEN
신규 6건(`RouteGuidanceScreen.test.tsx:1189`, `:1211`, `:1224`, `:2072`, `:2101`, `:2125`):
1. 표시 tick 없이 전부 떠난 열차를 폴링하면 취소·예약 모두 없음, 다음 유효 폴링에서 예약.
2. 표시 tick만으로 재예약하지 않음, 같은 선두 객체를 유지한 목록 변경은 재판정.
3. 표시 tick·열차 목록 변경 없이 attach 게이트 해제 시 현재 시각으로 다음 열차 예약.
4. rebase로 창 시작이 과거로 이동하면 표시 tick 없이 즉시 keep-awake on.
5. 창 안으로 벽시계만 전진한 뒤 재포커스 시 즉시 on.
6. 같은 조건에서 AppState active 복귀 시 즉시 on.

- RED: `npx jest src/screens/guidance/__tests__/RouteGuidanceScreen.test.tsx --watchman=false --runInBand -t FIX3` → 2 failed / 4 passed / 95 skipped (`logs/fix3-red.log`). 기존 코드가 전부 떠남에서 취소하고, 표시 tick의 선두 교체로 재예약한 단언에서 실패했습니다.
- GREEN: `npx jest src/screens/guidance/__tests__/RouteGuidanceScreen.test.tsx --watchman=false --runInBand` → 101/101 passed, EXIT 0 (`logs/fix3-green.log`). 기존 keep-awake 13건과 FIX2 테스트는 변경 없이 유지했습니다.
- keep-awake 신규 3건은 기존 `nowMs` 폴백으로 RED 단계부터 통과했습니다. 대신 해당 폴백을 없앤 최종 구조에서 즉시 set 제거 변이가 3건 모두 실패하는 것으로 보호력을 확인했습니다.

### 검증
변이 원복 후 다음 명령을 직접 실행했습니다.

| 명령 | 결과 | 로그 |
|---|---|---|
| `npx jest src/screens/guidance src/hooks src/components/guidance --watchman=false --maxWorkers=3` | 66 suites / 1158 tests passed, EXIT 0 | `logs/fix3-jest.log` |
| `npm run type-check` | `tsc --noEmit`, EXIT 0 | `logs/fix3-type-check.log` |
| `npx eslint --no-eslintrc -c .eslintrc.js src/screens/guidance/RouteGuidanceScreen.tsx src/screens/guidance/__tests__/RouteGuidanceScreen.test.tsx --max-warnings 0` | 출력 없음, EXIT 0 | `logs/fix3-eslint.log` |
| `git diff --check` | EXIT 0 | 최종 작업 트리 검사 |

전체 앱 테스트·coverage·네이티브 빌드·실기기·실제 OS 알림 발사·전력 실측은 미검증입니다. 브리프의 기기 금지를 지켰습니다. 확인한 소비처는 화면의 예약 effect, keep-awake timer/activation effect, 표시 메모·칩·시트, 대기 시작 및 하차 시각 anchor 파생식입니다. 서비스 API·훅은 수정하지 않았습니다.

### 독립 변이
각 변이는 화면 소스에 하나씩 적용하고 `npx jest src/screens/guidance/__tests__/RouteGuidanceScreen.test.tsx --watchman=false --runInBand -t FIX3`를 실행한 후 원복했습니다.

| 변이 | 결과 | 로그 |
|---|---|---|
| (a) 취소 가드만 `earliestTrain?.arrivalTime == null`로 원복 | 검출: 1 failed / 5 passed / 95 skipped, EXIT 1. 전부 떠남에서 잘못 취소 | `logs/fix3-mut-a-display-guard.log` |
| (b) `delay <= 0`의 즉시 `setKeepAwakeClockMs(Date.now())` 제거 | 검출: 3 failed / 3 passed / 95 skipped, EXIT 1. rebase·재포커스·AppState 복귀 모두 off | `logs/fix3-mut-b-no-immediate-set.log` |

원복 증거: `logs/fix3-mutations.json`, `logs/fix3-final-checks.json`. 각 변이 직후 및 최종 소스 SHA-256이 모두 `7ac353943432d22d83699bf429ed8e4a59363407e31b76ca0ac47e3162cc6e1c`로 일치합니다. 이후 지정 회귀·type-check·ESLint를 통과했습니다.

### 위험·영향 범위
- 탑승 알림은 표시 tick으로 다음 열차를 재예약하지 않고, 목록·선호·게이트 등의 변경에서 재판정합니다. 전부 떠난 동안 기존 pending은 유지되며 다음 폴링을 기다립니다. 이는 FIX3의 명시된 보류 계약입니다. 폴링이 멈추면 다음 열차 예약도 늦어질 수 있습니다.
- keep-awake는 창 변경·포커스·AppState 전이 때 전용 시계를 갱신합니다. 즉시 set은 deps에 전용 시계 자체를 포함하지 않으므로 자체 effect 루프를 만들지 않습니다. 잘못되면 승차 창의 자동 잠금 방지 시점에 영향이 있습니다.
- QA3의 짧은 칩/예약 대상 불일치(P3)는 표시·판정 분리의 남은 확인 항목이며 이번 범위에서 수정하지 않았습니다. 실제 기기 동작은 Jarvis의 별도 확인 대상입니다.

### 되돌리는 법
이번 실행 시작 시 작업 트리는 깨끗했고 커밋은 만들지 않았습니다. FIX3 제품·테스트 변경만 되돌리는 정확한 명령:
`git restore --source=664e1e12 --worktree -- src/screens/guidance/RouteGuidanceScreen.tsx src/screens/guidance/__tests__/RouteGuidanceScreen.test.tsx`
보고서까지 되돌릴 때만 `git restore --source=664e1e12 --worktree -- dev/active/guidance-power/REPORT.md`를 별도로 실행합니다. 기존 FIX2 커밋을 revert하는 작업은 아닙니다.

사용 스킬: 없음 — Codex 레인(Skill 도구 없음). 프로젝트 `test-automation`, `react-native-development`, `notification-system`, `verification-loop`와 `verification-before-completion` 가이드를 직접 읽고, 서비스 경계 mock·타이머 cleanup·최신 실행 증거 확인에 적용했습니다. 환경의 watch 지침도 확인했습니다: Python 3.14.6이 이미 있어 설치가 필요 없었고, watch 문서 및 `python3 /Users/younghwankang/.agents/skills/watch/scripts/watch.py --help` EXIT 0을 확인했습니다. 영상 입력은 없어 영상 처리는 하지 않았습니다.
테스트: 신규 6건. RED 2 FAIL → 화면 101 PASS → 지정 회귀 1158 PASS. keep-awake 즉시 set 제거 변이로 신규 3건 FAIL을 별도 확인했습니다.
기존 실패: 관측 없음 — 최종 지정 게이트 모두 통과했습니다. 기준 HEAD의 전체 게이트를 별도로 실행한 것은 아닙니다.
검증: 지정 Jest·type-check·ESLint, 변이 2건·원복 SHA, 참조 재조사·diff 검사를 실행했습니다. 기기·OS 배송·전력·빌드·전체 coverage는 미검증입니다.
위험·영향 범위: 길안내 화면의 탑승 알림 재판정 시점과 승차 중 keep-awake 진입에 한정됩니다. 위 위험 절 참조.
되돌리는 법: 위 `git restore --source=664e1e12 --worktree -- <화면 경로> <테스트 경로>` 명령으로 미커밋 FIX3 코드·테스트를 복원합니다. 보고서 복원은 별도 명령입니다.
남은 작업·차단: FIX3 브리프 범위 내 미완료·차단 없음. 실기기·기존 P3 확인은 위 미검증 항목으로 남깁니다. 사용자 입력은 필요하지 않습니다. 커밋은 Jarvis 담당입니다.


## FIX4

### 진행 상태
- [x] QA4 입력·저장소 규칙·서비스 취소/dedup 계약 확인
- [x] 회귀 테스트 추가·수정 전 RED 확인: 2 failed / 1 passed (취소 호출 누락)
- [x] target 우선 판정 수정·GREEN 확인: 화면 103 tests passed
- [x] 변이 2건 FAIL 확인·원복: 각 EXIT 1, 원복 SHA-256 일치
- [x] 지정 Jest·type-check·ESLint 및 최종 diff 검증: 모두 EXIT 0
- [x] 서비스 줄번호·변경 영향·되돌리기 포함 최종 보고

### 변경 요약
- 기준 HEAD `8b9cea300e6cbaa31bfd9d521a7ea9db91e6c7d8`, 시작 시 tracked 작업 트리 변경 없음. 커밋하지 않았습니다.
- `src/screens/guidance/RouteGuidanceScreen.tsx:844-851`: `pickEarliestUpcomingTrain(filteredTrains, Date.now())`로 대상을 먼저 계산합니다. 대상이 없고 선호가 있으면 `cancelBoardingAlert()`를 호출합니다. 선호가 없으면 취소하지 않습니다. 기존 `some()` 분기는 제거했습니다.
- 미확정 선호 게이트, effect deps, keep-awake, 표시 시계·표시 메모 동작은 유지했습니다. 탑승 예약 effect의 주석을 제외한 `nowMs|waitNowMs|earliestTrain` 실행 참조는 0건입니다(`logs/fix4-final-checks.json`).
- `src/screens/guidance/__tests__/RouteGuidanceScreen.test.tsx:2072-2124`: QA4 재현을 기존 서비스 경계 mock에 맞게 이식하고, 기존 FIX3 전부 떠남 테스트를 선호 없음/있음 두 경우로 분리했습니다. 테스트 실행 수는 101→103입니다.

### 서비스 계약 확인 (사실 / 해석 / 확인 필요)
**사실:** `src/services/notification/boardingAlertService.ts:242-244`의 공개 취소는 직렬화 큐로 실행됩니다. `:267-285`는 guidance 추적 알림의 `fireAt > Date.now()`일 때만 dedup 슬롯을 비웁니다. 과거 fireAt에서는 슬롯이 보존됩니다. `:159-167`은 같은 키의 발사 이력을 dedup 창 안에서 억제합니다.

**브리프 근거 정정:** “서비스가 과거 fireAt 알림을 취소하지 않는다”는 문장은 코드와 문자 그대로 일치하지 않습니다. `:287-289`는 fireAt과 무관하게 추적 ID의 취소 API를 호출하고, `:302-307`은 OS pending 목록의 kind 매칭 알림을 sweep합니다. 과거 fireAt은 실제 배달의 증거가 아니라 배달 추정입니다. 정확한 보장 사항은 **취소 후에도 과거 fireAt의 guidance dedup 이력을 보존한다**는 것입니다.

**최소 대안/해석:** 서비스 API나 취소 정책을 변경할 필요 없이, 브리프의 target 우선 판정·선호 조건부 취소를 그대로 구현하고 잘못된 주석만 정정했습니다. 이미 배달된 알림을 취소 API로 되돌린다고 가정하지 않습니다. dedup 창을 벗어나면 재예약을 허용하는 기존 의미도 그대로입니다. 확인한 소비처는 화면 탑승 예약 effect, 대상 선택 함수, 실제 취소/예약 서비스와 해당 서비스 테스트입니다. 서비스 자체는 수정하지 않았습니다.

**확인 필요:** 실제 OS pending 취소·배달·잠금/background 동작은 기기 금지로 미검증입니다. 이번 화면 회귀는 mock 서비스의 취소 호출과 예약 payload를 검증하며 실제 서비스 pending Map 통합 검증을 수행했다는 뜻이 아닙니다.

### 테스트 RED → GREEN
QA4의 `input/integration-test.txt` 및 `input/probes.txt`를 참고했습니다. 기존 화면 테스트는 boardingAlertService 전체를 모듈 경계에서 mock하고 있으므로, 브리프가 허용한 `cancelBoardingAlert` 호출 단언으로 조정했습니다.

- 신규 QA4 경로: HN=하남검단산 T0+300초, MC=마천 T0−10초, 두 종점행 선호에서 HN 예약을 확인합니다. 실제 시트에서 하남검단산을 해제하고, 표시 tick·새 폴링 없이 선호가 마천만 남고 예약 추가 없이 취소 호출이 발생하는지 단언합니다.
- 기존 FIX3 신규 테스트 1의 “선호 있음에도 취소 없음” 기대값은 FIX4가 정정한 계약과 충돌하므로 “선호 있음 → 취소, 선호 없음 → 취소 없음”으로 바꿨습니다. 두 경우 모두 새 예약은 없고, 다음 유효 폴링에서 예약하는 단언을 유지했습니다.

| 단계 / 명령 | 직접 실행 결과 | 로그 |
|---|---|---|
| RED: `npx --no-install jest src/screens/guidance/__tests__/RouteGuidanceScreen.test.tsx --watchman=false --runInBand -t FIX4` (화면 수정 전) | EXIT 1; 2 failed / 1 passed / 100 skipped. 두 실패 모두 취소 호출 0회 | `logs/fix4-red.log` |
| GREEN: `npx --no-install jest src/screens/guidance/__tests__/RouteGuidanceScreen.test.tsx --watchman=false --runInBand` | EXIT 0; 103 passed | `logs/fix4-green.log` |

### 변이
각 변이를 화면 소스에 하나씩 적용한 뒤 RED와 같은 `-t FIX4` 명령을 실행했습니다. 각 실행 후 `finally`에서 수정된 정상 소스로 원복했고, 지정 게이트는 원복 후 실행했습니다.

| 변이 | 결과 | 로그 |
|---|---|---|
| (a) `some(arrivalTime !== null)` 취소 분기 및 뒤의 target-null 단순 return 복원 | EXIT 1; 2 failed / 1 passed / 100 skipped | `logs/fix4-mut-a-some.log` |
| (b) target null 분기의 cancel 호출 제거 | EXIT 1; 2 failed / 1 passed / 100 skipped | `logs/fix4-mut-b-no-cancel.log` |

두 변이의 각 원복 후 및 최종 화면 SHA-256은 `f25c97abcc93fe39ae3b9f227696344cd6dfb79150415b89d8d8c5d2b587380e`로 일치합니다. 증거: `logs/fix4-mutations.json`, `logs/fix4-final-checks.json`.

### 검증
Jest는 `/tmp`를 쓰지 않도록 `TMPDIR="$PWD/dev/active/guidance-power/logs"`를 지정했습니다. `npx --no-install`은 기존 로컬 패키지만 사용하기 위한 옵션입니다. 의존성 설치·기기·push·커밋은 수행하지 않았습니다.

| 명령 | 결과 | 로그 |
|---|---|---|
| `npx --no-install jest src/screens/guidance src/hooks src/components/guidance src/services/notification --watchman=false --maxWorkers=3` | EXIT 0; 84 suites / 1545 tests passed | `logs/fix4-jest.log` |
| `npm run type-check` | EXIT 0; `tsc --noEmit` | `logs/fix4-type-check.log` |
| `npx --no-install eslint --no-eslintrc -c .eslintrc.js src/screens/guidance/RouteGuidanceScreen.tsx src/screens/guidance/__tests__/RouteGuidanceScreen.test.tsx --max-warnings 0` | EXIT 0; 출력 없음 | `logs/fix4-eslint.log` |
| `git diff --check` 및 변경 경로·원복 SHA·예약 effect 실행 참조 검사 | EXIT 0; 지정 tracked 파일 3개만 변경, 표시 시계/메모 실행 참조 없음 | `logs/fix4-final-checks.json` |

### 위험·영향 범위
길안내 대기 중 선택한 종점행에 다가오는 열차가 없을 때 기존 미발사 pending을 정리하는 경로에 한정됩니다. 잘못되면 탑승 알림이 잘못 유지되거나 취소될 수 있습니다. 공개 cancel의 기존 guidance-kind sweep 범위와 dedup 시간 창은 바꾸지 않았습니다. UI/시계 주기·keep-awake·서비스 API 변경은 없습니다. 전체 앱 테스트·coverage·네이티브 빌드·실기기 OS 배송·전력은 미검증입니다.

### 되돌리는 법
FIX4 코드·테스트만 되돌리는 명령(실행하지 않음):
`git restore --source=8b9cea300e6cbaa31bfd9d521a7ea9db91e6c7d8 --worktree -- src/screens/guidance/RouteGuidanceScreen.tsx src/screens/guidance/__tests__/RouteGuidanceScreen.test.tsx`

보고서의 FIX4 추가까지 되돌릴 때만 별도로 실행:
`git restore --source=8b9cea300e6cbaa31bfd9d521a7ea9db91e6c7d8 --worktree -- dev/active/guidance-power/REPORT.md`
기존 FIX3까지 지우는 rollback이 아닙니다. 실행 로그는 진단 증거로 남깁니다.

사용 스킬: 없음 — Codex 레인(Skill 도구 없음). 직접 읽은 가이드: 프로젝트 `test-automation` → 경계 mock·실제 시트 상호작용 검증; `react-native-development` → 기존 effect 구조 보존; `notification-system` → 예약·취소·dedup 계약 확인; `verification-loop` 및 `verification-before-completion` → 최신 게이트 출력·변이 원복 확인. watch 환경 지침에 따라 해당 문서를 읽고 기존 Python 3.14.6 및 `python3 /Users/younghwankang/.agents/skills/watch/scripts/watch.py --help` EXIT 0을 확인했습니다(`logs/fix4-watch-help.log`). Python은 요구 버전을 이미 충족해 설치하지 않았으며 영상 입력·다운로드·설정 변경은 없습니다.
테스트: QA4 시트 제외 회귀 1건 추가, FIX3 전부 떠남 1건을 선호 유무 2건으로 분리. RED 2 FAIL/1 PASS → 화면 GREEN 103 PASS → 지정 회귀 1545 PASS, 변이 2건 모두 FAIL 후 원복.
기존 실패: 관측 없음 — 최종 지정 검증 모두 통과. 기준 HEAD의 전체 검증은 별도로 실행하지 않았으며 RED는 새 기대 계약에 대한 의도적 실패입니다.
검증: 지정 Jest·type-check·변경 파일 ESLint·diff 검사 통과. 실기기·실제 OS 배달·전체 coverage·빌드는 미검증입니다.
위험·영향 범위: 길안내 탑승 대기에서 선호 대상 0대 시 pending 취소 경로. 기존 서비스 sweep·dedup 계약 유지.
되돌리는 법: 위 기준 HEAD `8b9cea300e6cbaa31bfd9d521a7ea9db91e6c7d8`의 화면·테스트 두 경로로 `git restore --worktree`합니다. REPORT 복원은 별도입니다.
남은 작업·차단: FIX4 브리프 수행 완료, 사용자 입력이 필요한 차단 없음. 변경은 미커밋 상태이며 Jarvis가 검토·커밋합니다. 별도 progress 파일은 브리프에 지정되지 않아 이 절의 체크박스로 진행 상태를 기록했습니다.
