# congestion-fix REPORT — 실시간 혼잡도 데이터 계층 QA P3 수정

결론: P3-1·P3-2·P3-5·P3-6 코드 수정 + P3-3 정정·테스트 완료. 체크포인트 커밋 `838bff6b` (로컬, push 안 함). 검증 3종 exit 0.

## 항목별 RED → GREEN (로그: `logs/red.log` → `logs/green.log`, 대상 3개 스위트 6 failed/31 passed → 37/37 passed)
| # | 결정 | RED 근거 | GREEN 변경 |
|---|---|---|---|
| P3-1 | ★ 요청 시작 시각 기준 30초 간격 | 500ms 지연 모의·30초 폴링 300초 구동 → `Expected >= 9, Received 6` | `fetchLineCongestion`이 요청 직전 `attemptedAt = Date.now()`를 잡아 캐시에 저장 → GREEN 실측 11회(최초 1 + 30초 간격 10회, t=0~300000 포함; RED 6회). 30초 미만 재요청 캐시 테스트(요청 시작 후 29.5초 → fetch 1회) 유지·통과 |
| P3-2 | ★ 5분 freshness | 서비스: observedAt 5분 1초 전 열차가 매칭됨 / API: 수신 5분 1초 후 실패 시 lastSuccess 반환 | 상수 `REALTIME_CONGESTION_MAX_AGE_MS = 5 * 60_000`(API 모듈 export). `getRealtimeTrainCongestion`이 `now - observedAt > 5분` 열차 제외(경계 5분 정각은 포함). lastSuccess를 `{data, receivedAt}`로 저장, 5분 초과 시 폴백 null. occrDt 파서는 기존대로 `+09:00` 명시 — TZ 무관 근거: 파서가 `+09:00`를 명시. (정정: 당초 `TZ=UTC` 재실행 37/37을 근거로 들었으나 `jest.config.js:9`가 TZ를 Asia/Seoul로 덮어써 UTC 검증이 아니었음. 실제 UTC·America/Los_Angeles 검증은 QA가 별도 config로 수행해 대상 3개 스위트 통과를 기록 — `dev/active/congestion-fix-qa/REPORT.md`) |
| P3-5 | ★ 등급 0칸 → null | 서비스: `cars: [] overall low` 요약 반환 / 훅: Firestore 요약(reportCount 3) 대신 0 | `toTrainCongestionSummary` 반환 타입 `TrainCongestionSummary \| null`, 등급 칸 0개면 null → 훅의 `realtime ?? firestore`로 폴백. 혼잡률로 등급 추정 안 함 |
| P3-6 | ★ errMsg 미로그 | 로그에 `reason=30 SERVICE ERROR key=FAKE+KEY/...` 원문 | `describeErrorBody`가 `reason=<코드> <고정 분류명>`만 기록(errMsg 미사용). 코드는 1~3자리 숫자만 허용, 아니면 `?`(서버가 returnReasonCode에 키를 되울려도 차단). XML 경로 동일. 테스트: errMsg·returnReasonCode·XML errMsg에 키를 넣은 3경로에서 원문·인코딩 키·`FAKE` 문자열 0건. 로그 감시 대상 console.warn·error·log·info·debug 5종 |
| P3-3 | ★ 정정 기록 + 매칭 테스트 | 동작 변경 아님 → 새 테스트는 GREEN 즉시 통과(기존 동작 고정용, RED 없음) | 코드 변경 없음. 아래 정정 참고 |

## 정정 (구현 REPORT `dev/active/congestion-api/REPORT.md` 방향 검증 표)
- 2호선 inOutSe "1": "11건 전부 −" → **12건, −11 / +1**. +1은 2523 시청(201)→충정로(243)의 순환 경계 래핑이라 외선과 일치 → 실질 12/12 일치. 결론("1"=외선=down) 변동 없음.
- 2호선 inOutSe **null 7건**(2494·2715·2721·2723·2724·2725·2726, 성수지선 211-x) 누락 → 파서는 `direction: null` 유지.
- 처리: `TrainCongestionSummary.direction` 타입이 `'up' | 'down'`만 허용 → 브리프대로 **타입 확장하지 않고 요약 단계에서는 호출자 방향(기본 'up')을 계속 사용**. `RealtimeTrainCongestion.direction`은 null 그대로이며, 매칭은 trainNo만 사용하므로 direction null 열차도 매칭됨(테스트 `P3-3: a train without API direction ... still matches by train number`). 영향: 지선 열차 요약의 `direction`·`id`가 호출자 방향을 따름(표시값만).
- P3-4(7호선 방향): 범위 밖(Jarvis 주간 실데이터 수집).

