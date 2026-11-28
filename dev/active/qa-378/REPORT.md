# #378 SMS User Consent 독립 QA

판정: FAIL — 첫 SMS 요청의 수신 대기 시작 순서에 P2 결함이 있습니다. 정적 검토 결과이며 런타임 재현은 하지 않았습니다. Jest·뮤턴트 실행은 별도로 BLOCKED입니다. 무조건 PASS나 출시 승인 근거로 사용할 수 없습니다.

대상: HEAD `6461a397d04f0ac691c8b7bbdd3b61e1255e3218`, 기준 `0f233ca`. BRIEF에 지정된 모듈·화면·JS 변경을 검토했습니다. 저장소 루트 `REVIEW.md`는 없었습니다. 시작 `git status --short`는 빈 출력이었습니다. 단일 에이전트로 수행했고 코드·설정·테스트 수정, 커밋, 외부 메시지 발신은 하지 않았습니다.

## 수행 상태

- [x] 보안: 등록 권한·Intent·PII·requestCode 정적 검토 및 공식 문서 대조
- [x] 수명주기·동시성 정적 검토
- [x] OTA·Expo 이벤트 API 소스 대조
- [x] UX·타이머 정적 검토
- [x] 테스트 품질·추출 경계 정적 검토
- [ ] BLOCKED: Jest 재실행 — OS 실행 격리 적용 실패; 아래 명령·오류 참조
- [ ] BLOCKED: 뮤턴트 2개 이상 실행 — 같은 격리 차단. 복사본 생성·대상 코드 변조 없이 정적 예상만 기록
- [x] 최종 상태·잔여 파일 확인 — 추적 파일 변경 없음, REPORT만 신규 작성(ignored)

## 수용 기준별 결과

| 기준 | 결과 | 근거 |
|---|---|---|
| 첫 SMS를 수신 대기 상태에서 받음 | FAIL(정적) | F1: SignupStep1Screen.tsx:173–178, useSmsUserConsent.ts:26–32 |
| EXPORTED 수신자의 발신자 제한 | 정적 구현 일치 / 보호 수준 확인 필요 | Kotlin:64–66; Google SEND_PERMISSION 문서; AAR Manifest에 권한 선언 없음 |
| 동의 Intent 패키지 검증·URI read/write grant 제거 | 정적 확인 | Kotlin:107–115, 모듈 Manifest:3–5 |
| SMS 원문 로그·보관 방지 | 검토 경로에서 누출 미발견 / 런타임 미검증 | Kotlin:35–39, 69–78, 93; wrapper:63–69; hook:28–30 |
| requestCode 37801 충돌 방지 | 검색 범위에서 충돌 미발견 | modules/plugins/src 및 설치된 node_modules Java/Kotlin 검색; Expo 동적 코드는 65536 이상 |
| 재시작·다중 소비자·Activity 재생성 | 부분 확인 / 경쟁 검증 필요 | Kotlin:49–79, 121–129; Expo ModuleRegistry/AppContext; C1–C2 |
| 구 바이너리 모듈 부재 시 no-op | 정적 확인 / 1.2.0 조합 미검증 | wrapper:30–36, 58–59; expo-modules-core requireNativeModule.ts:32–48 |
| SDK 55 이벤트 addListener 호환 | 정적 확인 | expo-modules-core 55.0.26; NativeModule.ts:6–8; EventEmitter.ts:49–52 |
| 입력 덮어쓰기·자동 제출 없음·검증 중 무시 | 정적 확인 / 독립 실행 BLOCKED | 화면:207–218; handleVerify:290–306; 테스트:132–143 |
| 거부·타임아웃·재전송 | 정적 정책 확인 / 독립 실행 BLOCKED | hook:25–34; Kotlin:88–93; 화면:198 |
| Jest 및 뮤턴트 2개 이상 | BLOCKED | sandbox-exec 사전 점검 exit 71. 실행한 테스트 수 0, 뮤턴트 수 0 |

표의 정적 확인은 기기 동작 PASS를 뜻하지 않습니다. BRIEF의 기존 tsc/eslint/Jest 6930·에뮬레이터 PASS는 Jarvis/다른 레인의 제공 정보이며 이번 레인의 재실행 결과가 아닙니다.

