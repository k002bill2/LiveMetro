# congestion-fix2 REPORT — 폴링 31초 (QA 결함 B) + TZ 근거 정정 (결함 A)

## 변경
- `src/hooks/useRealtimeTrainCongestion.ts`: `REALTIME_CONGESTION_POLL_MS` 30_000 → 31_000 (최소 간격 30초 + 1초 jitter 여유). API 최소 간격(`MIN_FETCH_INTERVAL_MS` 30초)은 불변.
- `src/services/api/__tests__/seoulMetroCongestionApi.test.ts`: P3-1b 추가 — 폴링 시각 31,000·k + j_k (j=0,20,10,25,5,30,0,15,10,20,5), 응답 지연 500ms, 11회 모두 새 fetch.
- `src/hooks/__tests__/useCongestion.realtime.test.ts`: 폴링 주기 기대값 30→31초(30초 경과 시 미호출, 31초에 2회째).
- `dev/active/congestion-fix/REPORT.md`: "TZ=UTC 재실행" 근거 정정(jest.config.js:9가 TZ를 Asia/Seoul로 덮어씀 → UTC 검증 아님. 실제 UTC·LA는 QA가 별도 config로 통과).
- 기존 P3-1 300초 테스트(9~11회)는 테스트 내부 30_000 고정이라 영향 없음.

선택: ★안 (a) 31초(Jarvis 결정 그대로)

## 검증
- RED: 상수 30_000에서 P3-1b → fetch 6회(기대 11) 실패 — `logs/red.log`
- GREEN: `npx jest src/hooks src/services/api src/services/congestion --watchman=false --maxWorkers=2` → exit 0, 76 suites / 1373 tests passed — `logs/green.log`
- `npm run type-check` → exit 0 (`logs/tsc.log`; 중간에 테스트의 `jitter[k]` undefined 오류를 `?? 0`으로 수정 후 재실행)
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 ts 3개> --max-warnings 0` → exit 0 (`logs/eslint.log`)
- 미검증: 실 API·실기기(금지/범위 밖). 31초 폴링 시 일일 호출량은 약 2,780회/노선으로 data.go.kr 한도 확인 필요 사항은 기존과 동일.

사용 스킬: 없음 — 상수 1개 변경과 회귀 테스트 추가로 소규모, RED→GREEN은 직접 수행.
테스트: P3-1b 추가(RED 6회→GREEN 11회), 훅 폴링 테스트 기대값 갱신.
기존 실패: 없음.
위험·영향 범위: 훅 폴링이 1초 느려짐(화면 미연결 상태라 사용자 영향 없음). 상수는 export라 참조처 확인: src 내 다른 사용처 없음(테스트 1곳 신규).
되돌리는 법: 이 커밋을 `git revert <SHA>` (로컬 커밋, 미push).
