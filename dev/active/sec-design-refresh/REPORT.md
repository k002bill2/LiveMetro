판정: PASS_WITH_NOTES

# REPORT — sec-design-refresh: 인증 화면 디자인 변경 읽기 전용 보안 리뷰

- 대상: `git diff 0f233ca..20ef1702 -- src/screens/auth src/components/auth` (브랜치 `design/refresh-20261129` @ 20ef1702, detached worktree)
- 모드: 읽기 전용 정적 리뷰. 대상 코드는 실행하지 않았음(tsc·jest·앱 실행 없음). 외부 호출 없음. push 없음.
- 결론: 이번 diff에서 신뢰 경계를 넘는 변경은 0건입니다(확인됨). 인증 호출, 핸들러 연결, 입력 속성, 에러 분기, 네비게이션 가드, URL 모두 그대로입니다. 바뀐 것은 스타일·레이아웃·아이콘·색 토큰뿐입니다. 아래 비차단 메모 4건은 회귀가 아닙니다(기존 동작이거나 비보안 사항).

## Risk Severity

| 구분 | 건수 |
|---|---|
| Critical / High / Medium / Low | 0 / 0 / 0 / 0 |
| 비차단 메모 (기존·a11y·비보안) | 4 |

## Identified Vulnerabilities

없음 — 확인됨. 아래 방법으로 13개 파일 전부를 old(0f233ca)와 new(20ef1702)로 대조했습니다.

1. 동작 속성 다중집합 비교: 파일마다 `on*=`, `disabled`, `secureTextEntry`, `autoComplete`, `textContentType`, `keyboardType`, `maxLength`, `autoCapitalize`, `autoCorrect`, `editable`, `accessibilityLabel/State/Role`, `value`, `testID`의 (속성=값) 출현 횟수를 비교했습니다. 차이는 SignUpScreen·SignupStep2의 `testID="password-confirm-match"`가 같은 `View` 안에서 한 줄로 합쳐진 것 1건뿐이고, 의미는 같습니다.
2. 호출 비교: `signIn*/signUp*/sendPasswordReset*/perform*/verify*/confirm*`, `navigation.*`, `navigate/reset/replace/goBack`, `Linking.*`, `console.*`, `Alert.alert`, `fetch`, `*Service.*`, `setLoading/setSubmitting/setVerifying` 호출 횟수에 차이가 없습니다. URL 리터럴도 차이가 없습니다.
3. 맨 단어(bare) 횟수 비교: `secureTextEntry`, `onPress`, `onChangeText`, `onSubmitEditing`, `disabled`, `useEffect/useCallback/useState`, `await`, `console.`, `Linking`, `numberOfLines`, `display` 등 30개 단어를 셌습니다. 차이는 `hitSlop` 1→0 두 건(SignupHeader, EmailLoginScreen)뿐입니다(메모 N3).
4. 화면 6개의 `git diff -w` 전문을 직접 읽었습니다. 핸들러가 다른 요소로 옮겨진 경우는 없습니다. 추가된 것은 래퍼 `View`(headWrap·fields·footer·ctaWrap·spacer)와 style 배열뿐입니다.
5. 추가된 줄에서 `AIza|api_key|secret|token=|https?://|console.`을 grep한 결과 0건입니다.

### 파일별 확인 표

