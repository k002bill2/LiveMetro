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
