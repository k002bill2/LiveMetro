# SECURITY REPORT — #378 Android SMS User Consent OTP 자동 입력

- 대상: worktree `sec-378`, HEAD `f6308aa5` (base `0f233ca1`), 정적 리뷰(읽기 전용)
- 판정: **PASS** — Critical/High/Medium 0건, Low 0건, Info 4건. push 차단 사유 없음.
- 선택: ★PASS(정적 근거로 6개 검토 항목 모두 위험 경로 미발견, Info 는 잔여 위험 기록용)

## 체크리스트
- [x] 1 Android 권한·컴포넌트 노출
- [x] 2 PII·OTP 유출
- [x] 3 OTP 오입력·스푸핑·자동 제출
- [x] 4 상태 경합(C2) 보안 영향
- [x] 5 OTA 경계(no-op)
- [x] 6 시크릿·공급망

## Risk Severity
| 심각도 | 건수 |
|---|---|
| Critical | 0 |
| High | 0 |
| Medium | 0 |
| Low | 0 |
| Info | 4 |

## Identified Vulnerabilities
확인된 취약점 없음. 항목별 근거(모두 `확인됨` = 소스에서 증명, 별도 표기 제외):

1. **권한·컴포넌트** — 확인됨, 문제 없음
   - 모듈 매니페스트 `modules/sms-user-consent/android/src/main/AndroidManifest.xml:3-5` 는 `<queries><package com.google.android.gms/>` 만 추가. `uses-permission`·컴포넌트 선언 없음.
   - 새 gradle 의존성 `play-services-auth-api-phone:18.0.2` aar 매니페스트(로컬 gradle 캐시에서 직접 열람)에 권한 없음(`uses-sdk` 만). `app.json:65-79` permissions 에 `RECEIVE_SMS`/`READ_SMS` 없음.
   - 리시버는 매니페스트가 아닌 런타임 등록, `SmsRetriever.SEND_PERMISSION` 지정 + API 33+ `RECEIVER_EXPORTED` (`SmsUserConsentModule.kt:82-86`) — Google 문서의 권장 패턴. 발신자가 해당 권한 보유자(Play 서비스)로 제한되어 타 앱의 위조 `SMS_RETRIEVED_ACTION` 브로드캐스트는 전달되지 않음(권한 보호 수준은 문서 기준, L2).
   - Intent redirection: 받은 `EXTRA_CONSENT_INTENT` 를 `resolveActivity` 로 해석해 패키지가 `com.google.android.gms` 가 아니면 거부(`:146-150`), `FLAG_GRANT_READ/WRITE_URI_PERMISSION` 제거(`:151-152`) 후 실행. 이중 방어로 충분.
2. **PII·OTP 유출** — 확인됨, 문제 없음
   - `grep -rn "console.|logger|Log.|analytics|crashlytics|Sentry"` → 모듈·서비스·훅 0건, 화면 `SignupStep1Screen.tsx` 에도 `console.`/`logger.` 0건.
   - SMS 원문은 `onSmsMessage` 이벤트 payload 로만 JS 에 전달(`kt:50-52`), 훅에서 즉시 코드만 추출(`useSmsUserConsent.ts:30-33`)하고 원문은 저장하지 않음. 오류 이벤트는 고정 코드 문자열만(`STATUS_<n>` 등). 코드는 React state 에만 있고 영속 저장 없음.
3. **스푸핑·자동 제출** — 확인됨, 문제 없음(Info-2 참조)
   - 자동 제출 없음: 코드 수신은 `setPendingSmsCode` → 셀 채움(`SignupStep1Screen.tsx:237-244`)만 하고 `handleVerify` 는 버튼 `onPress`(`:660`)로만 호출. 테스트도 `expect(mockConfirmPhoneCode).not.toHaveBeenCalled()` 로 고정.
   - verifying 중 덮어쓰기 차단: `handleSmsCode` 가 `verifying` 이면 무시(`:195`), 채움 effect 도 `verifying`/`requesting` 중 보류(`:238`).
   - 공격자 SMS 로 다른 코드를 채우려면 사용자가 Play 서비스 동의 창(발신·본문 표시)에서 승인해야 하고, 채워진 잘못된 코드는 Firebase 검증 실패로 끝남 → 계정 탈취·우회 경로 없음.
4. **상태 경합(C2)** — 확인됨, 수용 타당
   - 모든 검사→변경이 `synchronized(lock)` 안, `stopLocked()` 가 `generation += 1`·`pendingConsentGeneration = -1` (`kt:172-176`). 재시작·stop 후 도착한 이전 동의 결과는 `consentGeneration == generation` 실패로 폐기(`:40-45`). 이전 세대 리시버 콜백도 `gen != generation` 으로 폐기.
   - 남는 경로는 A 동의 Activity 결과가 미반환인 채 B 동의가 실행되는 경우뿐(Info-3). 그때 섞이는 것도 같은 사용자가 승인한 SMS 1건이고 자동 제출이 없으므로 보안 영향은 오입력 수준.
