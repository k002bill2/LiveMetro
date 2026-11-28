등급: M (tier Q, role qa, 코드 수정 금지) · 위험 등급: 고 · push 전 최종 QA 게이트
# QA BRIEF r3 — #378 FIX2 독립 재검토 + 게이트 재실행

## 배경
- 이전 독립 QA: `dev/active/qa-378/REPORT.md`(FAIL) → FIX1 → `dev/active/qa-378-r2/REPORT.md`(조건부 PASS: C2·Kotlin 스레드 경쟁·E1 추가 검증 필요)
- FIX2 보고: `dev/active/fix-378-fix2/REPORT.md` (K1 lock, C2 수용 주석, E1 단어 경계·URL 마스킹). 커밋 `9e01145b`, `2ebc0c17`.
- 에뮬레이터 런타임 회귀: `dev/active/qa-378-emu/REPORT-r5.md` PASS(① 요청 중 SMS ② 거부→재전송 ③ URL 포함 SMS ④ 크래시 0).
- 범위: `origin/main`(`0f233ca1`) → `main`(`f6308aa5`). 이 worktree HEAD = `f6308aa5`.

## 검토 항목
1. r2의 조건(C2, Kotlin 경쟁, E1)이 FIX2로 `해소 / 부분 / 미해소`인지 — 파일:줄 근거. 특히 `SmsUserConsentModule.kt`의 lock 범위(데드락·lock 안 외부 호출 여부), generation 캡처 순서.
2. `extractOtpCode` E1 변경: `\bcode\b`가 한글 문맥·`Code:` 등에서 의도대로인지, URL 마스킹이 인덱스를 보존하는지, 새 회귀 케이스.
3. 게이트 재실행(이 worktree에서, 결과 EXIT 코드 기록):
   - 이 worktree에 `node_modules`가 없으면 `npm ci`·설치·심볼릭 링크를 하지 말고 BLOCKED로 적은 뒤 정적 판단만 한다(Jarvis가 같은 커밋 `f6308aa5`의 메인 체크아웃에서 tsc·jest·eslint를 따로 실행한다).
   - `npm run type-check`
   - `npx jest src/services/auth src/screens/auth src/hooks --watchman=false`
   - 변경 파일 eslint `--max-warnings 0`
4. OTA 영향: runtimeVersion appVersion(1.2.0)이라 main push 시 기존 preview 빌드(네이티브 모듈 없음)에 JS가 간다. 래퍼가 모듈 부재 시 no-op인지, 화면이 그 경우 기존 수동 입력 흐름과 동일하게 동작하는지 테스트 근거로 확인.

## 규칙
- 코드·테스트·설정 수정, 커밋, push 금지. 기기·에뮬레이터·adb·Metro 사용 금지.
- 서브에이전트 분할: 권장(① Kotlin 정적 검토 ∥ ② JS/테스트 게이트 실행) — 읽기 전용이므로 격리 불필요.
- 산출: 이 worktree의 `dev/active/qa-378-r3/REPORT.md` — 판정 `PASS / 조건부 PASS / FAIL`, 결함 P1–P3 + 재현 + 파일:줄, 실행 명령·EXIT, `사용 스킬:`, `검증 / 위험·영향 범위 / 되돌리는 법`. REPORT 초안을 먼저 만든다.
- 판정 기준: P1·P2 0건이면 PASS. P3은 목록만.
