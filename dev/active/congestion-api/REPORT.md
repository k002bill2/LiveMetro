# congestion-api REPORT (CP1+CP2)

## 변경 파일
- CP1 (87427a0d, 기존): `src/services/api/seoulMetroCongestionApi.ts`, `src/models/congestion.ts`(RealtimeTrainCongestion·RealtimeCarCongestion, `CarCongestion.rate?: number|null` 선택 필드), fixture 4종, `seoulMetroCongestionApi.test.ts`
- CP2 (이번 커밋): `src/services/congestion/realtimeCongestionService.ts`(매칭·Summary 변환), `src/hooks/useRealtimeTrainCongestion.ts`(30초 폴링·cleanup), `src/hooks/useCongestion.ts`(useCongestion·useTrainCongestion에 API 우선·Firestore 폴백 연결), 테스트 2종
- 화면(`src/screens/**`)·functions·rules·.github·.env* 변경 없음. 의존성 추가 없음. 실 API 호출 없음(네트워크 mock만).

## 방향 검증 표 (fixture `dev/active/congestion-api/input/`, nowStnNo→nextStnNo 증감)
| 노선 | 코드 필드 | 코드 | 표본(trainNo: now→next) | 증감 | 판정 |
|---|---|---|---|---|---|
| 2 | inOutSe | "0" | 2498 뚝섬210→성수211 / 2506 시청201→을지로입구202 (6건 전부 +) | + (시계방향=내선) | "0"=내선(up) ✅ |
| 2 | inOutSe | "1" | 2456 뚝섬210→한양대209 / 2509 강변214→구의213 (11건 전부 −) | − (외선) | "1"=외선(down) ✅ |
| 4 | upbdnbCd | "0" | 4700 오남406→진접405 / 4966 상계410→불암산409 (9건 전부 −, 진접 방면) | − | "0"=상행(up) ✅ |
| 4 | upbdnbCd | "1" | 3219 총신대입구432→사당433 / 4221 회현425→서울역426 (6건 전부 +) | + | "1"=하행(down) ✅ |
| 5 | upbdnbCd | "0" | S5688 방화510→방화510, S5723 마천P555→마천P555 (종착 정차) | 0 | 판별 불가 |
| 7 | upbdnbCd | "1" | S7407 온수750→천왕749 (장암709 방면) | − | **가정과 반대 신호(1건)** |
| 7 | upbdnbCd | "0"/"1" | S7388·S7392 도봉산710→도봉차량기지(next null) | — | 판별 불가 |

결론: 2·4호선은 가정 일치(17·15건 전부 일관). 5호선 판별 불가. 7호선은 표본 1건이 "1"=장암(상행) 방면을 가리켜 가정과 반대지만 n=1(심야 00:15, 입고 가능성)이라 가정 유지. **확인 필요(BLOCKED 아님)**: 주간 7호선 응답으로 재검증. 단, 이번 레인의 매칭은 trainNo만 쓰므로 방향 오판은 Summary.direction 표시값에만 영향.

## 가정 목록
1. 등급 "1"→LOW, "2"→MODERATE, "3"→HIGH, "4"→CROWDED, 그 외/null→null (명세 원문 미확인; 혼잡률 200.0=등급 4 관찰과는 일치).
2. 방향: 위 표. 2호선 내선=up, 외선=down (`seoul-api-limits.md` 의 '상행||내선' 관례와 동일).
3. 열차 매칭: 양쪽 trainNo의 숫자부·선행 0 제거 후 일치 ("S7392"↔"7392").
4. Summary 변환: 등급 null 칸은 제외, reportCount=0(실측 데이터), overallLevel은 칸별 동일 가중.
5. 우선순위: 지원 노선(2·4·5·7)에서 API 매칭이 있으면 API Summary, 없으면 기존 Firestore 제보 Summary. submitReport·lineCongestion 경로 무변경.

## ⚠ Freshness 한계 (QA 검토 대상)
- 실측: fixture 조회 시각 ≈ 2026-12-19 01:07 KST 인데 `occrDt` 범위가 2호선 00:13:55~01:07:10, 4호선 00:14:18~01:07:00, 5호선 00:16:00~00:26:16, 7호선 00:15:22~00:46:38 → **최대 약 53분 묵은 항목이 같은 응답에 섞여 온다**(심야 운행 종료·입고 열차로 추정).
- 현재 처리 상태: **나이 필터 없음.** `occrDt`는 `observedAt` → Summary `lastUpdated`/칸별 `lastUpdated`로 그대로 전달만 한다. 30초 캐시·폴링은 "언제 받아왔나"이지 "언제 관측됐나"가 아니다. 따라서 같은 trainNo가 오래된 스냅샷으로 남아 있으면 앱은 그것을 현재 혼잡도로 제공한다.
- 사용자 영향(이번 레인): 화면 TODO 주석 상태라 체감 변화 없음. 화면 복원 레인 전에 결정 필요.
- 권고(다음 레인, 미구현 — RESUME 노트의 "새 기능 금지"): ★ 서비스에서 `observedAt` 기준 최대 나이(예: 5분) 초과 항목은 매칭 제외 + UI에 관측 시각 표기. 임계값은 주간 실측 분포로 결정.

## 검증 (2026-12-19 fresh 실행, 로그: `dev/active/congestion-api/logs/final-*.log`, `cp2-green.log`)
- `npx jest src/services/api src/services/congestion src/hooks src/models src/styles/__tests__ --watchman=false --maxWorkers=2` → exit 0, 85 suites / 1429 tests passed
- `npm run type-check` → exit 0
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 ts 8개> --max-warnings 0` → exit 0
- CP2 RED: `logs/cp2-red.log`(모듈 부재로 2 suites FAIL) → GREEN: `logs/cp2-green.log`(13/13)
- 미검증: 실 API·실기기·화면 동작(화면 미연결), 주간 시간대 방향/freshness 분포.

검증: 위 3종 exit 0 + CP2 red→green. 실 API·실기기·UI는 미검증(레인 범위 밖).
위험·영향 범위: 화면이 주석 상태라 현재 사용자 영향 없음. 화면 복원 시 지원 노선의 `trainCongestion`이 API 값으로 대체되며, freshness 필터 부재로 묵은 데이터가 현재로 보일 수 있음. 키 미설정 시 API 경로는 null → 기존 Firestore 동작.
되돌리는 법: `git revert <CP2 커밋 SHA>` (CP2만), CP1까지는 추가로 `git revert 87427a0d`.

사용 스킬: 없음 — 재개 레인(기존 파일 완성·검증·보고만), 429 재발 방지 위해 스킬 로드 생략. api-integration 훅 제안은 CP1에서 반영된 규칙(10초 타임아웃·30초 간격·키 로그 금지)을 코드로 확인함.
테스트: CP2 신규 13건(realtimeCongestionService 7, useCongestion.realtime 6), red→green 로그 위와 같음.
기존 실패: 없음 (jest 출력의 act() 경고·"worker failed to exit" 메시지는 신규 테스트 단독 실행 시 미발생 → 기존 스위트 유래, exit 0).
