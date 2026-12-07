# REPORT — train-card-overflow

## 원인 (수치)
- 카드 고정 height 38 (TRAIN_MARKER_HEIGHT). 내용: caption1 lineHeight 21 + caption2 lineHeight 20 = 41, + border 1.5×2 = 3 → 최소 44 (fontScale 1.0). 38 대비 6pt 부족 → 가운데 정렬(justifyContent:center)로 위·아래 각 3pt씩 테두리에 겹침.
- #519·#521에서 글자 15px 상향(lh 21/20)했으나 높이 상수는 그대로. Android fontScale 1.3이면 lineHeight도 비례해 41×1.3=53.3 + 3 = 56.3 → 38 대비 18pt 부족.

## 변경
- `src/components/station/TrainMarkerOverlay.tsx`: `getTrainMarkerHeight(fontScale)` = ceil((21+20)×clamp(fontScale,1,1.3) + padding 4×2 + border 3). fontScale 1.0 → 52, 1.3 → 65. Text에 `maxFontSizeMultiplier=1.3`(높이 상한과 동일 상수 MARKER_MAX_FONT_SCALE). 카드는 useWindowDimensions().fontScale로 높이 결정, paddingVertical 4 추가.
- `computeMarkerTop(..., markerHeight = TRAIN_MARKER_HEIGHT)`: 중앙 정렬 오프셋·스택 간격(높이+STACK_GAP)이 실제 높이를 사용. 화살표 배지는 카드 top/bottom 기준 absolute라 자동으로 새 높이를 따라감. 행 높이 72: 1.3배에서도 65 < 72(at-station 중앙 정렬 음수 아님).
- 테스트: TrainMarkerOverlay.test.tsx(높이 ≥ lineHeight합×scale+padding+border, scale 1/1.15/1.3, 상한, 스택 비중첩, 렌더 높이), TrainPositionScreen.test.tsx(고정 높이 가정 보정).
- 같은 화면의 다른 고정 height 2줄 카드: StationTimelineRow(72)는 한 줄 라벨 행이라 대상 아님(grep으로 TRAIN_MARKER_HEIGHT 사용처 3곳만 확인).

## 사용 스킬: 없음 — 단일 컴포넌트 수정, 스킬 호출 없이 TDD 순서(RED→GREEN)로 직접 수행
## 테스트
RED(`logs/red.log`, 기존 소스+신규 테스트): 6 failed / 31 passed. GREEN(`logs/green.log`): `npx jest src/components/station src/screens/station --watchman=false` 19 suites passed, 348 passed, 1 skipped.
## 기존 실패: 없음
## 검증
`npm run type-check` exit 0, 변경 3파일 eslint exit 0. 미검증: 실제 갤럭시 기기 렌더(금지 사항), iOS 시각 확인(iOS는 fontScale 1에서 카드가 38→52로 커짐; 행 72 안에 들어감).
## 위험·영향 범위
TrainMarkerOverlay 카드가 커져(38→52) 인접 행과의 시각 간격이 줄 수 있음; 같은 역 스택·between 위치 계산이 바뀜. 다른 화면 영향 없음.
## 되돌리는 법
이 커밋 `git revert <SHA>` (커밋 SHA는 아래 최종 메시지 참조).
## 확인 필요
Dimensions fontScale은 jest에서 2로 모킹돼 상한(1.3)이 적용됨.
