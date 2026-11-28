등급: S (실행 tier S) · 위험 등급: 높음(인증 흐름) · #378 FIX2 — 독립 재검토 r2 잔여 지적
# FIX2 BRIEF

대상: 이 worktree `feat/378-sms-user-consent` HEAD `c22d9b6` 위에 커밋. 재검토 원문: `dev/active/qa-378-r2/REPORT.md`(Codex, 조건부 PASS).
이 3건만 처리. 새 기능·리팩터링 금지. CLAUDE.md 규칙(`@/` alias, `any` 금지, 서비스 throw 금지) 준수.

## K1 — Kotlin 상태 동기화 (재검토 "세대 검사와 변경의 스레드 간 원자성")
파일: `modules/sms-user-consent/android/src/main/java/expo/modules/smsuserconsent/SmsUserConsentModule.kt`
- `private val lock = Any()` 추가. `generation`, `receiver` 등록/해제, `pendingConsentGeneration`의 **검사→변경 구간**을 모두 `synchronized(lock)`로 묶는다:
  `start()`(stop→gen 캡처→register→Task 시작), `stop()`, 실패 리스너의 `gen == generation` 검사+unregister, receiver `onReceive`의 세대 검사+unregister, `launchConsent`의 검사+`pendingConsentGeneration` 기록, OnActivityResult의 검사+초기화.
- `sendEvent`·`startActivityForResult`는 가능하면 lock 밖에서 호출(lock 안에서 결정만, 호출은 밖). 데드락 없음 근거를 REPORT에 1줄.
- C2(겹친 동의 Activity 결과): **코드 변경 없이** OnActivityResult 근처에 주석 2–3줄로 잔여 위험 수용 근거 기록 — "동의 Activity가 앱 위를 덮는 동안 화면 조작(재전송/재요청)이 불가해 A 결과 보류 중 B 동의 실행 경로는 현 단일 화면 흐름에서 도달 불가로 판단, requestCode 고정(37801)으로 원본 구분 불가 — 다중 소비자 도입 시 재검토".

## E1 [P3] — `extractOtpCode` 키워드 경계
파일: `src/services/auth/smsUserConsent.ts`
- 영문 `code`는 단어 경계(`\bcode\b`, 대소문자 무시)로만 키워드 인정. 한글 `인증번호`/`인증 번호`/`코드`는 기존대로.
- URL(`https?://\S+`)은 **같은 길이의 공백으로 마스킹**한 문자열에서 키워드·후보를 찾는다(인덱스 보존 → 거리 계산 유지). URL 안 숫자는 후보에서 제외됨.
- 테스트 추가(`src/services/auth/__tests__/smsUserConsent.test.ts`): `123456 barcode 654321`→`123456`, `123456 encode 654321`→`123456`, `123456 https://example.com/code/654321`→`123456`, `123456 Code: 654321`→`654321`(대소문자), 기존 사례 전부 유지. **먼저 RED 확인**(현 구현에서 앞 3건 FAIL) 후 GREEN.

## 검증 (레인이 직접 실행, EXIT 기록)
- `npm run type-check`, 변경 파일 eslint, `npx jest src/services/auth src/screens/auth src/hooks --watchman=false`
- Android Kotlin 컴파일: `cd android && JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew :sms-user-consent:compileDebugKotlin --console=plain` (android/ 없으면 `npx expo prebuild --platform android --no-install` 후. 시스템 JDK 11로는 실패함)
- 에뮬레이터·adb·실기기 사용 금지(다른 QA 레인이 사용 중).

## 산출
- 커밋 2개 권장: `fix(sms-consent): synchronize native consent state (#378)` / `fix(auth): word-boundary OTP keyword, ignore URLs (#378)`. push 금지.
- `dev/active/fix-378-fix2/REPORT.md`: 항목별 처리·RED/GREEN 수치·gradle 결과·`사용 스킬:`·`검증 / 위험·영향 범위 / 되돌리는 법`. REPORT 초안 먼저.
- /tmp·저장소 밖 쓰기 금지.

서브에이전트 분할: 불필요(파일 2개, 결합된 소규모 수정)
