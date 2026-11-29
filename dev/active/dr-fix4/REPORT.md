# REPORT — dr-fix4: 소셜 로그인 버튼 브랜드 로고 복원

## 변경
- 신규 `src/components/auth/BrandLogos.tsx` — GoogleLogo(4색 G, 브랜드 색 상수)·KakaoLogo(말풍선 #191919), react-native-svg, props: size
- `src/components/auth/SocialButton.tsx` — 라벨 왼쪽 20px 로고(google/kakao=SVG, apple=lucide Apple, 색=버튼 fg). 로고 래퍼는 accessibilityElementsHidden + no-hide-descendants. 높이·radius·색·gap·라벨·핸들러·a11y 불변. 상단 「Text-only」 주석 수정
- `src/components/auth/__tests__/SocialButton.test.tsx` — provider별 로고 렌더·숨김 단언 3건 추가(기존 단언 불변)
- 미수정: AppleSignInButton.tsx, AuthScreen.tsx

## 게이트 (파이프 없이 로그는 dev/active/dr-fix4/logs/)
- npx tsc --noEmit -p . → EXIT=0
- npx eslint --no-eslintrc -c .eslintrc.js --max-warnings 0 <변경 3파일> → EXIT=0
- npx jest src/components/auth src/screens/auth --watchman=false → EXIT=0 (16 suites, 173 tests passed). 첫 실행은 신규 단언 3건 실패(RNTL이 숨김 요소 제외) → includeHiddenElements 로 수정 후 통과
- node scripts/lint-typography.cjs <변경 3파일> → EXIT=0
- import alias 정리(BrandLogos → '@/components/auth/BrandLogos'): npx tsc --noEmit -p . → EXIT=0 / npx jest src/components/auth --watchman=false → EXIT=0 (9 suites, 54 tests passed)

검증: 위 4개 게이트 실행. 실기기/시뮬레이터 렌더 육안 확인과 다크 모드 시각 대조는 하지 않음(미검증).
위험·영향 범위: SocialButton 사용처(AuthScreen 등)의 버튼 내부에 20px 로고 추가 — 라벨 레이아웃(gap s2) 영향. 로고 오류 시 해당 버튼만 영향. 로직 변경 없음.
되돌리는 법: 커밋 `style(auth): 소셜 로그인 버튼 브랜드 로고 복원` 을 git revert (BrandLogos.tsx 삭제 포함).

디자인에만 있는 요소(미구현): 해당 없음. 공통 변경 요청: 없음.
사용 스킬: 없음 — 브리프가 명세한 단일 컴포넌트 수정이라 스킬 미로드. 테스트: 로고 렌더 단언 추가, red(숨김 요소 쿼리 실패)→green 확인. 기존 실패: 없음.
