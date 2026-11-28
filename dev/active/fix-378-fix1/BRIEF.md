등급: M (실행 Codex) · 위험 등급: 높음 · 독립 QA(Codex) FAIL 후속 — `dev/active/qa-378/REPORT.md`
# FIX1 BRIEF — #378 수신 대기 시작 순서(F1) + 네이티브 세대 검증(C1·C2)

## 범위 (Jarvis 결정 ★, 이 4건만)
1. **[P2] F1 — 첫 SMS 발송 전에 수신 대기 시작** (`src/screens/auth/SignupStep1Screen.tsx` 인증 요청 핸들러 ≈L160–180, 재전송 ≈L185–200, `src/hooks/useSmsUserConsent.ts`)
   - Google 권장 순서: startSmsUserConsent → 그 다음 서버 발송. 지금은 `await requestPhoneVerification()` 후 `setPhase('otp')`라 발송 중에는 대기가 없다.
   - ★ 방식: 화면에 `smsListenActive`(boolean) 상태를 두고 **요청 직전**에 `setOtpSession(n+1)` + `setSmsListenActive(true)` → 그 다음 `await requestPhoneVerification`. 실패하면 `setSmsListenActive(false)`. 훅 활성 조건 = `smsListenActive`(phase가 otp가 아니어도 요청 중이면 대기). OTP 단계 이탈(뒤로/입력 단계 복귀)·언마운트 시 false. **요청 성공 후 sessionKey를 다시 올리지 말 것**(재시작하면 발송-수신 사이 창이 다시 생김).
   - 재전송도 동일: 발송 전에 sessionKey 증가.
   - 코드 수신 시 phase가 아직 'input'이면(요청 Promise보다 SMS가 먼저 온 경우) 코드를 보관했다가 OTP 단계 진입 시 6칸에 채운다(유실 금지). 구현 단순성 우선 — 예: 수신 코드 state를 두고 phase==='otp'가 되는 effect에서 적용.
2. **[P2 후보] C1 — 이전 start 실패가 새 receiver 해제** (`modules/sms-user-consent/.../SmsUserConsentModule.kt:74–79`)
   - `private var generation = 0`; `start()`마다 증가, 각 receiver·Task listener는 자기 generation을 캡처. failure listener와 receiver onReceive는 `gen == generation`일 때만 unregister/이벤트 전송.
3. **[P2 후보] C2 — stop 이후 이전 동의 결과가 새 세션으로 전달** (Kotlin:30–43, 121–129)
   - 동의 화면을 띄울 때 `pendingConsentGeneration = gen` 기록. `stop()`·새 `start()`에서 pending 취소(-1). OnActivityResult에서 `pendingConsentGeneration != generation`이면 결과 폐기(이벤트 없음). 처리 후 pending 리셋.
- 다중 소비자(두 화면 동시 마운트)는 범위 밖 — 현재 소비자 1곳. 래퍼 주석에 "단일 소비자 전제" 1줄만.
4. **[P3] 테스트 공백·코드 추출 정밀도** (QA 테스트 품질 절)
   - 화면 테스트에 "인증 진행 중(verifying)일 때 SMS 코드 무시" 케이스 추가(현 뮤턴트 `if (verifying) return` 제거가 생존).
   - `extractOtpCode`: 6자리 후보가 여러 개면 **키워드(`인증번호`, `인증 번호`, `code`, `코드`, 대소문자 무시)와 문자 거리가 가장 가까운 후보**를 고른다(거리 동률이면 키워드 **뒤** 후보 우선). 키워드가 없으면 기존대로 첫 매치. 테스트: `이전 123456 새 인증번호 654321`→654321, `261129 인증번호 654321`→654321, `482913 is your verification code`→482913, 기존 케이스 유지.

## 테스트 (동작 기준, RED가 될 테스트 먼저 작성)
- 화면 통합(`src/screens/auth/__tests__/SignupStep1Screen.smsConsent.test.tsx`):
  - 인증 요청 버튼 → `requestPhoneVerification`이 **resolve되기 전에** 네이티브 `start`가 호출됨(호출 순서 단언: start 먼저, request 나중).
  - 요청 Promise 대기 중 `onSmsMessage` 이벤트 → resolve 후 OTP 단계에서 6칸이 채워짐.
  - 요청 성공 후 `start`가 다시 호출되지 않음(재시작 금지 단언).
  - 요청 실패 → `stop` 호출.
  - 재전송: 발송 전에 start(재시작) 호출.
  - 기존 테스트 기대값 변경 금지(필요한 경우 REPORT에 이유).
- Kotlin은 단위 테스트 인프라 없음 → 세대 로직은 REPORT에 상태 전이 표로 설명(코드 줄 번호 포함).

## 실행 환경 주의 (Codex 레인)
- 이 레인에서는 jest·gradle 실행이 샌드박스로 막힐 수 있다. **시도는 하고**, 막히면 BLOCKED로 기록(Jarvis가 tsc/eslint/jest/gradle을 실행한다). `git commit` 금지 — Jarvis가 커밋. 작업 결과는 작업 트리 변경 + `dev/active/fix-378-fix1/REPORT.md`.
- `src/**` 외 변경은 Kotlin 모듈 1파일과 래퍼 주석만. 새 의존성·push 금지. /tmp·저장소 밖 쓰기 금지.

## 산출
- `dev/active/fix-378-fix1/REPORT.md`: 변경 요약(파일:줄), F1 새 순서 시퀀스(요청→발송→수신→OTP), C1/C2 상태 전이 표, 테스트 목록, 실행/BLOCKED 명령, `사용 스킬:`, `검증 / 위험·영향 범위 / 되돌리는 법`.
