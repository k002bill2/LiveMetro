# REPORT — train-direction-fix

상태: 완료 (수정 커밋 `15f732f0`, 브랜치 `fix/train-direction`, push 안 함)

- [x] travelSign 순수 함수 + 테스트 (`src/screens/station/trainTravelSign.ts`)
- [x] TrainMarkerOverlay 화살표·translate·between 위치를 travelSign으로
- [x] TrainPositionScreen 산출(행선지 index) + listContent paddingBottom 보정
- [x] 게이트 3종
- [x] 커밋(로컬)

## 변경 파일
- `src/screens/station/trainTravelSign.ts` (신규): `resolveTravelSign({branch, direction, currentIndex, terminalIndex})` → `1 | -1`.
  - a. 순환 본선(`isLoop`): 테이블 `UP_IS_INDEX_INCREASING = {'2-0'}` → 내선(up)=+1, 외선(down)=−1. 행선지 비교 안 함.
  - b. 비순환: 행선지가 같은 branch에 있고 현재 역과 다르면 `sign(terminalIndex − currentIndex)`.
  - c. 그 외: 테이블 폴백(기본 = 기존 동작 up=−1/↑, down=+1/↓).
- `src/components/station/TrainMarkerOverlay.tsx`: `export type TravelSign`, `OverlayTrain.travelSign`(필수), `computeMarkerTop(..., travelSign = 1)` — −1이면 경계를 `(index+1)×ROW`. 화살표 Chevron/배치/translate 부호를 travelSign으로(`direction` 직접 사용 제거). between 스택 슬롯은 경계 기준 키.
- `src/screens/station/TrainPositionScreen.tsx`: 행선지명을 `resolveStationIdForPosition`(역 이름 조인과 같은 규칙)으로 branch index에 매핑해 travelSign 산출. `paddingBottom = max(spacing.s8, ceil(카드높이/2))`.
- 테스트: `trainTravelSign.test.ts`(신규), `TrainMarkerOverlay.test.tsx`·`TrainPositionScreen.test.tsx`(케이스 추가).
  - 기존 테스트 1건 수정: "first station between card inside list top"은 9호선 up + 행선지 불명 → 이제 travel −1(아래 경계)이 되므로 의도(첫 역 +1 위 경계)를 유지하도록 `direction: 'down'`으로 바꿈. travel −1 끝 역은 새 테스트로 덮음.

## 수용 기준 ↔ 테스트
1. 2호선 내선 성수행 왕십리·한양대 departed → ↓(ChevronDown 글리프 + 카드 아래 배치): `TrainPositionScreen travel direction › 2호선 내선 성수행 … (진단 재현)` + 내선 entering 위 경계.
2. 외선(down) → ↑: `2호선 외선(down) train points ↑`.
3. 비순환(3호선 실데이터 첫/끝 역명): 행선지 index 감소 → ↑ / 증가 → ↓ (+ 순수 함수 테스트).
4. −1 between=아래 경계 가운데, +1=위 경계 가운데(오버레이·화면 양쪽). −1에서도 같은 역 겹침 ≤ 21pt(fs 1, 1.3).
5. (paddingBottom은 현재 토큰 s8=32 ≥ ceil(h/2)라 fontScale 2까지 관측 변화 없는 가드 — 끝 역 테스트는 RED에서도 통과했으므로 red→green 증거 아님) 첫 역 +1 top ≥ 0(fs 1/1.15/1.3/2), 마지막 역 −1 bottom ≤ 콘텐츠 높이(fs 1/1.3/2).
6. 폴백(행선지 브랜치 밖/같은 역) = 기존 화살표 매핑(순수 함수 4케이스 + 화면 1케이스).

