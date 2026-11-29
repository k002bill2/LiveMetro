판정: PASS_WITH_NOTES

# REPORT — sec-dr2: 디자인 2차 인증·온보딩 변경 읽기 전용 보안 리뷰

- 대상: `git diff 86477c39..70006816 -- src/screens/auth src/components/auth src/screens/onboarding src/screens/settings/LegalDocumentScreen.tsx src/components/settings/LegalDocumentScreen.tsx`
- 대상 커밋(5): f082f2e0(auth 08) · 236c0c17 / 3adbd30f(onboarding 12) · fc28ae1f(onboarding 13) · 1e216e75(settings 37/38)
- 변경 파일 7개(+189/−52). `src/components/auth`·`src/screens/settings/LegalDocumentScreen.tsx`는 diff 없음(후자는 파일 자체가 없음 — 실제 화면은 `src/components/settings/LegalDocumentScreen.tsx`).
- 모드: 읽기 전용 소스 리뷰(가이드 모드). 대상 코드 실행·외부 호출·push 없음. 커밋하지 않음.

요약: 브리프 확인 항목 1~5 모두 충족(확인됨). 신뢰 경계를 넘는 새 취약점 없음. 비고 3건은 보안 차단 사유가 아니다 — 1건은 이번 diff의 UX 비고, 2건은 diff 이전부터 있던 문제(pre_existing)라 별건 처리 권고.

## 파일별 확인 표

| 파일 | 변경 내용 | 인증·제출·검증·가드 | 입력 속성 | 외부 URL | 결과 |
|---|---|---|---|---|---|
| `src/screens/auth/SignupStep2Screen.tsx` | CTA 문구·a11yLabel 「동의하고 계속하기」→「가입하고 시작하기」, 「비밀번호가 일치해요.」 캡션 추가, `matchCaption` 스타일 | 불변 — `canSubmit`(L131-132)·`handleSubmit`(L145-)·`passwordsMatch`(L115)·`emailFormValid` 미변경. 캡션은 기존 `passwordsMatch` 읽기만 함 | 불변 — 두 입력의 `secureTextEntry`·`textContentType`·`autoComplete`(L299-301, L368-369) diff 없음 | 없음 | 확인됨 PASS |
| `src/screens/auth/__tests__/SignupStep2Screen.test.tsx` | 캡션·CTA 문구 테스트 2건 추가 | 해당 없음 | 해당 없음 | 없음 | PASS |
| `src/screens/auth/otpInput.ts` | diff 없음 | — | — | — | 확인됨 불변 |
| `src/services/**` | diff 없음(`git diff --quiet` exit 0) | — | — | — | 확인됨 불변 |
| `src/components/settings/LegalDocumentScreen.tsx` | 하단 안내를 `TouchableOpacity`로 감싸 `navigation.navigate('Help')`, Mail 아이콘, 이메일·라벨 상수화 | 새 핸들러 1개 = 기존 SettingsStack `Help` 라우트(`SettingsNavigator.tsx:121`) | 해당 없음 | 없음 — `Linking`·`openURL`·`mailto`·`http` 추가 0건. `privacy@livemetro.kr`은 표시 텍스트로만 남음 | 확인됨 PASS |
| `src/screens/onboarding/CommuteRouteScreen.tsx` | 아이콘 타일·배지 위치·하단 바 safe-area·요약 문구 위치 이동 | 불변 — `openStationPicker`·`disabled` 가드·`commute-next` 핸들러 diff 없음 | 해당 없음 | 없음 | PASS |
| `src/screens/onboarding/NotificationPermissionScreen.tsx` | 「STEP 4 / 5」 eyebrow 텍스트 추가 | 불변 — 권한 요청·네비게이션 diff 없음 | 해당 없음 | 없음 | PASS |
| onboarding `__tests__` 2개 | 하단 inset·eyebrow 테스트 | 해당 없음 | 해당 없음 | 없음 | PASS |

diff 안의 +/− 줄에서 `secureTextEntry|autoComplete|textContentType|keyboardType|maxLength|canSubmit|handleSubmit|navigate|signIn|markTerms|Linking|openURL|http`를 grep하면 `+ navigation.navigate('Help');` 1건뿐이다.

