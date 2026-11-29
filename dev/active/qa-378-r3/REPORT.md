# QA r3 — #378 FIX2 독립 재검토 + 게이트

대상: worktree `qa-378-r3` HEAD `f6308aa5` · 범위 `0f233ca1..f6308aa5` · 역할 QA(코드 수정·커밋·push 없음)

## 판정: **조건부 PASS** (P1 0 · P2 0 · P3 4)
- 정적 검토 기준 P1·P2는 0건입니다. 브리프 기준대로라면 PASS입니다.
- 다만 **게이트 3종(tsc·jest·eslint)은 이 worktree에 `node_modules`가 없어 BLOCKED**였습니다. Jarvis가 메인 체크아웃(`f6308aa5`)에서 실행한 결과가 EXIT 0이어야 최종 PASS입니다.

## 진행 체크리스트
- [x] 1. r2 조건(C2·Kotlin 경쟁·E1) 해소 여부 판정
- [x] 2. extractOtpCode E1 경계 검토 + 회귀 사례 실행(순수 함수 사본, 아래 표)
- [ ] 3. 게이트 — BLOCKED: worktree에 `node_modules` 없음(`ls -d node_modules` → No such file). 브리프 지시대로 설치·심링크 안 함
- [x] 4. OTA 영향(모듈 부재 no-op) — 래퍼 테스트 근거 + 정적 판단

## 수용 기준표
| 항목 | 결과 | 근거 |
|---|---|---|
| K1 Kotlin 스레드 경쟁 | **해소** | `SmsUserConsentModule.kt:22,76-93,101-108,120-127,154-161,166-168,174` — 모든 generation/receiver/pending 검사→변경이 단일 `lock` 안 |
| K1 데드락 위험 | **없음(정적)** | lock 안 외부 호출은 `registerReceiver`/`unregisterReceiver`(:84,86,191) 뿐. 이 둘은 system_server 동기 호출이고 onReceive를 동기 재진입시키지 않음(메인 Handler로 post). `sendEvent`·`startActivityForResult`·`startSmsUserConsent`는 lock 밖(:95,98,109,131-132,164,169). lock은 1개라 순서 역전 불가. `synchronized` 재진입 가능 |
| generation 캡처 순서 | **정상** | `:76-79` stopLocked(gen+1) → gen 캡처 → 같은 gen으로 receiver 생성 → 등록이 한 임계구역. 실패 리스너(:102)·onReceive(:121)·launchConsent(:155)가 모두 캡처된 gen과 비교 |
| r2 경쟁 시나리오(A 실패 콜백이 B receiver 해제) | **해소** | 검사+`unregisterLocked`가 원자적(:101-107). B 시작이 generation을 올린 뒤에는 A 검사가 false |
| C2 겹친 동의 결과 | **부분(위험 수용, 근거 타당)** | `:39-41` 주석. 동의 Activity가 화면을 덮어 재전송 터치가 불가하고, Activity 결과는 앱 재개 시 B 시작 전에 전달됨. 화면에 사용자 터치 없이 재요청하는 경로 없음(`SignupStep1Screen.tsx` beginOtpRequest 호출처는 handleRequestOtp·handleResend뿐). requestCode 고정은 남은 잔여 위험 |
| E1 단어 경계·URL | **해소** | `smsUserConsent.ts:48,50`. 아래 회귀 표 |
| OTA(모듈 없는 기존 빌드) no-op | **해소(래퍼)** · 화면 단위 테스트 공백(P3) | `smsUserConsent.ts:30-37,77-79` `requireOptionalNativeModule`→null이면 noop. 훅 `useSmsUserConsent.ts:26`이 미가용 시 조기 반환. 테스트 `smsUserConsent.test.ts:61-85` |

## E1 회귀 사례 — 실제 실행 결과
방법: `smsUserConsent.ts:46-68` 함수 본문을 REPL(JS)에 그대로 옮겨 실행. 리포 파일은 건드리지 않음.

