# arrow-burst-v2 REPORT

브랜치: `fix/train-marker-arrow-burst-v2` (push 안 함)

## 커밋
| SHA | 내용 |
|---|---|
| f30b5693 | Reapply #492 (`git revert --no-edit 0862493b`) — overlay 공유 phase + 3회 버스트 |
| d6bf6823 | RED: 버스트 종료(완료/stop/타임아웃)·비포커스·background·reduce-motion 후 phase REST, 단일 phase 경로 테스트 5건 (`--no-verify`) |
| ba70dd6d | GREEN: 정적 분기 스왑 제거 + 모든 종료 경로에서 `stopAnimation()`+`setValue(ARROW_REST_PHASE)` |
| 45a4ee6d | stop 경로 네이티브 값 역기록 경합: `stopAnimation(cb)` 콜백에서 REST 재고정 + 회귀 테스트 1건 (RED→GREEN) |
| (이 커밋) | REPORT |

## 원인 판단
- **확정(코드)**: #492의 `MovingArrow`는 `animating`에 따라 같은 위치의 Animated.View에 animated style(phase interpolate) ↔ 상수 style(opacity 0.72)을 바꿔 끼웠다. 버스트가 끝나 `bursting=false`가 되는 순간(≈2.7초 = 실측 "약 2초 후 사라짐"과 일치) 그 뷰의 native-driven props 노드가 교체·분리된다.
- **확정(RN 소스)**: `node_modules/react-native/Libraries/Animated/nodes/AnimatedProps.js:295` `__restoreDefaultValues()` — 네이티브 드라이버 노드가 뷰에서 분리될 때 "React가 더 이상 추적하지 않는" 속성을 `NativeAnimatedHelper.API.restoreDefaultValues`로 네이티브에서 복원한다. 즉 분리 시점에 JS 커밋(0.72)과 네이티브 복원이 **별도 경로로 같은 opacity를 쓴다**.
- **확정(코드)**: 네이티브 드라이버로 돌 때 phase의 JS 값은 `setValue(0)` 이후 0에 머문다(JS로 프레임이 안 온다). 따라서 버스트 중 React가 커밋한 opacity는 interpolate(0)=**0**이었다. 또 버스트 시작/마운트 초기 phase도 0(=투명)이었다.
- **추정(기기 미검증)**: 분리 후 네이티브 복원이 버스트 중 기록된 값(JS 커밋 0)으로 opacity를 덮어 0.72 커밋을 이긴 것이 iPhone(Fabric) 소실의 직접 원인. 기기 로그 없이 코드·소스로만 추론했다. 진단 레인의 "animator_duration_scale→정적 분기" 가정은 틀렸고(RN Android는 `transition_animation_scale`만 읽음), 클리핑·z-order 반증은 진단 REPORT(main checkout `dev/active/arrow-visibility-diag-REPORT.md`) 몫이다.

- **진단 REPORT 대조**(`dev/active/arrow-visibility-diag-REPORT.md`, 읽음): 결론 "미확정, L1, 불확실성 High". 모순 없음 — 진단은 "애니메이션 분기가 phase 0(opacity 0)에 머무는 경로"를 1순위 미검증 후보로 남겼고, 이번 수정은 그 경로(초기 phase 0, 버스트 중 JS 커밋 0, 분기 교체 시 복원)를 모두 없앤다. 진단의 Android 전용 후보 H-A(elevation Z-pass)·H-B(대비 ≈0.35)는 스타일 변경 금지 범위라 손대지 않았다 → 실기기에서 여전히 안 보이면 그쪽이 남은 원인이다.
- **확인 대상 "버스트 종료 phase가 1(opacity 0), 정착 1→2"**: 확인함. loop(0→1)×3 종료 시점 phase=1 → opacity 0이 맞고, 이어서 settle timing(1→2, 250ms)이 0.72로 올린다(`TrainMarkerOverlay.tsx` interpolate `[0,0.25,0.75,1,2]→[0,1,1,0,0.72]`). 따라서 settle 단계의 종료 콜백이 오지 않거나 그 직전에 stop되면 opacity 0이 남는다 → 이번 수정은 어느 종료 경로든 `setValue(2)`로 덮는다.
- **추가 확정(RN 소스)**: `node_modules/react-native/Libraries/Animated/animations/Animation.js:143-151` — 네이티브 애니메이션 종료 시 사용자 종료 콜백을 **먼저** 부르고, 그 뒤 `animatedValue.__onAnimatedValueUpdateReceived(result.value)`로 JS 값을 덮고 AnimatedProps를 update한다. stop 경로에선 이 값이 중간값이라 동기 `setValue(REST)`를 덮을 수 있다 → `phase.stopAnimation(() => phase.setValue(REST))`로 재고정(네이티브 getValue 응답은 stop 이후 처리).

