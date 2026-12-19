# REPORT — congestion-trainno-prefix

## 요약
- 2호선: 혼잡도 열차번호(항상 2xxx)와 도착·위치 API 번호(2·3·8·1·5 앞자리)를 **끝 3자리 키**로 매칭 → fixture 기준 매칭 17 → **28편성**(모호 0).
- 4호선: 혼잡도 **6xxx → 4xxx** 앞자리 치환 → 정확 매칭 10 → 14(신선도 5분 적용 시 5 → 7).
- 5·7호선: 기존 정확 매칭 유지(회귀 테스트로 확인).
- 같은 키가 여러 혼잡도 열차에 걸리면 방향(inOutSe/upbdnbCd ↔ 앱 direction)으로 좁히고, 그래도 1개가 아니면 `unavailable`("측정 열차 아님" 단정 안 함).
- 표시 규칙(levelFromRate·0% 미측정·캡션·추천 칸·UI)은 변경 없음.

## 변경 파일
- `src/services/api/seoulMetroCongestionApi.ts` — `congestionMatchKey(line, trainNo)` 추가(단일 SSOT, 양쪽 번호에 동일 적용).
- `src/services/congestion/realtimeCongestionService.ts` — `matchTrainCongestion`가 키 매칭 + `pickCandidate`(방향 타이브레이크, 모호 시 null→unavailable).
- `src/services/congestion/__tests__/realtimeCongestionService.trainNoPrefix.test.ts` (신규, 14 tests)
- `src/services/api/__tests__/__fixtures__/congestion/trainno-prefix-1316.json` (신규, 실측 축약본·키 없음). `input/` 원본은 미커밋.

## 노선별 규칙·근거
| 노선 | 규칙 | 근거 |
|---|---|---|
| 2 | 숫자만 → 끝 3자리 | 혼잡도 70/70이 2xxx. 같은 분 대응: 3171 교대 외선↔2171 서초→교대 d1 / 3173 방배 외선↔2173 사당→방배 d1 / 3192 사당 내선↔2192 사당→낙성대 d0 / 3185 합정 외선↔2185 홍대입구→합정 d1 / 8178 아현 내선↔2178 이대→아현 d0 / 3174 동대문역사문화공원 내선↔2174 d0 / 3169 삼성↔2169 선릉→삼성 d1 / 3198 삼성 내선↔2198 종합운동장→삼성 d0 / 3163 건대입구 외선↔2163 성수 d1. 지선: 1583 신설동↔2583, 1586 신설동↔2586(혼잡도 방향 null). 방향 불일치 0건. 위치 API 끝 3자리 중복 0건 |
| 4 | 4자리 6xxx → 4xxx, 그 외 숫자 그대로 | 신선한 6xxx 2건 모두 위치·방향 일치: 6572(13:19:40) 동작→이촌 d0 ↔ 4572 동작/0, 6312(13:14:48) 미아사거리→미아 d0 ↔ 4312 미아/0. 위치 불일치 2건(6307 금정→산본 ↔ 4307 대야미, 6567 금정→산본 ↔ 4567 상록수)은 occrDt 13:07:49·13:00:12로 수집 시점 기준 5분 초과 → 기존 `REALTIME_CONGESTION_MAX_AGE_MS` 검사로 unavailable(오표시 없음). 방향 불일치 0건. 혼잡도 내 4abc·6abc 동시 존재 0건. 끝 3자리 매칭은 위치 API 중복(069·572~575·078) 때문에 미채택 |
| 5·7 | 숫자만(기존) | 앞자리 동일 |

선택: ★4호선 6→4 치환 적용(신선한 표본 2/2 위치·방향 일치, 반례 2건은 기존 신선도 게이트로 차단, 키 충돌 시 unavailable 가드 — 함수 1줄 삭제로 되돌릴 수 있음). 표본이 작으므로 실측 재확인 권장(확인 필요 참조).

## 매칭 수 (fixture 기준, 위치 API 열차=앱 열차)
| 노선 | 앱 열차 | 혼잡도 열차 | 전 | 후 | 모호 | 전(신선) | 후(신선) |
|---|---|---|---|---|---|---|---|
| 2 | 36 | 70 | 17 | 28 | 0 | 17 | 28 |
| 4 | 41 | 29 | 10 | 14 | 0 | 5 | 7 |
(신선 = 13:16:00 기준 occrDt 5분 이내)

## 호출부 점검(blast radius)
- `congestionMatchKey`: 신규 export, 호출부 = `realtimeCongestionService.matchTrainCongestion`만.
- `matchTrainCongestion` 호출부: `src/hooks/useRealtimeLineCongestion.ts:87`(Map 키 = 앱 id) → `useRealtimeTrainCongestion`(`matches.get(trainId)`), `StationDetailScreen.tsx:347`(`realtimeMatches.get(t.id)`). 시그니처 불변.
- `summary.trainId`가 새 매칭에서는 혼잡도 번호(2171)이며 앱 번호(3171)가 아님. `rg "\.trainId|trainId ===" src/hooks src/utils src/components/train src/screens/station` → `useCongestion.ts:333`은 Firestore 크라우드 요약 비교(실시간 경로 아님), `useNotifications.ts:160`은 지연 알림. 실시간 summary.trainId를 앱 번호와 비교하는 소비자 없음.

## 검증
검증: `npx jest src/services/api src/services/congestion src/hooks src/screens/station src/utils --watchman=false` → exit 0, 121 suites / 2174 tests passed · `npm run type-check` → exit 0 · `npx eslint --no-ignore --max-warnings 0 <변경 ts 3개>` → exit 0. 실기기·실 API 미검증(브리프상 금지).
위험·영향 범위: 2·4호선 실시간 혼잡도 매칭(역 상세·열차 선택 카드). 규칙이 틀리면 다른 열차의 혼잡도가 표시될 수 있음 — 2호선은 같은 분 끝 3자리 유일성, 4호선은 6xxx 표본 2건에 의존. 키 충돌은 unavailable로 막음. 5·7호선 영향 없음.
되돌리는 법: `git revert <이 커밋 SHA>` (4호선만 끄려면 `congestionMatchKey`의 `line === '4'` 줄 삭제).

사용 스킬: test-automation → fixture 기반 Happy/Edge(충돌·방향 없음)/회귀(5·7) 테스트 구성. test-driven-development: 미호출 — 프로젝트 test-automation 스킬로 RED→GREEN 수행.
테스트: 신규 `realtimeCongestionService.trainNoPrefix.test.ts` 14건. RED(구현 전) 11 failed / 3 passed → GREEN 14/14. (RED 이후 테스트 자체 수정 2건: fixture 실제 혼잡률 값 사용, 4호선 4069 occrDt 13:10:03에 맞춘 NOW4.)
기존 실패: 없음. jest 종료 시 "A worker process has failed to exit gracefully" 경고(exit 0) — 이번 변경과 무관한 기존 경고로 추정, 미조사.

## 확인 필요
- 4호선 6xxx 규칙은 신선한 표본 2건 근거 — 다른 시간대 스냅샷으로 재확인 권장.
- 혼잡도 API 위치가 1~5역 늦게 나오는 행 다수(4호선 정확 매칭 4068·4077 등도) — 위치 기반 검증 불가의 근본 원인.
- 브리프의 "2155(혼잡도 없음)"는 fixture에 없어 합성 id로 테스트, 실측 미측정 예시는 위치 API 2182 사용.
- 브리프의 3171 혼잡률(114·139…)은 fixture 값(130.2·150.39…)과 다름 — 다른 시점 관측으로 추정, 테스트는 fixture 값 사용.
