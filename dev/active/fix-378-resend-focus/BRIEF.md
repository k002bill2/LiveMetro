등급: S (실행 tier S) · 위험 등급: 중(인증 화면 UX 회귀) · #378 후속 — 재전송 후 첫 칸 포커스 복원
# FIX BRIEF — fix/378-resend-focus

## 배경 (Jarvis 확인)
- #378 FIX1에서 재전송이 `beginOtpRequest('resend')` + 발송 effect(`src/screens/auth/SignupStep1Screen.tsx` ≈L203-235)로 옮겨지면서, 이전 `handleResend`의 성공 처리 중 `otpRefs.current[0]?.focus();`가 빠졌다(이전 코드: `git show 0f233ca:src/screens/auth/SignupStep1Screen.tsx` L182-198).
- iOS 시뮬레이터 스모크에서 관찰: 칸2에 포커스가 있던 상태로 재전송 → 칸이 비워졌는데 포커스는 칸2에 남음(캐럿 2개로 보임). P3 회귀.

## 할 일 (이것만)
1. **RED 먼저**: `src/screens/auth/__tests__/` 의 기존 SignupStep1 테스트 패턴(예: `SignupStep1Screen.smsConsent.test.tsx`)을 따라, OTP 단계에서 재전송 성공 시 첫 칸(index 0) TextInput의 `focus`가 호출되는지 검증하는 테스트를 추가하고 현 코드에서 FAIL 확인.
2. 수정: 발송 effect의 성공 분기에서 `otpRequest.kind === 'resend'`일 때 `otpRefs.current[0]?.focus()`. 보관 중인 SMS 코드(`pendingSmsCode`)가 있으면 기존 effect가 마지막 칸으로 포커스를 옮기므로 그 동작을 깨지 말 것 — 그 경우도 테스트 1건(재전송 중 코드 도착 → 마지막 칸 포커스 유지)으로 고정.
3. 초기 요청(`kind === 'initial'`) 동작은 바꾸지 않는다.
4. CLAUDE.md 규칙(`@/` alias, `any` 금지).

## 검증 (직접 실행, EXIT 기록)
`npm run type-check`, 변경 파일 eslint, `npx jest src/screens/auth src/hooks src/services/auth --watchman=false`. 에뮬레이터·시뮬레이터·adb 사용 금지.

## 산출
- 커밋 1–2개(`fix(auth): restore first-cell focus after OTP resend (#378)`), push 금지.
- `dev/active/fix-378-resend-focus/REPORT.md`: RED/GREEN 수치, `사용 스킬:`, `검증 / 위험·영향 범위 / 되돌리는 법`. 로컬 절대경로 쓰지 말 것(`<repo root>`).

서브에이전트 분할: 불필요(파일 2개)
