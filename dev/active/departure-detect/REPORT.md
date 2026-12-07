# REPORT — departure-detect (길안내 탑승/환승 출발 자동 감지 누락)

## 결론
미감지의 진범은 **H1(+H2가 같은 원인의 한 면)**: `detectDeparture`는 *직전* 스냅샷 열차의 ETA를 *다음* 스냅샷이 도착한 시점(Date.now(), 약 30초 뒤)으로 계산한다. arrivalTime은 스냅샷 기준 시각 + arrivalSeconds(도착 0, 진입 30)로 찍히므로, 승강장 정차·진입 열차는 판정 시점에 ETA가 -30…-75초가 되어 `eta < 0` 하한으로 전부 탈락했다. 후보 창을 **-120초…+30초**로 넓혀 수정했다.

## 가설 판정
| 가설 | 판정 | 증거 |
|---|---|---|
| H1 도착 열차 eta<0 탈락 | **확인** | RED: `departureDetection.test.ts` "real-data shaped sequences" 5건 ✕(logs/red.log: `Tests: 5 failed, 20 passed`) → 수정 후 GREEN. 화면: "shows the soft-confirm when a train AT the platform departs on the next 30s poll" 하한 0으로 되돌리면 ✕, 복원 시 ✓ |
| H2 폴링 30초 = 창 30초 | **확인(H1과 동일 원인)** | 판정 시각이 폴링 한 번 뒤라 [0,30] 창은 직전 스냅샷 기준 ETA 30초 근처 열차만 남긴다. 상한 확대가 아니라 하한 유예로 해결 |
| H3 빈 next = 전원 소멸 오감지 | **부분 확인(경로 실재)** | useRealtimeTrains는 오류 시 trains를 유지(재전달 안 함)하지만, dataManager 어댑터는 일시정지 창 결과(`arrivals: []`, lastUpdated 없음)를 정상 data로 전달 → `trains: []`가 감지 effect에 도달 가능. 가드 추가: next에 대기 노선 열차 0대면 NOT_DEPARTED. 테스트: "does NOT detect departure when the next snapshot is empty (data gap)", "...no train on the awaited line" |

## 최종 판정 창
- 상한 `ARRIVING_ETA_THRESHOLD_SEC = 30` (변경 없음)
- 하한 `-ARRIVED_GRACE_SEC`, **120초** (★안 유지). 근거: 폴링 30초 + 서버 캐시 fetchedAt 최대 ~40초 → 정차 열차는 판정 시점 약 -75초까지 내려감. 120초는 여유를 두면서 2폴링 이상 낡은 유령 행은 배제.
- 상태값 판별(arvlCd) 대안: dataManager 어댑터가 `status: TrainStatus.NORMAL` 고정이라 Train에 도착 상태가 남지 않음 → 시간 유예 채택.

## 진단 지표
`DetectionEpisode`에 선택 필드 `nearestEtaSec?: number | null`(대기 중 관측한 대기 노선 열차의 최소 ETA, 유예 밖 유령 제외), `pollCount?: number`. 키 버전(v1) 유지, 구 에피소드 로드 테스트 추가. 설정 진단 Alert에 "평균 최근접 ETA: N초" 한 줄(ko/en).

## 변경 파일
- src/services/guidance/departureDetection.ts — ARRIVED_GRACE_SEC, H3 가드, nearestAwaitedEtaSec
- src/services/guidance/guidanceDetectionMetrics.ts — 선택 필드·avgNearestEtaSec·라벨
- src/services/i18n/translations.ts — avgNearestEta 라벨
- src/screens/guidance/RouteGuidanceScreen.tsx — 홀드별 pollCount/nearestEta 수집·기록
- (e66ff814) departureDetection.ts — 방면 폴백 진행 방향 제한
- 테스트: departureDetection / guidanceDetectionMetrics / RouteGuidanceScreen / SettingsScreen

