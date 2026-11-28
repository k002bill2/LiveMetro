등급: L (실행 tier Q) · 위험 등급: 높음 · Android 에뮬레이터 실동작 QA — #378 SMS User Consent
# QA BRIEF — #378 SMS User Consent 에뮬레이터 실측

## 대상
- 이 worktree = `feat/378-sms-user-consent` HEAD(detached). 개발 보고 `dev/active/feat-378-sms-consent/REPORT.md`(설계·실측 절차 초안 포함 — 먼저 읽을 것).
- Jarvis 준비 완료(다시 하지 말 것): emulator-5554(AVD LiveMetro_API_34, `google_apis` = Play 서비스 포함) 부팅, 레인이 빌드한 debug APK(네이티브 모듈 포함) 설치, 이 worktree `npm ci`, **Metro 8081 + `adb reverse tcp:8081`은 Jarvis가 실행**(새로 띄우거나 끄지 말 것).
- 실기기(`R3CMC08YHMX` 등) 접촉 금지 — 모든 adb에 `-s emulator-5554`. 호스트 클립보드 금지.

## r5 회귀 메모 (Jarvis — FIX2, 이 절이 최우선)
- 이 worktree는 이제 `10b63715`(FIX2: Kotlin 상태를 `synchronized(lock)`로 보호, `extractOtpCode`의 `\bcode\b`·URL 마스킹). 새 APK 설치 완료 — 앱 `am force-stop` 후 재실행.
- r3·r4 완료분 재실행 금지(REPORT-r3.md, REPORT-r4.md). 이번은 **네이티브 변경 회귀만**, 10분 안에:
  ① ⓐ 요청 중 SMS 도착 → 허용 → OTP 단계 6칸 채워짐(hook-start < request-start 로그).
  ② ⓓ 거부 → 같은 세션 두 번째 SMS 동의 창 미표시 → (프로브 `OTP_TIMEOUT_SECONDS = 20`) 재전송 → 허용 → 채워짐.
  ③ URL 포함 SMS: `"[LiveMetro] 인증번호 482913 https://example.com/code/654321"` → 허용 → **482913** 채워짐.
  ④ `logcat -d -b crash` 0줄, PID 유지.
- 프로브는 r4와 같음(두 파일), 끝나면 `git checkout --`. 결과 `REPORT.md`(r5), shots `r5-` 접두사.

## r4 재실행 메모 (Jarvis)
- r3 완료분(다시 하지 말 것): ⓐ F1·ⓑ 발송 1회·ⓒ 덮어쓰기·ⓖ 크래시 PASS. 결과 `REPORT-r3.md`, shots `r3-*`.
- 이번 실행: **ⓓ 거부 후 두 번째 SMS → 재전송**, **ⓔ 화면 회전**, **ⓕ 코드 없는 SMS**. 이 순서로, 15분 안에 끝내도록 시작 즉시 REPORT 초안 작성.
- 프로브: r3와 같은 두 파일 프로브(8초 지연 + 로그)에 더해 `SignupStep1Screen.tsx`의 `OTP_TIMEOUT_SECONDS`를 **로컬 프로브로만 20**으로 낮춰 재전송 버튼이 20초 뒤 활성화되게 한다(r3에서 180초 비활성이 차단 원인). 끝나면 두 파일 `git checkout --`.
- ⓓ: 인증 요청 → SMS → **Deny** → 같은 세션에 두 번째 SMS(동의 창 안 뜸 확인, 스크린샷) → 20초 뒤 「재전송」 탭 → hook-stop/hook-start·request-start 로그 → SMS → Allow → 6칸 채워짐.
- ⓔ: OTP 단계에서 `settings put system accelerometer_rotation 0` + `user_rotation 1`(가로) → SMS → Allow → 채워짐·크래시 없음·앱 PID 유지 → `user_rotation 0`, `accelerometer_rotation`을 원래 값(1)으로 원복하고 값 기록.
- ⓕ: `"안녕하세요 LiveMetro입니다"` → 동의 창 여부와 칸 무변화 관찰.
- 마지막에 `logcat -d -b crash` 0줄 재확인. 결과 `REPORT.md`(r4), shots `r4-` 접두사.

