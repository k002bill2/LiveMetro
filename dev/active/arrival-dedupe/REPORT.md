# REPORT — arrival-dedupe (서버 모드 도착 스냅샷·30초 tick 중복 처리 제거)

## 결론
- 서버 모드에서 내용이 같은 스냅샷은 캐시 쓰기·notify를 모두 건너뛴다.
- 신선한 라이브 스냅샷이 있으면 30초 tick은 리스너 재부착만 하고 fetch·notify를 하지 않는다.
- `src/services/arrival` 164/164, 소비자(hooks·screens/home) 1027 통과, type-check·eslint 0.

## 변경 요약
- `src/services/arrival/arrivalService.ts`
  1. `lastDelivered: Map<역, {fingerprint, info}>` 추가. 성공 전달(스냅샷·pollAndNotify·첫 구독 초기 fetch)마다 기록한다.
  2. `handleServerSnapshot`: 지문이 직전 전달과 같으면 `setCachedArrivals`·`notifySubscribers` 생략(`lastFetchTime` 갱신은 유지).
  3. tick: `attachServerListener` 후 `hasFreshLiveSnapshot`(리스너 있음 + 신선한 스냅샷)이면 return. 없거나 stale이면 기존 `pollAndNotify`(direct 폴백 포함).
  4. 지문 삭제: `detachServerListener`(구독 해제·background·idle 모두 경유), `destroy`, 오류 notify(pollAndNotify catch·초기 fetch reject).
  5. 후속 구독자(첫 구독자 아님)가 캐시 미스일 때, 서버 모드에 한해 `lastDelivered.info`를 즉시 전달.
     - 이유: 동일 내용 캐시 쓰기를 건너뛰므로 60초 TTL 캐시가 만료될 수 있고, tick도 멈췄기 때문에 늦게 붙은 화면이 내용이 바뀔 때까지 빈 상태로 남는 회귀를 막는다.
- `src/services/arrival/__tests__/arrivalService.dedupe.test.ts` (신규, 8건)

## 결정 1의 예외 근거 — 지문에 "절대 ETA"를 넣음
- `lastUpdated` 자체는 지문에서 뺐다. 대신 각 행은 `round((lastUpdated + arrivalSeconds*1000)/1000)`(절대 ETA, 초 단위)를 넣는다. null 초는 그대로 null.
- 근거: 소비자가 `lastUpdated`를 ETA 기준점으로 쓴다.
  - `src/services/data/dataManager.ts:314-330` — `arrivalTime = lastUpdated + arrivalSeconds`
  - `src/hooks/useRouteSearch.ts:85` — `anchorMs = info.lastUpdated`
- 효과:
  - recptnDt가 있는 실제 행: fetchedAt만 바뀐 재기록은 ETA가 같으므로(계약 v1.3) "같음" → 콜백 없음. 수용 기준 충족.
  - 같은 초 값이 다른 기준점에 붙으면(=실제 ETA 이동) "다름" → 전달.
- 기타 지문 필드: source, stationId, 행 순서대로 trainId·lineId·direction·destination·arrivalMessage·trainNumber·trainType.

## blast-radius (소비자 확인 목록)
| 소비자 | 확인 내용 | 영향 |
|---|---|---|
| `dataManager.subscribeToRealtimeUpdates` / adapter | lastUpdated를 ETA 기준점으로 사용 | 지문에 절대 ETA 포함으로 해결 |
| `useRealtimeTrains` | 콜백마다 isStale 타이머(60초) 리셋, `lastFetchAtRef`(foreground 5초 burst guard) | 동일 내용이 60초 넘게 이어지면 `isStale=true`가 될 수 있음. **isStale을 읽는 화면 없음**(grep: HomeFavoriteRow·RouteGuidance·StationDetail·StationNavigator·TrainSelection·DraggableFavoriteItem 모두 미사용; `TrainPositionScreen`의 isStale은 useTrainPositions 것) |
| `useTrainPositions` | 이 파일 grep 결과 `arrivalService.` 호출 없음(위치 API 별도 경로) | 영향 없음 |
| `RouteGuidanceScreen` 출발 감지(L704~) | `trains` 참조가 바뀔 때만 detectDeparture | 동일 내용 생략 시 비교 대상도 동일 → 감지 결과 불변 |
| `departureDetection.detectDeparture` (`src/services/guidance/departureDetection.ts:64-125`) | nowMs는 prev 후보 선별(qualifies)에만 쓰이고, 출발 판정은 "후보 id가 next에 없음"(L121-122)뿐 | 동일 내용(같은 trainId 집합)으로는 출발이 발화할 수 없음 → 생략해도 판정 불변. id가 바뀌면 지문이 달라 즉시 전달(증거 수준 3: 경로 추적) |
| `useRouteSearch`·`useDelayDetection`·`trainArrivalAlertService`·`delayResponseAlertService:358` | `getArrivals` 직접 호출(구독 아님) | 영향 없음(캐시 만료 시 fetchShared가 스냅샷을 변환, 네트워크 0) |
| 캐시(`setCachedArrivals`) | 동일 내용은 TTL 연장 안 됨 | 만료 후 getArrivals는 라이브 스냅샷 변환 경로(네트워크 없음), 늦은 구독자는 변경 5로 보완 |