## 검증:
- RED: `npx jest src/screens/station/__tests__/trainTravelSign.test.ts src/screens/station/__tests__/TrainPositionScreen.test.tsx src/components/station/__tests__/TrainMarkerOverlay.test.tsx --watchman=false` → 3 suites failed, 10 failed / 77 passed (`logs/red.log`; trainTravelSign 스위트는 모듈 없음으로 실패).
- GREEN 동일 명령 → 3 suites, 96 passed.
- 게이트: `npx jest src/components/station src/screens/station src/styles/__tests__ --watchman=false` → 22 suites passed, 405 passed / 1 skipped (`logs/green.log`).
- `npm run type-check; echo TSC=$?` → **TSC=2 (게이트 미충족)**. 오류 3건 전부 gitignore된 브리프 입력물 `dev/active/train-direction-fix/input/repro.test.tsx`(12·13행 `b possibly undefined` 2건은 변경 전부터 존재 → base에서도 type-check는 0이 아님; 17행 1건은 `travelSign` 필수화로 신규). 그 외 경로 오류 0건(`grep -v input/` 카운트 0). 커밋 대상 아님·CI에 없음.
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 6파일>; echo ESLINT=$?` → ESLINT=0.
- jest 게이트 exit: JEST=0.
- glyph 단언(ChevronDown/ChevronUp) 추가 후 Chevron 선택을 일부러 반전 → 2 failed / 28 passed, 복원 → 30 passed (RED→GREEN).
- 미검증: 실기기/시뮬레이터 렌더(금지 범위), 실 API의 `terminalName` 표기와 lines.json 역명 매칭률.

## 위험·영향 범위:
- 열차 위치 화면(TrainPositionScreen)의 마커 화살표·between 카드 위치만. 산출이 틀리면 화살표가 반대로/카드가 1행 어긋남(기존 결함과 같은 종류) — 크래시 경로 없음.
- 비순환 노선은 이제 행선지 기반이라, API `terminalName`이 역명과 매칭 안 되면 폴백(기존 매핑)으로 감.
- `OverlayTrain.travelSign` 필수화 — 소비처는 TrainPositionScreen 하나(grep 확인: OverlayTrain/computeMarkerTop 사용 파일 4개 = 2 소스 + 2 테스트).

## 되돌리는 법:
- `git revert 15f732f0`. REPORT 커밋은 별도 docs 커밋.

사용 스킬: superpowers:verification-before-completion → 게이트를 파이프 없이 재실행해 실제 exit code(TSC=2)를 확인, "통과" 표기를 정정.
선택: ★단일 커밋(브리프는 소스·테스트 단계별 커밋을 요구했으나, 분리하면 중간 커밋이 TravelSign 타입 부재로 tsc 실패 — 빌드 깨진 커밋 금지를 우선)
서브에이전트: 분할 안 함 — 오버레이 입력 타입과 화면 산출이 한 인터페이스로 맞물려 있고 전체 변경이 6파일·수 분 규모라 조율 비용이 더 큼.
테스트: 위 수용 기준 1–6 (신규 1파일 + 2파일 추가 케이스). RED 10 실패 → GREEN 96 통과.
기존 실패: `input/repro.test.tsx` tsc 12·13행 2건 (gitignore 입력물, 변경 전부터 존재).

## 확인 필요
0. 결정 필요 — 폴백 해석: 행선지 미해석 시 travelSign은 기존 화살표 매핑(up=↑)을 유지하지만, 구현 2항대로 그 열차(travel −1)의 진입/전역출발 카드는 이제 아래 경계에 그림(이전엔 위 경계). 1호선 지선 간 행선지 등 비순환 노선에서 행선지 미해석이 잦으면 가시적 변화가 큼. 기존 위치 유지를 원하면 폴백일 때 between만 +1로 두는 변경 필요.
1. 지선/타 노선 방향 테이블(L2, 미반영): 1호선 서울→청량리 지선(up=index 증가 추정), 1호선 본선 남쪽(up=index 감소 추정), 2호선 성수지선·신정지선, 3호선(up=index 감소 추정). 현재는 행선지 기반으로 처리되고 행선지 불명일 때만 기존 매핑 폴백.
2. 순환 경계: 시청(index 0) travel +1 진입/전역출발 카드는 paddingTop 덕에 목록 안(위 경계)에 그려지지만, 실제 이전 역(충정로, 마지막 index)과의 래핑 표현은 범위 밖.
3. `input/repro.test.tsx`는 새 필수 필드 때문에 tsc 대상이면 오류 — 필요하면 Jarvis가 삭제/수정.
4. 실기기에서 내선·외선·3호선 화살표 방향 육안 확인.
