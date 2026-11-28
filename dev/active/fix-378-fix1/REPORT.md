# #378 FIX1 보고 — Jarvis 인계

결론: F1·C1·C2 및 P3 지정 변경을 작업 트리에 구현했습니다. 정적 검토와 diff 공백 검사는 완료했고, 실행 검증은 OS 격리 적용 실패로 BLOCKED입니다. 테스트 PASS·출시 가능 판정이 아닙니다. 기준 HEAD는 `6461a397d04f0ac691c8b7bbdd3b61e1255e3218`입니다. 커밋·push·의존성 추가·에뮬레이터·adb·Metro·외부 발신은 하지 않았습니다.

## 진행 상태

- [x] BRIEF·저장소 규칙·기존 QA 확인 (단일 에이전트, 시작 작업 트리 clean; 루트 REVIEW.md 없음)
- [x] F1 요청 전 수신 시작 및 조기 SMS 보관
- [x] C1 이전 start 실패/receiver 세대 검증
- [x] C2 stop/start 이후 취소된 동의 결과 세대 검사
- [x] P3 검증 중 무시 테스트 및 가까운 키워드 코드 추출
- [x] 테스트 먼저 작성 후 구현·정적 검토 (실행 RED/GREEN 달성 여부와 구분)
- [ ] BLOCKED: RED/GREEN Jest 실행 — sandbox-exec exit 71, sandbox_apply: Operation not permitted
- [ ] BLOCKED: tsc/ESLint/Gradle 실행 — 동일한 OS 격리 적용 실패, 대상 프로세스 시작 전 차단
- [x] 최종 변경 범위·diff 확인 및 보고 (커밋 대신 미커밋 체크포인트)

## 변경 요약과 영향 경로

| 파일:줄 | 변경 |
|---|---|
| `src/screens/auth/SignupStep1Screen.tsx:103` | smsListenActive·요청 스냅샷·수신 코드 상태 추가 |
| `src/screens/auth/SignupStep1Screen.tsx:167` | 최초 요청·재전송 전에 session 증가, 수신 활성화, 이전 코드/선택 기록 초기화 |
| `src/screens/auth/SignupStep1Screen.tsx:200` | 수신 훅 effect 뒤에 발송 effect 배치. 요청 전화번호는 스냅샷으로 고정하여 입력 변경이 추가 발송을 일으키지 않음 |
| `src/screens/auth/SignupStep1Screen.tsx:237` | phase=otp·요청 완료 후 보관 코드를 여섯 칸에 적용. 검증 중 수신은 콜백에서 무시 |
| `src/screens/auth/SignupStep1Screen.tsx:334` | 뒤로가기 시 활성/보관 코드/대기 요청 해제. effect cleanup이 늦은 Promise 결과를 무시 |
| `src/hooks/useSmsUserConsent.ts:27` | cleanup 이후 남은 JS 콜백 폐기. active=false·세션 변경·언마운트 시 stop 유지 |
| `modules/sms-user-consent/android/src/main/java/expo/modules/smsuserconsent/SmsUserConsentModule.kt:22` | generation·pendingConsentGeneration 추가 및 start/stop/receiver/Task/Activity 결과 검증 |
| `src/services/auth/smsUserConsent.ts:45` | 전체 후보와 키워드 구간 사이 문자 간격의 최솟값 선택, 동률이면 키워드 뒤 후보 우선, 키워드 없으면 첫 후보 |
| `src/services/auth/smsUserConsent.ts:72` | 단일 소비자 전제 주석 1줄 |
| `src/screens/auth/__tests__/SignupStep1Screen.smsConsent.test.tsx:125` | 화면 회귀 시나리오 7개 추가 |
| `src/services/auth/__tests__/smsUserConsent.test.ts:17` | 추출 표 기반 시나리오 9개 추가 |

검토한 소비자: `useSmsUserConsent`는 SignupStep1Screen 한 곳, `extractOtpCode`·`startSmsUserConsent`는 해당 훅 및 래퍼 테스트에서 사용합니다(`rg -n 'useSmsUserConsent|extractOtpCode|startSmsUserConsent' src`). AuthContext의 requestPhoneVerification은 안정된 useCallback이며 기존 Promise<string> 계약을 유지합니다(`src/services/auth/AuthContext.tsx:457`). 공개 함수 시그니처와 네이티브 이벤트 payload는 바꾸지 않았습니다.

