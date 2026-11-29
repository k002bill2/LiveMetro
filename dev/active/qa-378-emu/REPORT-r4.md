# QA REPORT r4 — #378 SMS User Consent 에뮬레이터 실측 (FIX1 `c22d9b65`)

판정: **PASS** — ⓓ⑧ 거부→재전송 PASS, ⓕ⑤ 코드 없는 SMS PASS, ⓖ 크래시 0줄 PASS. ⓔ⑨ 회전은 **해당 없음(앱이 세로 고정)** — 회전 설정을 넣어도 화면이 돌지 않았고, 그 설정 상태에서 SMS 허용·채워짐·PID 유지는 PASS. 결함 0건. (r3: ⓐⓑⓒⓖ PASS → REPORT-r3.md)

## 환경
- emulator-5554 (LiveMetro_API_34, google_apis), Play 서비스 versionName=23.18.18 (190400-535401451)
- 앱: debug APK(dev client) → Metro http://10.0.2.2:8081 (Jarvis 실행본, 띄우거나 끄지 않음). `am force-stop` 후 재실행해 새 번들 수신. 앱 PID 8595가 처음부터 끝까지 같음.
- 모든 adb에 `-s emulator-5554`. 실기기 serial 대상 명령 0건. 호스트 클립보드 사용 안 함.
- 프로브(커밋 안 함, 끝나고 `git checkout --`): `AuthContext.tsx` handleRequestPhoneVerification → 8초 지연 + `'qa-verification-id'` + request-start/end 로그(Firebase·실제 SMS 없음). `SignupStep1Screen.tsx` → `OTP_TIMEOUT_SECONDS = 20`(원래 168), hook-start/stop·handleSmsCode·digits 로그. reCAPTCHA 우회 불필요.

## 시나리오
| # | 기준 | 결과 | 증거 |
|---|---|---|---|
| ⓓ | ⑧ 거부 후 같은 세션 두 번째 SMS: 동의 창 안 뜸 → 「재전송」 → 재시작 → 허용 → 채워짐 | **PASS** — s1: hook-start(05:39:38.793) → request-start(.850) → SMS → 동의 창 → **Deny** → request-end(53.364), 칸 빈 상태. 같은 세션에 두 번째 SMS(135790) → **동의 창 안 뜸**(메시지 앱 알림만), 칸 그대로 빈 상태, handleSmsCode 없음. 20초 뒤 「재전송」 탭 → hook-stop s1(05:40:37.539) → hook-start s2(.552) → request-start(.559) → SMS(246813) → 동의 창 → Allow → handleSmsCode "246813"(45.196) → request-end(45.583) → digits [2,4,6,8,1,3](45.668), 마지막 칸 선택, 「인증」 활성만(자동 제출 없음) | shots/r4-d1-consent, r4-d2-after-deny, r4-d3-second-sms-no-consent, r4-d4-resend-enabled, r4-d5-resend-consent, r4-d6-filled; logs/r4-d-js.log, r4-d-native.log |
| ⓔ | ⑨ 가로 회전 상태에서 SMS 허용 → 채워짐·크래시 없음 | **해당 없음(회전 불가) + 채워짐 PASS** — 「재전송」(hook-stop s2 → hook-start s3 → request-start 05:41:24.818) 직후 `accelerometer_rotation 0` + `user_rotation 1`. 설정값은 1로 들어갔지만 `dumpsys window` mRotation=ROTATION_0, 화면 세로 그대로. 원인: `app.json:13 "orientation": "portrait"` 세로 고정. 이 상태에서 SMS(975310) → 동의 창 → Allow → handleSmsCode "975310" → digits [9,7,5,3,1,0](05:41:49.060), PID 8595 유지 | shots/r4-e1-landscape(실제로는 세로), r4-e2-consent-landscape, r4-e3-after-allow; logs/r4-e-js.log |
| ⓕ | ⑤ 코드 없는 SMS: 동의 창 여부 관찰, 칸 무변화 | **PASS** — 「재전송」(s4, request-end 05:42:28.829) 후 칸에 수동 입력 → `"안녕하세요 LiveMetro입니다"` 발송 → 동의 창 **안 뜸**(GMS `SmsRetriever: No matching message is found` 05:42:36.878), handleSmsCode 없음, SMS 뒤 digits 이벤트 없음, 칸 그대로 | shots/r4-f1-typed-12, r4-f2-after-nocode-sms; logs/r4-f-js.log |
| ⓖ | crash 버퍼 재확인 | **PASS** — `logcat -d -b crash` 0줄, FATAL EXCEPTION/SecurityException 0건, PID 8595 유지 | 명령 출력(이 보고서) |

## 관찰 (결함 아님)
- 회전 시나리오는 앱이 세로 고정이라 Android에서 재현할 방법이 없음. 태블릿 등 앱이 회전되는 환경 자체가 없으므로 ⑨는 설계상 해당 없음으로 닫는 것을 권함(Jarvis 판단).
- ⓕ 준비 단계에서 `adb shell input text 12`로 두 글자를 빠르게 넣었더니 첫 칸에 "2"만 남음(digits ["1"] → ["2"]). adb가 포커스 이동 전에 두 번째 키를 보낸 것으로 보이는 입력 도구 쪽 현상(추정, 미검증). r3에서 Gboard 소프트키를 하나씩 탭했을 때는 "111"이 정상 입력됨. SMS 자동 입력 기능과는 무관. 사람 손 속도의 빠른 연타에서도 생기는지는 이번 범위에서 확인 안 함.
- 프로브 8초 지연이 동의 창이 떠 있는 동안 늘어남(s1 14.5초) — r3와 같은 현상(RN 타이머가 동의 Activity 동안 멈춤, 추정).

## 원복 증명
- `git checkout -- src/screens/auth/SignupStep1Screen.tsx src/services/auth/AuthContext.tsx` 후 `git status --short` → 빈 출력(rc=0).
- 회전 설정: 시작 값 accelerometer_rotation=1, user_rotation=0 → 끝 값 acc=1 user=0 (원복 확인).
- Metro·adb reverse는 손대지 않음. 앱은 OTP 화면에 둔 채 유지.
- 이 보고서·shots·logs는 `dev/active/qa-378-emu/` (`.gitignore:160 dev/active/`로 무시 대상). 커밋·push 안 함.

## 사용 스킬
- 없음 — 시간 예산(15분)으로 스킬 재로드 생략. r3에서 mobile-service-qa 절차(adb `-s` 고정, 리스너-발송 순서, 동의 시나리오)를 적용한 같은 방식 그대로 반복함.

## 미검증
- 실제 가로 회전 중 동작(앱이 세로 고정이라 불가), 삼성 키보드, 실기기, EAS 빌드, iOS, 실제 SMS 발송 경쟁 — 범위 밖.
- 「재전송」 비활성 시간은 프로브로 20초로 줄여 측정함. 실제 168초 값에서의 재전송 동작은 타이머 값 외 코드 경로가 같아 같다고 추정(미실측).

검증: 에뮬레이터에서 adb 탭·`emu sms send`·`settings put system`, ReactNativeJS logcat, GMS logcat grep, `dumpsys window`, crash 버퍼, `git status --short`를 직접 실행. jest·tsc는 실행 안 함(QA 범위 밖).
위험·영향 범위: 코드 변경 없음. 판정이 틀렸다면 영향받는 곳은 Android 회원가입 OTP 자동 입력(SignupStep1Screen + useSmsUserConsent)의 재전송·거부 경로.
되돌리는 법: 해당 없음 — 저장소 변경 없음(프로브 원복, git status 빈 출력). 이 보고서는 gitignored 파일이라 지우면 됨.