테스트 픽스처 변경(의도적, H3 가드 때문): 기존 "빈 next → 출발" 기대 1건은 "빈 next → 미출발"로 반전, 다른 기존 케이스의 `next: []`는 같은 노선 원거리 열차를 남기도록 변경. 화면 테스트의 두 번째 스냅샷 `trains: []` 16곳 → `afterDeparture()`(다음 열차 1대 잔존). "음수 ETA -5 제외" 케이스는 "-121초 유령 제외"로 교체.

## 커밋
- 579ddc75 test(guidance): reproduce missed departure of trains already at the platform (RED)
- 75cbfe2c fix(guidance): detect departure of trains already at the platform
- e66ff814 fix(guidance): limit numbered-line direction fallback to the awaited travel direction
- 8c397f90 / 이후 docs 커밋: REPORT

## EXIT 표
| 명령 | 결과 |
|---|---|
| `npx tsc --noEmit` | EXIT=0 |
| `npx eslint --no-eslintrc -c .eslintrc.js <변경 8파일> --max-warnings 0` | EXIT=0 |
| `CI=1 npx jest --watchman=false --silent --maxWorkers=3` | EXIT=0 — Suites 428 passed/1 skipped, Tests 7965 passed/25 skipped (최종 커밋 기준 재실행) |

## 오감지 방어 강화 (advisor 지적 반영, e66ff814)
창이 넓어지며 숫자 노선 방면 폴백(방면 일치 후보가 없으면 전 후보로 확대)이 "반대 방향 정차 열차 출발 → 자동 진행"을 열었다(예: 반대 방향 eta -30 열차 소멸 + 내 열차 eta 90). 수정: 방면명과 종착이 일치하는 열차들의 up/down으로 대기 진행 방향을 도출해 폴백 후보를 같은 방향으로 제한, 도출 불가면 NOT_DEPARTED(fail-closed). 단축운행(같은 방향·다른 종착)은 유지. 테스트 3건 — 구 폴백으로 되돌리면 2건 ✕(logs/red.log), 복원 시 ✓.
트레이드오프: 방면명이 어떤 열차 종착과도 일치하지 않는 노선/구간은 방면 일치 후보가 없을 때 감지되지 않는다(수동 탭 폴백).

## 확인 필요 (범위 밖, 미변경)
1. 환승 도보 중 오발화: 감지는 `isWaitingStep`(board/transfer 스텝 전체)에서 동작하며 도보 카운트다운 동안 억제되지 않는다. 창이 [-120s, +30s]로 넓어져, 예컨대 환승 도보 4분 중 대기 방향 열차가 출발하면(배차 4~6분이면 높은 확률로 1대) 사용자가 승강장에 닿기 전에 soft-confirm이 떠 4초 후 자동 진행될 수 있다. board 스텝도 승강장 도착 전에 시작될 수 있음. GPS 금지 하에선 "도보 카운트다운 종료 전 감지 억제" 같은 설계 결정이 필요 — Jarvis 판단.
2. 첫 스냅샷이 이미 정차 중인 열차(사용자가 도착 직후)면 그 열차 출발로 soft-confirm이 뜰 수 있음 — 4초 soft-confirm·"아직 안 탔어요"로 복구 가능. nearestEtaSec/기각 수로 실측 판단.
3. 실기기 확인(Jarvis/영환님): 다음 대기에서 감지 발화율·평균 최근접 ETA.

사용 스킬: superpowers:verification-before-completion → 최종 커밋 기준 게이트 3종 재실행 후에만 완료 보고. test-driven-development: 로드 생략 — 절차(RED 커밋 → 수정 → red-green 되돌림 확인)는 직접 적용. 시간 예산 25분 내 처리 위해 서브에이전트 조사 분할도 생략(조사 대상이 파일 4개로 작아 메인 직접 읽기가 더 빠름).
테스트: 추가 — RED 5건(실데이터 모양 시퀀스), H3 2건, 오감지 방어 3건(반대 방향·선호 밖·유예 밖 유령) + 방면 폴백 3건, nearestAwaitedEtaSec 2건, 지표 2건(평균·하위 호환 로드), 화면 1건(정차 열차 출발 → soft-confirm). red→green: logs/red.log.
기존 실패: 없음.

