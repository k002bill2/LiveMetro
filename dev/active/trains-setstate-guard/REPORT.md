# REPORT — trains-setstate-guard

상태: 완료 (커밋 2개, 미푸시)

## 변경 요약
- `src/hooks/useRealtimeTrains.ts`
  - `updateState`가 병합 결과를 직전 상태와 비교해 화면 내용이 같으면 `setState`를 호출하지 않는다.
  - 비교 대상: `loading`·`error`·`errorKind`·`isStale` + trains 표시 필드(id·lineId·direction·directionLabel·currentStationId·nextStationId·finalDestination·status·arrivalTime(ms)·delayMinutes·trainType).
  - 제외: `train.lastUpdated`(매 fetch 앵커), `state.lastUpdated`(소비 화면 없음 — 아래 blast-radius).
  - stale 타이머 재설정·`lastFetchAtRef`·retry 카운트·`onDataReceived`는 그대로(데이터 도착 신호 유지).
- `src/hooks/useTrainPositions.ts`
  - 모든 state 쓰기를 `applyState(updater)`로 모았다. positions 전 필드(trainNo·subwayId·stationId·stationName·direction·terminalName·status·isExpress·isLastTrain·receivedAt) + lastUpdated(ms)·isStale·error·loading이 같으면 생략.
  - direct 경로는 성공마다 `lastUpdated = new Date()`가 바뀌어 계속 렌더된다(화면이 "HH:MM 기준"으로 표시하므로 의도).
- 테스트 2개 신규: `src/hooks/__tests__/useRealtimeTrains.renderGuard.test.ts`(5), `src/hooks/__tests__/useTrainPositions.renderGuard.test.ts`(3).

### 설계 메모 — 왜 `setState(prev => same ? prev : next)`가 아니라 ref 판정인가
- 브리프 ★2는 함수형 updater로 같은 참조를 반환하는 형태를 제시했다. 먼저 그대로 구현해 측정했다.
- 결과: 같은 데이터 2회 시 렌더 카운터 Expected 2 / Received 3. React는 fiber에 대기 lane이 남아 있으면 eager bail-out을 못 하고 컴포넌트 함수를 1회 더 호출한 뒤 bail-out한다(커밋은 없음).
- 그래서 최신 상태를 `latestStateRef`에 미러링하고, 같으면 `setState` 자체를 부르지 않는다. 모든 state 쓰기가 `updateState`/`applyState` 한 곳을 지나므로 미러는 정확하다.
- 선택: ★ref 판정(사유: 수용 기준 "추가 렌더 0회"를 결정적으로 충족).

## blast-radius (소비처 확인)
- `useRealtimeTrains` 소비처 7곳: `HomeFavoriteRow.tsx:39`(trains·error), `DraggableFavoriteItem.tsx:137`(trains·error), `StationNavigatorScreen.tsx:56`(loading·refetch), `TrainSelectionScreen.tsx:115`·`StationDetailScreen.tsx:190`(trains·loading·error·refetch), `RouteGuidanceScreen.tsx:312`(trains). `departureDetection.ts`는 주석 언급만.
  - `lastUpdated`·`isStale`을 읽는 소비처 0곳(grep). `train.lastUpdated`를 읽는 화면/컴포넌트 0곳.
  - ETA 카운트다운이 훅의 30초 리렌더를 시계로 쓰는지 점검(Date.now() 기반 렌더 계산이 내용 동일 시 멈출 위험): 전부 자체 시계 보유 — `HomeFavoriteRow.tsx:72`(1초/30초 setInterval), `DraggableFavoriteItem.tsx:152`(30초), `StationDetailScreen.tsx:181`·`TrainSelectionScreen.tsx:106`(1초), `RouteGuidanceScreen.tsx:225`(세션 nowMs). `StationNavigatorScreen`은 loading만 사용. → 카운트다운 정지 회귀 없음.
  - → `lastUpdated`만 바뀐 경우 갱신 경로를 두지 않았다. 반환값 `lastUpdated`는 마지막으로 내용이 바뀐 시점의 값이 된다(계약 변화, 현재 소비자 없음).
- `useTrainPositions` 소비처: `TrainPositionScreen.tsx:62`(positions·loading·error·isStale·lastUpdated·refetch). lastUpdated를 비교에 포함해 표시 시각은 그대로 갱신된다.
- `dataManager.ts`·`arrivalService.ts`·`TrainMarkerOverlay.tsx`·`TrainPositionScreen.tsx` 미수정.

## 검증
- RED: `npx jest src/hooks/__tests__/useRealtimeTrains.renderGuard.test.ts src/hooks/__tests__/useTrainPositions.renderGuard.test.ts --watchman=false` → 4 failed, 4 passed (가드 4건 실패: Expected 3 / Received 4). 로그 `logs/red.log`
- GREEN: 같은 명령 → 8 passed. 로그 `logs/green.log`
- `npx jest src/hooks --watchman=false --maxWorkers=2` → Test Suites 55 passed, Tests 952 passed, exit 0 (`logs/jest-hooks.log`)
- `npx jest src/screens/home src/screens/station --watchman=false --maxWorkers=2` → 10 suites passed, 198 passed / 24 skipped, exit 0 (`logs/jest-screens.log`). skip은 기존 `.skip` 표기(2개 파일)로 이번 변경과 무관.
- `npm run type-check` → exit 0
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 4파일>` → exit 0
- 미검증: 실기기 배터리·발열 실측, 렌더 횟수 실측(Profiler). Codex 검증은 이 레인에서 실행하지 않음(Jarvis 게이트).

검증: 위 jest 3종·type-check·eslint 실행. 실기기/Profiler 렌더 실측은 안 함.
위험·영향 범위: 비교 함수가 화면이 쓰는 필드를 빠뜨리면 그 필드만 바뀐 갱신이 화면에 안 보인다. 영향: 홈 즐겨찾기 행·역 상세/열차 선택/길안내 도착 표시, 열차 위치 화면. Train/TrainPosition에 필드가 추가되면 비교 함수에도 추가해야 한다.
되돌리는 법: `git revert 52a5cd15` (테스트까지 되돌리려면 `git revert 52a5cd15 1e0ffe80`).

사용 스킬:
- superpowers:test-driven-development → 가드 테스트를 먼저 작성해 RED(4건)를 확인한 뒤 구현.
- 프로젝트 스킬(react-native-development 등) 미호출 — 25분 예산, 훅 내부 비교 로직만이라 UI 패턴 해당 없음.
테스트: 신규 2파일 8케이스. RED 4 failed → GREEN 8 passed. 기존 훅 테스트 기대값 변경 없음.
기존 실패: 없음

## 서브에이전트별 결과
- 분할하지 않음. 사유: 두 훅 변경이 각각 수십 줄이고 25분 시간 예산에서 워크트리 2개 생성·재적재 비용이 더 컸다. 메인이 직접 구현·검증.

## 확인 필요
- `useRealtimeTrains`의 반환 `lastUpdated`가 "마지막 내용 변경 시각"으로 의미가 바뀜. 향후 "n초 전 갱신" 표시를 붙이면 비교에 포함하거나 별도 경로가 필요.
