# REPORT — congestion-level-names

혼잡 4단계 명칭을 서울교통공사 기준(여유/보통/주의/혼잡)으로 통일. 단일 출처 = `getCongestionLevelName`.

## 변경 위치
| 파일 | 전 → 후 |
|---|---|
| src/models/congestion.ts:173-176 | HIGH '혼잡'→'주의', CROWDED '매우 혼잡'→'혼잡' (SSOT) |
| src/services/congestion/heatmapService.ts getLevelText | 중복 switch → getCongestionLevelName 위임 |
| src/components/prediction/HourlyCongestionChart.tsx LEVELS_LEGEND | 하드코딩 라벨 → getCongestionLevelName 파생 |
| src/components/design/NearbyStationCard.tsx | CONG_LABEL 표 삭제 → CONG_TONE[x].label |
| src/styles/modernTheme.ts congestion.*.label | 하드코딩 → getCongestionLevelName 파생 ('매우혼잡'→'혼잡', '혼잡'→'주의'). 사용처 있음(CongestionMeter/Bar/Dots, FavoriteRow, NearbyStationCard, congestionDisplay a11y)이라 키 유지 |
| 테스트 기대값 갱신 | congestionDisplay / atoms / NearbyStationCard / FavoriteRow / HourlyCongestionChart / ArrivalCard / congestionBars.realtime / HomeScreen·TrainSelection mock / heatmapService mock |
| 신규 src/models/__tests__/congestionLevelNames.test.tsx | 4단계 표·modernTheme·heatmap·범례·NearbyStationCard·a11y("8호차 보통 105%", 추천 칸) 고정 |

## 범위 밖(다른 개념이라 유지)
ReportType.CROWDED/ReportFilterBar/delayReport.ts '혼잡', DelayReason.CONGESTION(pdfService·delayCertificate), publicData.ts 파싱 맵, accessibilityService.getCongestionDescription(1~10 척도), useDelayDetection/delayResponseAlertService/useAlternativeRoutes 메시지 매칭 문자열, AlternativeRouteCard '혼잡 우회'.

선택: ★modernTheme label은 키 제거 대신 SSOT 파생(사용처 다수, 제거 시 파급 큼).

## 테스트
RED(Tests:       9 failed, 5 passed, 14 total) → GREEN: logs/red.log, logs/green.log. 전체 jest: 440 suites passed, 8196 tests passed (24 skipped 기존).

사용 스킬: 없음 — Skill 호출 없이 repo 규칙대로 직접 TDD 수행.
기존 실패: 없음

검증: `npx jest --watchman=false --maxWorkers=3` exit 0 · `npm run type-check` 무출력 통과 · 변경 ts/tsx `eslint --no-ignore --max-warnings 0` 무출력. 실기기 렌더는 미확인(텍스트 길이만 동일/짧음).
위험·영향 범위: 명칭만 변경. modernTheme(→models/congestion import 추가)이 토큰 소비처 전체에 영향. 혼잡 단계 명칭을 문자열 매칭하는 외부 코드가 있으면 영향(grep상 범위 밖 항목은 별개 개념).
되돌리는 법: 이 커밋 `git revert <SHA>` (로컬 커밋, push 안 함).
