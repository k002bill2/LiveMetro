# congestion-rate-level REPORT

칸별 혼잡 단계를 grade 코드 대신 혼잡률(%)로 분류.

## 변경
- `src/services/api/seoulMetroCongestionApi.ts`: `levelFromRate` 추가(≤80 LOW / ≤130 MODERATE / <150 HIGH / ≥150 CROWDED), `parseCars`가 rate 기반 level, grade는 `rawGrade`로만 보존. `mapCongestionGrade`·`GRADE_TO_LEVEL` 삭제(호출부는 테스트뿐, grep 확인).
- `src/models/congestion.ts`: `RealtimeCarCongestion.rawGrade?: string | null` (optional → 기존 fixture 영향 없음).
- 테스트: 경계값 8종, grade "1"+141→HIGH, grade 누락→분류, rate null→level null. 기존 line2 기대값에 rawGrade 추가.
- 로그: logs/red.log(12 failed) → logs/green.log.

## 기록
- 라벨 불일치(미변경): HIGH 라벨 '혼잡' vs 공사 명칭 '주의'.
- 선택: ★levelFromRate를 API 파싱 파일에 둠(파싱 계층 근접).

사용 스킬: 없음 — 파싱 계층 1곳의 소규모 TDD, 스킬 호출 생략(RED→GREEN은 직접 수행).
테스트: levelFromRate 8경계 + 파싱 3케이스. RED 12 failed → GREEN 230 suites/3434 passed.
기존 실패: 없음.

검증: `npx jest src/services/api src/services/congestion src/hooks src/screens/station src/components src/utils --watchman=false` 230/230 suites 통과; `npm run type-check` 오류 0; `npx eslint --no-ignore <변경 3파일> --max-warnings 0` exit 0. 실기기·실 API 미검증.
위험·영향 범위: 칸별 level 분류 경계 변경 → 칸별 막대 색·추천(level 소비처)에서 기존 grade 기반 대비 더 혼잡하게 표시될 수 있음. 크라우드 제보 경로·라벨·UI 무변경.
되돌리는 법: 이 커밋 `git revert <SHA>` (로컬 커밋, 미푸시).
