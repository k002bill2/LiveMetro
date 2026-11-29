# REPORT — dr2-fix-legal (약관→도움말 링크 스택 누적 보정, Security N1)

## 변경
- `src/components/settings/LegalDocumentScreen.tsx`: `navigation.navigate('Help')` → `navigation.navigate('Help', undefined, { pop: true })` (1줄 + 주석)
- `src/components/settings/__tests__/LegalDocumentScreen.test.tsx`: 기존 Help 이동 단언을 새 호출 형태로 갱신(같은 라우트, 방식만 변경) + 반복 호출이 모두 pop 옵션을 달고 있다는 단언 추가
- 참고: COMMON.md는 `src/components/settings/**`를 dr2-settings 소유로 정하나, 본 BRIEF가 이 파일을 명시 대상으로 지정해 BRIEF를 따랐다. 병합 시 dr2-settings 변경과 충돌 여부 확인 필요.

## 문서 근거 (context7 /websites/reactnavigation, 설치본 native 7.5.1 · native-stack 7.21.0 · core 7.24.0)
- v7 `navigate`는 더 이상 뒤로 가지 않고 이미 포커스된 화면이면 유지, 아니면 push → Legal→Help→Privacy→Help 왕복 시 누적 가능(N1 확인).
- `navigate(name, params, { pop: true })`: 스택에 있으면 그 화면까지 pop, 없으면 push (설치본 StackRouter.tsx 코드로 재확인).
- `popTo`: 없으면 **현재 화면을 pop하고 교체(replace처럼)** → Help가 없을 때 Legal이 사라져 동작이 달라지므로 불채택.
- 선택: ★`navigate(..., { pop: true })` (있으면 복귀, 없으면 기존과 동일하게 push).

## 게이트
- `npx tsc --noEmit -p . ; echo EXIT=$?` → EXIT=0
- `npx eslint --no-eslintrc -c .eslintrc.js --max-warnings 0 <변경 2파일>` → EXIT=0
- `npx jest src/components/settings src/screens/settings --watchman=false` → 32 suites / 504 tests passed, EXIT=0
- `node scripts/lint-typography.cjs LegalDocumentScreen.tsx` → EXIT=0
- Red→Green: 수정 전 `Tests:       2 failed, 12 passed, 14 total` (2 failed) → 수정 후 `Tests:       14 passed, 14 total`

## 검증
위 명령 실행으로 확인. 실제 내비게이션 스택 왕복 동작은 단위 테스트가 모킹이라 미검증(라우터 코드·문서로 근거). 실기기/시뮬레이터 확인은 금지 범위라 미수행.

## 위험·영향 범위
LegalDocumentScreen의 Help 링크 한 곳뿐. 위험: Help가 스택에 있을 때 Help 위의 화면(예: 개인정보처리방침)도 함께 pop되어 Help로 복귀 — 의도된 동작. 다른 화면·라우트·핸들러 변경 없음.

## 되돌리는 법
`git revert <이 레인 커밋 SHA>` (또는 해당 줄을 `navigation.navigate('Help')`로 복원).

사용 스킬: test-driven-development(red→green 순서 적용), context7(문서 확인). 테스트: 위 2건(1 갱신+1 추가). 기존 실패: 없음. 서브에이전트: 불필요(미사용).
