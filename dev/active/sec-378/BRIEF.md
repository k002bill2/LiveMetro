등급: M (tier L, role security, 읽기 전용) · 위험 등급: 고(인증 흐름 + 네이티브 모듈) · push 전 Security 게이트
# SECURITY BRIEF — #378 Android SMS User Consent OTP 자동 입력

## 목적
`origin/main`(`0f233ca1`) → `main`(`f6308aa5`) 변경을 push 전에 읽기 전용 보안 리뷰한다. 결과로 push 가능/불가를 판정한다.

## 대상 (worktree HEAD = f6308aa5)
- `modules/sms-user-consent/**` (Kotlin `SmsUserConsentModule.kt`, `AndroidManifest.xml`, `build.gradle`, `expo-module.config.json`, `src/index.ts`)
- `src/services/auth/smsUserConsent.ts`, `src/hooks/useSmsUserConsent.ts`, `src/screens/auth/SignupStep1Screen.tsx`
- 테스트: `src/services/auth/__tests__/smsUserConsent.test.ts`, `src/screens/auth/__tests__/SignupStep1Screen.smsConsent.test.tsx`
- 전체 diff: `git diff 0f233ca1 f6308aa5 -- modules src`

## 검토 항목
1. **Android 권한·컴포넌트 노출**: 매니페스트 병합 결과 새 권한(`RECEIVE_SMS`/`READ_SMS` 등 위험 권한이 없어야 함), BroadcastReceiver 등록 방식(`SmsRetriever.SEND_PERMISSION` 지정, `RECEIVER_EXPORTED/NOT_EXPORTED` API 33+ 플래그), 동의 Intent 실행 시 Intent redirection 위험(받은 `EXTRA_CONSENT_INTENT`를 그대로 `startActivityForResult` — 출처 검증 여부).
2. **PII·OTP 유출**: SMS 원문·OTP를 로그(`Log.*`, `console.*`, logger, analytics, crash 리포트)·이벤트·저장소에 남기는지. JS 이벤트 payload 범위.
3. **OTP 오입력·스푸핑**: `extractOtpCode`가 공격자가 보낸 SMS(동의 창은 사용자 승인 필요)로 다른 코드를 채울 수 있는 경로, 자동 제출 여부(자동 「인증 확인」 호출이 없어야 함), verifying 중 덮어쓰기 차단.
4. **상태 경합의 보안 영향**: Kotlin `synchronized(lock)`·generation 로직에서 이전 세션 결과가 새 세션에 전달되는 경로(잔여 위험 C2 수용 주석의 타당성).
5. **OTA 경계**: `app.json` runtimeVersion policy=appVersion(1.2.0) → main push 시 preview 채널 OTA가 네이티브 모듈 없는 기존 빌드로 간다. `requireOptionalNativeModule` + Platform 가드로 no-op 되는지 확인(크래시·예외 경로 없음).
6. 시크릿·키 하드코딩, 새 의존성 공급망(새 gradle 의존성 `play-services-auth-api-phone` 등 버전 고정 여부).

## 규칙
- 코드·설정 수정, 커밋, push, 외부 발신 금지. 기기·에뮬레이터·adb·Metro·gradle 실행 금지(정적 리뷰).
- 서브에이전트 분할: 불필요(diff 약 900줄, 단일 리뷰).
- 산출: 이 worktree의 `dev/active/sec-378/REPORT.md` — 판정 `PASS / 조건부 PASS / FAIL`, 발견마다 심각도(Critical/High/Medium/Low/Info)·파일:줄·근거·권고, 확인 필요, `사용 스킬:`, `검증 / 위험·영향 범위 / 되돌리는 법`. REPORT 초안을 먼저 만들고 채워 간다.
- 판정 기준: Critical/High 0건이면 PASS 가능. Medium은 push 차단 여부를 근거와 함께 명시.
