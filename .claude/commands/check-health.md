---
name: check-health
description: Comprehensive project health check including tests, types, linting, and build verification
allowed-tools: Bash(npm *), Bash(npx *)
---

# Project Health Check

Perform a comprehensive health check of the project, running all quality gates and reporting any issues with actionable fixes.

## Steps

### 1. TypeScript Type Check
```bash
npm run type-check
```
- Catches type mismatches, missing definitions, strict mode violations
- Fix: Add property to interface, use optional chaining, check path aliases

### 2. ESLint Check
```bash
npm run lint
```
- Enforces code style, unused variables, missing useEffect deps
- Fix: Add dependencies, remove unused vars, use const

### 3. Test Suite
```bash
npm test -- --coverage
```
- All unit tests pass, coverage thresholds met
- Fix: Update expectations, add more tests for coverage

### 4. Build Verification
```bash
npx expo-doctor
npx expo export   # 로컬 번들 검증. EAS 빌드는 CI/배포에서 실행
```
- App bundles correctly, no build-time errors
- Fix: Check imports, dependencies, cache

### 5. Dependency Audit
```bash
npm audit
```
- Security vulnerabilities in dependencies
- `npm audit fix` 는 lockfile 을 바꾸므로 점검 중에는 실행하지 않고 보고한다

### 6. Project Structure Validation
- Required files exist (CLAUDE.md, etc.)
- Git status is clean (no uncommitted sensitive files)

## Output Format

```markdown
# Project Health Check
*Run at: YYYY-MM-DD HH:MM:SS*

## Passed Checks (N/6)
1. **TypeScript**: No type errors
2. **ESLint**: No linting issues
3. **Tests**: All N tests passed, coverage thresholds met
4. **Build**: Local bundle export successful

## Failed Checks (N/6)
5. **Dependencies**: N vulnerabilities
   - Recommendation: (패키지와 영향)
6. **Project Structure**: Missing file or uncommitted sensitive file
   - Recommendation: (구체적 조치)

## Summary
**Overall**: PASS / FAIL / INCOMPLETE
**Action Items**: (numbered list)
```

## 판정

하나라도 실패하면 전체 상태는 FAIL이다. 실행하지 못한 검사는 NOT RUN으로 적고 PASS로 세지 않는다. 실패 항목과 수정 방법을 적는다.
