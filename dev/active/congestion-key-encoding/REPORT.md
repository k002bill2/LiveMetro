# REPORT — congestion-key-encoding

## 변경
- `src/services/api/seoulMetroCongestionApi.ts`: `normalizeServiceKey` 추가·export (decodeURIComponent 시도, 실패 시 원문), `readServiceKey`가 정규화 키 반환 → URL 조립 시 encodeURIComponent 1회. 코드 주석 1줄.
- `src/services/api/__tests__/seoulMetroCongestionApi.test.ts`: Encoding 키 / Decoding 키 / decode 실패(%E0%A4%A) / 로그 미노출 테스트 4건.

선택: ★정규화 후 1회 인코딩(브ief 결정).

## 검증
- RED: logs/red.log (2 failed, 24 passed — normalizeServiceKey 부재, Encoding 키 %25 이중 인코딩)
- GREEN: 대상 파일 26/26. 전체 `npx jest src/services/api src/services/congestion src/hooks src/screens/station --watchman=false` → Test Suites: 86 passed, 86 total | Tests:       1550 passed, 1550 total (logs/green.log)
- `npm run type-check` exit 0, `eslint --no-ignore --max-warnings 0` 변경 2파일 exit 0 (worktree라 --no-ignore 필요)
- 미검증: 실 API 호출·실기기(금지 사항). 키는 어디에도 출력하지 않음.

## 위험·영향 범위
혼잡도 API(getLine*) 키 전달만 영향. 키가 리터럴 `%XX`를 의도적으로 담은 Decoding 키면 오디코딩 가능하나 data.go.kr 키는 base64 계열이라 해당 없음.

## 되돌리는 법
이 커밋 `git revert <SHA>` (OTA 재발행 필요).

## 사용 스킬: 없음 — 단일 파일 소규모 수정(브리프 지시 TDD 절차 직접 수행)
## 테스트: 4건 추가, red→green 위 로그
## 기존 실패: 없음