검증: tsc·eslint(변경 파일)·jest 전체 EXIT=0, 화면 신규 테스트 하한 0 되돌림 시 FAIL→복원 PASS 확인. 미검증: 실기기·시뮬레이터(브리프상 금지), Codex 리뷰(미실행, 브리프 미요구). advisor 검토 1회 반영.
위험·영향 범위: 잘못되면 길안내 board/transfer 대기에서 soft-confirm 오발화(타지 않았는데 4초 후 자동 진행) 증가 또는 빈 스냅샷 시 미감지. 설정 진단 Alert 한 줄 추가. 저장 스키마는 선택 필드만 추가(구 데이터 호환).
되돌리는 법: `git revert e66ff814 75cbfe2c 579ddc75` (REPORT 커밋은 문서만). 감지 창만 원복하려면 `ARRIVED_GRACE_SEC = 0`.


## FIX2 — 분기·단축 운행 노선의 방면 판정 (실사용 재현 2026-12-07)

### 결론
방면명 정확 일치(`finalDestination === directionName`) 게이트가 진범. 판정을 "이 열차의 행선지가 하차역(다음 ride 도착역)까지 가는가"로 바꿨고(`src/services/route/trainReach.ts` `trainReachesAlight`), 감지·대기 칩·알림(tracked 풀)이 같은 헬퍼를 쓴다. QA1 P2-1(환승 도보 중 자동 진행)도 함께 고쳤다: 환승 도보 카운트다운 중엔 soft-confirm을 띄우지 않는다(스냅샷 비교는 계속).

**브리프 사실 정정(노선 데이터 실측):** `bundang` subarray는 청량리 → … → 왕십리 → 강남구청 → 선정릉 → 선릉 → … → 인천 순이라 강남구청→선릉의 방면명은 "청량리"가 아니라 **"인천"**이다. 실제 열차 다수는 단축 운행(수원·죽전·고색 등)이라 "인천"과 불일치 → 후보 0 → 미감지. 원인 구조는 브리프와 같고 방향만 반대. 테스트는 실데이터 방향으로 작성했다(왕십리·청량리행은 이 여정에서 반대 방향이라 제외, 반대 여정 선릉→강남구청에선 왕십리 단축행·청량리행 유효).

### RED / GREEN
- RED: `logs/fix2-red.log` — `departureDetection.test.ts` "reachable terminus (FIX2)" 중 ✕ 2건(수원행 단축 열차 출발 미감지, 7호선 하차역 전 종착 온수행 오감지) — `Tests: 2 failed, 39 passed`. 커밋 6e929a10.
- GREEN: `logs/fix2-green.log`(guidance+route 관련), 전체 `logs/fix2-jest.log` EXIT=0.
- 도보 억제 가드 red→green: `!isTransferWalking` 제거 시 "FIX2: suppresses the soft-confirm while the transfer walk countdown is running" ✕(`logs/fix2-mut-walk.log`), 복원 시 ✓.

### 판정 표 (trainReachesAlight / detectDeparture)
| 케이스 | 결과 |
|---|---|
| 수인분당 강남구청→선릉, 인천행(방면명 정확 일치) | 유효 — 기존 규칙은 부분집합 |
| 같은 구간, 수원·죽전행(단축 운행, 하차역 너머 종착) | 유효 → 정차 후 소멸 시 departed:true |
| 같은 구간, 왕십리·청량리행(반대 방향) | 제외 |
| 하차역(선릉) 자체가 종착 | 유효 |
| 선릉→강남구청, 왕십리·청량리행 / 인천행 | 유효 / 제외 |
| 7호선 산곡→강남구청, 장암·도봉산행 / 온수·석남행 | 유효 / 제외(하차역 전 종착·반대) — 숫자 노선도 ride가 있으면 방면 폴백 대신 이 판정 |
| 경의중앙 공덕→문산, 문산행 / 지평행(다른 갈래 끝) | 유효 / 제외 |
| 모르는 행선지·빈 문자열·행선지 없음·모르는 노선 | 제외(fail-closed) |
| 선호 종점 지정(인천) + 수원행 출발 | 미감지 — 선호가 우선(기존 동작) |
| 화면: 을지로3가→시청 하차, 시청행 정차→소멸 | soft-confirm 표시 |
| 화면: 을지로3가→산곡 하차, 시청행 정차→소멸 | soft-confirm 없음 |
| 화면: 환승 도보 4분 중 7호선 정차 열차 소멸 / 도보 종료 후 소멸 | 없음 / 표시 |

