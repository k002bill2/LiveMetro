# QA REPORT — #378 SMS User Consent 에뮬레이터 실측

판정: **PASS (부분)** — 우선순위 ①③⑦ 전부 PASS, ②⑥ PASS, ④⑤ NOT RUN(15분 시간 예산).

## 환경
- emulator-5554 (AVD LiveMetro_API_34, SDK 34, google_apis), Play 서비스 versionName=23.18.18 (190400-535401451)
- 앱: 레인 debug APK(dev client) → Metro http://10.0.2.2:8081 (Jarvis 실행본, 손대지 않음)
- 대상 HEAD: 6461a39 (ab64cc1·383d48f 포함). 실기기 미접촉 — 모든 adb에 `-s emulator-5554`.
- 프로브: `src/screens/auth/SignupStep1Screen.tsx`만 임시 패치(phase 초기값 'otp' + [QA378] hook-start/stop·handleSmsCode·digits 로그). 종료 후 `git checkout --`로 원복.

## 시나리오
| # | 시나리오 | 결과 | 증거 |
|---|---|---|---|
| ① | 허용 경로 ("[Web발신] [LiveMetro] 인증번호 [482913]…") | PASS — hook-start(active=true, avail=true) → 시스템 동의 시트 "Allow LiveMetro to read the message below and enter the code?" + 원문 표시 → Allow → handleSmsCode("482913") → digits [4,8,2,9,1,3]. 마지막 칸(3) 선택 강조·포커스, 화면은 OTP 단계 유지·「인증」 버튼 활성만(자동 제출 없음 — 제출 시 Firebase 오류 Alert가 떴어야 하나 없음) | shots/03-otp-screen.png, 04-s1-consent.png, 05-s1-filled.png, logs/qa378-js.log |
| ② | Firebase 기본 문구 ("482913 is your verification code for livemetro.firebaseapp.com.") | PASS — **재진입 필요**: 같은 세션에서 ① 직후 보내면 동의 창 안 뜸(06-s2-no-reentry.png, 리시버 1회성 — 결과 1회 수신 후 해제, sessionKey 불변이라 재시작 없음). 화면 언마운트→「가입하기」 재진입 후 전송 → 동의 창(08) → Allow → digits [4,8,2,9,1,3] | shots/06, 08-s2-consent.png, 09-s2-filled.png |
| ③ | 거부 경로 ("…[777888]…") | PASS — 동의 창(10) → Deny → handleSmsCode 미호출, digits 빈 칸 유지(11), 크래시 없음 → Gboard 숫자패드 키 입력(KEYCODE 1,3,5,7,9,0)으로 6칸 [1,3,5,7,9,0] 순차 채움(12) | shots/10-s3-consent.png, 11-s3-denied.png, 12-s3-manual.png |
| ④ | 입력 중 덮어쓰기(111 → SMS 허용) | NOT RUN — 시간 예산 | — |
| ⑤ | 코드 없는 SMS | NOT RUN — 시간 예산 | — |
| ⑥ | 이탈 후 수신 | PASS — (a) OTP→입력 단계 뒤로가기: hook-stop 로그 후 "[LiveMetro] 인증번호 [555111]" 전송 → 동의 창 안 뜸·코드 미반영(07). (b) 화면 언마운트(환영 화면까지 뒤로) 후 SMS 전송 → 동의 창 없음, 크래시 없음 | shots/07-s6-after-unmount.png, logs/qa378-js.log |
| ⑦ | 크래시 감시 | PASS — `logcat -d -b crash` 0줄, 전체 logcat의 SecurityException/FATAL EXCEPTION 0건 (API 34 registerReceiver 정상) | logs/crash.log, logs/native-grep.log |

## 관찰(결함 아님, 참고)
- [P3 관찰] 리시버가 1회성이라 동일 OTP 세션에서 두 번째 SMS(예: 첫 SMS 거부 후 재발송 없이 다시 온 문자)는 동의 창이 뜨지 않음. 재전송 시 otpSession+1로 재시작하는 설계이므로 정상 흐름에서는 문제 없음 — 재전송 경로 자체는 Firebase 미사용 프로브라 미검증.
- 수동 입력은 adb keyevent(하드웨어 키 경로)로 주입 — Gboard 소프트키 직접 탭은 아님.

## 스크린샷 목록
- shots/00-launch.png
- shots/01-after-load.png
- shots/02-signup.png
- shots/03-otp-screen.png
- shots/04-s1-consent.png
- shots/05-s1-filled.png
- shots/06-s2-no-reentry.png
- shots/07-s6-after-unmount.png
- shots/08-s2-consent.png
- shots/09-s2-filled.png
- shots/10-s3-consent.png
- shots/11-s3-denied.png
- shots/12-s3-manual.png

## 원복 증명
`git checkout -- src/screens/auth/SignupStep1Screen.tsx` 후 `git status --short` (dev/active/qa-378-emu 산출물만 untracked 예상):
```
(빈 출력)
```

## 사용 스킬
- 없음 — 15분 시간 예산으로 mobile-service-qa 로드 생략, 브리프 절차와 adb/uiautomator로 직접 수행(스크린샷은 Read로 육안 확인).

## 미검증
- ④⑤ (시간), 재전송(otpSession 증가) 경로·5분 타임아웃(Firebase 불필요 프로브라 미실행)
- 삼성 키보드·One UI·실기기·EAS 빌드·API 30 — 범위 밖
- 화면 낭독(TalkBack), logcat 원문 grep(코드값은 [QA378] 테스트 로그로 의도적으로 기록됨 → 앱 자체 로그 누출 여부는 프로브 로그와 섞여 미판정)

검증: 위 adb 시나리오 ①②③⑥⑦ 실측(스크린샷+[QA378] 로그). ④⑤·재전송·타임아웃·실기기 미검증.
위험·영향 범위: QA 레인은 코드 변경 없음. 프로브 패치는 원복 완료. 에뮬레이터 앱 상태(OTP 화면)·SMS 수신함에 테스트 문자 잔존.
되돌리는 법: 해당 없음 — 저장소 변경 없음(산출물 dev/active/qa-378-emu/ 만, 미커밋). 프로브는 `git checkout -- src/screens/auth/SignupStep1Screen.tsx`로 이미 원복.