| 파일 | 변경 성격 | 보안 영향 | 근거 줄 (20ef1702) |
|---|---|---|---|
| src/components/auth/AppleSignInButton.tsx | cornerRadius 14→12, 높이 52→48 | 없음 | :71 `onPress={onPress}` 그대로. 네이티브 `AppleAuthenticationButton` 유지 |
| src/components/auth/FaceIDButton.tsx | 크기·그림자·폰트 토큰 | 없음 | :100 `onPress={onPress}`, :101 `disabled={loading}` 그대로 |
| src/components/auth/LoginHero.tsx | 장식 SVG 재작성, 그라디언트 제거 | 없음 | 상호작용 요소 없음. 입력·핸들러 0 |
| src/components/auth/OrDivider.tsx | 선 두께·색, typeStyle | 없음 | 표시 전용 |
| src/components/auth/SignupHeader.tsx | 뒤로 버튼 36→44pt, `hitSlop` 제거, 진행바 색 | 없음 | :43 `onPress={onBack}` 그대로. 라벨 "뒤로 가기" 유지 |
| src/components/auth/SocialButton.tsx | 아이콘 제거(텍스트만), 색 토큰, 높이 48 | 없음 | :76 `onPress`, :77 `disabled={isDisabled}`(= loading \|\| disabled) 그대로. 라벨 텍스트는 호출부 prop이라 그대로 |
| src/components/auth/TermsFooter.tsx | caption2(12pt, 기존과 같음), lineHeight 17→20, 링크 색 labelAlt→labelNeutral | 없음 (대비 오히려 상승) | :39 `onTermsPress`, :50 `onPrivacyPress`, role=link, 라벨 그대로 |
| src/screens/auth/AuthScreen.tsx | 타이포·간격, spacer, ScrollView 배경 | 없음 | :269 생체, :298/306/314 Apple/Google/Kakao, :324 익명, :279-280·:325 `disabled={busy}`, :339-340 `openExternal(TOS_URL/PRIVACY_URL)`. URL :47-48 그대로 |
| src/screens/auth/EmailLoginScreen.tsx | 입력 높이·색, 뒤로 버튼 44pt | 없음 | :191-194 email 속성, :208-210 `secureTextEntry`/password, :228-229 제출·`disabled={loading}`, :240-241 비밀번호 재설정·`disabled={loading}` |
| src/screens/auth/SignUpScreen.tsx | 필드 래퍼, 동의 박스 스타일, CheckBox 색 prop, strengthColor 토큰화 | 없음 | :320-322·:389-390 `secureTextEntry={!showPassword}`/newPassword, :413 `toggleAll`, :441 `toggleOne`, :501-502 `disabled={!canSubmit}` |
| src/screens/auth/SignupStep1Screen.tsx | 타이포·간격, ctaLg 스타일 | 없음 | :433-434·:504-505 OTP 요청 `disabled={!isInputComplete \|\| requesting}`, :555-559 OTP `maxLength={OTP_LENGTH + 1}`·`oneTimeCode`·`sms-otp`, :590-591 재전송 `disabled={secondsLeft > 0}`, :611-612 검증 `disabled={!isOtpComplete \|\| verifying}` |
| src/screens/auth/SignupStep2Screen.tsx | SignUpScreen과 같은 패턴 | 없음 | :299-301·:368-369 비밀번호 속성, :392/:420 동의 토글, :478-479 `disabled={!canSubmit}`. 제출 조건 `strength.score === 4`(:128 → `canSubmit` :131) 그대로 |
| src/screens/auth/SignupStep3Screen.tsx | 히어로·카드·보너스 재스타일, LinearGradient 제거, CTA 하단 고정 | 없음 | :385-386·:400-401 `handleCta`·`disabled={submitting}` 그대로. 문구 "출퇴근 설정하러 가기"·"나중에 할게요 · 홈으로" 그대로 |

### 범위 밖이지만 함께 확인한 파일 (전체 151파일 diff 중 인증·설정 관련)