## 브리프 확인 항목별 판단

1. **인증 호출·제출 조건·검증·에러 분기·가드 불변 — 확인됨.** SignupStep2의 diff 2개 hunk는 JSX 표시(캡션)와 문자열 2곳(CTA 텍스트·a11yLabel)뿐이다. `onPress={handleSubmit}`·`disabled={!canSubmit}`는 문맥 줄로 그대로 있다. `linkEmailToCurrentUser`·`markTermsAgreed`·`navigate('SignupStep3')` 경로도 diff 밖이다.
2. **입력 속성·otpInput.ts·서비스 계층 불변 — 확인됨.** 위 표와 grep 결과가 근거다.
3. **동의·고지 의미 — 확인됨, 문제없음.** 같은 화면에 `agreements-box`(전체 동의 + (필수) 이용약관·개인정보·연령 + (선택) 마케팅 체크박스, L392-)가 그대로 있다. `canSubmit`은 `requiredAgreed`(L116)를 요구하고, `handleSubmit`도 L147-149에서 한 번 더 막는다. 그래서 동의는 체크박스로 명시적으로 받고, CTA는 동의가 끝난 뒤에만 켜진다. 「동의하고 계속하기」는 "버튼 누름 = 동의"로 읽힐 여지가 있었는데, 새 문구는 그 함의를 뺐을 뿐 동의 사실을 가리지 않는다. 오히려 묵시적 동의라는 모호함이 줄었다. 버튼 누름 시 `markTermsAgreed()`가 기록되는 동작은 이전과 같다.
4. **「비밀번호가 일치해요.」 값 노출 — 확인됨, 노출 없음.** 고정 문자열 리터럴이다. 비밀번호와 확인 입력값을 보간하지 않고, `accessibilityLabel`도 없어 스크린리더는 같은 고정 문구만 읽는다. 사용자 본인이 입력한 두 값의 일치 여부만 알려 주므로 새로운 정보 경계를 넘지 않는다(기존 `password-confirm-match` 체크 아이콘과 같은 정보).
5. **Legal 화면 링크 = 내부 라우트 — 확인됨.** `navigation.navigate('Help')`의 `Help`는 `SettingsStackParamList`(`src/navigation/types.ts:45`)에 등록된 화면이다. `LegalDocumentScreen`을 쓰는 곳은 `PrivacyPolicyScreen`·`TermsOfServiceScreen` 둘뿐이고, 둘 다 `SettingsNavigator`(L133-139)에만 등록돼 있어 `Help`를 항상 찾을 수 있다. 외부 URL·딥링크 호출은 없다.

## Risk Severity

- Critical 0 / High 0 / Medium 0 / Low 0 (보안 확인 결과)
- 비고 3건(N1 UX nit · N2·N3 pre_existing) — 이번 diff를 막을 사유 아님

## Identified Vulnerabilities

이번 diff에서 확인된 보안 취약점은 없다.

비고(보안 등급 아님):

- **[N1 · nit · 이번 diff] Legal → Help → 개인정보처리방침 왕복 시 스택 누적** — `추정`
  - 위치: `src/components/settings/LegalDocumentScreen.tsx:57-59`, `src/screens/settings/HelpScreen.tsx:119`
  - 근거: 프로젝트 CLAUDE.md 기준 React Navigation 7의 `navigate`는 push한다. Privacy → Help → Privacy … 를 반복하면 스택이 계속 쌓인다.
  - 영향: 신뢰 경계 없음. 뒤로가기가 길어지는 UX 문제일 뿐이다.
  - 권고(선택): `navigation.navigate('Help', undefined, { pop: true })` 또는 `popTo` 검토. 디자인 레인 범위 밖이라 별건으로 다룬다.
  - 검증: 기기에서 왕복 3회 후 뒤로가기 횟수 확인.