## 설계 선택 (★ 브리프 추천안 그대로)
선택: ★분기 스왑 제거 + phase REST 고정 (근거: 분리/복원 경합 자체를 없애고, JS 값과 네이티브 값이 항상 같은 REST=2로 맞아 어느 쪽이 이겨도 0.72)
- `MovingArrow`는 항상 phase 기반 opacity·translateY interpolate 하나만 쓴다. `animating` prop 제거.
- phase 초기값 = `ARROW_REST_PHASE`(2) → 마운트 직후·버스트 전 투명 프레임 없음.
- `restArrowPhase()` = `phase.stopAnimation()` → `phase.setValue(ARROW_REST_PHASE)`. 호출 지점: 정상 완료·stop(finished:false) 콜백, effect cleanup(포커스 이탈·background·signature 변경·언마운트), `canAnimate=false`(비포커스·background·reduce-motion), 안전 타임아웃(`3×900+250+500 = 3450ms`, `burst.stop()` 후 REST). `settled` 플래그로 1회만.
- 버스트 시작은 REST→0 `setValue` 후 기존 sequence(loop×3 → settle 1→2). 시작 시 0.72→0 한 프레임 전환은 기존 #492와 같고, 깜빡임 판단은 실기기 QA로 넘긴다.
- `bursting` state 제거 → 버스트 종료 시 리렌더도 없어짐(정지 상태 프레임 0 유지).
- 스타일(배치·elevation·색·alpha)·다른 파일 변경 없음. TrainPositionScreen은 #492의 `active={isScreenFocused}` 1줄만.

