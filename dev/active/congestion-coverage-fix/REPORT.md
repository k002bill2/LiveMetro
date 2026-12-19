# congestion-coverage-fix REPORT

## 변경
- `seoulMetroCongestionApi.ts`: `fetchLineCongestion` → `LineCongestionResult | null` (`{trains, source:'live'|'fallback'}`). 실패·캐시 폴백 시 source='fallback'.
- `realtimeCongestionService.ts`: `getRealtimeLineSnapshot`·`matchTrainCongestion`이 결과 객체를 받음. fallback에서 스냅샷에 없는 열차 → `unavailable`(캡션 숨김), 있는 열차는 기존대로 measured(5분 freshness 유지).
- `useRealtimeLineCongestion.ts`: 상태 타입 마이그레이션(호출부 전부: hook·service·테스트).
- 테스트: QA 재현을 `seoulMetroCongestionApi.test.ts`로 이전, fallback 케이스 추가(`realtimeCongestionService.test.ts`). 헬퍼 `src/__tests__/congestionTestUtils.ts`(`appTrainId`, `liveSnapshot`, `fallbackSnapshot`). station 3개 테스트의 `u1`/`u2` → `train_7077_1007000760`/`train_7078_…`.

## 선택
- 선택: ★결과 객체(`{trains, source}`)(브리프 예시, matchTrainCongestion이 source를 직접 봄)
- `useCongestion.realtime.test.ts`의 hook 인자 trainId는 실형식으로 바꾸면 Firestore 요약 매칭(summary.trainId='2145')이 깨져 원복 — 동작 변경 없는 교체 범위 밖. 확인 필요: useCongestion의 Firestore 경로 trainId 형식.

## 검증
- RED(수정 전 소스, 새 테스트): `logs/red.log` 12 failed → GREEN `logs/green.log` 38 passed.
- `npx jest src/screens/station src/components src/hooks src/services/congestion src/services/api src/utils --watchman=false` → 230 suites / 3420 tests passed, exit 0.
- `npm run type-check` exit 0. 변경 ts/tsx `eslint --no-ignore --max-warnings 0` 무출력(통과; worktree는 --no-ignore 필요).
- 미검증: 실기기·실 API.

## 위험·영향 범위
fetchLineCongestion/getRealtimeLineSnapshot 반환 형태 변경 — 호출부는 hook 1곳뿐(grep 확인). 오류 시 혼잡도 캡션이 숨겨짐(의도).

## 되돌리는 법
`git revert <커밋 SHA>`(로컬 커밋 2개, `git log -2`).

사용 스킬: 없음 — 브리프가 범위 명확, test-first는 RED/GREEN 로그로 대체.
테스트: 위 참조. 기존 실패: 없음.