## 결함

### [P2] F1 — 첫 SMS 발송 후에 수신 대기를 시작해 빠른 문자를 놓칠 수 있음

정적 재현 경로(이번 실행에서 기기 재현하지 않음):

1. 새 가입 화면에서 정보를 입력하고 인증번호 요청을 누릅니다.
2. `requestPhoneVerification`을 처리하는 동안 SMS가 도착하도록 전달 시점을 앞당깁니다.
3. 요청 Promise가 완료되어 OTP 화면으로 전환될 때까지 기다립니다.

기대 동작: SMS가 도착하기 전에 수신 대기가 준비되어, 동의 후 여섯 칸 자동 입력이 가능합니다.

실제 코드: 화면은 `await requestPhoneVerification(...)` 뒤에 `setPhase('otp')`를 실행합니다(`src/screens/auth/SignupStep1Screen.tsx:173–178`). 이 서비스는 `signInWithPhoneNumber`를 await한 후 verificationId를 반환합니다(`src/services/auth/AuthContext.tsx:457–467`). 수신 시작은 OTP phase의 effect에서만 일어납니다(`src/hooks/useSmsUserConsent.ts:25–32`). 따라서 첫 요청 중에는 신규 수신 대기가 없고, SMS 발송과 receiver 준비 사이 순서가 보장되지 않습니다.

영향: 빠른 SMS 전달 시 동의·자동 입력을 놓칩니다. 수동 입력으로 우회 가능하며 인증 우회는 확인하지 않았습니다. 지연이 항상 발생한다는 주장은 아닙니다.