ride(다음 ride 스텝)가 없을 때는 기존 방면명 규칙·숫자 노선 폴백이 그대로 동작한다.

### 변경 파일
- `src/services/route/trainReach.ts`(신규) — `RideLeg`, `trainReachesAlight`
- `src/services/guidance/departureDetection.ts` — `AwaitedTrain.ride?`, ride 있으면 도달 판정·폴백 없음
- `src/services/guidance/destinationPreference.ts` — `partitionWaitingTrains`에 `ride?`, tracked가 같은 판정(display는 불변)
- `src/screens/guidance/RouteGuidanceScreen.tsx` — `waitingRide` 도출·전달, `isTransferWalking` 게이트
- 테스트: `trainReach.test.ts`(신규 7건), `departureDetection.test.ts`(+6), `RouteGuidanceScreen.test.tsx`(+3, 1건 교체, 픽스처 2곳)

테스트 기대값 변경(의도적): "falls back to line-filtered trains when no train matches the direction name" → "excludes a short-turn train that ends before the alighting station…"로 교체(하차역 전 종착 열차는 칩·알림 제외가 브리프 요구). "starts waiting to board…" 픽스처에 `finalDestination: '산곡'` 추가(행선지 없는 열차는 fail-closed로 제외되어 칩 문구가 "산곡행 1분…"으로 바뀜). 화면 테스트의 지도 mock에 `'7': [['s2','s3']]` 추가.

### 커밋
- 6e929a10 test(guidance): reproduce missed departure of short-turn trains on the awaited leg (RED)
- f69f21b4 fix(guidance): match awaited trains by reachable terminus, not endpoint name

### EXIT 표 (f69f21b4 기준)
| 명령 | 결과 |
|---|---|
| `npx tsc --noEmit` | EXIT=0 |
| `npx eslint --no-eslintrc -c .eslintrc.js <변경 7파일> --max-warnings 0` | EXIT=0 |
| `TMPDIR=<abs>/logs CI=1 npx jest --watchman=false --silent --maxWorkers=3` | EXIT=0 — Suites 429 passed/1 skipped, Tests 7981 passed/25 skipped |

참고: 첫 전체 실행에서 `__tests__/appConfig.test.ts` 1건 실패는 TMPDIR을 상대경로로 준 실행 환경 탓(절대경로로 재실행 시 7/7 통과, 최종 전체 EXIT=0). 제품 코드와 무관.

### 확인 필요
1. 행선지 이름 해석은 `STATIONS[id].name` 정확 일치. 서울 API 행선지 표기가 역 이름과 다르면(예: 접미사·괄호 표기) 그 열차는 제외되어 미감지(fail-closed) — 실기기에서 수인분당·경의중앙 행선지 문자열 확인 필요.
2. 도보 억제는 transfer 스텝만. board 스텝(승강장 도착 전 시작)은 여전히 QA P2-1과 같은 위험이 있다(도보 시간 정보 없음).
3. QA P3-1(확장 노선 방면 게이트 테스트)·P3-2(진단 지표 방면 미구분)는 이번 범위 밖, 미변경.
4. 실기기 확인: 강남구청 수인분당 환승 대기에서 감지 발화.