## 검증
- `npx jest src/components/station src/screens/station --watchman=false --maxWorkers=3` → Test Suites 19 passed, Tests 333 passed / 1 skipped, exit 0 (`logs/jest.log`)
- `npm run type-check` → exit 0 (`logs/typecheck.log`)
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 3파일> --max-warnings 0` → exit 0 (`logs/eslint.log`)
- RED: 수정 전 컴포넌트(d6bf6823 시점 소스)에 최종 테스트 → 5 failed / 23 passed (`logs/red-fixed-helper.log`)
- GREEN: 28/28 (`logs/green.log`)
- 역기록 회귀: 새 테스트 1건 RED(Expected 2, Received 0.4, `logs/red-writeback.log`) → GREEN 29/29
- 변이 1차: `restArrowPhase`의 `setValue(ARROW_REST_PHASE)` 삭제 → 7 failed(새 5 + 기존 2)
- 변이 2차(최종 코드): `restArrowPhase`를 `phase.stopAnimation()` 한 줄로 → 8 failed / 21 passed (`logs/mutation.log`). 두 번 모두 원복 후 소스 일치 확인
- 주의: RED 커밋(d6bf6823)의 phase 식별 헬퍼는 `toValue===1`이라 카드 fade-in Value를 잡는 버그가 있었다(실패 이유가 엉뚱했음). GREEN 커밋에서 settle(`toValue===2`)로 고쳤고, 고친 헬퍼로 수정 전 소스에서 RED를 다시 확인했다(위 red-fixed-helper).
- 미검증: 실기기(iPhone·Android) 표시, gfxinfo 프레임, Codex 리뷰(이 레인 범위 밖 — Jarvis 게이트).

## 실기기 수용 기준 (미실행 — 기기 조작 금지 범위)
- [ ] Android·iPhone에서 열차 위치 화면 진입 후 10초 이상 이동 중 카드 화살표 유지(버스트 종료 2.7초 이후에도)
- [ ] 다른 화면 갔다 복귀 후 화살표 유지(복귀 시 버스트 1회 후 유지)
- [ ] 앱 백그라운드 → 복귀 후 화살표 유지
- [ ] `adb shell settings put global transition_animation_scale 0` (복구: `... transition_animation_scale 1`) 상태에서 화살표 정적 표시(opacity 0.72)
- [ ] 버스트 종료 후 10초 `adb shell dumpsys gfxinfo <pkg> reset` → 10초 대기 → `dumpsys gfxinfo <pkg>` Total frames ≈0

## 위험·영향 범위
- 범위: `TrainMarkerOverlay`(열차 위치 화면 화살표)만. 모듈 외부 export 변화 없음(`MovingArrow`/훅은 내부).
- 위험: (1) 정지 상태에서도 뷰가 native animated 노드에 연결돼 있어, 원인 추정이 틀렸다면 다른 경로로 소실이 남을 수 있음 → 실기기 기준 1번으로 판정. (2) 버스트 시작 시 0.72→0 순간 전환(깜빡임) 가능성. (3) 타임아웃이 끝나기 전에 cleanup이 오면 `settled`로 중복 없이 1회 REST. (4) stop 후 역기록 재고정은 네이티브 getValue 응답이 종료 이벤트보다 뒤에 온다는 순서 가정(추정)에 기댄다 → 기기 확인: "진입 3초 이내 이탈→복귀", "느린 기기에서 타임아웃 경로(버스트 3.45초 내 콜백 없음)".

## 되돌리는 법
- 수정만 되돌리기(재적용 #492는 유지): `git revert 45a4ee6d ba70dd6d d6bf6823` (`git log --oneline`에서 SHA 확인)
- #492까지 전부 되돌리기(현재 main 상태): 이 브랜치를 병합하지 않거나 `git revert 45a4ee6d ba70dd6d d6bf6823 f30b5693`

## 사용 스킬
없음 — test-driven-development 등은 설치돼 있으나 로드하지 않음. 브리프의 RED→GREEN→변이 절차를 직접 적용.

## 테스트
- 추가(`TrainMarkerOverlay.test.tsx` "rest-phase guarantee" 6건): 완료 후 REST+opacity 0.72/translate 0, stop(finished:false) 후 REST, 콜백 없음+타임아웃 후 REST·stop 호출·running 0, blur/background/reduce-motion 전환 후 REST, 버스트 후에도 phase 단일 경로(phase 0.5 → opacity 1로 추종).
- 변경: reduce-motion 테스트 주석 정정(transition_animation_scale).
- 6번째: stop 후 늦은 네이티브 역기록(0.4) 뒤에도 stopAnimation 콜백이 REST로 복귀.
- red→green: 5 failed → 28 passed, 역기록 1 failed → 29 passed (위 검증 참조).

## 기존 실패
없음 (재적용 직후 기존 23건 전부 통과 — `logs/red.log`)

## 확인 필요
- 버스트 시작 깜빡임이 거슬리면 시작 키프레임을 REST와 맞추는 후속(브리프 언급) 검토.

## 레인 계약 라인
- 검증: `npx jest src/components/station src/screens/station --watchman=false --maxWorkers=3`(19 suites, 333 passed/1 skipped, exit 0), `npm run type-check`(exit 0), `npx eslint --no-eslintrc -c .eslintrc.js <변경 3파일> --max-warnings 0`(exit 0), RED·변이 2회 확인. 미검증: 실기기 표시·gfxinfo·Codex 리뷰.
- 위험·영향 범위: 열차 위치 화면 이동 중 카드 화살표만. 원인 추정이 틀렸다면(Android H-A/H-B) 실기기에서 여전히 안 보일 수 있음. 버스트 시작 0.72→0 순간 전환.
- 되돌리는 법: `git revert 45a4ee6d ba70dd6d d6bf6823`(수정만), `+ f30b5693`(#492까지).
- 사용 스킬: 없음 — 설치돼 있으나 로드하지 않음, 브리프 RED→GREEN→변이 절차 직접 적용
- 테스트: 신규 6건(rest-phase guarantee), red 5→green, 역기록 red 1→green, 전체 29/29
- 기존 실패: 없음


## FIX1 (QA FAIL 대응: D0~D5)

### 커밋
| SHA | 내용 |
|---|---|
| 8d90fe3e | RED: 기기 의미론 mock(timing 수준, native loop는 완료 미통지)으로 테스트 재설계. 구 코드에서 5 failed / 24 passed (`logs/fix1-red.log`) |
| d6f80768 | GREEN: 버스트를 단일 native `Animated.timing`(0→REST, 2950ms, linear)으로 교체 + effect 세대 가드 |
| e5de8ecb | D4 테스트 보강(리렌더로 커밋 style 재조회) → 변이 M5 사살 |
| (이 커밋) | REPORT FIX1 |

### 결함별 처리
- **D0 (P1) 해소(코드)**: `Animated.loop`·`sequence` 제거. 버스트 = `timing(phase, {toValue: REST, duration: 3×900+250, easing: linear, useNativeDriver})` 1개.
  - REST_PHASE = 3 + 250/900(≈3.278). 펄스 k는 phase [k, k+1], 정착은 [3, REST].
  - opacity interpolate: 펄스마다 [k, k+0.134, k+0.5, k+0.999]→[0,1,1,0], 이어서 [3, REST]→[0, 0.72]. translateY: [k, k+0.5, k+0.999]→[+T, −T/2, −T](방향 부호), [3, REST]→[−T, 0]. 키프레임은 기존 Easing.out(quad)의 p=0.25/0.75 시점을 선형 시간으로 근사.
  - 단일 timing은 native에서도 완료·stop 콜백이 오고 끝값 자체가 REST(0.72)라서 정착 단계가 없다. 안전 타임아웃 3450ms 유지(=버스트+500).
- **D1 (P2) 해소**: `generation` ref. effect마다 `++generation`, `restArrowPhase(phase, isCurrent)`의 stopAnimation 콜백은 `isCurrent()`일 때만 `setValue(REST)`. 이전 effect의 늦은 콜백은 무시 → 새 버스트를 끊지 않음.
- **D5 (P3) 해소**: 언마운트 effect cleanup에서 `generation`을 증가 → 언마운트 뒤 도착한 콜백은 setValue 안 함(테스트로 단언). 동기 `setValue(REST)`는 기존대로 cleanup 시점에 유지.
- **D2·D3·D4 (변이 생존) 해소**: loop/sequence mock·`finishAll` 삭제. `Animated.timing` mock은 start→duration 후 toValue+`{finished:true}`, stop→중간값+`{finished:false}`, 옵션 `dropEnd`(native 종료 이벤트 유실). 첫 프레임 테스트는 모든 phase 쓰기를 막고 초기값만으로 0.72 확인.
- 선택: ★브리프 추천안(단일 timing + 세대 토큰). 근거: 남은 투명 경로가 "native 완료 미통지" 하나라서, 완료 통지가 보장되는 단일 timing이 근본 제거.

### 변이 재확인 (`npx jest src/components/station/__tests__/TrainMarkerOverlay.test.tsx --watchman=false --maxWorkers=2`, 각 변이 후 원복)
| 변이 | 결과 | 잡은 테스트 | 로그 |
|---|---|---|---|
| M1 초기 phase 0 | 사살 1 failed | D2 first committed frame | logs/fix1-mut-M1.log |
| M4 cleanup settle 제거 | 사살 1 failed | D3 previous safety timeout | logs/fix1-mut-M4.log |
| M5 `!canAnimate` rest 제거 | 사살 1 failed(테스트 보강 후. 보강 전엔 생존 — D4가 리렌더 없이 stale style을 읽음) | D4 blur write-back | logs/fix1-mut-M5.log |
원복 확인: `git status --short` 비어 있음.

### 검증
- `npx jest src/components/station src/screens/station --watchman=false --maxWorkers=3` → Test Suites 19 passed, Tests 333 passed / 1 skipped, exit 0 (`logs/fix1-jest.log`, d6f80768 시점. e5de8ecb 후 대상 파일 29/29 `logs/fix1-green-file.log`)
- `npm run type-check` → exit 0 (`logs/fix1-typecheck.log`)
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 2파일> --max-warnings 0` → exit 0 (`logs/fix1-eslint.log`)
- RED: 구 소스 + 새 테스트 → 5 failed(D0·blur·D1·D3·D5) / 24 passed (`logs/fix1-red.log`). D2는 구 코드 초기값이 이미 REST라 통과(변이 M1 사살로 효력 확인).
- 미검증: 실기기 표시·펄스 모양 동일성(선형 근사), native 콜백 실제 순서. 기기 조작 금지 범위.