5. **OTA 경계** — 확인됨, 문제 없음
   - `app.json:6-8` runtimeVersion policy=appVersion(1.2.0) → 모듈 없는 기존 1.2.0 바이너리에 JS 가 내려감.
   - `smsUserConsent.ts` 는 `Platform.OS !== 'android'` 이면 null, `requireOptionalNativeModule('SmsUserConsent')` 를 try/catch 로 감쌈. expo-modules-core 구현(`node_modules/expo-modules-core/src/requireNativeModule.ts:32-44`)은 미존재 시 `null` 반환. → `isSmsUserConsentAvailable()=false`, `startSmsUserConsent` 는 `noop` 반환, 훅은 effect 진입 전에 return.
   - JS 는 `modules/sms-user-consent/src/index.ts` 를 import 하지 않음(`grep` 0건) → 번들 해석 실패 경로 없음. 화면 흐름(요청→OTP 단계)은 모듈 유무와 무관하게 `requestPhoneVerification` 로 진행.
6. **시크릿·공급망** — 확인됨, 문제 없음(Info-1 참조)
   - 변경 파일에 키·토큰 하드코딩 없음(상수는 requestCode `37801`, 패키지명, 이벤트명뿐).
   - 새 의존성은 버전 고정 `18.0.2`(동적 `+` 아님). 전이: play-services-base 18.0.1, basement 18.0.2, tasks 18.0.1(pom 확인).

## Info (push 비차단)
- **[Info-1] gradle 의존성 무결성 검증 부재** — `modules/sms-user-consent/android/build.gradle:19`. 버전은 고정이나 저장소 전체에 `gradle/verification-metadata.xml` 같은 체크섬 검증이 없음(기존 상태, 이번 변경이 만든 것 아님). 출처는 Google Maven. 권고: 필요 시 별건으로 Gradle dependency verification 도입. 분류 CWE-494.
- **[Info-2] 발신자 무제한 + 키워드 없을 때 첫 6자리 채택** — `kt:106` `startSmsUserConsent(null)`, `smsUserConsent.ts:52` `candidates[0]` 폴백. 사용자 동의 + 수동 「인증」 버튼이 통제점이라 보안 결과 없음. 권고(선택): Firebase 발신 번호가 고정이면 `senderPhoneNumber` 지정 검토 — 단 국내 발신 번호 가변성 확인 필요(needs_validation).
- **[Info-3] requestCode 고정(37801)으로 동의 결과 원본 구분 불가(C2)** — `kt:37-41`. 현 단일 화면에서 도달 불가로 수용된 주석은 타당. 다중 소비자 도입 시 재검토(주석과 동일).
- **[Info-4] OTP 단계 동안 리스너 유지** — 사용자가 일부 숫자를 직접 입력한 뒤 동의한 SMS 가 도착하면 6칸을 덮어씀(테스트 `fills all 6 cells…` 가 의도로 명시). 사용자 승인 전제라 보안 영향 없음, UX 사항.

## Security Remediation
필수 수정 없음. Info-1·2 는 별건 개선 후보.

## Additional Recommendations
1. 실기기(Android 13/14) 확인 시 `RECEIVER_EXPORTED` 등록이 SecurityException 없이 동작하는지는 이미 qa-378-emu 에서 다룸 — 이 리뷰는 재확인하지 않음.
2. 다음 빌드 산출물에서 병합 매니페스트(`app/build/intermediates/merged_manifests`)에 `RECEIVE_SMS`/`READ_SMS` 가 없는지 한 번 grep 하면 항목 1이 빌드 수준에서도 확정됨.

## 확인 필요 (needs_validation)
- 병합 매니페스트 실물(빌드 미실행 — 브리프가 gradle 실행 금지). 정적으로는 모듈·의존성 매니페스트·app.json 모두 위험 권한 없음.
- `SmsRetriever.SEND_PERMISSION` 의 보호 수준은 Google 문서 기준(L2), 기기에서 미검증.

## 사용 스킬
- `security-audit`(가이드 모드) → 신뢰 경계(타 앱 브로드캐스트·Intent redirection·외부 SMS 발신자·OTA 구 바이너리)별 검토, 확인된 경계 위반 없음.
- `api-integration`(훅 제안) → 로드 안 함: 외부 HTTP 호출 변경 없음(정적 보안 리뷰).

## 범위 밖·미검증
- 기기·에뮬레이터·adb·Metro·gradle·jest 실행(브리프 금지). 테스트 통과 여부는 이 리뷰의 근거가 아님.
- `dev/active/*` 문서 파일 내용 검토(코드 아님). 단, 문서에 시크릿·개인 경로가 있는지는 확인하지 않음.
- Firebase Phone Auth 서버 측 속도 제한·남용 방지(이번 diff 밖).

## 검증·위험·되돌리기
- 검증: `git diff 0f233ca1 f6308aa5 -- modules src app.json` 전체 열람, `grep`(로깅·시크릿·모듈 import), gradle 캐시의 aar `AndroidManifest.xml`·pom 열람, expo-modules-core `requireOptionalNativeModule` 소스 열람. 미검증: 빌드·실행·병합 매니페스트 실물.
- 위험·영향 범위: 해당 없음 — 읽기 전용 리뷰, 코드·설정 변경 없음(이 REPORT 파일만 생성).
- 되돌리는 법: 해당 없음 — 변경 없음. 이 보고서는 `dev/active/sec-378/REPORT.md` 삭제로 제거.