사용 스킬: test-driven-development — 로드 생략(시간 예산 20분), 절차(RED 커밋 → 수정 → 가드 되돌림 red→green)는 직접 적용. verification-before-completion — 로드 생략, 최종 커밋 기준 게이트 3종 fresh 실행 후에만 보고.
테스트: 추가 16건(헬퍼 7, 감지 6, 화면 3) + 교체 1. red→green: logs/fix2-red.log(2 ✕) → fix2-jest.log EXIT=0; 도보 가드 logs/fix2-mut-walk.log.
기존 실패: 없음.

검증: tsc·eslint(변경 7파일)·jest 전체 EXIT=0(최종 커밋 기준), 도보 가드 되돌림 FAIL→복원 PASS. 미검증: 실기기·시뮬레이터, 실 API 행선지 문자열, Codex 리뷰(브리프 미요구).
위험·영향 범위: 길안내 board/transfer 대기의 출발 감지·다음 열차 칩·탑승 알림. 잘못되면 (a) 행선지 문자열 불일치 노선에서 칩·알림·감지가 비거나(fail-closed) (b) 환승 도보 중 감지 지연. 다음 ride가 있는 모든 대기에서 숫자 노선 방면 폴백이 도달 판정으로 대체된다.
되돌리는 법: `git revert f69f21b4 6e929a10` (REPORT 커밋은 문서만).


## FIX3 — QA2 결함 수정 (2026-12-07)

### 결함별 RED → GREEN
| 결함 | RED (f42e2a6a, logs/fix3-red.log) | GREEN (ae859335, logs/fix3-green.log) |
|---|---|---|
| QA2-P2-A 2호선 순환 | trainReach 3건 ✕(강남→교대 성수행 내선/외선, 강남→역삼 신도림행 외선/내선, 홍대입구→신촌 성수행 내선), partitionWaitingTrains 2건 ✕(tracked 0대), detectDeparture 1건 ✕(강남→교대 성수행 내선 정차 후 소멸 → departed:false) | 전부 ✓. 외선 성수행(반대 방향)·하차역 전 종착(강남→신도림 교대행)·방향 미상은 false |
| QA2-P2-A 대체 성질 | "방면명과 다른 행선지만 도착해도 칩·알림 대상이 전멸하지 않는다"(2호선 강남→역삼, 방면 '시청' 불일치, 신도림행 외선만 tracked) ✕ | ✓ |
| P3-1 확장 노선 ride 없음 방면 게이트 | 신규 테스트(수인분당 강남구청, 방면 '인천', ride 없음, 왕십리행 정차→소멸) — 현 동작 지키는 가드라 기준선 ✓ | 변이 M5(qualifies 해당 줄 `return true`) → **1 ✕** (logs/fix3-mut-M5.log) |
| P3-2 nearestAwaitedEtaSec | 반대 방향 왕십리행 eta 0 + 인천행 400 → 기대 400 ✕ (기존 2건도 시그니처 변경으로 ✕) | ✓ 400 |

순환 분기 제거 변이(trainReach의 loop 분기 삭제) → 6 ✕ (logs/fix3-mut-loop.log). 변이 후 원복, `git status` 확인.

### 구현
- `src/utils/loopDirection.ts`: `getLoopTrunk(lineId)` 추출(기존 순환 정의 `LINE_STATIONS['2'][0]` 재사용), `deriveLoopDirection`이 이를 사용.
- `src/services/route/trainReach.ts`: `trainReachesAlight(leg, terminusName, trainDirection?)`. 순환 본선 subarray면 `deriveLoopDirection`으로 진행 방향(up=내선=배열 순)을 정하고, 열차 `direction`이 같아야 하며, 탑승역 기준 진행 방향 오프셋이 하차역 이상(한 바퀴 이내)이면 도달. 방향 미상·등거리면 false(fail-closed). 지선(성수·신정)·타 노선은 기존 선형 판정.
  - 순환선은 행선지 이름만으로 반대 방향을 구분할 수 없어(어느 행선지든 한쪽으로 돌면 "너머") 열차 up/down을 판정 입력으로 추가했다.
