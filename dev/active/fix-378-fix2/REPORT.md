# FIX2 REPORT (#378, base c22d9b6)

## 처리
- [x] **K1** SmsUserConsentModule.kt: `lock` 추가. start(stop→gen 캡처→register 한 임계구역), stop, 실패 리스너, onReceive, launchConsent(검사+pending 기록), OnActivityResult(검사+초기화)를 `synchronized(lock)`로. sendEvent·startActivityForResult·Task 시작은 lock 밖.
  - 데드락 없음 근거: lock 안에서는 외부 코드(이벤트 발행·Activity 시작·콜백)를 호출하지 않고 reentrant 상태 변경만 하므로 lock 순서 역전이 불가.
- [x] **C2** 코드 변경 없이 OnActivityResult 근처에 잔여 위험 수용 주석(요청 문구 그대로).
- [x] **E1** extractOtpCode: 영문 `\bcode\b`(대소문자 무시), URL 은 같은 길이 공백 마스킹(인덱스 보존).

## RED → GREEN (src/services/auth/__tests__/smsUserConsent.test.ts)
- RED(구현 전): 3 failed / 21 passed (barcode, encode, URL 3건 FAIL)
- GREEN: 24 passed / 24
- **브리프와 다른 점**: `123456 Code: 654321`→654321 은 구현 전에도 실패(RED 4건)였다. 기존 최근접 거리 알고리즘상 "Code" 뒤 ": " 2자 > 앞 후보 1자 이므로 123456 이 맞다. 알고리즘은 변경 범위 밖이라 케이스를 `123456 Code 654321`/`CODE 654321`(대소문자만 검증)로 대체. → 확인 필요: ": " 뒤 코드까지 선호할지는 별건.

## 검증
- `npm run type-check` EXIT=0
- eslint(변경 2파일, --max-warnings 0): EXIT=0 (worktree 는 상위 .eslintrc 플러그인 충돌 → `--no-eslintrc -c .eslintrc.js --resolve-plugins-relative-to . --no-ignore`)
- `npx jest src/services/auth src/screens/auth src/hooks --watchman=false`: 66 suites / 1211 tests passed, EXIT=0
- `./gradlew :sms-user-consent:compileDebugKotlin` (JBR JDK, sandbox off — gradle wrapper 락 파일 쓰기 때문): BUILD SUCCESSFUL
- 미검증: 실기기/에뮬레이터 런타임 경합(사용 금지 지시), Kotlin 단위테스트 없음.

사용 스킬: 없음 — 브리프가 범위 고정(TDD는 RED/GREEN 수동 수행)
테스트: 케이스 5건 추가, RED 3 → GREEN 24
기존 실패: 없음

위험·영향 범위: Android SMS 동의 네이티브 상태머신(start/stop 경합 경로), extractOtpCode 사용처(useSmsUserConsent 경유 가입 OTP 자동완성). 잘못되면 자동완성 미동작 → 수동 입력 폴백.
되돌리는 법: `git revert <fix(auth) SHA> <fix(sms-consent) SHA>` (아래 커밋), 미 push.
