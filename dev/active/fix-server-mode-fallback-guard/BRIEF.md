등급: M

# fix-server-mode-fallback-guard — 서버 모드의 불필요한 직접 조회 차단

책임 역할: Developer / 실행 환경: Orca + Claude Code (tier M)
worktree: /Users/younghwankang/Work/LiveMetro/.claude/worktrees/fallback-guard (브랜치 fix/server-mode-fallback-guard, base main c6e6414e)
쓰기 허용: `src/services/arrival/**`(serverArrivalSource·serverPositionSource·arrivalService·arrivalSource와 그 테스트), `src/hooks/useTrainPositions.ts`와 그 테스트, 필요 시 신규 `src/services/arrival/serverFallbackPolicy.ts`. 그 외 파일 수정 금지.
**금지(다른 스레드 영역)**: `functions/**`, `firestore.rules`, `firestore-tests/**`, `docs/realtime-arrival-contract.md`, `src/services/firebase/**`, `.github/**`, `app.json`, `eas.json`, `package*.json`. 계약 문서는 수정하지 말고, 바꿔야 할 문구가 있으면 REPORT의 「계약 문서 반영 제안」에 적는다.
서브에이전트 분할: 선택 — (A) arrivalService 경로 / (B) useTrainPositions 경로. 파일이 겹치지 않음. 공통 정책 모듈은 메인이 먼저 만든다.

## 배경
#459로 서버 모드가 기본값(production 포함)이 됐다. 서버 캐시가 없거나 오래됐거나 해당 역 키가 없으면 앱이 번들 키로 서울 API를 직접 부른다(`arrivalService.fetchArrivals`, `useTrainPositions`). 사용자 수에 비례해 같은 일일 한도를 쓰는 경로라, 의미 없는 직접 조회를 막아야 한다. 수집기 계획(`functions/src/services/realtimeArrival/schedule.ts`): KST 01:00~05:30 수집 없음, 그 외 피크 30초·비피크 2분.

## 범위 (★ Jarvis 결정 — 다시 묻지 말 것)
1. **수집 중단 시간대**: 서버 모드에서 KST [01:00, 05:30)에는 서버 데이터가 없거나 오래돼도 직접 조회하지 않는다. arrivalService는 빈 도착(기존 empty 경로, 에러 아님), useTrainPositions는 빈 위치(에러 아님)로 처리. 시간대 상수는 클라이언트 정책 모듈에 두고 주석으로 schedule.ts를 가리킨다(수집기와 어긋나면 안 됨 — 상수 값이 같은지 테스트로 고정하는 것은 함수 코드를 import하지 말고 숫자로 직접 단언).
   - 직접 모드(`EXPO_PUBLIC_ARRIVAL_SOURCE=direct`)는 변경 없음.
2. **최신 버킷에 역이 없음**: 버킷 문서가 신선한데 역 키만 없는 경우를 '오래됨/읽기 실패'와 구분한다(지금은 둘 다 null). 이 경우 직접 조회는 허용하되, 직접 조회 결과가 빈 배열이거나 INFO-200이면 그 역을 6시간 동안 직접 조회하지 않는다(메모리 negative cache, 앱 재시작 시 초기화 허용). 직접 조회가 행을 반환하면 negative cache에 넣지 않는다.
3. **수집기 장애(낮 시간에 데이터가 오래됨/읽기 실패)**: 기존대로 직접 조회 fallback 유지(복원력). 변경 없음.
4. 기존 동작 보존: 30초 최소 간격, 유휴·백그라운드 정지(#451), inflight 공유, ETA 기준 시각(fetchedAt, #456), 서버 신선 시 직접 호출 0.

## 수용 기준 (fake timer·mock으로 호출 수 assert)
- [ ] 서버 모드 + KST 02:00 + 서버 null → `seoulSubwayApi.getRealtimeArrival` 0회, 결과 빈 도착·에러 없음.
- [ ] 서버 모드 + KST 02:00 → `getRealtimePosition` 0회.
- [ ] 서버 모드 + KST 12:00 + 서버 오래됨 → 직접 조회 1회(기존 유지).
- [ ] 서버 모드 + 신선 버킷 + 역 키 없음 + 직접 결과 빈 배열 → 1회 호출 후 6시간 안 재조회 0회, 6시간 뒤 1회.
- [ ] 같은 조건에서 직접 결과가 행을 반환하면 다음 폴링에서도 직접 조회 허용.
- [ ] 직접 모드 + KST 02:00 → 기존처럼 직접 조회.
- [ ] 경계: 00:59/01:00/05:29/05:30 KST.
- [ ] RED 먼저, 로그 `dev/active/fix-server-mode-fallback-guard/logs/`.

## 검증 명령 (worktree에서, EXIT 기록)
- `npm run type-check`
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 파일>`
- `CI=1 npx jest --watchman=false --silent src/services/arrival src/hooks` 후 전체 `CI=1 npx jest --watchman=false --silent --maxWorkers=2` (파일 저장, `grep -E "^FAIL|Tests:|Test Suites:"` 요약)

## 규칙
- `dev/active/fix-server-mode-fallback-guard/REPORT.md` 초안 먼저, `검증 / 위험·영향 범위 / 되돌리는 법`, `사용 스킬:` 줄, 「계약 문서 반영 제안」 필수. REPORT는 `git add -f`.
- 체크포인트 커밋: (1) 정책 모듈+arrivalService (2) useTrainPositions. push 금지, `/tmp`·`.env*` 금지, `npm ci` 금지.