## F1 새 순서 (정적)

1. 인증 요청/재전송 버튼 → 요청 상태·전화번호 스냅샷 설정, 이전 코드 초기화, otpSession 증가, smsListenActive=true.
2. 렌더 후 useSmsUserConsent effect → JS 이벤트 구독 + native.start 호출.
3. 이어지는 화면 effect → requestPhoneVerification 호출 → 서버 SMS 발송 요청.
4. 요청 Promise보다 SMS가 먼저 오면 pendingSmsCode에 저장. 수신 시 input 단계여도 버리지 않음.
5. 요청 성공 → verificationId·타이머·OTP phase 설정 → 여섯 칸 채움. 세션 증가/수신 재시작 없음, 자동 제출 없음.
6. 실패/뒤로가기 → active=false·보관 코드 제거·수신 stop. 언마운트 → hook cleanup stop 및 요청 effect 취소(언마운트된 컴포넌트에 state 설정하지 않음).

state setter 직후 같은 핸들러에서 발송하면 passive effect보다 발송이 앞설 수 있어 발송을 다음 effect로 분리했습니다. React Native 설치 소스 `node_modules/react-native/Libraries/Renderer/implementations/ReactFabric-dev.js:10550`의 effect list 순서를 대조했습니다. 이 근거는 정적 순서 검토이며 네이티브 Play 서비스 Task 성공 완료까지 기다린다는 뜻은 아닙니다. 기존 동기 start API를 유지하며 start 호출 순서를 보장하는 범위입니다.

기존 화면 테스트 기대값은 변경하지 않았습니다. 기존 첫 테스트 제목만 idle/request 의미에 맞게 수정했습니다. 코드/선택 초기화를 성공 시점에서 요청 직전으로 옮긴 이유는 재전송 중 받은 코드가 성공 처리에서 지워지는 것을 막기 위해서입니다.

## C1/C2 상태 전이 (정적, Kotlin 런타임 미검증)

아래 줄 번호는 모두 SmsUserConsentModule.kt입니다. unregister는 receiver만 해제하며 세대는 유지하고, stop은 세대 증가·pending 취소 후 unregister합니다.

| 입력/순서 | generation / pending 변화 | 결과·근거 |
|---|---|---|
| start A | stop으로 g 증가, pending=-1; A가 g 캡처 | A receiver와 Task가 같은 g 소유 (`54–64`, `80–89`) |
| stop A → start B | stop/start 각각 g 증가, pending=-1 | A의 g가 현재와 다름 (`132–135`) |
| 이후 A Task 실패 | 변경 없음 | gen != generation이면 반환, B receiver 해제/이벤트 없음 (`82–85`) |
| 이후 A receiver 도착 | 변경 없음 | gen != generation이면 반환, B receiver 해제/이벤트 없음 (`89–101`) |
| 현재 세대 receiver 성공 | receiver 해제, g 유지 | launchConsent(extras, gen)에서 같은 세대인지 재확인 (`97–107`) |
| 현재 동의 Activity 실행 | pending=g | 실행 전에 기록, 실행 실패 시 -1 (`123–128`) |
| 같은 세대 동의 결과 | pending을 읽고 -1로 초기화 | 현재 g와 같을 때만 message/denied/error 전달 (`34–48`) |
| stop/start 후 A 동의 결과 (B는 수신 대기) | pending=-1, 현재 g는 새 값 | 불일치이므로 모든 이벤트 폐기 (`35–38`, `132–135`) |
| 결과 처리 후 중복 결과 | pending=-1 유지 | 불일치로 폐기 (`36–38`) |
| 모듈 OnDestroy | stop 호출 | receiver·pending 무효화 (`51`) |

확인 필요: BRIEF 지정대로 고정 requestCode + 단일 pending generation 구조를 유지했습니다. 취소된 A 결과가 돌아오기 전에 B 동의 Activity까지 새로 실행되는 다중 outstanding 결과 상황에서는 pending이 B로 덮이므로 결과 원본을 requestCode만으로 구분할 수 없습니다. 현재 단일 소비자에서 해당 Activity 중첩이 가능한지는 기기 미검증입니다. 이 경우까지 안전하다고 주장하지 않으며 Jarvis의 네이티브 경쟁 검증에서 확인해야 합니다. 다중 소비자 지원/요청 코드 프로토콜 확장은 이번 범위에 넣지 않았습니다.