| 파일 | 변경 성격 | 보안 영향 |
|---|---|---|
| src/navigation/RootNavigator.tsx | 탭바 높이·패딩·라벨 폰트만 | 없음. 인증 가드·라우트 분기 변경 없음 |
| jest.config.js | lucide moduleNameMapper를 `require.resolve`로 | 없음. dev 전용이고 런타임 영향 없음 |
| src/styles/modernTheme.ts, highContrastTokens.ts | 토큰 추가. dark `bgSubtlePage` 값만 변경 | 없음. 기존 label/bg 토큰 값은 그대로 |
| src/services/**, src/contexts, src/hooks, functions/, firestore.rules, package*.json, app.json, eas.json, .github | 변경 없음 | — |

### 브리프 확인 항목별 결과

1. 인증 로직 불변: 확인됨. 로그인(email), 회원가입(SignUp/Step1~3), 익명(`handleAnonymous`), 소셜(Apple/Google/Kakao), 생체(`handleBiometricLogin`), OTP(요청·검증·재전송), 비밀번호 재설정(`handleForgotPassword`) 호출과 연결된 요소·인자가 같습니다. reCAPTCHA(`components/auth/recaptcha/RecaptchaVerifierModal.tsx`)는 diff에 없습니다. 토큰·세션·credential 처리와 에러 분기는 모두 서비스 계층과 핸들러 본문에 있고, 둘 다 diff에 없습니다.
2. 입력 처리: 확인됨. `secureTextEntry`, `autoComplete`, `textContentType`, `keyboardType`, `maxLength`, `autoCapitalize`, OTP 셀 속성(`maxLength={OTP_LENGTH + 1}`, `oneTimeCode`, `sms-otp`) 모두 그대로입니다.
3. 정보 노출: 확인됨. 새 console 출력, 하드코딩 키·URL, 에러 원문 노출이 없습니다. TOS/PRIVACY URL(`https://livemetro.app/terms`, `/privacy`)도 그대로입니다.
4. UI 기만: 확인됨(위험 없음). 약관·동의 문구는 숨겨지거나 작아지지 않았습니다. 대비는 아래와 같습니다(WCAG 상대휘도 계산, 20ef1702 토큰 값 기준).
   - TermsFooter 본문 labelAlt/bgBase: 라이트 4.74, 다크 6.13
   - 링크 labelNeutral/bgBase: 라이트 11.71, 다크 13.38
   - 동의 행 labelNeutral/bgBase: 라이트 11.71, 다크 13.38
   - "(필수)" primaryNormal/bgBase: 라이트 4.83, 다크 4.82. 예전에는 labelAlt였고, 지금은 더 눈에 띕니다.

   버튼 문구·의미도 바뀌지 않았습니다. disabled/loading 연결(중복 제출 방지)은 위 표의 줄에서 모두 유지됩니다.
5. diff 범위: 확인됨. `git diff --quiet 0f233ca..20ef1702 -- src/screens/auth/otpInput.ts src/services/auth`의 exit 0은 변경 없음을 뜻합니다. 두 경로가 20ef1702에 실제로 있는 것도 `git ls-tree`로 확인했습니다.
6. 파일 수: 브리프에는 15파일로 적혀 있지만 실측은 13파일입니다(`--name-status` 결과 13건 모두 `M`, 추가·삭제·rename 없음). 사실만 적고 원인은 추정하지 않습니다.

## Security Remediation

필요 없음. 이번 diff가 만든 보안 결함이 없으므로 수정안이 없습니다.

## Additional Recommendations (비차단 메모)

- **N1 [기존(이번 diff 무관) · 비차단]** 가입 동의 행의 약관 "상세" 버튼이 아무 동작도 하지 않습니다.
  - 위치: `SignUpScreen.tsx:480`, `SignupStep2Screen.tsx:459` (`onPress={() => undefined}`, 기존 TODO)
  - 영향: 가입 흐름 안에서는 약관 본문을 열 수 없는 상태로 동의하게 됩니다. AuthScreen 하단의 TermsFooter에서는 열 수 있습니다. 이번 diff는 터치 영역(44×44) 스타일만 더했습니다.
  - 권고: 별건으로 `openExternal(TOS_URL/PRIVACY_URL)` 또는 약관 상세 화면을 연결하세요.
- **N2 [a11y·비보안]** 비활성 CTA 라벨 대비가 낮습니다.
  - 값: labelDisabled/bgSubtle = 라이트 1.65, 다크 2.83
  - WCAG 1.4.3은 비활성 컨트롤을 예외로 둡니다. `disabled={!canSubmit}` 연결은 그대로라 보안 영향은 없습니다.
- **N3 [a11y·비보안]** 뒤로 버튼(SignupHeader, EmailLoginScreen)의 `hitSlop` 8pt가 빠지고 명시적 44×44 박스로 바뀌었습니다.
  - 실효 터치 영역이 52→44pt로 줄었지만 최소 기준 44pt는 충족합니다.
  - 동작은 `onBack`/`goBack` 그대로입니다.
- **N4 [비보안]** 비밀번호 강도 3("양호")과 4("안전")가 같은 색(statusPositive)이 됐습니다.
  - 라벨 텍스트와 막대 수로는 구분됩니다.
  - 제출 게이트는 그대로입니다. SignUpScreen은 `canSubmit`(:111-114)에 `strength.score === 4`, `handleSubmit`(:143)에 `score < 4` 거부가 있습니다. SignupStep2는 비밀번호를 입력하면 `emailFormValid`(:128)의 `score === 4`가 `canSubmit`(:131-132)에 들어갑니다. 따라서 색이 같아져도 약한 비밀번호는 통과하지 못합니다.

## 검증 / 위험·영향 범위 / 되돌리는 법

- 검증: 실행한 것은 다음 다섯 가지입니다. 대상 코드 실행(tsc/jest/앱)과 실기기·시뮬레이터 렌더 확인은 하지 않았습니다(브리프가 정적 리뷰만 허용).
  - `git diff --stat`·`--name-status 0f233ca..20ef1702 -- src/screens/auth src/components/auth` → 13파일, 모두 M
  - old/new `git show`에서 동작 속성·호출·URL·맨 단어 출현 횟수 비교 → 차이는 testID 래핑 1건과 hitSlop 2건
  - 화면 6개와 컴포넌트 7개의 `git diff -w` 전문 열람
  - `git diff --quiet -- src/screens/auth/otpInput.ts src/services/auth` → exit 0
  - 토큰 대비 계산
- 위험·영향 범위: 이 판정이 틀렸다면 인증 6화면(AuthScreen, EmailLogin, SignUp, SignupStep1~3)의 로그인·가입·OTP·약관 링크 동작이 영향을 받습니다. 정적 비교의 사각지대는 두 곳입니다.
  - 스타일만으로 요소가 겹치거나 화면 밖으로 밀리는 렌더 레벨 문제(예: `marginTop:'auto'` 하단 고정 CTA가 키보드에 가려짐). 이것은 보안이 아니라 UX 문제이고, 독립 QA의 실기기 확인 영역입니다.
  - 핸들러 본문이 아닌 공통 모듈(`@/styles`)의 런타임 오류.
- 되돌리는 법: 이 리뷰는 REPORT.md 커밋 1개만 추가합니다. `git revert <이 커밋 SHA>`로 되돌리세요(SHA는 커밋 후 `git log -1 dev/active/sec-design-refresh/REPORT.md`로 확인). 소스는 변경하지 않았습니다.

사용 스킬: security-audit(가이드 모드) → 신뢰 경계 기준으로 인증 핸들러·입력 속성·정보 노출·UI 기만 4축을 점검했고, 이번 diff가 만든 경계 위반은 0건입니다. 6단계 전체 감사와 산출물 디렉터리는 브리프 범위가 아니라서 쓰지 않았습니다.

범위 밖·미검증:
- 실기기 렌더(키보드 위 CTA 가림, 다크 모드 실제 표시) — 실행 금지
- Kakao·Apple 브랜드 가이드 준수 여부(소셜 버튼 아이콘 제거, Apple 커스텀 버튼 색 반전) — 스토어 심사 사항이며 보안 아님
- 인증 핸들러 본문과 서비스 계층 자체의 기존 취약점 — 이번 diff 범위 밖이라 재감사하지 않음
- 151파일 전체 diff 중 인증과 무관한 화면 — 범위 밖
