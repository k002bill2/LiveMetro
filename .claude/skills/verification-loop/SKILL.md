---
name: verification-loop
description: 타입 체크, 린트, 테스트, 번들 검증을 새로 실행해 완료 근거를 만든다. Use after completing a feature/refactor/bugfix and BEFORE declaring completion or opening a PR. NOT for CI/hook 작성, 테스트 작성(test-automation), 빌드 에러 수정(build-error-resolver). UI 동작 증명은 verify-livemetro.
allowed-tools: Bash(npm run*), Bash(npx tsc*), Bash(npx jest*), Bash(npx eslint*), Bash(npx expo*)
---

# Verification Loop

## 언제 무엇을 실행하나

| 시점 | 실행 |
|------|------|
| 작업 중 | `npm run type-check` 와 관련 테스트 |
| 구현·리팩토링 완료, 커밋 전 | `/verify-app` |
| PR 생성 전 | `/check-health` |

마지막 코드 변경 이후에 실행한 결과만 증거로 쓴다.

## 통과 기준

- TypeScript 에러 0개, ESLint 에러 0개. 배포 전에는 `npx eslint . --max-warnings 0`
- 전체 테스트 통과, 커버리지는 `jest.config.js` 의 `coverageThreshold` 충족
- `npx expo-doctor`, `npx expo export` 성공. 실제 EAS 빌드(`npm run build:*`)는 크레딧이 드는 클라우드 작업이므로 로컬 검증에서 실행하지 않는다
- `git diff` 가 요청 범위와 일치

`npm run lint` 는 `--fix` 로 파일을 바꾼다. 실행 뒤 `git diff` 를 다시 확인한다.

## 금지

| 금지 | 이유 |
|--------|-----|
| 이전 실행 결과를 증거로 인용 | 그 뒤의 변경을 검증하지 않았다 |
| 타입 체크 통과만으로 빌드 성공을 주장 | 빌드는 따로 확인해야 한다 |
| 테스트 통과만으로 요구사항 충족을 주장 | 항목별로 대조해야 한다 |
| `--no-verify` 로 훅 건너뛰기 | 훅 실패는 실제 문제다 |
| 테스트 삭제·비활성화로 통과 | 문제를 숨긴다 |
| 같은 수정 3회 반복 | 2회 실패하면 멈추고 근본 원인을 분석한다 |

실행하지 못한 검사는 미실행으로 보고한다. 끝나지 않은 상태에서 완료라고 하지 않고, 끝난 파일과 남은 파일을 적는다.
여러 에이전트의 결과를 합쳤다면 `quality-validator` 에이전트로 한 번 더 확인한다.