## 테스트·RED → GREEN 증거

테스트: 화면 7개 및 코드 추출 9개 추가. 먼저 핵심 테스트를 작성한 뒤 RED 명령을 시도하고, 차단을 확인한 후 구현했습니다. 구현 후 같은 명령을 GREEN 확인 목적으로 시도했으나 동일하게 프로세스 시작 전 차단되어 실제 RED/GREEN 증거는 없습니다.

화면 시나리오:

- 요청 Promise 미완료 중 start 1회 및 start < requestPhoneVerification 호출 순서; 성공 후에도 start 1회.
- Promise 대기 중 SMS → 성공 후 여섯 칸 보존, 자동 제출 없음.
- 요청 실패 → stop, OTP 단계 진입 안 함.
- 요청 대기 중 뒤로가기 → stop, 늦은 결과로 OTP 단계 진입 안 함.
- 요청 대기 중 언마운트 → stop, 늦은 resolve 후 재시작 없음.
- verifying 중 다른 SMS 무시; 확인 Promise 완료 후에도 원래 코드 유지. guard 제거 시 보관 코드가 검증 완료 후 적용되므로 검출하도록 단언.
- 재전송 start < 발송 순서, 빠른 재전송 SMS 보존 및 성공 후 재시작 없음.

추출 시나리오: BRIEF의 세 사례, CODE 대소문자, 인증 번호 띄어쓰기, 코드 키워드, 키워드 없는 첫 후보, 키워드 앞의 더 가까운 후보, 복수 키워드 동률. 기존 길이·숫자 경계·미매치 사례 유지. 거리=숫자 구간과 키워드 구간 사이 문자 수, 완전 동률(동일 방향)이면 먼저 찾은 후보 유지.

Kotlin은 기존 단위 테스트 인프라가 없어 상태 전이 표로 설명했습니다. 런타임 race 주입/실기기/E2E/커버리지/뮤턴트 실행은 하지 못했습니다.

## 실행 명령과 결과

모든 실행 검증 시도는 아래 접두사로 OS 격리를 먼저 적용했습니다. 환경 허용 목록·scratch·자원 제한까지 준비하려면 우선 이 정책 적용이 가능해야 하지만, `/usr/bin/true` 사전 점검부터 거부되어 대상 코드는 시작하지 않았습니다.

```sh
sandbox-exec -p '(version 1)(deny default)(allow process-exec)(allow file-read*)(allow sysctl-read)'
```

| 접두사 뒤 실제 인자 | 결과 |
|---|---|
| `/usr/bin/true` | exit 71, sandbox-exec: sandbox_apply: Operation not permitted |
| `/usr/bin/env -i PATH=/opt/homebrew/bin:/usr/bin:/bin node node_modules/jest/bin/jest.js --runInBand --watchman=false src/screens/auth/__tests__/SignupStep1Screen.smsConsent.test.tsx src/services/auth/__tests__/smsUserConsent.test.ts` (구현 전/후) | 모두 exit 71, 같은 오류. 테스트 실행 0개 |
| `/usr/bin/env -i PATH=/opt/homebrew/bin:/usr/bin:/bin node node_modules/typescript/bin/tsc --noEmit` | exit 71, 같은 오류 |
| `/usr/bin/env -i PATH=/opt/homebrew/bin:/usr/bin:/bin node node_modules/eslint/bin/eslint.js src/screens/auth/SignupStep1Screen.tsx src/hooks/useSmsUserConsent.ts src/services/auth/smsUserConsent.ts src/screens/auth/__tests__/SignupStep1Screen.smsConsent.test.tsx src/services/auth/__tests__/smsUserConsent.test.ts --max-warnings 0` | exit 71, 같은 오류. 자동수정 없음 |
| `/usr/bin/env -i PATH=/opt/homebrew/bin:/usr/bin:/bin /bin/sh android/gradlew --offline -p android :sms-user-consent:compileDebugKotlin` | exit 71, 같은 오류. Gradle 자체는 시작하지 않음 |
| `git diff --check` | exit 0, 출력 없음 |
| `git status --short --untracked-files=all` | 지정 코드/테스트 6파일 수정만 표시. REPORT는 원래 ignored dev 경로이므로 별도 확인 |

