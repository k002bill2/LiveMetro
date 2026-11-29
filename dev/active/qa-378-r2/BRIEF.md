등급: M (실행 Codex, read-only) · 위험 등급: 높음 · 독립 QA 재검토 — #378 FIX1
# QA BRIEF r2 — FIX1(`72ec6ee`, `99c0b6e`) 독립 정적 재검토

대상: `feat/378-sms-user-consent` HEAD `c22d9b6`, 기준 main `0f233ca`. 이전 독립 QA 결과 `dev/active/qa-378/REPORT.md`(FAIL: F1 P2, C1·C2 P2 후보, T1·T2 P3). FIX1 보고 `dev/active/fix-378-fix1/REPORT.md`.
이미 확인된 것(재실행 불필요): Jarvis 게이트 tsc 0 · eslint 0 · jest 6946 passed · gradle assembleDebug 성공 · 새 테스트가 이전 구현에서 12 failed(RED). 에뮬레이터 r3: 요청 진행 중 동의 창 표시 → Allow → OTP 단계에서 6칸 채워짐, hook-start가 request-start보다 7ms 앞, Play 서비스 bind가 그 사이, 탭 1회에 발송 1회, 덮어쓰기·크래시 PASS.

## 검토 항목
1. 이전 지적 F1·C1·C2·T1·T2가 각각 해소됐는지 — 지적마다 `해소 / 부분 / 미해소`와 파일:줄.
2. **새 구조의 위험**: `SignupStep1Screen.tsx`에서 SMS 발송이 `otpRequest` 상태를 키로 한 `useEffect` 안으로 옮겨졌다(≈L200–235).
   - 이 effect가 한 번의 탭에 두 번 실행될 수 있는 경로(의존성 `requestPhoneVerification` 참조 변경 — `AuthContext.tsx:457` useCallback deps, StrictMode 사용 여부, 부모 리렌더)와 그 경우 cleanup의 `cancelled` 처리 결과(두 번째 요청이 실제로 나가는지).
   - 훅 effect가 발송 effect보다 **먼저** 실행된다는 순서 보장의 근거(같은 컴포넌트 안 effect 선언 순서) — 이후 리팩터링으로 깨지기 쉬운지, 테스트가 그 순서를 고정하는지.
   - 요청 실패·뒤로가기·언마운트 중 상태 정리(`smsListenActive`, `pendingSmsCode`, `requesting`)의 누락.
3. Kotlin 세대 로직(`stop()`의 generation 증가, receiver·실패 리스너·OnActivityResult 검사)의 남은 경쟁: 예) `start()` 안 `stop()` 후 `gen` 캡처 순서, `launchConsent`의 `pendingConsentGeneration` 설정 시점.
4. `extractOtpCode` 새 로직의 경계(키워드 2개 이상, 키워드가 숫자 사이에 있는 경우, 영어 `code`가 URL·단어 일부인 경우 예: `barcode`, `encode`).
5. 재전송 버튼이 OTP 타이머 동안(180초) 비활성이라 거부 후 3분간 자동 입력이 다시 안 켜짐 — 설계로 수용 가능한지 의견(결함 판정은 하지 말고 UX 의견).

## 규칙·산출
- 코드 수정·커밋 금지(Codex는 `.git` 쓰기 불가 — Jarvis가 커밋). jest 등 실행이 막히면 BLOCKED로 적고 정적 판단만.
- `dev/active/qa-378-r2/REPORT.md` 작성: 판정 PASS / 조건부 PASS / FAIL, 결함 P1–P3 + 재현 + 파일:줄, `사용 스킬:`, `검증 / 위험·영향 범위 / 되돌리는 법`. REPORT 초안 먼저.
- /tmp·저장소 밖 쓰기 금지.