- `destinationPreference.ts`·`departureDetection.ts`: 호출 시 `t.direction` 전달(표시 풀·감지 동일 판정 유지).
- `departureDetection.ts`: `nearestAwaitedEtaSec(trains, awaited, nowMs, graceSec)` — 내부 `awaitedCandidateGate`(선호 → 도달역(ride) → 확장 노선 방면명, 번호 노선 ride 없음은 노선만)로 후보만 집계. 호출부 `RouteGuidanceScreen.tsx`는 같은 `awaited` 객체를 detectDeparture와 공유.

### 커밋
- f42e2a6a test(guidance): reproduce line 2 loop-seam trains dropped from awaited pool
- ae859335 fix(guidance): treat line 2 main loop as circular when matching reachable terminus

### 게이트 EXIT
| 명령 | 결과 |
|---|---|
| `TMPDIR=<abs>/logs npx tsc --noEmit` | EXIT=0 (logs/fix3-tsc.log) |
| `npx eslint --no-ignore --max-warnings 0 <변경 8파일>` | EXIT=0 (logs/fix3-eslint.log) |
| `CI=1 npx jest --watchman=false --silent --maxWorkers=2` (전체) | EXIT=0 — Suites 429 passed / 1 skipped, Tests 7992 passed / 25 skipped (logs/fix3-jest.log) |

검증: 위 tsc·eslint(변경 파일)·jest 전체 EXIT=0, RED→GREEN, 변이 2종(M5·loop 분기) 저장소 테스트 FAIL 확인. 미검증: 실기기 2호선 `bstatnNm`·내외선 실데이터 분포, 화면 렌더 수준 2호선 칩(화면 테스트 mock이 LINE_STATIONS 축약 — 서비스 함수 레벨로 고정).
위험·영향 범위: 2호선 본선 ride가 있는 대기에서 tracked(칩·알림)·출발 감지 후보가 바뀜 — 열차 `direction`이 잘못 매핑되면(내선=up 가정, seoulSubwayApi `'상행'||'내선'→up`) 2호선 후보가 0대가 될 수 있음. 진단 지표 avgNearestEta 값의 의미가 "노선 전체"→"후보"로 좁아짐(키·형식 불변).
되돌리는 법: `git revert ae859335 f42e2a6a` (FIX2 상태로 복귀).

사용 스킬: 없음(별도 로드 안 함) — TDD 절차(RED 커밋 → 수정 → 변이 확인)는 브리프 체크포인트대로 수동 적용, 시간 예산(20분) 때문에 스킬 로드 생략.
테스트: trainReach +5, departureDetection +4(2호선 2·P3-1 1·P3-2 1, 기존 nearest 2건은 시그니처만 갱신·기대값 불변), destinationPreference +2. RED 9✕ → GREEN.
기존 실패: 없음.
확인 필요: 2호선 순환 열차 실응답의 updnLine(내선/외선) → Train.direction 매핑이 loopDirection의 up=내선(배열 순) 정의와 실데이터에서 일치하는지 실기기 확인.


## FIX4 — QA3-P2-A 2호선 순환 방면명 단축 우회 차단 (2026-12-07)

### RED → GREEN
| 항목 | RED (774b6bb7, logs/fix4-red.log) | GREEN (e46419b5, logs/fix4-green.log) |
|---|---|---|
| detectDeparture 강남→교대(dn 충정로) 충정로행 외선 정차→소멸 | ✕ departed:true | ✓ departed:false |
| detectDeparture 교대→강남(dn 시청) 시청행 내선 정차→소멸 | ✕ departed:true | ✓ departed:false |
| nearestAwaitedEtaSec 위 두 반대 방향 열차 | ✕ 0 | ✓ null (같은 방향 90 ✓) |
| partitionWaitingTrains tracked 강남→교대 충정로행 외선 / 교대→강남 시청행 내선 | ✕ 1대 | ✓ 0대, 같은 방향 충정로행 내선·시청행 외선만 tracked |
| 같은 방향 충정로행 내선·시청행 외선 출발 감지 | ✓(기준선) | ✓ departed:true |

