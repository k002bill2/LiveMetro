# dr3-shell REPORT (QA r2 회귀·잔여)

| 항목 | 상태 | 비고 |
|---|---|---|
| R1 FavoriteRow 역명 소실 | 완료 | nameRow flexWrap wrap + columnGap 6/rowGap 2, stationName flexShrink 제거 → maxWidth 100%. 렌더 테스트 2건 추가(RED→GREEN 확인) |
| 16 TrainSelection headerRight 「실시간」 | 제외(중복) | `TrainSelectionScreen.tsx:355-358`에 이미 「실시간」 배지(점+라벨) 존재 → headerRight 미추가 |
| 20(부분) 뒤로 버튼 라벨 | 부분 | 설치된 native-stack 7.21.0에 `headerBackAccessibilityLabel` 옵션 없음(소스 grep 0건; context7 미조회 — 로컬 타입으로 확인). 대안 `headerBackTitle: '뒤로'`(minimal 모드라 시각 변화 없음) 적용. **VoiceOver 실제 읽힘은 미검증**(시뮬레이터 금지) → 병합 후 QA 확인 필요 |

## 게이트
- tsc --noEmit -p . : EXIT=0
- eslint(변경 4파일, max-warnings 0): EXIT=0
- jest src/components/design src/navigation: 9 suites/109 tests, EXIT=0
- lint-typography: EXIT=0

## 변경 파일
src/components/design/FavoriteRow.tsx, src/navigation/headerOptions.ts, 각 __tests__

## i18n 변경 요청 / 공통 변경 요청 / 새 연결 버튼
없음

검증: 위 게이트 4종 실행. 미검증: iOS 실렌더(편집 모드 줄바꿈), VoiceOver 라벨, 전체 jest.
위험·영향 범위: FavoriteRow는 즐겨찾기·홈 공용 — 역명이 길면 pill이 다음 줄로 내려가 행 높이 증가 가능. headerOptions는 루트·설정 스택 전 화면의 뒤로 버튼.
되돌리는 법: 이 레인 커밋 revert(git log의 fix(design) R1 / headerBackTitle 커밋).
사용 스킬: test-driven-development 절차(RED→GREEN) 직접 적용, 별도 Skill 로드 없음. 테스트: FavoriteRow 2건·headerOptions 1단언 추가. 기존 실패: 없음.
