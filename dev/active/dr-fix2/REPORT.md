# REPORT — dr-fix2

## 항목별 상태
- [x] 1. 열차 아이콘 TrainFront→TramFront (WelcomeHero, SignupStep3Screen, NotificationPermissionScreen; 크기·색 유지). 완료
- [x] 2. SignupStep3 「지금」 pill 다크: 흰 바탕(WANTED_TOKENS.light.bgBase)+파란 글자(light.primaryNormal #0066FF), 대비 5.57:1(≥4.5). 라이트 불변. 완료
  - 선택: ★bgBase(흰색) (light.primaryBg #EAF2FE 는 대비 4.29로 4.5 미달 → 기각)

## 게이트
- tsc --noEmit -p . EXIT=0
- eslint --no-eslintrc --max-warnings 0 (변경 3파일) EXIT=0
- jest SignupStep3 + screens/onboarding + components/onboarding: 8 suites / 99 tests pass, EXIT=0
- lint:typography EXIT=0
- 테스트 갱신: onboarding 2개 테스트의 lucide mock 이름 TrainFront→TramFront (순수 아이콘 교체)

## 디자인에만 있는 요소(미구현): 09 뒤로 버튼(기능), 06 회원가입 링크(기능), 14 중복 표시(별건)
## 공통 변경 요청: 없음

검증: 위 게이트 실행. 시뮬레이터/실기기 렌더 대조는 하지 않음(PNG 육안 대조만).
위험·영향 범위: 아이콘 글리프·다크 pill 색만. 3개 화면 한정, 로직 무변경.
되돌리는 법: 아래 커밋을 git revert.
사용 스킬: 없음 — 소규모 시각 수정(skill 미호출).