- **[N2 · pre_existing · diff 밖] 가입 화면 약관 「자세히 보기」가 no-op**
  - 위치: `src/screens/auth/SignupStep2Screen.tsx` L466-467 (`// TODO: route to terms detail screen — placeholder noop`, `onPress={() => undefined}`)
  - 영향: 가입 시점에 약관 전문을 열 수 없다. 정통망법·개인정보보호법상 "고지 후 동의"가 충분한지 법무 확인이 필요하다(`needs_validation` — 법적 판단은 소스로 확정할 수 없음).
  - 권고: 별건으로 `TermsOfService`/`PrivacyPolicy` 내용을 auth 스택에서 열 수 있는 라우트를 연결. 이번 「디자인만」 레인에서 고치면 기능 변경이 된다.
- **[N3 · pre_existing · diff 밖] 가입 에러 Alert에 원시 `err.message` 노출**
  - 위치: `src/screens/auth/SignupStep2Screen.tsx:168` handleSubmit catch (`const message = err instanceof Error ? err.message : …`)
  - 영향: Firebase 기술 에러 문자열이 사용자에게 그대로 보인다. 프로젝트 `error-handling.md`("기술 에러 문자열 노출 금지")와 어긋나는 정보 노출(CWE-209, Low 수준)이며, 새로 생긴 것이 아니다.
  - 권고: 별건으로 FirebaseError 코드를 사용자 친화 문구로 매핑.

## Security Remediation

이번 diff에 필요한 보안 수정은 없다. N1~N3은 디자인 레인 밖의 별건 후보다.

## Additional Recommendations

- N2는 출시 전 법무·정책 확인 항목으로 따로 추적할 것을 권한다.
- 다음 디자인 차수에서도 같은 gate grep(입력 속성·핸들러·`Linking`/`http`)을 diff에 돌리면 기능 불변을 빠르게 증명할 수 있다.

## 검증 / 위험·영향 범위 / 되돌리는 법

- 검증: 실행한 것 — `git diff --stat`·`git diff 86477c39..HEAD -- <5 paths>` 전문 정독, `git diff --stat 86477c39..HEAD -- src/services src/utils/otpInput.ts`(빈 결과), `git diff --quiet 86477c39..HEAD -- src/screens/auth/otpInput.ts src/services`(exit 0), diff +/− 줄 대상 민감 속성·핸들러·URL grep(`navigate('Help')` 1건), `grep -rln LegalDocumentScreen src`, `src/navigation`의 `Help`/`PrivacyPolicy`/`TermsOfService` 등록 grep, SignupStep2 L105-175·L355-490 정독. 실행하지 않은 것 — jest·tsc·lint·앱 실행(브리프가 대상 코드 실행을 금지함), 실기기 스크린리더 확인.
- 위험·영향 범위: 이번 산출물은 REPORT.md 1개 추가뿐이며 소스 변경이 없다. 판정이 틀렸다면 영향받는 곳은 가입 2단계 CTA·약관 동의 흐름(`SignupStep2Screen`)과 설정 > 약관/개인정보 하단 링크(`LegalDocumentScreen`)다.
- 되돌리는 법: 리뷰 산출물은 `dev/active/sec-dr2/REPORT.md` 삭제로 되돌린다(미커밋). 대상 변경을 되돌리려면 커밋 `f082f2e0`(auth)·`1e216e75`(legal)·`236c0c17`/`3adbd30f`/`fc28ae1f`(onboarding)를 `git revert`한다.

## 사용 스킬

- `security-audit`(가이드 모드) → 신뢰 경계 기준으로 판단. 새로운 경계 위반 없음. N2는 법적 판단이라 `needs_validation`으로, N3은 pre_existing으로 분리.
- `security-review-verification`: 미사용 — 이번 대상은 인증·인가 수정이 아니라 디자인 diff의 불변 확인이라서.

## 범위 밖·미검증

- 브리프 경로 밖의 diff 88개 파일(예: `src/navigation/RootNavigator.tsx`·`SettingsNavigator.tsx` 헤더 옵션)은 리뷰하지 않았다. 단, `Help` 라우트 등록을 확인하려고 navigation diff를 훑었고, 라우트 추가·삭제는 없었다.
- 테스트·타입체크 실행 결과는 레인 보고에 의존한다(이번 레인은 실행 금지).
- N1의 push 동작은 실행으로 확인하지 않았다(프로젝트 CLAUDE.md 기술에 근거한 `추정`).
