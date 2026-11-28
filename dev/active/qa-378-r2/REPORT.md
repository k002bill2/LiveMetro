판정: **조건부 PASS — FIX1의 지정 보완은 확인됐으나, C2와 스레드 간 경쟁은 추가 검증이 필요합니다.**

아래는 `dev/active/qa-378-r2/REPORT.md` 본문입니다. 읽기 전용 샌드박스로 파일 저장은 수행하지 못했습니다.

# #378 FIX1 독립 QA 재검토

대상 HEAD: `c22d9b65d8a54c2ac727682f125d2aaa72cfc880`  
기준: `0f233ca` / 검토 커밋: `72ec6ee`, `99c0b6e`

단일 에이전트로 정적 검토했습니다. 루트 `REVIEW.md`는 없었습니다. 코드·설정·테스트·문서 변경, 커밋, 외부 발신은 하지 않았습니다.

## 수행 상태

- [x] 이전 F1·C1·C2·T1·T2 대조
- [x] 발송 effect 재실행·실행 순서·상태 정리 검토
- [x] Kotlin 세대 처리와 남은 경쟁 검토
- [x] OTP 추출 경계·테스트 품질 검토
- [x] 재전송 UX 의견 작성
- [x] 최종 diff·작업 트리 확인
- [ ] BLOCKED: REPORT.md 저장 — 세션 파일시스템이 읽기 전용
- [ ] BLOCKED: 추가 런타임 검증 — 실행 격리 사전 점검 실패. 기기·에뮬레이터·adb·Metro·gradle·prebuild는 지시대로 사용하지 않음

## 수용 기준과 이전 지적

아래 결과는 **독립 정적 판단**입니다. BRIEF의 Jest 6946 PASS·RED 12개·기기 r3 PASS는 제공 정보이며 이번 실행의 재현 결과가 아닙니다.

| 항목 | 결과 | 근거 |
|---|---|---|
| F1: 첫 발송 전 수신 시작·조기 코드 보관 | 해소 | 화면 `:167–175, 192–244`, 훅 `:25–39`. 수신 effect가 발송 effect보다 앞서며, 조기 코드는 성공 후 적용 |
| C1: 이전 start 실패가 새 receiver 해제 | 해소 — 기존 순차 시나리오 기준 | Kotlin `:56–57, 82–85, 132–135`. B 시작 후 도착한 A 실패는 세대 불일치로 폐기 |
| C2: 취소된 동의 결과의 새 세션 전달 | 부분 | Kotlin `:34–38, 123–135`. B가 수신 대기 중이면 A 결과 폐기. B 동의 Activity까지 실행된 경우에는 결과 원본 구분 불가 |
| T1: verifying 중 SMS 무시 테스트 | 해소 | 화면 테스트 `:206–217`. 검증 중과 검증 Promise 완료 후 모두 기존 코드 유지 단언 |
| T2: 다중 후보 추출 정밀도 | 해소 — 지정 계약·사례 기준 | 래퍼 `:46–65`, 래퍼 테스트 `:17–28`. 최근접 거리·키워드 뒤 우선·키워드 없으면 첫 후보 구현. 단어·URL 경계는 아래 E1 |
| 일반 부모 리렌더에서 발송 중복 방지 | 정적 확인 | AuthContext `:457–482`의 빈 의존성 `useCallback`, 화면 `:235` |
| 실패·뒤로가기·언마운트 정리 | 정적 확인 | 화면 `:220–234, 334–344`, 훅 `:35–38` |
| 거부 후 재전송 정책 | UX 의견만 | 실제 타이머는 180초가 아닌 **168초**: 화면 `:68, 635–638` |

파일 약칭:

- 화면: `src/screens/auth/SignupStep1Screen.tsx`
- 훅: `src/hooks/useSmsUserConsent.ts`
- 래퍼: `src/services/auth/smsUserConsent.ts`
- Kotlin: `modules/sms-user-consent/android/src/main/java/expo/modules/smsuserconsent/SmsUserConsentModule.kt`
- 화면 테스트: `src/screens/auth/__tests__/SignupStep1Screen.smsConsent.test.tsx`
- 래퍼 테스트: `src/services/auth/__tests__/smsUserConsent.test.ts`