전체 Jest/coverage·전체 ESLint·Functions tsc·원격 EAS build는 실행하지 않았습니다. 실행 격리 차단을 우회하거나 외부 빌드/Metro를 시작하지 않았습니다. Jarvis는 격리 가능한 환경에서 위 실제 명령과 저장소 전체 게이트를 실행해야 합니다.

별도 환경 지시의 Python/watch: 이미 설치된 `python3 --version`은 Python 3.14.6으로 3.10+ 조건을 충족합니다. watch 가이드를 읽고 `python3 -B <local path> --help` exit 0 확인. 영상 입력이 없어서 영상 분석은 하지 않았고 인터프리터/설정 추가 설치는 하지 않았습니다.

## 사용 스킬·사실 상태·인계

사용 스킬: 없음 — Codex 레인(Skill 호출 도구 없음). 다음 가이드는 파일을 읽어 적용했습니다.

- security-audit(가이드 모드): 세대 경계·SMS 개인정보 취급·실행 격리 조건 적용. `~/.codex/skills/security-audit/SKILL.md` Universal execution safety의 “If every control cannot be enforced, do not execute target code” 때문에 무격리 실행하지 않음.
- 저장소 react-native-development·test-automation: 기존 화면/훅 패턴, 행동 테스트·타이머 정리 기준 적용.
- 저장소 verification-loop·verification-before-completion: 실행 결과와 정적 검토를 분리하고 PASS 주장 금지.
- blast-radius·typescript-best-practices: 소비자 계약·정적 effect 순서·엄격 타입 대조.
- watch: 이미 있는 Python으로 CLI 도움말 실행만 확인(본 작업과 별도 환경 지시).

사실: 작업 트리에 구현/테스트 작성, diff 검사 통과, 실행 격리 실패. 추정: 네이티브 race 방어의 실제 기기 효과. 확인 필요: 타입·린트·테스트·Kotlin 컴파일과 Activity 중첩 경쟁 검증.

기존 실패: 판별 불가 — baseline 테스트 미실행. 기존 QA REPORT에도 같은 OS 격리 차단이 기록되어 있습니다. 이번 exit 71을 제품 테스트 실패로 분류하지 않았습니다.

검증: git diff --check exit 0. Jest(전/후)·tsc·ESLint·Gradle은 위 명령으로 시도했으나 모두 exit 71로 BLOCKED. 기기/E2E/커버리지 검증 없음.
위험·영향 범위: Android 가입 SMS 자동 입력·재전송·수신 세대 및 공통 OTP 추출 결과. 변경이 잘못되면 수신 누락, 과거 코드 적용 또는 요청 타이밍이 달라질 수 있습니다. 네이티브 변경은 새 바이너리에 포함해야 하며, Play 서비스 Task 준비 완료·다중 동의 Activity 결과 분리는 미검증입니다.
되돌리는 법: 시작 트리가 clean이었으므로 다음 명령으로 이번 코드 변경 6파일을 기준 HEAD로 복원하고, 신규 보고서만 제거하면 됩니다(실행하지 않음): `git restore --source=6461a397d04f0ac691c8b7bbdd3b61e1255e3218 -- src/screens/auth/SignupStep1Screen.tsx src/hooks/useSmsUserConsent.ts src/services/auth/smsUserConsent.ts src/screens/auth/__tests__/SignupStep1Screen.smsConsent.test.tsx src/services/auth/__tests__/smsUserConsent.test.ts modules/sms-user-consent/android/src/main/java/expo/modules/smsuserconsent/SmsUserConsentModule.kt`; `rm dev/active/fix-378-fix1/REPORT.md`.

Jarvis 필요 작업: 격리 가능한 레인에서 명령 재실행 및 네이티브 경쟁 검증, diff 검토 후 커밋. 영환님의 추가 제품 결정이 있어야 진행할 구현 작업은 없습니다.