증거: 위 파일:줄과 [Google 공식 요청 순서](https://developers.google.com/identity/sms-retriever/user-consent/request) — 수신 대기를 시작한 다음 서버 발송을 요청하도록 안내합니다. 이 문서는 이미 도착한 SMS를 새 세션이 다시 제공한다고 보장하지 않습니다.

권고: 첫 발송 전에 receiver 등록 및 Play 서비스 대기 준비를 완료할 수 있는 흐름을 설계하고, 서비스 시작 실패 시 수동 입력으로 진행하십시오. Promise 대기 중 SMS 수신 시나리오를 검증하십시오. QA는 수정하지 않았습니다.

## 경쟁·수명주기: 사실과 확인 필요

- 모듈은 화면별 객체가 아니라 Expo AppContext의 이름별 registry에 한 인스턴스로 등록됩니다(`node_modules/expo-modules-core/android/src/main/java/expo/modules/kotlin/ModuleRegistry.kt:18–45`). 프로세스 전체에 영구적으로 하나라는 뜻은 아닙니다. 현재 실제 hook 소비자는 SignupStep1Screen 한 곳입니다. 두 화면을 동시에 마운트하면 두 JS 구독자가 이벤트를 함께 받고, 어느 한 화면 cleanup의 `native.stop()`이 공용 수신을 중단합니다(`smsUserConsent.ts:62–87`). 다중 소비자 소유권은 지원되지 않습니다. 현재 네비게이션에서 동시 마운트가 실제 가능한지는 미검증입니다.
- `start()`의 기존 receiver 정리, applicationContext에 등록한 뒤 같은 context로 해제, 참조를 먼저 null 처리하는 unregister는 반복 stop에 적합합니다(Kotlin:49–73, 121–129). Activity를 receiverContext에 붙들지 않습니다.
- `OnDestroy`는 **모듈 해제** 이벤트입니다. Activity 해제와 같지 않습니다(`ModuleDefinitionBuilder.kt:120–124, 148–152`; `AppContext.kt:265–274, 314–325`). applicationContext receiver가 Activity 교체를 견디는 구조이며, 수신 때 currentActivity를 조회합니다. Activity가 없으면 수신을 소비한 뒤 NO_CONSENT_INTENT로 끝납니다. 생성된 `android/app/src/main/AndroidManifest.xml:35`에는 orientation/uiMode 등의 configChanges와 portrait가 있어 단순 회전·다크모드가 반드시 재생성을 일으킨다고 단정할 수 없습니다. 강제 Activity/프로세스 재생성은 미검증입니다.

### C1 — 이전 start 실패가 새 receiver를 해제할 가능성 (needs_validation, P2 후보)

1. start A의 Play 서비스 Task를 보류합니다.
2. stop A 이후 start B를 호출하여 B receiver를 등록합니다.
3. A Task를 실패 완료시킵니다.

기대: A의 실패는 B 수신 대기에 영향을 주지 않아야 합니다. 실제 소스: A의 failure listener가 자기 receiver나 generation을 검사하지 않고 공용 `unregister()`를 호출합니다(Kotlin:74–79). B가 현재 receiver이면 B가 해제되는 제어 흐름입니다. 자동 입력 중단, 수동 입력 우회가 예상됩니다. Task 지연 실패 순서를 주입한 네이티브 검증은 수행하지 않았으므로 재현 완료 결함으로 세지 않습니다. 권고: start generation/receiver 소유권에 연결된 실패 처리.

### C2 — stop 이후 이전 동의 결과를 새 세션으로 전달할 가능성 (needs_validation, P2 후보)

1. 세션 A의 동의 Activity 결과를 보류합니다.
2. A를 stop하고 세션 B 구독을 시작합니다.
3. A의 RESULT_OK 결과를 전달합니다.

기대: B는 A의 결과를 무시해야 합니다. 실제 소스: stop은 receiver만 해제하고, OnActivityResult는 고정 requestCode만 검사하여 현재 JS 리스너로 전송합니다(Kotlin:30–43, 121–129). JS onCodeRef도 현재 콜백을 사용합니다(hook:22–30). 오래된 코드가 B 입력을 덮는 경로가 있으나 실제 UI에서 해당 순서가 가능한지는 미검증입니다. 단순 이탈 시 JS 구독 해제는 있어, 이탈만으로 화면이 덮인다고 주장하지 않습니다. 권고: pending consent와 세션 취소/세대 검증.

## 보안 근거·한계

- `RECEIVER_EXPORTED`는 Play 서비스처럼 다른 앱에서 오는 broadcast에 필요한 방향이며, receiver 등록의 broadcastPermission이 발신자에게 SEND 권한을 요구합니다(Kotlin:64–66). [Google SmsRetriever API](https://developers.google.com/android/reference/com/google/android/gms/auth/api/phone/SmsRetrieverApi)는 이 제한을 발신자 검증 방법으로 설명하며 Play 서비스 19.8.31 이상에서 지원된다고 명시합니다. 정상 최신 GMS 환경에서 임의 앱이 action 이름만 맞춰 보내는 공격이 통한다는 증거는 없습니다.
- **signature 여부는 확인 필요**: 로컬 `play-services-auth-api-phone:18.0.2` AAR의 AndroidManifest.xml을 `unzip -p`로 읽었지만 package·minSdk 선언만 있고 SEND 권한 정의는 없었습니다. 클라이언트 AAR 버전과 기기의 GMS 버전은 다릅니다. 확보한 공식 문서는 발신자 제한을 설명하지만 protectionLevel 자체를 명시하지 않습니다. 실제 GMS 선언/PermissionInfo 근거 없이 signature 권한이라고 확정하지 않습니다. 기기 검사 금지이므로 추가 확인하지 않았습니다.
- Intent는 resolveActivity의 패키지가 `com.google.android.gms`인지 검사하며 READ/WRITE URI grant 비트를 지웁니다(Kotlin:107–115). 패키지 가시성 `<queries>`도 모듈 Manifest에 있습니다. [Android 가시성 선언](https://developer.android.com/training/package-visibility/declaring)은 library AAR의 queries를 허용합니다. 생성된 Manifest를 새로 빌드해 확인하지는 않았습니다.
- 패키지 문자열 검사가 서명 검증 자체인 것은 아닙니다. 정품 GMS가 설치된 기기에서 다른 서명 APK로 같은 패키지를 대체하는 것은 [Android 서명 업데이트 규칙](https://developer.android.com/studio/publish/app-signing)에 제한됩니다. 정품 GMS가 없는 환경까지 문자열만으로 진위를 보장한다고 주장하지 않습니다. 임의 Intent 악용은 실제 발신 권한 경계를 통과해야 하며 우회는 재현하지 않았습니다.
- SMS 원문은 Kotlin 지역 변수 → onSmsMessage payload → JS 콜백의 지역 변수로 흐릅니다. hook에서 extractOtpCode 결과만 화면 상태에 보관합니다. 원문을 저장소·로그·에러 문자열에 쓰는 경로는 이 변경에서 찾지 못했습니다. onError는 고정 코드 또는 `STATUS_`와 숫자 statusCode이며 원문을 붙이지 않습니다. 원문은 이벤트 payload로 잠시 JS에 존재하므로 '네이티브 밖으로 전혀 나오지 않는다'는 설명은 틀립니다.
- `src/services/monitoring/crashReportingService.ts:136–138`의 breadcrumb는 no-op이고 Sentry/Crashlytics 전송은 주석 예시입니다(:258–272). 변경된 수신 경로에 monitoring 호출은 없습니다. OS/기기 로그·힙·추후 설치되는 자동 계측까지 누출 없음으로 보증하지 않습니다.
- requestCode 검색: 저장소 modules/plugins/src에서 37801은 이 모듈만 사용하고 설치된 node_modules의 Java/Kotlin에서도 같은 상수를 찾지 못했습니다. Expo 동적 activity result 번호는 `AppContextActivityResultRegistry.kt:36, 339–343`에서 65536 이상이므로 37801과 겹치지 않습니다. 미포함 외부 바이너리 내부 상수까지 전수 증명한 것은 아닙니다.

## OTA·UX

- 설치된 expo-modules-core는 `55.0.26`입니다(`node_modules/expo-modules-core/package.json:3`). `requireOptionalNativeModule`은 global Expo modules, legacy proxy, TurboModule 순으로 조회 후 null을 반환합니다(`src/requireNativeModule.ts:32–48`). wrapper는 Android guard 및 바깥 try/catch, 모듈 null일 때 noop을 반환합니다(`src/services/auth/smsUserConsent.ts:30–36, 57–59`). 1.2.0의 네이티브 모듈 미등록 상황에 대한 JS 설계는 맞지만, 그 바이너리와 현재 JS 전체 의존성의 실제 OTA 호환성을 입증하지는 않습니다.
- `NativeModule`이 EventEmitter를 상속하고 addListener가 EventSubscription을 반환하므로 직접 `native.addListener` 사용은 SDK 소스와 일치합니다(`src/ts-declarations/NativeModule.ts:6–8`, `EventEmitter.ts:39–52`). 새 EventEmitter로 감쌀 필요는 없습니다.
- 거부/timeout 후 hook은 재시작하지 않고, 재전송 성공의 otpSession 증가로 다시 시작합니다. 거부 후 자동 재시작은 권고하지 않습니다. 사용자 거부를 존중하고 반복 동의 창을 피하는 현재 기본값이 타당합니다. timeout도 5분 대기 종료이므로 명시적 재전송으로 재시작하는 편이 적절합니다. 필요하면 '수동 입력 또는 재전송' 안내를 별도 제품 결정으로 검토하십시오.
- 입력 중 수신하면 기존 여섯 칸을 모두 덮고 선택 기록을 초기화합니다. verifying 중이면 즉시 return합니다(화면:207–216). 자동 confirm 호출은 없습니다. 임의 발신자의 동의한 SMS에 포함된 첫 6자리가 정답이라는 보장은 없으므로 코드 주석의 'SMS 코드가 정답'은 일반화할 수 없습니다. 최종 Firebase 검증은 별도입니다.
- 마지막 칸 focus 호출은 있지만 Keyboard.dismiss는 없어 키보드가 유지될 수 있습니다(화면:214). 사용자가 확인·수정 후 인증하는 흐름과 일치하며, 키보드가 버튼을 가리는지/실제 focus는 기기 확인 필요입니다.
- 앱 `OTP_TIMEOUT_SECONDS=168`은 재전송 버튼을 여는 카운트다운입니다(화면:68, 150–154, 608). 0이 되어도 SMS hook을 stop하거나 인증을 금지하지 않습니다. Play 서비스 대기 300초와 의미가 다르므로 132초 차이 자체를 코드 만료 결함으로 보지 않습니다. 실제 OTP 유효기간을 168초로 보장하는 서버 근거는 이번 범위에서 확인하지 않았습니다.

## 테스트 품질·뮤턴트 계획

화면 8개 테스트는 실제 화면 입력·버튼 행동과 여섯 칸 값, 자동 제출 없음, 수동 입력을 검증합니다. native 서비스 경계는 mock이므로 동의 Activity·권한·Task 경쟁은 증명하지 못합니다. iOS/이탈/재전송의 start/stop 호출수는 구독 관리 회귀 신호지만 실제 수신/중단의 기기 증거와는 다릅니다. verifying 중 메시지를 보내는 테스트, 마지막 칸 focus·키보드, 빠른 SMS 도착 테스트는 없습니다.

| 제안 뮤턴트 | 현 테스트로 예상되는 판별 | 실행 결과 |
|---|---|---|
| 화면 `if (verifying) return` 제거 | verifying 상태에서 onMessage를 호출하는 시나리오가 없어 생존 가능성이 높음 | BLOCKED, 미실행 |
| hook의 Platform guard 제거 | 서비스 mock available=true라 iOS 화면 테스트의 mockStart 호출 금지가 실패할 것으로 예상 | BLOCKED, 미실행 |
| 재전송의 `setOtpSession` 증가만 제거 | 재전송 후 mockStart=2 단언이 실패할 것으로 예상 | BLOCKED, 미실행 |

예상은 mutation score가 아닙니다. 원본/복사본 어느 곳에도 뮤턴트를 적용하지 않았습니다. 격리 가능한 환경에서 먼저 아래 baseline을 실행하고, ignored `dev/active/qa-378/mut/`의 독립 복사본에서 각 뮤턴트를 하나씩 적용하여 같은 테스트를 실행한 다음 복사본을 삭제해야 합니다. 이 실행에서는 copy/log/temp를 만들지 않았습니다.

`node node_modules/jest/bin/jest.js --runInBand --watchman=false --no-cache --runTestsByPath src/screens/auth/__tests__/SignupStep1Screen.smsConsent.test.tsx src/services/auth/__tests__/smsUserConsent.test.ts`

이 명령은 **미실행**이며 전체 회귀 게이트 재실행을 대신하지 않습니다. tsc/eslint/전체 Jest는 BRIEF의 재실행 불필요 지시대로 실행하지 않았습니다.

추출 경계는 `smsUserConsent.ts:46–48`의 앞뒤 숫자 경계와 첫 match에 대한 정적 추론이며, 다음 예제를 실행한 결과가 아닙니다.

| 입력 예시 | 소스상 예상 결과 | 판단 |
|---|---|---|
| `1234567` | null | 7자리의 부분 6자리 추출 방지 |
| `010-1234-5678 인증번호 654321` | 654321 | 일반 하이픈 전화번호는 매치 안 됨 |
| `010-123456-7890 인증번호 654321` | 123456 | 특이한 6자리 전화번호 구간을 구별 못 함 |
| `2026-11-29 인증번호 654321` | 654321 | 분리된 4/2/2자리 날짜는 매치 안 됨 |
| `261129 인증번호 654321` | 261129 | 6자리 날짜가 먼저면 오추출 |
| `이전 123456 새 인증번호 654321` | 123456 | 첫 매치 정책은 새 코드 우선 아님 |

기존 추출 테스트는 긴 연속 전화번호, 기본 Firebase 문구, 한국어 대괄호, 미매치, 사용자 길이를 검사하지만 위 경계/중복 코드 사례는 없습니다(`src/services/auth/__tests__/smsUserConsent.test.ts:16–35`). 기본 Firebase 단일 코드 문구에는 첫 match가 타당하며, 혼합 SMS 템플릿에 대한 범용 정확성을 주장할 수 없습니다.

## 실행 증거·차단

- `git rev-parse HEAD` → `6461a397d04f0ac691c8b7bbdd3b61e1255e3218`.
- `git diff --stat 0f233ca` → 대상 변경 13파일, 761 insertions.
- `git diff --check` → exit 0, 출력 없음(추적 파일만; ignored REPORT 본문 검증과 다름).
- `rg --no-ignore -n '37801|INITIAL_REQUEST_CODE_VALUE' node_modules --glob '*.java' --glob '*.kt' --glob '!**/build/**'` → Expo의 65536 기준 및 생성식만 검출, 37801 없음.
- `unzip -p <로컬 Gradle 캐시의 play-services-auth-api-phone-18.0.2.aar> AndroidManifest.xml` → XML 읽기 성공, 권한 정의 없음. Gradle을 실행하지 않았습니다. 실제 파일: `~/.gradle/caches/modules-2/files-2.1/com.google.android.gms/play-services-auth-api-phone/18.0.2/7761647f560910ff979281f93d486fef2d2a0083/play-services-auth-api-phone-18.0.2.aar`.
- 실행 격리 사전 점검: `sandbox-exec -p '(version 1)(deny default)(allow process-exec)(allow file-read*)(allow sysctl-read)' /usr/bin/true` → exit 71, `sandbox-exec: sandbox_apply: Operation not permitted`. 앱/테스트 코드는 실행하지 않은 상태에서 실패했습니다.
- `security-audit`의 Universal execution safety는 대상 코드를 OS 격리(외부 네트워크 차단, 허용 목록 환경, 읽기 전용 소스/툴체인, scratch 전용 쓰기, 자원 제한)에서만 실행하고, 모두 강제할 수 없으면 실행하지 않고 needs_validation으로 남기도록 요구합니다. 현재 세션 sandbox만으로는 이 전체 조건을 강제할 수 없고 추가 sandbox-exec 적용도 거부되었습니다. 그래서 무격리 Jest로 우회하지 않았습니다. 근거 파일: `<local path>`, Universal execution safety의 “If every control cannot be enforced, do not execute target code”.
- 최종 `git status --short --untracked-files=all` → 빈 출력. REPORT는 원래 ignored `dev/` 경로에 있으므로 이 출력에 표시되지 않습니다. `git status --short --ignored dev/active/qa-378/` → `!! dev/active/qa-378/`. 디렉터리 내 산출물은 REPORT.md 하나이며 mut/는 없습니다.

## 사용 스킬·미검증

사용 스킬: 없음 — Codex 레인(Skill 호출 도구 없음). 다음 가이드는 파일을 읽어 적용했습니다.

- `security-audit`: 가이드 모드의 신뢰 경계·증거 수준·실행 안전 조건.
- `principle-test-behavior-not-implementation`: 화면 사용자 동작과 mock 내부 호출수 증거 구분.
- `principle-prove-it-works`: 정적 확인·제공 정보·직접 실행 결과 분리.
- 저장소 `test-automation`: 실제 Jest 구성과 테스트 품질 규칙 대조. 테스트 작성은 하지 않았습니다.

별도 환경 지시의 watch는 설치된 Python `3.14.6`으로 `watch.py --help` 실행(exit 0)까지만 확인했습니다. 영상 입력이 없어 영상 분석은 하지 않았고 Python 설치·자격증명 설정 변경도 하지 않았습니다.

미검증: Jest baseline·뮤턴트·native Task 경쟁·Activity 재생성·위조 broadcast/Intent·실기기 로그·실제 1.2.0 OTA·키보드/포커스. 실행 격리 실패 또는 BRIEF의 기기/도구 금지가 원인입니다. 추가 사용자 제품 결정이 있어야만 진행할 정적 작업은 남아 있지 않습니다. Jarvis가 격리 가능한 QA 환경에서 baseline/뮤턴트와 경쟁 시나리오를 검증해야 하며, SEND 권한 정의는 별도 승인된 기기/정품 GMS artifact로 확인해야 합니다.

검증: 정적 코드·설치 SDK·AAR Manifest·공식 문서 대조 완료. git diff --check exit 0. Jest/뮤턴트는 격리 사전 점검 exit 71로 BLOCKED, tsc/eslint/전체 Jest는 재실행 불필요 지시로 미실행. 에뮬레이터·adb·Metro·gradle·prebuild는 미사용.
위험·영향 범위: 제품 코드 변경 없음. 보고서가 잘못되면 Android SMS 자동 입력의 수신 누락·세션 경쟁 및 OTA 출시 판단에 영향을 줄 수 있습니다. 정적 확인을 런타임 PASS로 해석하지 마십시오.
되돌리는 법: 이번 실행이 신규 작성한 `dev/active/qa-378/REPORT.md`만 삭제하십시오. 제품 코드 복원이나 revert는 해당 없음 — 변경·커밋하지 않았습니다.