## r3 재실행 메모 (Jarvis — FIX1 반영, 이 절이 최우선)
- 이 worktree는 이제 `c22d9b65`(FIX1: 발송 **전** 수신 대기 시작, 요청 중 도착 코드 보관, Kotlin 세대 검증, 키워드 근접 코드 추출). 새 APK(02:59 설치)·Metro 8081 핫리로드 — 앱 `am force-stop` 후 재실행해 새 번들 받을 것.
- 프로브: `useState<Phase>('otp')` 대신 **실제 요청 흐름을 써야 한다**(F1 검증). `src/services/auth/AuthContext.tsx`의 `handleRequestPhoneVerification`을 로컬 프로브로만 바꿔 Firebase 대신 `await new Promise(r => setTimeout(r, 8000)); return 'qa-verification-id';`(8초 지연)로 대체하고 `[QA378] request-start/request-end` 로그. 화면에 `[QA378]` hook-start/stop·digits 로그(r1과 동일). 실제 SMS 발송·Firebase 호출 없음. reCAPTCHA가 막으면 `recaptchaRef.current` 검사도 프로브로 우회하고 기록. 끝나면 두 파일 모두 `git checkout --`.
- 실행 순서(시간 모자라면 뒤에서부터 NOT RUN): 
  ⓐ **F1 요청 중 SMS 도착**: 입력 → 인증 요청 탭 → request-start 로그 직후(8초 안) `emu sms send` → 동의 창 → Allow → request-end 후 OTP 단계에서 6칸 채워짐. hook-start가 request-start **앞**인지 로그 순서 확인.
  ⓑ **발송 1회**: 위 탭 1회에 request-start 정확히 1회.
  ⓒ ④ 입력 중 덮어쓰기(Gboard 소프트키 `111` → SMS 허용 → 교체)
  ⓓ ⑧ 거부 후 같은 세션 두 번째 SMS(동의 창 안 뜸 확인) → 「재전송」 탭 → 재시작 로그 → SMS 허용 → 채워짐
  ⓔ ⑨ 화면 회전(`settings put system accelerometer_rotation 0` + `user_rotation 1`) 후 SMS 허용 → 채워짐·크래시 없음 → 회전 원복
  ⓕ ⑤ 코드 없는 SMS(관찰만)
  ⓖ ⑦ 크래시 감시(`logcat -d -b crash` 0줄)
- 결과 `REPORT.md`(r3)로 새로, shots는 `r3-` 접두사. r1 보고는 `REPORT-r1.md`에 보존됨.

## r2 재실행 메모 (Jarvis — 이 절이 최우선)
- r1 완료분(다시 하지 말 것): ①②③⑥⑦ PASS. 결과 `REPORT-r1.md`, shots 00–12.
- 이번 실행: **④ 입력 중 덮어쓰기**(소프트키 Gboard 탭으로 `111` 입력 → SMS 허용 → 6칸 코드로 교체), **⑤ 코드 없는 SMS**(동의 창 여부 관찰, 칸 무변화), **⑧ 거부 후 같은 세션 두 번째 SMS**(동의 창이 안 뜨는지 재확인 + 뒤로→재진입 시 다시 뜨는지), **⑨ 화면 회전**(`adb -s emulator-5554 shell settings put system accelerometer_rotation 0; ... user_rotation 1`로 가로 전환 → 원복) 후 SMS 허용 → 채워지고 크래시 없음.
- 프로브 재적용 후 끝에 원복. 결과는 `REPORT.md`(r2)로 새로, shots는 `r2-` 접두사. 회전 설정은 끝에 원래 값으로 되돌리고 기록.