## 발송 effect 검토

### 중복 발송 경로

현재 `requestPhoneVerification`은 `AuthContext.tsx:457–482`의 `useCallback(..., [])`입니다. Context 값 객체나 부모가 다시 렌더돼도 이 함수 참조는 유지되므로, 일반 리렌더만으로 화면의 발송 effect가 재실행되지는 않습니다. 전화번호도 `otpRequest.phone`에 스냅샷으로 보관됩니다.

`App.tsx:116–134`, `index.js`와 Expo의 `withDevTools.tsx:18–22`에서 StrictMode 래핑은 발견하지 못했습니다. 또한 현재 초기 마운트에서는 `otpRequest === null`이므로, StrictMode를 추가하더라도 **초기 마운트 추가 effect 실행만으로 클릭 후 SMS가 두 번 발송된다고 볼 수 없습니다**. StrictMode의 추가 setup/cleanup은 개발용 검사입니다. [React 공식 문서](https://react.dev/reference/react/StrictMode)

다만 요청 진행 중 함수 참조가 변경되면 다음 경로는 존재합니다.

1. 첫 발송 effect가 요청 A를 시작합니다.
2. 함수 참조 변경으로 cleanup이 A의 `cancelled=true`를 설정합니다.
3. 새 effect가 같은 `otpRequest`로 요청 B를 실제 호출합니다.
4. A의 결과·오류·finally만 무시되고, 이미 시작한 A 발송은 취소되지 않습니다.

근거: 화면 `:212–235`. 현재 공급자에서는 이 참조 변경 경로를 찾지 못했으므로 현행 중복 발송 결함으로 판정하지 않습니다. 관련 테스트도 안정된 mock 함수만 사용하여 참조 변경은 검사하지 않습니다(`화면 테스트:27–31`).

### 수신 시작 → 발송 순서

`useSmsUserConsent` 호출(`화면:200`)이 발송 effect 선언(`:203`)보다 앞에 있고, 훅 내부의 수신 시작도 passive effect입니다(`훅:25–39`).

설치된 RN renderer는 effect를 선언 순으로 연결하고 순회합니다.

- `ReactFabric-dev.js:6519–6531`: effect 목록 추가
- `ReactFabric-dev.js:10550–10558, 10603–10604`: 첫 effect부터 순회

화면 테스트 `:139–149, 220–234`는 최초 요청·재전송 모두 `start < request` 호출 순서를 단언합니다. 훅을 발송 effect 아래로 옮기는 회귀를 검출할 수 있습니다.

이는 **native.start 호출 순서**를 보장합니다. Play 서비스 Task의 성공 완료까지 기다리는 구조는 아닙니다(`Kotlin:80–86`). Google도 수신 시작 후 SMS 요청 순서를 안내합니다. [Google 공식 문서](https://developers.google.com/identity/sms-retriever/user-consent/request)

### 상태 정리

- 요청 실패: 수신 비활성화·보관 코드 제거 후 finally에서 요청 상태와 requesting 해제(`화면:220–230`).
- 뒤로가기: 세 상태와 `otpRequest`를 명시적으로 정리(`:334–338`).
- 언마운트: 훅 cleanup으로 구독 중단, 발송 cleanup으로 늦은 응답 무시. 소멸할 컴포넌트의 state를 별도로 초기화할 필요는 없습니다.
- verifier 부재 분기: 수신·요청·requesting 해제(`:205–210`). `pendingSmsCode` 명시적 초기화는 없지만 요청 시작 시 이미 제거하므로(`:169`) 현행 경로의 잔류 결함은 확인하지 못했습니다.

## Kotlin 잔여 경쟁 — needs_validation

### C2: 겹친 동의 결과의 원본 세션 구분

정적 재현 조건:

1. A 동의 Activity 결과를 보류합니다.
2. stop → start B를 수행합니다.
3. B SMS도 수신하여 B 동의 Activity를 실행합니다.
4. 그 뒤 A 결과를 전달합니다.

B 실행 시 `pendingConsentGeneration`은 B 세대로 덮입니다(`:124`). A 결과에도 같은 requestCode `37801`이 사용되므로, 결과 처리기는 B 세대를 읽어 검사를 통과하고 A 내용을 현재 리스너로 전달할 수 있습니다(`:35–42`). 이어지는 B 결과는 pending이 `-1`이어서 폐기될 수 있습니다.

기대: 취소된 A 결과는 B에 전달되지 않아야 합니다.  
영향: 과거 코드 입력 또는 현재 동의 결과 유실 가능성입니다. Firebase 검증 우회 근거는 없습니다.

**현재 단일 화면 흐름에서 두 Activity 결과가 이 순서로 겹칠 수 있는지는 미검증입니다. 확정 결함·등급으로 세지 않습니다.**

### 세대 검사와 변경의 스레드 간 원자성

`start()`의 `stop()` → `gen` 캡처 순서(`:56–57`)와 동의 실행 전 pending 기록(`:124–125`)은 순차 실행 관점에서 적절합니다.

그러나 세대·receiver 상태를 보호하는 동기화나 공통 큐 직렬화는 없습니다. Expo의 동기 `Function`은 JS 호출 스레드에서 실행되고, 기본 Task 실패 리스너와 scheduler가 null인 receiver는 메인 스레드에서 실행됩니다. [Expo](https://docs.expo.dev/modules/module-api/), [Google Task](https://developers.google.com/android/reference/com/google/android/gms/tasks/Task), [Android Context](https://developer.android.com/reference/android/content/Context)

따라서 다음은 남은 경쟁 가설입니다.

1. A 실패 콜백이 `gen == generation` 검사를 통과합니다(`:83`).
2. JS 스레드에서 B를 시작하여 receiver를 교체합니다.
3. A가 공용 `unregister()`를 실행해 B receiver를 해제합니다(`:84`).

receiver의 검사→해제(`:91–97`)에도 같은 형태가 있고, `launchConsent` 검사(`:107`)와 pending 기록(`:124`) 사이에도 stop이 끼어들 가능성을 검토해야 합니다.

정적 세대 비교만으로 스레드 안전까지 보장하지 않습니다. 결정적 스케줄 주입 검증을 하지 못했으므로 **needs_validation**이며, 기존 C1 순차 시나리오 해소와 구분합니다.

## 추출 경계와 결함

다음 반환값은 **소스에서 도출한 정적 결과**이며 실행 결과가 아닙니다.

| 입력 | 반환 | 판단 |
|---|---|---|
| `123456 code 654321` | `654321` | 같은 거리이면 키워드 뒤 우선 |
| `123456 code far away 654321` | `123456` | 방향보다 거리 우선 |
| `123456 code 654321 code 987654` | `654321` | 여러 키워드·같은 방향까지 동률이면 먼저 선택된 후보 유지 |
| `123456 barcode 654321` | `654321` | `barcode` 내부를 키워드로 오인 |
| `123456 encode 654321` | `654321` | `encode` 내부를 키워드로 오인 |
| `123456 https://example.com/code/654321` | `654321` | URL 경로의 `code`도 키워드로 취급 |

### [P3] E1 — 단어·URL 내부의 code가 OTP 선택을 바꿈

재현 절차:

1. `extractOtpCode('123456 barcode 654321')`를 호출합니다.
2. 반환값을 확인합니다.

기대: 독립된 인증 키워드가 없으므로 첫 후보 `123456`을 유지합니다.  
실제: `/인증\s*번호|code|코드/gi`가 `barcode` 내부를 매치하고 가까운 `654321`을 선택합니다.  
영향: 혼합 문구에서 잘못된 번호를 자동 입력할 수 있으며 수동 수정이 필요합니다. 실제 발송 템플릿에서 발생한다는 증거는 없습니다. BRIEF의 추출 정밀도 P3 범주로 분류했습니다.  
증거: `래퍼:47–61`, `래퍼 테스트:17–28`. 단어 일부·URL 사례 테스트는 없습니다.

권고: 제품이 인정하는 영문 키워드 경계와 URL 처리 정책을 정한 뒤 회귀 사례로 고정하십시오. QA는 수정하지 않았습니다.

## 재전송 UX 의견

현재 타이머는 **168초(2분 48초)**입니다. 거부 후 자동 재시작하지 않고 수동 입력을 유지하는 정책은 수용 가능합니다. 반복 동의 창을 피하고 명시적인 거부를 존중하는 방향입니다.

다만 수동 입력할 문자를 찾지 못한 사용자는 타이머가 끝날 때까지 자동 입력을 재시도할 수 없습니다. “문자의 인증번호를 직접 입력해 주세요”와 재전송 가능 시점을 안내하는 개선을 권고합니다. 요청대로 결함으로 판정하지 않습니다.

## 검증 명령과 결과

| 직접 실행한 명령 | 결과 |
|---|---|
| `git rev-parse HEAD` | `c22d9b65d8a54c2ac727682f125d2aaa72cfc880` |
| `git diff --check` | exit 0, 출력 없음 |
| `git diff --check 0f233ca..HEAD` | exit 0, 출력 없음 |
| `git status --short --untracked-files=all` | 시작·종료 모두 빈 출력 |
| `sandbox-exec -p '(version 1)(deny default)(allow process-exec)(allow file-read*)(allow sysctl-read)' /usr/bin/true` | exit 71: `sandbox_apply: Operation not permitted` |
| `python3 --version` | Python 3.14.6 — 3.10+ 충족 |
| `python3 -B <local path> --help` | exit 0. 영상 입력·다운로드·설치 없음 |

Jest·tsc·eslint·전체 게이트는 BRIEF의 재실행 불필요 지시대로 재실행하지 않았습니다. 추가 대상 코드 실행은 격리 사전 점검 실패 후 진행하지 않았습니다.

`security-audit`의 [Universal execution safety](<local path>)는 “If every control cannot be enforced, do not execute target code”를 요구합니다. 이번 실행에서는 추가 OS 격리 적용이 거부되어 무격리 실행으로 우회하지 않았습니다.

## 사용 스킬·미검증·인계

사용 스킬: **없음 — Codex 레인, Skill 호출 도구 없음.** 다음 가이드를 파일로 읽어 적용했습니다.

- `security-audit`: 가이드 모드, 경쟁·증거 수준·실행 안전 경계
- `principle-test-behavior-not-implementation`: 테스트가 검증하는 동작과 mock 한계 구분
- `principle-prove-it-works`: 직접 관찰·정적 판단·제공 정보 구분
- 저장소 `test-automation`: 기존 테스트 계약 대조
- `watch`: 별도 환경 지시에 따라 Python·CLI 도움말 확인

미검증: C2의 겹친 Activity 결과 도달 가능성, Kotlin 스레드 경쟁 재현, 추가 경계 입력의 실제 실행. 기기·네이티브 실행은 금지 범위입니다.

Jarvis 인계: C2와 스레드 경쟁의 검증 또는 잔여 위험 수용을 기록해야 무조건 PASS로 전환할 수 있습니다. E1은 추출 경계 정책 보완 대상으로 남깁니다. 사용자에게 추가로 필요한 입력은 없습니다.

검증: 위 Git 검사 exit 0, 작업 트리 변경 없음. 정적 검토 완료. 추가 런타임 검증과 REPORT 파일 저장은 BLOCKED입니다.  
위험·영향 범위: Android 가입 SMS 자동 입력·재전송에서 과거 결과 전달, 수신 중단, 혼합 문구 오추출 가능성이 남습니다. 인증 우회는 확인하지 않았습니다.  
되돌리는 법: 해당 없음 — 이번 QA에서 파일·설정·커밋을 변경하지 않았습니다.

CHANGED FILES:
- 없음 — `REPORT.md`는 저장하지 못했으며 위 본문으로 제출합니다.
