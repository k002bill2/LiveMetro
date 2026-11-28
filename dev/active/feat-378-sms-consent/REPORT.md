# REPORT — #378 Android SMS User Consent OTP 자동 입력

상태: 구현·로컬 게이트·네이티브 컴파일 완료 / 실기기·에뮬레이터 QA 미실시(QA 레인 대상)

## 커밋 (로컬, 미푸시)
- `383d48f` feat(android): add sms-user-consent native module (#378)
- `ab64cc1` feat(auth): autofill OTP from SMS user consent (#378)
- (이 REPORT 커밋은 별도 docs 커밋)

## 변경 파일
- `modules/sms-user-consent/` — .gitignore(`!android/`, `android/build/`), expo-module.config.json(platforms: android), package.json(private), src/index.ts(이벤트 타입), android/build.gradle, AndroidManifest.xml, SmsUserConsentModule.kt
- `src/services/auth/smsUserConsent.ts` — JS 래퍼(no-op 보장, extractOtpCode)
- `src/hooks/useSmsUserConsent.ts` — 훅 (기존 src/hooks 관례)
- `src/screens/auth/SignupStep1Screen.tsx` — otp 단계 연결(+otpSession 카운터, handleSmsCode)
- 테스트: `src/services/auth/__tests__/smsUserConsent.test.ts`(10), `src/screens/auth/__tests__/SignupStep1Screen.smsConsent.test.tsx`(8)

## 설계 결정 확인 / 변경
1. 로컬 Expo 모듈 — 그대로. **package.json 연결 불필요**: `expo-modules-autolinking`의 기본 `nativeModulesDir` 가 앱 루트 `./modules`
   - 근거: `node_modules/expo-modules-autolinking/build/commands/autolinkingOptions.js:172` (`resolvePathMaybe('./modules', appRoot)`), `build/autolinking/findModules.js:41-42`(searchPaths 앞에 nativeModulesDir 추가)
   - 실측: `npx expo-modules-autolinking resolve --platform android` 출력에 `packageName: 'sms-user-consent'`, sourceDir=`modules/sms-user-consent/android` (logs/autolinking.log), Gradle 에 `:sms-user-consent:compileDebugKotlin` 실행(logs/gradle.log:1159)
2. Gradle `com.google.android.gms:play-services-auth-api-phone:18.0.2` — 그대로. npm 새 의존성 0.
3. Kotlin 흐름 — 그대로, 한 가지 변경: **`ContextCompat.registerReceiver` 대신 `Build.VERSION.SDK_INT >= 33` 분기 + `Context.RECEIVER_EXPORTED`** 로 `context.registerReceiver(receiver, filter, SmsRetriever.SEND_PERMISSION, null, flags)` 직접 호출.
   - 사유: 모듈 build.gradle 에 androidx.core 를 명시 의존성으로 추가하지 않기 위함(새 Gradle 의존성 최소화). 동작은 ContextCompat 내부 구현과 동일(33+ 플래그 전달, 미만은 플래그 없는 오버로드).
   - RECEIVER_EXPORTED 근거: 발신자가 Play 서비스(외부 프로세스)라 NOT_EXPORTED 면 수신 불가. SEND_PERMISSION 으로 발신자를 Play 서비스로 제한. API 34 에서 플래그 미지정 시 SecurityException. (modules/sms-user-consent/android/src/main/java/expo/modules/smsuserconsent/SmsUserConsentModule.kt — `grep -n RECEIVER_EXPORTED`)
   - 추가(보안): 동의 Intent 를 띄우기 전 `resolveActivity` 결과 패키지가 `com.google.android.gms` 인지 확인 + URI 권한 grant 플래그 제거(Google 권장 intent redirection 방지). 불일치 시 `onError { code: 'UNTRUSTED_CONSENT_INTENT' }`.
   - 패키지 가시성: 위 검증의 `resolveActivity` 가 Android 11+ 에서 GMS 를 보도록 모듈 AndroidManifest 에 `<queries><package android:name="com.google.android.gms"/></queries>` 추가(1차 빌드 merged manifest 에 해당 queries 없음 확인 후). 누락 시 동의 창이 전혀 뜨지 않고 UNTRUSTED_CONSENT_INTENT 로 조용히 실패할 위험이 있었음.
   - 리시버는 결과 1회 수신 후 즉시 해제(1회성), `stop()`·`OnDestroy` 모두 중복 해제 안전, `start()` 는 시작 전 `unregister()` 로 멱등.
   - 로그: Kotlin·JS 어디에도 Log.*/console.* 없음 (SMS 원문은 이벤트 payload 로만).
4. JS 래퍼 — 그대로. `requireOptionalNativeModule('SmsUserConsent')`(expo-modules-core), Platform.OS !== 'android' 면 null. 모든 네이티브 호출 try/catch, throw 없음. API: `isSmsUserConsentAvailable()`, `startSmsUserConsent(handlers) → stop()`, `extractOtpCode(message, length=6)`.
5. 훅 — `useSmsUserConsent(active, onCode, sessionKey = 0, codeLength = 6)`. 재전송 재시작은 **sessionKey**(화면의 `otpSession` 카운터 — 요청·재전송마다 +1)로 구현. verificationId 대신 카운터를 쓴 이유: 같은 id 가 다시 와도 재시작이 보장되게.
6. 화면 — 그대로. 코드 수신 시 `distributeOtpDigits(Array(6).fill(''), 0, code)` 로 6칸 전체 덮어쓰기 + #379 선택 기록·재선택 플래그 초기화 + 마지막 칸 포커스. 자동 제출 없음. `verifying` 중이면 무시. 거부·타임아웃은 조용히 무시(접근성 공지는 추가하지 않음 — 시스템 동의 창 자체가 TalkBack 으로 읽히고, 거부는 사용자 본인 행동이라 추가 공지 불필요 판단). `textContentType="oneTimeCode"`/`autoComplete="sms-otp"` 유지.

## RED → GREEN
| 테스트 | RED | GREEN |
|---|---|---|
| smsUserConsent.test.ts | 모듈 없음 → suite 실패 (logs/red-wrapper.log) | 10/10 |
| SignupStep1Screen.smsConsent.test.tsx | 5 실패/3 통과(음성 케이스) (logs/red-screen.log) | 8/8 (재전송 테스트는 168초 카운트다운 때문에 가짜 타이머로 만료 후 누름) |

## EXIT 표 (logs/)
| 명령 | EXIT | 결과 |
|---|---|---|
| `npm ci --no-audit --no-fund --cache "$TMPDIR/npm-cache"` | 0 | npm-ci.log (git config lock 경고는 샌드박스, 무해) |
| `npx expo-modules-autolinking resolve --platform android` | 0 | sms-user-consent 포함 |
| `CI=1 npx expo prebuild --platform android --no-install --clean` | 0 | prebuild.log |
| `./gradlew :app:assembleDebug -PreactNativeArchitectures=arm64-v8a` (JBR 21) | 1 → 0 | 1차: 샌드박스가 `~/.gradle` lock 쓰기 차단 → 샌드박스 해제로 재실행 BUILD SUCCESSFUL 2m27s |
| gradle 증분 재빌드(queries 추가 후, 샌드박스 해제) | 0 | logs/gradle2.log, BUILD SUCCESSFUL 9s, merged manifest:58 `<package android:name="com.google.android.gms" />` 확인 |
| `npm run type-check` | 0 | |
| `npx eslint --no-eslintrc -c .eslintrc.js --no-ignore <변경 TS 6개>` | 0 | 0 errors, 0 warnings (import/first 경고 1건 수정 후) |
| `npx jest src/screens/auth src/services/auth src/hooks --watchman=false --silent --maxWorkers=2` | 0 | 66 suites / 1190 tests 통과 |

APK: `android/app/build/outputs/apk/debug/app-debug.apk` (88,399,700 bytes, queries 반영 재빌드본, arm64-v8a, gitignored — 커밋 안 함)

## QA 레인용 에뮬레이터 실측 절차 (초안 — 이 레인에서는 실행하지 않음)
전제: Google Play 이미지 에뮬레이터(Play 서비스 필수), API 34 권장(+ API 30 한 번). 동의 창은 **발신자가 연락처에 없을 때만** 뜬다.
1. `adb -s emulator-5554 install -r android/app/build/outputs/apk/debug/app-debug.apk` → Metro(`npm start`) 연결
2. 회원가입 → 본인 인증 입력 → 「인증 요청」(테스트 번호/Firebase 테스트 전화번호 사용) → OTP 단계 진입 확인
3. 5분 안에: `adb -s emulator-5554 emu sms send 15880000 "[Web발신] [LiveMetro] 인증번호 [123456]를 입력해주세요"`
4. 허용 경로: 시스템 "메시지 읽기 허용?" 시트 → 「허용」 → 6칸 `123456`, 마지막 칸 포커스, **자동 제출 안 됨**, 「인증」 버튼 활성
5. 거부 경로: 3 재실행(재전송 후) → 「거부」 → 칸 변화 없음, 수동 입력 정상
6. 재전송 경로: 168초 후 「재전송」 → 다시 3 → 동의 창 다시 뜨는지
7. 타임아웃: OTP 단계에서 5분 대기 → 크래시 없음, 수동 입력 정상
8. 뒤로가기(입력 단계 복귀) 후 3 → 동의 창 **안 뜸**(리스너 해제 확인)
9. `adb logcat | grep -i 123456` → 0건(원문·코드 로그 없음 확인)

## 미검증
- 삼성 키보드 기본 설정 실기기(이슈의 원 시나리오), Galaxy One UI 동의 시트 동작
- 에뮬레이터 런타임 동작 전체(위 절차), API 34 RECEIVER_EXPORTED 런타임 확인
- EAS 빌드(preview/production) — 금지 범위
- 기존 1.2.0 바이너리 + OTA JS 조합: 단위 테스트(모듈 null → no-op)로만 확인, 실기기 미확인

## 사용 스킬
- `test-driven-development`(규칙 적용): 래퍼·화면 테스트 먼저 작성해 RED 확인 후 구현 (Skill 도구 로드는 시간 예산상 생략, 규칙만 적용)
- `verification-before-completion`(규칙 적용): 모든 완료 주장에 logs/ EXIT 기록
- 서브에이전트: 미사용 — 15분 예산에서 재적재 비용이 병렬 이득보다 커서 메인이 직접 수행

## 테스트
- 추가 18건(래퍼 10, 화면 통합 8). 기존 auth 테스트 파일·기대값 변경 0.

## 기존 실패
- 없음 (범위 jest 1190/1190 통과)

## 커밋 재작성 경위
- 1차 커밋(36c68b1)에 `.kt`·`build.gradle`·Manifest 가 빠짐: 루트 `.gitignore:14` 의 앵커 없는 `android/` 가 `modules/sms-user-consent/android` 도 무시. 미푸시 상태에서 `reset --soft 0f233ca` 후 모듈 `.gitignore`(`!android/` 재포함 + `android/build/` 제외)를 넣고 재커밋 → 383d48f(7 파일, 빌드 산출물 없음).

## 확인 필요
- 다음 모듈 추가 시 같은 함정: 루트 `.gitignore` 의 `android/`·`ios/` 를 `/android/`·`/ios/` 로 앵커하는 별건 검토(이번 범위 밖이라 미변경)
- 에뮬레이터 QA 레인(위 절차) 실행
- `ContextCompat` 미사용 변경(설계 3)이 Jarvis 기준에 맞는지

검증: tsc·eslint(변경 파일)·jest(auth/hooks 범위 1190)·expo prebuild·gradle assembleDebug 모두 EXIT 0 실행. 런타임(에뮬레이터·실기기)·EAS 빌드·전체 jest(범위 밖 디렉터리)는 미실행.
위험·영향 범위: Android 회원가입 OTP 단계만. 네이티브 모듈이 없거나 오류 시 no-op 이라 수동 입력은 유지. 잘못되면 OTP 칸이 엉뚱한 6자리로 덮일 수 있음(자동 제출은 없어 사용자가 수정 가능). Android 바이너리에 새 Gradle 의존성(play-services-auth-api-phone) 추가 → 다음 네이티브 빌드부터 반영, OTA 단독으로는 기능 비활성.
되돌리는 법: `git revert ab64cc1 383d48f` (화면/JS 먼저, 모듈 다음). 모듈만 끄려면 `modules/sms-user-consent` 삭제 후 재빌드 — JS 는 자동 no-op.