검증: 위 jest·type-check·eslint·RED·변이 3건 실행. 실기기·Codex 리뷰는 실행 안 함.
위험·영향 범위: `TrainMarkerOverlay`의 이동 화살표 애니메이션만. 잘못되면 버스트 펄스 모양이 달라 보이거나(선형 근사) 버스트가 재생되지 않을 수 있음. 정지 상태 opacity 0.72·스타일 블록은 무변경.
되돌리는 법: `git revert e5de8ecb d6f80768 8d90fe3e` (FIX1 전 상태 e6ec0a9a로 복귀).

사용 스킬: 없음(Skill 미로드) — 20분 예산에서 브리프·QA-REPORT의 TDD 절차(RED→GREEN→변이)를 직접 따름.
테스트: burst describe 재작성(기기 의미론 15건, 기존 burst 15건 대체) + 상단 loop spy 2건을 timing 기준으로 변경. RED 5 failed → GREEN 29/29.
기존 실패: 없음.

### 실기기 체크리스트(QA 1~8) 갱신
1. 버스트 종료 후 유지: 유지(확인 필요). 2. 진입 3초 안 갱신 시 2번째 버스트: D1 수정으로 재생 기대 — 확인 필요. 3·4·5·7: 변경 없음, 확인 필요(5는 정지 상태 프레임 0 그대로).
6. 시작 시 0.72→0 전환: 그대로 존재. 추가: 펄스 모양이 선형 키프레임 근사라 #492와 시각 동일성 확인 필요.
8. **D0**: 2.5~3.5초 구간에 투명 프레임이 없어야 함(정착 [3,REST]가 0→0.72로 상승). 코드상 해소, 녹화로 확인 필요.