## 변경 파일 (커밋 838bff6b)
- `src/services/api/seoulMetroCongestionApi.ts` — P3-1·P3-2(폴백 만료, 상수)·P3-6
- `src/services/congestion/realtimeCongestionService.ts` — P3-2(매칭 제외)·P3-5(null 반환)·P3-3 주석
- 테스트: `src/services/api/__tests__/seoulMetroCongestionApi.test.ts`(+4), `src/services/congestion/__tests__/realtimeCongestionService.test.ts`(+3, 고정 시스템 시각 도입·null 반환 대응), `src/hooks/__tests__/useCongestion.realtime.test.ts`(+1)
- 훅(`useRealtimeTrainCongestion.ts`)은 이미 `train ? toTrainCongestionSummary(...) : null` 형태라 null 반환을 그대로 수용 — 변경 없음.
- 금지 경로(`.env*`·`functions/`·`firestore.rules`·`.github/`·`package*.json`·`src/screens/**`) 변경 0, 의존성 추가 0, 실 API 호출 0.

## 검증 (2026-12-19 fresh, 로그 `dev/active/congestion-fix/logs/`)
- `npx jest src/services/api src/services/congestion src/hooks src/models src/styles/__tests__ --watchman=false --maxWorkers=2` → exit=0, Test Suites: 85 passed, 85 total / Tests:       1437 passed, 1437 total (`final-jest-2.log`, 로그 spy 확장 후 재실행)
- `npm run type-check` → exit=0 (`final-tsc-2.log`)
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 ts 5개> --max-warnings 0` → exit=0 (`final-eslint.log`, 수정 테스트 재검사 `final-eslint-2.log` exit=0)
- `TZ=UTC npx jest <대상 3개 스위트>` → exit=0, 37/37 (`tz-utc.log`) — **UTC 검증 아님**(jest.config.js:9가 Asia/Seoul로 덮어씀). 실제 UTC·LA는 QA가 별도 config로 통과 확인

검증: 위 3종 exit 0 + 항목별 RED(6 failed)→GREEN(37/37). 전체 jest 스위트(브리프 범위 밖 디렉터리)·실 API·실기기·화면은 미검증(화면 주석 상태, 실 API 금지).
위험·영향 범위: 화면 미연결이라 현재 사용자 영향 없음. 화면 복원 후 — (1) 갱신이 30초마다 실제 요청으로 바뀌어 노선당 요청 수가 최대 약 2배(여전히 최소 30초 간격, 일 한도는 별도 확인 필요), (2) 5분 넘은 관측·폴백은 표시 안 되고 Firestore 요약으로 내려감(심야엔 API 표시가 자주 사라질 수 있음), (3) `toTrainCongestionSummary` 반환 타입이 nullable로 바뀜 — 호출부는 훅 1곳뿐(grep 확인).
되돌리는 법: `git revert 838bff6b` (+ 로그 spy 확장 테스트 커밋도 함께 revert).

사용 스킬:
- superpowers:test-driven-development → 항목별 실패 테스트 먼저 작성·RED 확인(6건, 예상 사유) 후 최소 구현.
- blast-radius: 미로드 — 호출부 grep만 수행(`toTrainCongestionSummary`는 `useRealtimeTrainCongestion.ts:33`, `fetchLineCongestion`은 `realtimeCongestionService.ts` 1곳).
- superpowers:verification-before-completion → 보고 전 3종 게이트를 fresh 재실행해 수치 인용.
- crowdsourced-congestion·api-integration: 미로드 — 브리프가 결정을 모두 지정했고 기존 규칙(30초·10초·키 로그 금지)은 코드로 확인.
테스트: 신규 8건(API 4: P3-1×2·P3-2·P3-6 / 서비스 3: P3-2·P3-3·P3-5 / 훅 1: P3-5). RED→GREEN 근거는 위 표와 `logs/red.log`·`logs/green.log`.
기존 실패: 없음.
선택: ★브리프 결정 전부 그대로 적용. 분류명 표는 data.go.kr 공통 returnReasonCode 체계(1·10·12·20·22·30·31·32·99) 기준, 미등록 코드는 `UNCLASSIFIED`.
서브에이전트: 사용 안 함(브리프 "분할 불필요").

## 확인 필요
- 30초마다 실제 요청 → 노선당 하루 최대 2,880회. data.go.kr 개발계정 일일 트래픽 한도 대비 화면 복원 전 확인 필요(Seoul API 1,000회 규칙과 별개 키).
- **P3-1 잔여 위험(코드 미변경)**: 판정이 `now - attemptedAt < 30000`이고 폴러도 정확히 30000ms. 실기기 타이머는 콜백 실행 지연이 매번 달라, 이번 지연이 직전보다 1ms만 짧아도 간격 29,999ms → 캐시 적중 → 그 회차만 60초. (fake timer 테스트는 정확히 +30000이라 통과; "29.5초 재요청은 캐시" 테스트가 같은 메커니즘을 증명.) 브리프 "30초 미만은 계속 캐시" 때문에 임의 변경 안 함. 선택지: (a) 폴링 간격을 31초 등으로 약간 늘림 ★권고(규칙 그대로), (b) 캐시 비교에 ~1초 여유. 화면 복원 후 실기기에서 갱신 주기 재측정 필요.
