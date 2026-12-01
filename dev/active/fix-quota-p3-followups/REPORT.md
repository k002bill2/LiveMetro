# REPORT — fix-quota-p3-followups

## 체크리스트
- [x] A1 운행 종료 판정 순수 함수 분리(`src/utils/serviceEndWindow.ts`) — server=수집기 정지창 [01:00,05:30) KST(`isCollectionPausedKst` 재사용), direct=[02:00,05:00) KST(경계 유지, 기기 TZ→epoch 기반 KST로 교체). 정지창 빈 상태에서 "다시 시도" 숨김 + "첫차 시각은 아래 시간표에서 확인해주세요"(화면 하단 StationTimetableSection 재사용, 새 조회 없음)
- [ ] A2 정지창 빈 도착 결과 `lastUpdated: null` — BLOCKED: 15분 실행 예산 소진. `ArrivalResult.lastUpdated: Date`(arrivalService.ts:52)를 nullable로 바꾸면 소비처 전수 검토가 필요해 이번 런에서 착수하지 않음
- [x] B1 `keyboardDidShow` → `recordUserActivity`(cleanup에서 remove). 키보드 열림당 1회라 notify 폭주 없음 → 스로틀 불필요(주석에 근거)
- [x] B2 `shouldSkipBackgroundPoll()`(AppState≠active 또는 idle) 가드를 3경로 tick에 추가. 타이머는 유지·tick만 no-op(useDelayDetection/useTrainPositions와 일관). 활성화 플래그 변경 없음
  - healthCheckService는 서울 API를 실제로 부른다(`seoulSubwayApi.getRealtimeArrival('강남역')`, healthCheckService.ts:240) → 가드 필요
  - 경로별 fake-timer 테스트: BLOCKED(시간) — 공용 가드 `shouldSkipBackgroundPoll` 단위 테스트(활성/유휴/백그라운드)만 추가
- [x] C e2e-tests.yml 주석 정정 — 마지막 단독 커밋

## 기존 테스트 기대값 변경 (정당성)
- StationDetailScreen.test: "05:00 KST → 잠시 후 다시 확인" → 05:30 KST로 이동. 서버 모드(기본) 운행 종료 창이 브리프대로 수집기 정지창 [01:00,05:30)이 되어 05:00은 정지창 안. direct 모드의 05:00 경계는 serviceEndWindow.test가 고정
- 같은 파일에 `getArrivalSource` mock('server') 추가 — .env 의 EXPO_PUBLIC_ARRIVAL_SOURCE 값과 무관하게 결정적

검증:
- RED: `CI=1 npx jest --watchman=false --silent src/utils/__tests__/serviceEndWindow.test.ts src/services/activity` → 2 suites FAIL (logs/red-A1-B1.log)
- GREEN: 관련 3 suites 53/53 PASS (logs/jest-related2.log), `npm run type-check` EXIT=0, `npx eslint --no-eslintrc -c .eslintrc.js <변경 9파일>` EXIT=0
- 전체 jest: 아래 "전체 jest" 절 참조
- 미검증: 실기기 화면, A2, B2 경로별 fake-timer 테스트

위험·영향 범위: 역 상세 빈 상태 문구·재시도 노출(서버 모드 01:00~05:30 KST엔 재시도 없음), 앱 전역 키보드 리스너 1개, 꺼져 있는 60초 조회 3경로(켜질 때 백그라운드/유휴 tick 건너뜀). 판정이 틀리면 정지창 밖에서 재시도가 사라지거나 반대.

되돌리는 법: `git revert <A/B 커밋 SHA>`(881f0ab7) / C는 별도 커밋 revert.

사용 스킬: 없음 — 15분 예산으로 Skill 로드 생략, TDD(RED→GREEN)는 수동 적용
테스트: serviceEndWindow.test 신규, userActivity.test 2건 추가, StationDetailScreen.test 2건 추가·1건 경계 이동 (RED→GREEN 위 참조)
기존 실패: 없음
서브에이전트: 미사용 — 시간 예산상 직접 순차 처리

## 전체 jest
`CI=1 npx jest --watchman=false --silent --maxWorkers=2` → EXIT=0, Test Suites: 1 skipped, 402 passed / Tests: 25 skipped, 7220 passed (logs/jest-full.log)

## C 검증
`python3 -c "import yaml;yaml.safe_load(open('.github/workflows/e2e-tests.yml'))"` → YAML_OK, `git diff` 비주석 변경 줄 0개.
근거: e2e-tests.yml:68 `SEOUL_SUBWAY_API_KEY_DEV` 단일, preview-ota.yml:95-97 운영 키+_2/_3, Firebase·DATA_PORTAL(+_2) 매핑 동일. android/ 주석 근거=e2e-tests.yml:139(prebuild가 합성 google-services.json 을 android/app/ 로 복사).