## FIX2 (QA2 FAIL 대응 — 테스트·mock 전용)

### 변경
- `src/components/station/__tests__/TrainMarkerOverlay.test.tsx`만 수정(제품 코드 `git diff 2b50ee38 -- TrainMarkerOverlay.tsx` = 0바이트).
- D-QA2-2: mock `installDeviceAnimated`에 `dropAll` 추가(타이머 만료 시 값 착지·콜백 모두 없음) + `Run.from`(start 시점 값) 기록. 안전 타임아웃 테스트는 `dropAll`로 phase를 1(투명)에 고정 → `TIMEOUT_MS-10`에 opacity<0.05, `+10`에 REST.
- D-QA2-1(a): phase 0~REST 0.01 스윕 테스트(setValue+리렌더) — opacity<0.05는 정수±0.04·[2.95,3.03]에만, 펄스 plateau [k+0.2,k+0.5]≥0.9, [REST−0.02,REST]>0.6. (b): 버스트 run이 from=0, toValue≈3.278, duration=BURST_MS인지 단언.
- 선택: ★QA 수정안 (a)+(b) 채택. **수치 2곳은 QA 문안에서 조정** — 실제 키프레임이 [k+0.5→k+0.999] 선형 페이드아웃이라 [k+0.2,k+0.8]≥0.9는 제품 코드 자체가 위반(0.55에서 0.88), 정착 [3,REST] 선형 상승이라 REST−0.05에서 0.59. 그래서 ≥0.9는 [k+0.2,k+0.5], 정착 구간은 REST−0.02로 좁히고, 펄스 [k+0.2,k+0.8]>0.3을 추가.

### 변이표 (8건, 각 변이 후 원복. 로그 logs/fix2-mut-M*.log)
| 변이 | 결과 | 잡은 테스트 |
|---|---|---|
| M1 isCurrent 가드 제거 | 사살 2 failed | D1, D5 |
| M2 안전 타임아웃 본문 제거 | 사살 1 failed (QA2에선 생존) | forces REST via the safety timeout |
| M3 REST 끝 opacity 0 | 사살 11 failed | D0·D2·reduce-motion 등 |
| M4 마지막 펄스 opacity 0 | 사살 1 failed (생존→) | phase sweep |
| M5 정착 구간 투명 유지 | 사살 1 failed (생존→) | phase sweep |
| M6 언마운트 세대 bump 제거 | 사살 1 failed | D5 |
| M7 toValue→3 | 사살 1 failed (생존→) | D-QA2-1b |
| M8 시작 setValue(0) 제거 | 사살 1 failed (생존→) | D-QA2-1b |
변이는 정의 그대로 문자열 치환으로 적용. **편차**: 브리프의 `mut/` 복사본 대신 원본 소스에 변이→원복(try/finally)으로 실행(복사본 재구성 비용 회피). 종료 후 제품 파일 diff 0바이트, `git status`는 테스트 파일만 변경.

### 검증
- `npx jest src/components/station src/screens/station --watchman=false --maxWorkers=3` → Test Suites: 19 passed, 19 total / Tests:       1 skipped, 335 passed, 336 total, exit 0 (logs/fix2-jest.log)
- `npm run type-check` → exit 0 / `npx eslint --no-eslintrc -c .eslintrc.js <테스트파일> --max-warnings 0` → exit 0
- 미검증: 실기기, Codex 리뷰.

검증: 위 jest·type-check·eslint·변이 8건 실행.
위험·영향 범위: 테스트 파일만 변경 — 런타임 영향 없음. 스윕 테스트가 키프레임 상수에 민감(펄스 모양을 바꾸면 의도적으로 실패).
되돌리는 법: 이 FIX2 테스트 커밋을 `git revert`.

사용 스킬: 없음(Skill 미로드) — QA-REPORT 수정안과 변이 절차를 직접 적용.
테스트: 신규 2건(D-QA2-1a 스윕, D-QA2-1b 재생 단언) + 타임아웃 테스트 재작성. 변이 8/8 사살.
기존 실패: 없음.
