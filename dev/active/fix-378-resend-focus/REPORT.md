# REPORT — fix/378-resend-focus

## 변경
- `src/screens/auth/SignupStep1Screen.tsx`: 발송 effect 성공 분기에서 `otpRequest.kind === 'resend'`면 `otpRefs.current[0]?.focus()`. 초기 요청 경로는 불변. 보관 코드(pendingSmsCode)는 기존 effect가 이후 마지막 칸으로 포커스 이동(순서상 덮어씀).
- `src/screens/auth/__tests__/SignupStep1Screen.smsConsent.test.tsx`: 'resend focus' 2건 추가(TextInput.prototype.focus 스파이).

## 테스트 (RED→GREEN)
- RED(수정 전): `npx jest <smsConsent test> --watchman=false -t "resend focus"` → 1 failed (첫 칸 focus 호출 0회, expected 1), 1 passed(마지막 칸 유지 테스트는 기존 동작 고정용이라 RED 아님).
- GREEN(수정 후): 같은 파일 17/17 passed.

## 검증
- `npm run type-check` EXIT=0
- `npx eslint --no-ignore` 변경 2파일 EXIT=0
- `npx jest src/screens/auth src/hooks src/services/auth --watchman=false` → 66 suites / 1213 tests passed, EXIT=0
- 미검증: 실기기·시뮬레이터(금지). 수정 되돌려 재-RED 확인은 수정 전 RED 실행으로 갈음.

## 사용 스킬
- test-driven-development 원칙 적용(스킬 도구 미호출, RED 먼저 수행).

## 기존 실패
없음

## 위험·영향 범위
OTP 재전송 성공 직후 포커스 한정. 틀리면 재전송 후 포커스가 첫 칸이 아니거나(P3 UX) SMS 코드 도착 시 마지막 칸 포커스가 깨질 수 있음(테스트로 고정).

## 되돌리는 법
`git revert <커밋 SHA>` (push 전이면 `git reset --hard HEAD~1`).