RED 합계 6 ✕ / 82 ✓ → GREEN 90/90 (trainMatchesRide 단위 2건 추가 포함).
변이: 헬퍼의 `!isLoopRide(leg) &&` 제거(=FIX3 식) → 7 ✕ (logs/fix4-mut-loopguard.log), 원복 후 `git status` 깨끗.

### 구현
- `src/services/route/trainReach.ts`: 공용 판정 `trainMatchesRide(leg, directionName, train)` 추가. ride가 순환 본선(`getLoopTrunk`, loopDirection.ts 기존 정의 재사용 — 탑승·하차역 모두 본선)이면 방면명 일치 단축을 쓰지 않고 `trainReachesAlight(leg, dest, direction)`만 쓴다. 비순환 노선은 기존 식(`dest === directionName || trainReachesAlight`) 그대로.
- 세 호출부가 같은 함수를 쓴다: `destinationPreference.ts` tracked, `departureDetection.ts` directionMatches, awaitedCandidateGate(nearestAwaitedEtaSec).
- `RouteGuidanceScreen.test.tsx`: mock의 축약 '2' 배열(3역)이 순환 본선으로 읽혀 s1→s3가 외선이 되면서 17건 실패 → 이 스위트는 선형 픽스처이므로 `getLoopTrunk`만 undefined로 mock(나머지 requireActual). 기대값 변경 없음. 이전엔 방면명 단축이 이 픽스처 불일치를 가리고 있었다.

### 커밋
- 774b6bb7 test(guidance): reproduce line 2 endpoint-name trains matched against the loop direction (RED)
- e46419b5 fix(guidance): require loop direction for line 2 endpoint-name matches

### 게이트 EXIT (e46419b5 기준)
| 명령 | 결과 |
|---|---|
| `TMPDIR=<abs>/logs npx tsc --noEmit` | EXIT=0 (logs/fix4-tsc.log) |
| `npx eslint --no-ignore --max-warnings 0 <변경 7파일>` | EXIT=0 (logs/fix4-eslint.log) |
| `TMPDIR=<abs>/logs CI=1 npx jest --watchman=false --silent --maxWorkers=2` (전체) | EXIT=0 — Suites 429 passed / 1 skipped, Tests 8002 passed / 25 skipped (logs/fix4-jest.log) |

첫 전체 실행(화면 mock 수정 전)은 RouteGuidanceScreen 17 ✕로 EXIT=1 — 위 픽스처 원인으로 확인 후 수정, 재실행 EXIT=0.

검증: tsc·eslint(변경 파일)·jest 전체 EXIT=0, RED 6✕→GREEN, 변이 1종 7✕. 미검증: 실기기 2호선 실데이터(내선/외선→up/down 매핑), Codex 리뷰(브리프 미요구).
위험·영향 범위: 2호선 본선 ride 대기의 칩(tracked)·탑승 알림·출발 감지·진단 지표 후보. 열차 `direction` 매핑이 실데이터에서 틀리면 방면명 행선지 열차까지 후보에서 빠져 2호선 대기 후보가 0대가 될 수 있다(fail-closed, 수동 진행으로 강등). 비순환 노선·2호선 지선은 동작 불변.
되돌리는 법: `git revert e46419b5 774b6bb7` (FIX3 상태로 복귀).

사용 스킬: 없음(별도 로드 안 함) — 시간 예산 20분, TDD 절차(RED 커밋 → 수정 → 변이 확인)는 브리프 체크포인트대로 수동 적용.
테스트: departureDetection +6, destinationPreference +2, trainReach +2(trainMatchesRide), 화면 테스트 mock 1개 추가(기대값 불변). RED 6✕ → GREEN.
기존 실패: 없음.
확인 필요: (1) 2호선 실응답 updnLine 내선/외선 → Train.direction 매핑이 loopDirection의 up=내선 정의와 맞는지 실기기 확인(FIX3에서 이월). (2) 화면 테스트 mock이 실제와 다른 축약 노선 데이터를 쓰므로 화면 수준 2호선 순환 동작은 단위 테스트로만 고정됨.
