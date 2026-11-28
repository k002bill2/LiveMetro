# QA REPORT r5 — #378 SMS User Consent FIX2 네이티브 회귀 (`10b63715`)

판정: **PASS** — ①②③④ 모두 PASS. 결함 0건. (r3·r4 완료분은 재실행 안 함 → REPORT-r3.md, REPORT-r4.md)

## 진행
- [x] ① ⓐ 요청 중 SMS 도착 → 허용 → 채워짐 (hook-start < request-start)
- [x] ② ⓓ 거부 → 두 번째 SMS 동의 창 미표시 → 재전송 → 허용 → 채워짐
- [x] ③ URL 포함 SMS → 482913 채워짐
- [x] ④ crash 0줄, PID 유지
- [x] 프로브 원복, git status 빈 출력

## 환경
- emulator-5554 (LiveMetro_API_34, google_apis), Play 서비스 versionName=23.18.18 (190400-535401451). 실기기 미접촉(모든 adb에 `-s emulator-5554`).
- 앱: debug APK(dev client) → Metro http://10.0.2.2:8081 (Jarvis 실행본, 띄우거나 끄지 않음). `am force-stop` 후 재실행해 새 번들 수신. 앱 PID 10251이 ①~④ 내내 같음.
- 프로브(커밋 안 함, 끝나고 `git checkout --`): `AuthContext.tsx` handleRequestPhoneVerification → 8초 지연 + `'qa-verification-id'` + request-start/end 로그(Firebase·실제 SMS 없음). `SignupStep1Screen.tsx` → `OTP_TIMEOUT_SECONDS = 20`(원래 168), hook-start/stop(세션 번호)·handleSmsCode·digits 로그. reCAPTCHA 우회 불필요.

## 결과
| # | 시나리오 | 결과 | 증거 |
|---|---|---|---|
| ① ⓐ | 요청 중 SMS 도착 → Allow → 6칸 | **PASS** — hook-start(s1) t=…144060 < request-start t=…144073. request-end 전(t=…158418) handleSmsCode "482913" → request-end(…158511) → digits "482913"(…158735). UI 6칸 4·8·2·9·1·3, 「인증 확인」 미호출(OTP 화면 유지) | shots/r5-a0-input, r5-a1-consent, r5-a2-filled; logs/r5-a-js.log |
| ② ⓓ | 재전송(s2) → SMS "111222" → **Deny** → 같은 세션 두 번째 SMS "333444" → 동의 창 안 뜸 → 20초 후 재전송(s3) → SMS "556677" → Allow | **PASS** — Deny 뒤 handleSmsCode 0회, 칸 빈 상태 유지. 두 번째 SMS 뒤 화면은 앱 그대로(uiautomator에 동의 창 노드 없음). 재전송 시 hook-start s3 → request-start → handleSmsCode "556677" → digits "556677", UI 5·5·6·6·7·7 | shots/r5-d1-consent, r5-d2-after-deny, r5-d3-second-sms, r5-d4-resend-consent, r5-d5-filled; logs/r5-d-js.log, r5-d-native.log |
| ③ | URL 포함 SMS `"[LiveMetro] 인증번호 482913 https://example.com/code/654321"` (재전송 s4) → Allow | **PASS** — handleSmsCode "482913"(URL 안 654321 아님) → digits "482913", UI 4·8·2·9·1·3 | shots/r5-u1-consent, r5-u2-filled; logs/r5-u-js.log |
| ④ | 크래시 감시 | **PASS** — `logcat -d -b crash` 0줄, FATAL EXCEPTION/SecurityException 0건, PID 10251 유지 | 명령 출력(이 보고서) |

## 관찰·주의
- ② 거부 단계: 세션 s2의 request-start 로그는 남았으나 Deny 직후 hook-stop 로그는 없음 — 이 화면은 거부 시 smsListenActive를 끄지 않고, 네이티브가 같은 세션 추가 동의를 띄우지 않는 구조(r4와 같은 동작).
- crash 버퍼: 실행 시작(05:51) `logcat -b crash -c` 이후, ③ 직전에 `logcat -c`(기본 버퍼에 crash 포함)를 한 번 더 함. 따라서 0줄 판정 직접 범위는 ③ 구간. ①② 구간은 PID 10251 불변(앱 프로세스 재시작 없음)으로 보완.
- 운영 메모: 첫 시도에서 zsh가 `$A` 변수를 단어 분리하지 않아 adb input 명령이 실행되지 않음(도구 쪽 실수, 앱 무관). 함수로 바꿔 재실행.
- 이름 칸에 adb 입력 잔여 문자가 들어감("WA 01055554444g950813") — 테스트 입력 도구 현상, 검증 대상과 무관.

## 미검증
- 삼성 키보드·실기기·EAS 빌드(범위 밖). 실제 168초 타이머에서의 재전송(프로브 20초로 측정). Kotlin `synchronized(lock)` 경합 자체(동시성 스트레스)는 에뮬레이터 수동 조작으로 재현 불가 — 회귀(기능 동작)만 확인.

## 원복
- `git checkout -- src/services/auth/AuthContext.tsx src/screens/auth/SignupStep1Screen.tsx` 후 `git status --short` 빈 출력(rc=0).
- Metro·adb reverse 손대지 않음. 앱은 OTP 화면에 둔 채 유지. 회전 설정 변경 없음.

사용 스킬: 없음 — mobile-service-qa는 시간 예산(15분) 때문에 로드하지 않고 BRIEF 절차와 r3/r4 방식을 그대로 따름.

검증: 위 표의 adb 시나리오·logcat·uiautomator dump·screencap을 이번 실행에서 직접 수행. 미검증 항목은 위 「미검증」.
위험·영향 범위: 코드 변경 없음. 판정이 틀렸다면 영향받는 곳은 Android 회원가입 OTP 자동 입력(SignupStep1Screen + useSmsUserConsent + Kotlin 모듈, extractOtpCode).
되돌리는 법: 해당 없음 — 저장소 변경 없음(프로브 원복, git status 빈 출력). 이 보고서·shots·logs는 커밋 안 된 파일이라 지우면 됨.