## 검증
검증: 아래 명령 전부 fresh 실행, 실패 0. 실기기·전체 `npm test`·Codex 리뷰는 미실행.
- `npx jest src/services/arrival --watchman=false` → Test Suites 11 passed, Tests 164 passed (logs/green.log)
- RED: `npx jest src/services/arrival/__tests__/arrivalService.dedupe.test.ts --watchman=false` → 3 failed / 5 passed (logs/red.log). 실패 사유 = 콜백 2 vs 1, 3 vs 2, 22 vs 2 (기능 부재).
- 변이 확인: late-joiner 폴백 제거 시 해당 테스트 1건 FAIL → 복원 후 PASS.
- `npx jest src/hooks src/screens/home --watchman=false --maxWorkers=2` → 56 suites, 1027 passed, 23 skipped, 0 failed
- `npm run type-check` → exit 0
- `npx eslint --no-eslintrc -c .eslintrc.js src/services/arrival/arrivalService.ts src/services/arrival/__tests__/arrivalService.dedupe.test.ts` → exit 0, 출력 없음
- 추가 소비자: `npx jest src/screens/guidance src/services/guidance src/services/data src/services/notification --watchman=false --maxWorkers=2` → 32 suites, 812 passed, 0 failed
- 미검증: 실기기(배터리·발열 실측), Codex 리뷰(브리프 미요청), 전체 `npm test`.

## 위험·영향 범위
위험·영향 범위: 서버 모드 구독 전달 경로(arrivalService) — 지문 누락 시 화면 미갱신, 동일 내용 60초+ 지속 시 useRealtimeTrains.isStale(현재 미사용) true.
- 지문이 표시 필드를 빠뜨리면 실제 변경이 화면에 안 갈 수 있다(서버 모드 한정). 현재 TrainArrival 필드 전부 + source + 절대 ETA 포함.
- `useRealtimeTrains.isStale`이 동일 내용 지속 시 true가 될 수 있다(현재 읽는 화면 없음 — 나중에 쓰면 주의).
- tick 생략은 서버 모드 + 리스너 + 신선(≤180초) 스냅샷일 때만. 수집기가 멈추면 180초 후 기존 direct 폴백.
- direct 모드: notify 생략 없음. 지문 기록만 추가(동작 동일).

## 되돌리는 법
되돌리는 법: GREEN 커밋 revert(아래), 필요 시 RED 커밋 b27575ba도 revert.
- 구현 커밋(GREEN)을 `git revert <GREEN SHA>` — 브랜치 `fix/arrival-server-dedupe-notify`의 커밋 "fix(arrival): 서버 모드 동일 스냅샷…"(b27575ba 바로 다음, REPORT 포함 커밋이라 SHA는 `git log -2`로 확인). 테스트까지 되돌리려면 b27575ba도 revert. 테스트까지 되돌리려면 RED 커밋 b27575ba도 revert.

## 사용 스킬
사용 스킬:
- superpowers:test-driven-development → 테스트 먼저(RED 3건 확인) 후 최소 구현, 변이로 late-joiner 테스트 유효성 확인.
- blast-radius(PSTACK SKILL.md, 구현 후 읽음) → "안전의 근거 1개" 증명 방식 적용: 출발 감지 경로 추적(수준 3), late-joiner 회귀는 테스트+변이로 증명(수준 4). 소비자 표 보강.
- superpowers:verification-before-completion → 최종 주장 전 명령 재실행·출력 확인.
- 참고: REPORT는 브리프 지시와 달리 초안을 먼저 쓰지 못했고 구현 후 작성했다.

