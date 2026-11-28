# QA REPORT r3 — #378 SMS User Consent 에뮬레이터 실측 (FIX1 `c22d9b65`)

판정: **PASS (부분)** — ⓐ F1·ⓑ 발송 1회·ⓒ④ 덮어쓰기·ⓖ⑦ 크래시 PASS. ⓓ⑧·ⓔ⑨·ⓕ⑤는 NOT RUN(15분 예산, BRIEF 지시대로 뒤에서부터 제외). 결함 0건.

## 환경
- emulator-5554 (LiveMetro_API_34, SDK 34, google_apis), Play 서비스 versionName=23.18.18 (190400-535401451)
- 앱: 레인 debug APK(dev client) → Metro http://10.0.2.2:8081(Jarvis 실행본, 띄우거나 끄지 않음). `am force-stop` 후 재실행해 새 번들 수신. 앱 PID 7115가 처음부터 끝까지 같음.
- 모든 adb에 `-s emulator-5554`. 실기기는 명령 대상으로 쓰지 않음(실기기 serial로 실행한 adb 명령 0건).
- 프로브(커밋 안 함, 끝나고 `git checkout --`로 원복): `AuthContext.tsx` handleRequestPhoneVerification → 8초 지연 + `'qa-verification-id'` + request-start/end 로그(실제 SMS 발송·Firebase 호출 없음). `SignupStep1Screen.tsx` → hook-start/stop(`useSmsUserConsent` 바로 다음에 선언한 effect)·handleSmsCode·digits 로그. phase 초기값은 바꾸지 않음(실제 요청 흐름). reCAPTCHA 우회 불필요: `recaptchaRef.current` 검사 통과(Alert 없음).

## 시나리오
| # | 시나리오 | 결과 | 증거 |
|---|---|---|---|
| ⓐ | F1 요청 중 SMS 도착 | **PASS** — JS 순서: hook-start(05:18:39.172) → request-start(39.179). 「인증 요청」 탭 2초 뒤 SMS 전송 → 요청이 진행 중일 때 동의 창(r3-a1) → Allow → handleSmsCode "482913"(54.269)이 request-end(54.307)보다 **먼저** 옴 → OTP 단계 진입 뒤 digits [4,8,2,9,1,3](54.429), 마지막 칸 선택, 「인증」 버튼 활성만 됨(자동 제출 없음) | shots/r3-a1-consent.png, r3-a2-filled.png, logs/r3-a-js.log, logs/r3-a-native.log |
| ⓑ | 탭 1회에 발송 1회 | **PASS** — 탭 1회에 request-start 1회(ⓒ의 재요청도 1회) | logs/r3-a-js.log, r3-c-js.log |
| ⓒ | ④ 입력 중 덮어쓰기 | **PASS** — Gboard 숫자 소프트키를 탭해서 `111` 입력(digits [1,1,1,"","",""]) → SMS → 동의 창 → Allow → handleSmsCode "246810" → digits [2,4,6,8,1,0], 마지막 칸 선택. 시작 방법이 BRIEF와 다름: 「재전송」은 `secondsLeft > 0`일 때 비활성이라(SignupStep1Screen.tsx:647, 남은 시간 180초) 「뒤로 가기」→「인증 요청」으로 새 세션을 열었음(hook-stop s1 → hook-start s2 → request-start) | shots/r3-c2-typed-111.png, r3-c3-consent.png, r3-c5-replaced-final.png, logs/r3-c-js.log |
| ⓓ | ⑧ 거부 후 두 번째 SMS → 재전송 | NOT RUN — 시간 예산. 그리고 「재전송」이 180초 동안 비활성이라 재전송 단계를 실행하려면 3분을 기다려야 함 | — |
| ⓔ | ⑨ 화면 회전 | NOT RUN — 시간 예산. 회전 설정은 손대지 않음(accelerometer_rotation=1, user_rotation=0 그대로) | — |
| ⓕ | ⑤ 코드 없는 SMS | NOT RUN — 시간 예산 | — |
| ⓖ | ⑦ 크래시 감시 | **PASS** — `logcat -d -b crash` 0줄, FATAL EXCEPTION/SecurityException 0건, 앱 PID 7115 유지 | 명령 출력(이 보고서) |