| 입력 | 결과 | 판단 |
|---|---|---|
| `123456 barcode 654321` | 123456 | 의도대로 |
| `123456 encode 654321` | 123456 | 의도대로 |
| `123456 https://example.com/code/654321` | 123456 | URL 마스킹 정상, 인덱스 보존(같은 길이 공백) |
| `111111 인증code 654321` | 654321 | 한글 문맥: JS `\b`는 ASCII 기준 → 한글 뒤 `code` 경계 인정. 의도대로 |
| `111111 인증코드 654321` / `CODE` / `verification-code` | 654321 | 의도대로 |
| `[LiveMetro] 인증번호 [654321]를 입력하세요. 주문 111111` | 654321 | 의도대로 |
| `123456 Code: 654321` | **123456** | P3-a (FIX2 보고서가 이미 "확인 필요"로 남김) |
| `111111 code123456` | **111111** | P3-b: 숫자에 붙은 `code`는 `\b` 불충족 |
| `111111 my_code 654321` | 111111 | `_`는 단어 문자라 경계 불충족. 실제 템플릿에 없을 듯 |
| `111111 example.com/code/654321` | **654321** | P3-c: 스킴 없는 URL은 마스킹 안 됨 |
| `https://a.kr/x인증번호123456` | **null** | P3-c: 공백 없이 붙은 한글·코드가 URL로 함께 마스킹됨 |
| `Your code is 654321. https://x.co/123456` | 654321 | 의도대로 |

## 결함 (P1 0 · P2 0)

### [P3-1] OTP 키워드 경계 잔여 사례 (`Code:`, `code123456`, 스킴 없는 URL, URL에 붙은 코드)
1. 위 표의 입력으로 `extractOtpCode` 호출
2. 기대: 키워드 바로 뒤 코드 선택 / URL 외 코드 유지
3. 실제: 표의 굵은 결과
- 영향: 자동 입력이 다른 번호를 넣거나 비어 있음 → 사용자가 수동 수정. Firebase 기본 템플릿(`123456 is your verification code…`)과 테스트의 한국어 템플릿은 정상.
- 위치: `src/services/auth/smsUserConsent.ts:48,50,56-59`
- 증거: 이 REPORT의 E1 표(REPL 실행 출력)

### [P3-2] 재전송 성공 후 첫 칸 포커스가 사라짐 (기존 동작 회귀, 모든 사용자 대상)
1. OTP 단계에서 168초 후 재전송
2. 기대(변경 전): `otpRefs.current[0]?.focus()` (구 handleResend)
3. 실제: 새 코드에 재전송 경로 포커스 호출 없음 — `grep -n "focus()" SignupStep1Screen.tsx` → :243(SMS 자동입력 시 마지막 칸), :259, :304, :310 뿐
- 영향: OTA로 모듈 없는 빌드 포함, 재전송 후 사용자가 칸을 직접 눌러야 함. 기능 손실 아님.
- 위치: `src/screens/auth/SignupStep1Screen.tsx` beginOtpRequest/send effect(diff 기준 :167-231)

### [P3-3] 재전송 실패 시 입력해 둔 OTP 칸이 지워짐 (기존 동작 변화)
- 변경 전: 성공 시에만 `setOtpDigits` 초기화. 변경 후: `beginOtpRequest`가 요청 전에 초기화(:168-170 부근).
- 영향: 재전송 실패 시 이전 코드로 계속 검증하려던 사용자가 다시 입력. 실 영향 작음.

### [P3-4] 화면 단위 "Android + 모듈 부재" 테스트 없음
- `SignupStep1Screen.smsConsent.test.tsx:85`는 `isSmsUserConsentAvailable`을 항상 true로 mock. 기존 `SignupStep1Screen.test.tsx`는 래퍼를 mock하지 않지만 jest-expo 기본 플랫폼(iOS)에서 돌아 Android 분기를 타지 않음.
- 정적 판단: 훅 :26 조기 반환 → 화면은 수동 입력 흐름과 같음(P3-2·P3-3의 차이는 모듈 유무와 무관). 테스트 근거는 래퍼 수준(`smsUserConsent.test.ts:61-85`)까지만.

