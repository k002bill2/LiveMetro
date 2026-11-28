# REPORT — dr-auth (로그인 · 회원가입 1/3 · 2/3 · 3/3)

기준: design/refresh-20261129 @ 3a248c40 → 브랜치 design/dr-auth (push 안 함)

## 아트보드별 상태
| # | 아트보드 | 대상 파일 | 상태 | 커밋 |
|---|---|---|---|---|
| 6 | 로그인 | AuthScreen.tsx, components/auth/{LoginHero,FaceIDButton,SocialButton,AppleSignInButton,OrDivider,TermsFooter}.tsx | 완료 | 909ae762 |
| 7~9 공용 | 회원가입 헤더 | components/auth/SignupHeader.tsx | 완료 | eebf5237 |
| 7 | 회원가입 1/3 본인 인증 | SignupStep1Screen.tsx (스타일·JSX만, 상단 훅/핸들러 위치 불변) | 완료 | b4b07ea2 |
| 9 | 회원가입 3/3 완료 | SignupStep3Screen.tsx | 완료 | 5c60c034 |
| 8 | 회원가입 2/3 계정 | SignupStep2Screen.tsx + SignUpScreen.tsx(같은 시각 언어) | 완료 | f26b559a |
| 6 보조 | 이메일 로그인 | EmailLoginScreen.tsx (06과 같은 시각 언어: 44pt 뒤로, title2, 48px 입력·CTA) | 완료 | 303fd04b |

### 주요 시각 변경
- 06: 히어로를 평면 page 톤(bgSubtlePage)+디자인 경로 5개·역 노드 4개·48px 배지로 교체(방사 그라디언트·펄스 핀 제거). 버튼 전부 48px/r12, 이메일=bgSubtle 채움(테두리 제거), 소셜 버튼 텍스트 전용, Apple 변형은 labelStrong/bgBase로 다크 반전, 구분선 lineNormal 1px, 약관 링크 labelNeutral 밑줄, 하단 spacer로 약관을 화면 하단에 고정. 제목 title2, 리드 body2.
- 헤더(07~09): 투명 44pt 뒤로 버튼(labelNeutral), 세그먼트 4px 간격·미완료 lineNormal, 카운터 caption2 600.
- 07: STEP 캡션·제목·라벨 위계, 통신사 칩 44px/lineNormal, 입력칸 48px, NICE 노트+CTA 하단 고정, CTA 48px/r12.
- 08: 입력 48px, 강도 바 하드코딩 색 → status 토큰, 일치 표시 체크 아이콘, 약관 카드(bgSubtle 헤더·22px 원형 체크·44pt 화살표 터치 영역), CTA 하단 고정.
- 09: 128px primaryBg 링+80px primaryNormal 코어, 프로필 카드 bgSubtlePage, "지금" 배지 primaryBg, 보너스 노트 primaryBg, CTA 하단 고정(그림자·그라디언트 제거).

## 서브에이전트 (worker, isolation: worktree)
| 에이전트 | 범위 | 결과 | 통합 |
|---|---|---|---|
| A | 07 SignupStep1Screen | 커밋 3e822537, 게이트 EXIT=0(jest 47/47, 심링크 우회) | cherry-pick → b4b07ea2 |
| B | 08 SignupStep2Screen·SignUpScreen | 커밋 2b25b321, 게이트 EXIT=0(jest 16/16) | cherry-pick → f26b559a |
| C | 09 SignupStep3Screen | 커밋 b6da7dce, 게이트 EXIT=0(jest 12/12) | cherry-pick → 5c60c034 |
통합 후 메인이 아래 게이트를 다시 실행함. 서브에이전트 worktree(.claude/worktrees/agent-*)는 남아 있음 — 정리는 Jarvis 판단.

