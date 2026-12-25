# Error Handling

이 코드베이스의 에러 계약 (일반 관행과 다른 부분만):

- 서비스 함수는 에러 시 throw 하지 않고 빈 배열(`[]`) 또는 `null`을 반환한다 — 호출부가 throw를 기대하지 않는 계약
  - 예외: 에러 화면이 필요한 조회는 `getArrivals(..., { throwOnError: true })` 처럼 호출부가 명시적으로 요청할 때만 throw 한다
- 화면 크래시 방지는 `ErrorBoundary` 사용
- 사용자에게 기술 에러 문자열 노출 금지 — 친화적 메시지로 변환
