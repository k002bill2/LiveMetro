# REPORT — route-summary-hooks-test

커밋: a2f0f7cb (test(design): spy 복원 순서), 가드 커밋은 `git log -2` 참조.

## 원인 (확인됨 — 추정과 일치)
- `describe` 레벨 `afterEach(jest.restoreAllMocks)`가 RNTL 자동 cleanup(import 시점 최상위 afterEach, 먼저 등록·나중 실행)보다 **먼저** 실행 → 마운트된 RouteSummaryImpl 아래에서 `useWindowDimensions`가 hook 없는 mock → 실제 구현(useState+useEffect)으로 바뀌어 ThemeProvider 비동기 갱신 시 "order of Hooks" 렌더 오류. Node 26에선 `window.dispatchEvent is not a function`으로 실패 노출(RED: 24 failed, logs/red-node26.log).
- 시도했다 버린 안: describe 훅에서 `cleanup()` 선행(동기/async act) → RNTL의 flushMicroTasks 후 cleanup 순서를 깨 FIX2 6건이 "overlapping act"로 실패.

## 수정
| 파일 | 변경 |
|---|---|
| RouteSummary.test.tsx / RouteSummaryLayout.test.tsx | describe 레벨 restoreAllMocks 제거 → import 직후 최상위 `afterEach(restoreAllMocks)` 1개 (RNTL cleanup 이후 실행). assertion 불변 |
| src/__tests__/renderErrorGuard.ts (신규), setup.ts | console.warn/error 래핑으로 "An error occurred in the <X> component" 포착, 전역 afterEach에서 throw |
| src/__tests__/renderErrorGuard.test.tsx (신규) | 가드 단위 테스트(React 포맷 %s 메시지 포착·무관 경고 무시) |

## 가드 범위·위반 목록
전체 스위트 적용(범위 축소 불필요). Node 24·26 전체에서 위반 0. 한계: 테스트 종료 후 늦게 나는 오류는 못 잡음; Node 26은 React가 warn 대신 throw하므로 이미 실패로 드러남.
같은 spy 패턴 전수: spyOn(useWindowDimensions)는 위 2파일뿐.

## EXIT 표
| 명령 | Node 24 | Node 26 |
|---|---|---|
| 두 스위트(+가드 테스트) | EXIT=0, 67 pass, 렌더오류 경고 0 | EXIT=0, 67 pass, 0 |
| 전체 jest | EXIT=0 (429 suites, 7948 pass) | EXIT=0 (동일) |
| 수정 전 두 스위트 | 경고 37 (통과) | 24 failed |
type-check EXIT=0, eslint(--no-ignore --max-warnings 0, 변경 5파일) EXIT=0. (worktree에서 --no-ignore 없이 실행 시 "File ignored" 경고.)

검증: 위 명령 전부 실행. 실기기·Metro 미사용. 가드 red→green은 단위 테스트로만 확인(실제 과거 커밋 대상 재현은 안 함: spy 복원 순서를 되돌리면 Node 26에서 실패하는 RED 로그로 대체).
위험·영향 범위: 전 테스트 공통 afterEach 가드 — 향후 렌더 오류를 삼키던 테스트가 새로 실패할 수 있음(의도). 제품 코드 무변경.
되돌리는 법: `git revert` 두 커밋(가드 커밋, a2f0f7cb).
사용 스킬: 없음 — 소규모 테스트 수정(스킬 미호출).
테스트: renderErrorGuard.test.tsx 추가, RED=logs/red-node26.log. 기존 실패: 없음(Node 24/26 기준 전체 통과).
확인 필요: 없음.

## FIX1 (QA 결함 보완)
커밋: FIX1 커밋(`git log --grep "late-throwing"`로 조회) (test(guard): exercise render-error guard through a real late-throwing component)

| 항목 | 처리 | 내용 |
|---|---|---|
| P2-1 | fixed | 가짜 console.warn 호출 제거. 마운트 후 setTimeout→setState로 늦게 throw하는 LateBoom을 실제 렌더, React가 낸 "An error occurred in the <LateBoom> component"를 takeRenderErrors로 단언 후 비움(전역 afterEach 실패 방지). 무관 경고 무시 케이스 유지 |
| P3-1 | documented | 아래 한계 참조. 코드 변경 없음, 후속 후보 |

Node 26 분기 근거: React의 reportGlobalError가 window.dispatchEvent 부재로 TypeError를 던져 warn 경로에 도달하지 못함(Node 26 jest env). 테스트가 dispatchEvent 부재 시에만 `() => true` 스텁을 임시 설치→finally 복원해 양쪽 Node에서 동일하게 warn 경로를 타도록 함.

가드 범위 한계(P3-1): 테스트가 `jest.spyOn(console,'warn'|'error').mockImplementation()`을 쓰는 구간은 래퍼가 교체되어 가드가 보지 못한다(후속 후보: spy 사용 테스트의 렌더 오류 은폐 점검). 본 가드 테스트 자체도 console.error/log를 spy하지만 warn은 유지.

변이 확인: 래퍼에서 포착 분기 제거 → 가드 테스트 FAIL (Node 24·26 EXIT=1: logs/fix1/mutation-node24.log, mutation-node26.log), git checkout -- 원복.

FIX1 EXIT 표 (logs/fix1/)
| 명령 | Node 24 | Node 26 |
|---|---|---|
| 가드 테스트 | EXIT=0 | EXIT=0 |
| 변이 시 가드 테스트 | EXIT=1 | EXIT=1 |
| 전체 jest | EXIT=0 | EXIT=0 |
type-check EXIT=0, eslint(--no-ignore --max-warnings 0) EXIT=0.
검증: 위 명령 전부 실행. 실기기 미사용.
위험·영향 범위: 테스트 파일 1개만 변경, 제품 코드 무변경.
되돌리는 법: FIX1 커밋(`git log --grep "late-throwing"`로 조회) 를 git revert.