## 게이트 (통합 브랜치, 메인 직접 실행, 로그: dev/active/dr-auth/logs/*-final.log)
- `npx tsc --noEmit -p .` → EXIT=0
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 13개 파일>` → EXIT=0
- `npx jest src/screens/auth/__tests__ src/components/auth/__tests__ --watchman=false --maxWorkers=2` → EXIT=0, 14 suites / 153 tests 통과
- `node scripts/lint-typography.cjs <변경 파일>` → EXIT=0
- `git diff 3a248c40 --stat -- src/services src/hooks src/models src/navigation src/styles src/components/common src/components/design App.tsx` → 비어 있음
- 주의: 중첩 worktree에 node_modules가 없어 jest가 `Could not locate module lucide-react-native`로 실패 → 상위 체크아웃 node_modules로 가는 **임시 심링크**(gitignored)를 만들어 실행 후 삭제. npm install 하지 않음.
- 기능 불변 점검: Step1/2/3·SignUp·AuthScreen diff에서 onPress·navigation·훅·setState·testID·accessibility 줄의 삭제는 재배치(같은 값 재추가)뿐임을 grep으로 확인. 기존 테스트 파일 수정 0건.

## 디자인에만 있는 요소(미구현)
- 06: 「처음이신가요? 회원가입」 링크(AuthScreen에 없음 — EmailLoginScreen에만 있음). 약관 문구는 기존 3줄 구조(문구/링크 행/문구) 유지 — 디자인은 2줄 단일 문단.
- 06 **다크 모드 불일치(미해결)**: Apple 공식 버튼(AppleSignInButton, 네이티브)이 BLACK 고정 — 06-dark PNG는 흰 버튼. isDark일 때 WHITE + key 재마운트로 바꾸면 되지만 useTheme가 Provider 없이 throw해 AppleSignInButton.test.tsx에 themeContext mock 추가가 필요(동작 외 테스트 변경)해 보류. 높이 48·r12만 맞춤.
- 07: OTP 단계의 「010-…로 전송됨+타이머」 파란 노트, 「인증번호가 오지 않았나요?」, OTP 단계 STEP 캡션/NICE 노트. 리드·안내문 강제 줄바꿈('\n')은 카피 불변으로 유지.
- 08: 「비밀번호가 일치해요.」 문구, Step2의 「이미 계정이 있으신가요? 로그인」 링크. 만 14세 행 화살표는 testID 유지 위해 남김.
- 09: 체크리스트 행 탭 이동(Onb2~4), 보조 링크의 홈 이동(현재 둘 다 Onboarding).

## 공통 변경 요청
1. `jest.config.js` moduleNameMapper의 lucide-react-native가 `<rootDir>/node_modules/...` 고정 경로 → 중첩 worktree에서 jest 게이트 항상 실패. require.resolve 기반으로 바꾸길 제안(모든 dr-* 레인 공통 이슈).
2. 타입 스케일에 13/15px 단계 없음(디자인 리드·입력 15, 라벨·칩 13) — 레인들이 fontSize 숫자로 근사 중.

## 토큰 교체 후보 (통합 후 Jarvis 교체)
- accentText(다크 #6FA8FF): SignupStep1Screen.tsx:321(STEP 캡션), :368(선택 통신사 라벨); SignupStep2Screen.tsx:445·SignUpScreen.tsx:466("(필수)"), SignUpScreen 로그인 링크(:534 부근); SignupStep3Screen.tsx:340·:358("지금"·보너스) — 현재 primaryNormal.
- positiveText: SignupStep2Screen.tsx:65·:345·:375, SignUpScreen.tsx:549·:366·:396, SignupStep3Screen.tsx:285 — 현재 statusPositive.
- positiveBg: SignupStep3Screen.tsx:280 — 기존 rgba 유지.
- primaryBg: SignupStep1Screen.tsx:359 선택 칩 배경 — 기존 isDark rgba 삼항 유지(상단 선언부 변경 회피, SMS 브랜치 충돌 방지).
- 다크 page 톤(#0F1115): LoginHero.tsx 히어로 배경, SignupStep3Screen.tsx:248 — 현재 bgSubtlePage(#14191E).
- radius 6: SignupStep3Screen.tsx:501·:558 — 현재 r4(8).

## 검증 / 위험 / 되돌리기
검증: 위 게이트 4종 + 가드 diff를 통합 브랜치에서 fresh 실행(EXIT=0). 실기기·시뮬레이터 렌더 비교와 Codex 리뷰(/codex:review)는 하지 않음 — PNG 대비는 코드 수치(높이·radius·토큰) 대조로만 확인.
위험·영향 범위: 인증 진입 화면 4종 + SignUp·EmailLogin 화면의 겉모습. 기능 로직은 불변이나 ① Apple(SocialButton 'apple' 변형)·Google 버튼 아이콘 제거, ② 07 선택 칩 테두리 2px→1px(선택 상태는 색+굵기+accessibilityState로 구분), ③ 08 비활성 CTA 글자 labelDisabled(의도된 비활성 표시) — 실기기에서 대비 확인 필요.
되돌리는 법: `git revert 303fd04b f26b559a 5c60c034 b4b07ea2 eebf5237 909ae762` (또는 브랜치를 3a248c40으로 되돌림).

사용 스킬: 없음 — 45분 시간 예산으로 스킬 로드 생략, verification 규칙은 게이트 fresh 실행으로 대체.
테스트: 해당 없음 — 순수 시각 변경(새 동작 없음). 기존 153개 테스트 무수정 통과로 회귀 확인.
기존 실패: 없음(중첩 worktree node_modules 부재로 인한 jest 모듈 해석 실패는 환경 문제, 심링크로 우회).
선택: ★서브에이전트 3분할(07·08·09) + 메인이 06·공용 헤더(SignupHeader는 07~09가 공유해 단일 소유자 필요).