## 게이트 실행 기록
| 명령 | EXIT | 비고 |
|---|---|---|
| `ls -d node_modules` | 1 | 없음 → 아래 3종 BLOCKED |
| `npm run type-check` | 미실행 | BLOCKED: node_modules 없음 |
| `npx jest src/services/auth src/screens/auth src/hooks --watchman=false` | 미실행 | BLOCKED: 같음 |
| 변경 파일 eslint `--max-warnings 0` | 미실행 | BLOCKED: 같음 |
| `git diff --check 0f233ca1 f6308aa5 -- . ':!dev'` | 0 | 코드 공백 오류 없음 |
| `git diff --check 0f233ca1 f6308aa5` (dev 포함) | 2 | dev/active 문서 Markdown 줄 끝 공백만(의도된 줄바꿈). 결함 아님 |
| `git status --short` | 0 | 시작·종료 모두 빈 출력(REPORT.md는 `.gitignore:160 dev/active/`로 무시됨) |

참고(증거 아님): FIX2 보고서의 tsc EXIT 0 · jest 66 suites/1211 PASS · eslint EXIT 0 · gradle compileDebugKotlin 성공은 빌더 주장이며 이번에 재현하지 않았습니다.

## 사용 스킬
- 없음 — 브리프가 기기·에뮬레이터·브라우저를 금지했고, 게이트는 node_modules 부재로 실행 불가라 `mobile-service-qa`·`verification` 대상이 없음. 정적 검토 + 순수 함수 실행만 수행
- 서브에이전트: 분할하지 않음 — 게이트가 BLOCKED라 ② 레인이 사라져 독립 작업이 1건(Kotlin 정적 검토)만 남음

## 미검증
- tsc·jest·eslint (node_modules 없음) → Jarvis 메인 체크아웃 실행 결과 필요
- Kotlin lock의 런타임 경합(결정적 스케줄 주입 불가, 기기 금지). Kotlin 단위 테스트 없음
- C2 실제 도달 가능성(기기 필요)
- 모듈 부재 빌드에 OTA 적용 후 실제 화면 동작(기기 필요)

## Jarvis 인계
1. 메인 체크아웃 `f6308aa5`에서 게이트 3종 EXIT 0이면 → PASS로 확정
2. P3 4건은 후속 이슈 후보(필수 아님). P3-2(재전송 후 포커스)가 가장 사용자 체감이 큼

검증: 정적 검토(Kotlin 205줄·래퍼·훅·화면 diff·테스트 2종 읽음), extractOtpCode 사례 18건 REPL 실행, `git diff --check`(코드 범위 EXIT 0). tsc·jest·eslint는 미실행(BLOCKED).
위험·영향 범위: 이 QA가 틀렸다면 Android 가입 OTP 자동입력(동의 상태머신·코드 추출)과 재전송 UX에 영향. 인증 우회 경로는 확인되지 않음(코드는 Firebase confirm을 거침).
되돌리는 법: 해당 없음 — QA는 이 REPORT.md 외 파일·커밋을 만들지 않음. REPORT 제거는 `rm dev/active/qa-378-r3/REPORT.md`.

## Jarvis 게이트 확정 (메인 체크아웃 f6308aa5, 2026-11-29)
- `npm run type-check` EXIT 0
- `npx jest src/services/auth src/screens/auth src/hooks --watchman=false` 66 suites / 1211 tests passed, EXIT 0
- 변경 JS/TS 6파일 eslint `--max-warnings 0` EXIT 0
- 최종 판정: **PASS** (P1 0 · P2 0, P3 4건은 후속 이슈 후보)