## 1단계 — 로컬 프로브 패치 (커밋 금지, 끝나면 그 파일만 `git checkout --`)
`src/screens/auth/SignupStep1Screen.tsx`만: `useState<Phase>('input')` → `'otp'`(Firebase 없이 OTP 단계 진입 → 훅이 바로 start). `[QA378]` JSON 한 줄 로그: 훅 start/stop 호출, `handleSmsCode(code)` 진입(코드 값은 테스트 데이터라 기록 허용), `otpDigits` 변경. SMS 원문은 로그 금지(이벤트 종류만).
- 로그 수집: `adb -s emulator-5554 logcat -c` 후 Metro 로그 또는 `adb -s emulator-5554 logcat -d -s ReactNativeJS:V`로 단발 덤프. 네이티브 확인용 `logcat -d | grep -iE "SmsRetriever|auth-api-phone|SmsUserConsent|AndroidRuntime"`.

## 2단계 — 시나리오 (각 단계 screencap `dev/active/qa-378-emu/shots/` + 로그 구간)
앱 실행 `adb -s emulator-5554 shell am start -n com.livemetro.app/.MainActivity`(dev launcher면 `http://10.0.2.2:8081` 또는 localhost 항목). 회원가입 화면까지 이동(uiautomator dump 또는 스크린샷 실측 좌표 + 로그 검증).
① **허용 경로**: OTP 화면에서 start 로그 확인 → `adb -s emulator-5554 emu sms send 15555215556 "[Web발신] [LiveMetro] 인증번호 [482913]를 입력해주세요"` → 시스템 동의 창(Play 서비스, 문자 내용 표시) 스크린샷 → 「허용」 탭 → 6칸 `482913`, 마지막 칸 포커스, **자동 제출 없음**(확인 버튼 미호출).
② **Firebase 기본 문구**: (재진입 또는 앱 재시작 후) `"482913 is your verification code for livemetro.firebaseapp.com."` → 허용 → 채워짐. (재시작 필요 여부와 이유 기록 — 1회성 리시버)
③ **거부 경로**: 새 SMS → 동의 창 「거부」 → 칸 변화 없음, 크래시 없음 → 소프트키(Gboard)로 수동 6자리 입력 정상.
④ **이미 입력 중 덮어쓰기**: 칸에 `111` 수동 입력 상태에서 SMS → 허용 → 6칸 코드로 덮어씀.
⑤ **코드 없는 SMS**: `"안녕하세요 LiveMetro입니다"` → User Consent API는 코드 형식이 없는 문자는 동의 창을 띄우지 않을 수 있음 — 관찰만 기록, 칸 변화 없어야 함.
⑥ **언마운트 후 수신**: 회원가입 화면을 뒤로가기로 벗어난 뒤 SMS → 동의 창 안 뜨거나 떠도 앱 크래시 없음(stop 로그 확인).
⑦ **크래시 감시**: 전체 과정 `logcat -d -b crash` 비어 있어야 함. Android 14(API 34) `registerReceiver` SecurityException 없음 확인.
시간이 모자라면 ①③⑦ 우선, 나머지 NOT RUN.

## 판정
- 값은 [QA378] digits 로그 + 스크린샷 일치 시 PASS. 동의 창은 스크린샷 필수(vision으로 확인 가능하게).
- 실패 시 원인 위치(파일:줄)·로그·심각도. 코드 수정 금지.
- 범위: 에뮬레이터(Gboard, google_apis Play 서비스). 삼성 키보드·실기기·EAS 빌드는 범위 밖으로 명시.

## 산출
- `dev/active/qa-378-emu/REPORT.md`(커밋 금지 — Jarvis 회수). 판정·시나리오 표·스크린샷 목록·Play 서비스 버전·원복 증명(`git status --short` 빈 출력)·실기기 미접촉.
- `사용 스킬:`, `검증 / 위험·영향 범위 / 되돌리는 법`. /tmp·저장소 밖 쓰기 금지, push 금지. REPORT 초안 먼저, 조기 종료 금지.

서브에이전트 분할: 불필요(단일 기기 순차 조작)