## 테스트
테스트: arrivalService.dedupe.test.ts 8건 추가, RED 3 failed → GREEN 8 passed.
- 추가: `arrivalService.dedupe.test.ts` 8건(동일 2회 / fetchedAt만 다름 / tick 10회 / stale 폴백 / 내용 변경 / 재구독 / 늦은 구독자 TTL 만료 / 오류 후 동일 내용 재전달).
- RED→GREEN: 3 failed → 8 passed. 기존 테스트 기대값 변경 없음.

## 기존 실패
기존 실패: 없음 — 브리프 명령 범위에서 실패 0. base 커밋·전체 suite는 별도 실행하지 않음.


## FIX1 — QA 조건부 PASS 결함 수정 (D1 P2 · D2 P3 · D3 P3)

커밋: `3903ee70` (코드+테스트), 이 섹션은 별도 docs 커밋.

### 변경
- `src/services/arrival/arrivalService.ts` `fingerprintOf`: ETA 항목을 `arrivalSeconds !== null && arrivalSeconds > 0 && anchorMs !== null ? Math.floor((anchorMs + s*1000)/1000) : arrivalSeconds`로 교체(D1). JSDoc에 floor·0초 행 이유 추가.
- 같은 파일 `lastDelivered` 주석: "cleared on detach, destroy, poll/initial-fetch error (listener errors keep it; next tick re-attaches)"(D3). 실제 삭제 지점 :330(초기 fetch), :403(destroy), :572(detach), :694(poll) grep 확인.
- `src/services/arrival/__tests__/arrivalService.dedupe.test.ts`: 테스트 4건 추가(D1 2건 + 거짓 "같음" 방지 1건 + D2 1건).

### RED / GREEN
- RED(수정 전, `logs/fix1-red.log`): 12건 중 2 failed — "fetchedAt with a ms remainder ≥ 500"(T0+400ms→T0+30,700ms, Expected 2 / Received 3), "a 0s row (arvlCd 1, barvlDt 0)"(Expected 2 / Received 3). 나머지 2건(1초 이동 전달, 초 null 메시지 변경)은 수정 전에도 PASS(현재 정상 동작을 지키는 가드).
- GREEN(수정 후, `logs/fix1-green.log`): 12 passed.

### 변이
- 지문에서 `a.arrivalMessage,` 삭제 → "a row with null seconds: an arvlMsg2-only change is delivered once" FAIL(1 failed / 11 passed, `logs/fix1-mut-arrivalMessage.log`). 원복 후 `git diff`로 원본 복구 확인.

### 검증 (fresh, 로그는 `dev/active/arrival-dedupe/logs/fix1-*.log`)
- `npx jest src/services/arrival --watchman=false` → exit 0, 11 suites, 168 passed.
- `npx jest src/hooks src/screens/home src/services/data src/services/guidance --watchman=false --maxWorkers=3` → exit 0, 69 suites, 1,371 passed / 23 skipped.
- `npm run type-check` → exit 0.
- `npx eslint --no-eslintrc -c .eslintrc.js <두 파일> --max-warnings 0` → exit 0.
- 미검증: 실기기·실 수집기 데이터. QA가 말한 잔여 한계(recptnDt 없음·경과 600초 초과 행은 재기록마다 "다름")는 그대로 남음 — 정확성 무해, 범위 밖.

검증: 위 4개 명령 fresh 실행 exit 0 + RED/GREEN + 변이 1종. 실기기 미검증.
위험·영향 범위: 서버 모드 dedupe 지문만 바뀜. 잘못되면 (a) 0초 행의 실제 상태 변화가 메시지·trainId가 그대로일 때 생략될 수 있고 — 0초 행은 메시지("도착")가 같으면 표시도 같으므로 화면 영향 없음 — (b) floor 경계에서 1초 미만 차이가 "같음"으로 묶임(표시 단위가 초라 무해). direct 모드는 지문을 읽지 않아 영향 없음.
되돌리는 법: `git revert 3903ee70` (이 REPORT 커밋은 문서만).
사용 스킬: 없음 — 브리프가 최소 수정안·테스트를 확정했고 시간 예산(20분)상 RED→GREEN 절차를 직접 적용(TDD 순서는 지킴: 테스트 먼저, RED 확인 후 수정).
테스트: dedupe 테스트 4건 추가. RED 2 failed → GREEN 12 passed. 변이(arrivalMessage 삭제)에서 D2 테스트 FAIL.
기존 실패: 없음.