## JS 호출 순서와 네이티브 준비 확인 (구분)
- **JS 순서 (L1, 증명됨)**: 두 세션 모두 hook-start가 request-start보다 앞(s1 39.172 < 39.179, s2 27.432 < 27.448).
- **네이티브 호출 (L1, 증명됨)**: GMS `BoundBrokerSvc onBind SmsRetrieverApiService.START`가 05:18:39.175에 찍힘. hook-start(39.172)와 request-start(39.179) 사이 → `startSmsUserConsent` 요청이 발송 시작보다 먼저 Play 서비스에 도달함.
- **네이티브 준비 완료 (미증명)**: Task 성공 콜백이나 리시버 등록 완료를 찍는 로그가 없음. 그래서 발송 시점보다 먼저 리시버가 "준비 완료" 상태였는지는 ms 단위로 증명할 수 없음. 관찰된 상한: SMS가 bind보다 약 3초 뒤에 왔고 매칭됨(`SmsRetriever: Found matched pattern` 42.229). 이번 테스트에서 준비 시간은 3초 이내였음. 실제 SMS가 1초 안에 오는 경우는 확인하지 못함(실기기 전용).

## 관찰 (결함 아님)
- 프로브의 8초 지연이 15.1초로 측정됨(ⓐ). 동의 Activity가 앞에 있는 동안 RN 타이머가 멈춘 것으로 보임(추정). 앱 코드에는 영향 없음.
- 「재전송」이 180초 동안 비활성(SignupStep1Screen.tsx:647) — 리시버가 1회성이므로, 거부한 뒤 3분 동안은 SMS 자동 입력이 다시 켜지지 않음(수동 입력은 가능). r1에서 이미 설계상 동작으로 기록된 내용의 연장선. ⓓ에서 UX 판단 필요 [P3 후보, 미확정].
- 발송이 `otpRequest` 상태를 키로 하는 useEffect 안에 있음(:203). 이번 실행에서는 중복 발송 없음(ⓑ). StrictMode·의존성 변경 시 다시 실행되는 경우는 이번 범위에서 검증하지 않음.

## 스크린샷 (shots/, r3- 접두사)
r3-00-launch, r3-01-after-load, r3-02-input-filled, r3-a1-consent, r3-a2-filled, r3-c0-after-resend(재전송 비활성 확인), r3-c1-kb, r3-c2-typed-111, r3-c3-consent, r3-c4-replaced(렌더 전 캡처), r3-c5-replaced-final, r3-tmp(이메일 로그인 화면으로 잘못 돌아간 상태, 판정에 안 씀)

## 원복 증명
- `git checkout -- src/screens/auth/SignupStep1Screen.tsx src/services/auth/AuthContext.tsx` 후 `git status --short` → 빈 출력.
- 이 보고서·shots·logs는 `dev/active/qa-378-emu/` 아래에 있음. `git check-ignore` → `.gitignore:160 dev/active/` 로 무시 대상 확인. 커밋·push 안 함.
- Metro·adb reverse·회전 설정: 바꾸지 않음. 앱은 OTP 화면에 둔 채 유지.

## 사용 스킬
- mobile-service-qa → 5b 에뮬레이터 절차·native-module-change-gates 3a/3b(리스너를 발송보다 먼저 시작하는지, 동의 시나리오)·adb `-s` 고정·AndroidRuntime uid 2000(uiautomator) 로그 제외.
- verification 등 다른 스킬: 미사용(단일 기기 순차 QA).

## 미검증
- ⓓ⑧·ⓔ⑨·ⓕ⑤ NOT RUN(시간). 실제 SMS 발송→수신 경쟁, 삼성 키보드, 실기기, EAS 빌드, iOS는 범위 밖.

검증: 에뮬레이터에서 adb 탭·`emu sms send`, ReactNativeJS logcat, 네이티브 logcat grep, crash 버퍼, git status를 직접 실행. jest·tsc는 실행 안 함(QA 범위 밖).
위험·영향 범위: 코드 변경 없음. 판정이 틀렸다면 영향받는 곳은 Android 회원가입 OTP 자동 입력(SignupStep1Screen + useSmsUserConsent)뿐.
되돌리는 법: 해당 없음 — 저장소 변경 없음(프로브는 원복됨). 이 보고서는 gitignored 파일이라 지우면 됨.
