---
name: review
description: 코드 리뷰 자동화 - 변경된 파일 분석, 보안/성능/타입 안전성 체크리스트 포함
allowed-tools: Read, Grep, Glob, Bash(git diff*), Bash(git log*), Bash(git ls-files*)
---

# Code Review

Git diff 기반 체계적 코드 리뷰. 보안, 성능, 타입 안전성, LiveMetro 프로젝트 규칙 준수 여부를 검증합니다.

## Checklists

리뷰 시 다음 체크리스트를 참조하세요:
- `.claude/checklists/code-review.md` - TypeScript, 에러 처리, 성능, 접근성
- `.claude/checklists/rn-specific.md` - React Native 전용 (useEffect, 네비게이션, 리스트 최적화)

## 실행 단계

### 1. 변경사항 수집

```bash
# Staged + unstaged changes
git diff --cached --name-only
git diff --name-only
git ls-files --others --exclude-standard   # 새 파일

# Or compare with main branch
git diff main...HEAD --name-only
```

### 2. 파일 분류

Group changed files by type:
- **Components** (`src/components/**/*.tsx`)
- **Screens** (`src/screens/**/*.tsx`)
- **Services** (`src/services/**/*.ts`)
- **Hooks** (`src/hooks/**/*.ts`)
- **Utils** (`src/utils/**/*.ts`)
- **Tests** (`**/__tests__/**`)
- **Config** (`.claude/**`, `*.config.*`)

### 3. Review Checklist

#### TypeScript Strict Compliance
- [ ] `any` 타입 사용 없음
- [ ] 명시적 반환 타입 선언
- [ ] `unknown` 또는 구체적 타입 사용
- [ ] path alias (`@/`, `@components/` 등) 사용 (상대 경로 금지)

#### Security
- [ ] API 키/시크릿 하드코딩 없음
- [ ] 환경 변수 또는 설정 파일로 관리
- [ ] 사용자 입력 검증/새니타이징
- [ ] Firebase Security Rules 고려

#### Performance
- [ ] `React.memo` 적절히 사용
- [ ] `useMemo`/`useCallback` 비용이 큰 연산에만 적용
- [ ] `StyleSheet.create` 사용 (인라인 스타일 금지)
- [ ] Seoul API 폴링 간격 30초 이상
- [ ] 불필요한 리렌더링 없음

#### Error Handling
- [ ] try/catch로 비동기 에러 처리
- [ ] 에러 시 빈 배열/null 반환 (throw 지양)
- [ ] ErrorBoundary 활용 (UI 컴포넌트)
- [ ] 사용자 친화적 에러 메시지

#### Subscription Cleanup
- [ ] `useEffect` cleanup 함수 존재
- [ ] Firebase `onSnapshot` 구독 해제
- [ ] 타이머(`setInterval`/`setTimeout`) 정리
- [ ] 이벤트 리스너 제거

#### Accessibility
- [ ] `accessibilityLabel` 속성 존재
- [ ] 터치 영역 44x44pt 이상
- [ ] 스크린 리더 호환

#### Code Quality
- [ ] `console.log` 제거 (디버깅 코드)
- [ ] 중복 코드 없음
- [ ] 함수/변수 명명 일관성
- [ ] 복잡한 로직에 주석 추가
- [ ] 단일 책임 원칙 준수

### 4. Cross-File Analysis

- Type consistency between services and components
- Import cycle detection
- Shared state management coherence

### 5. 판정

판정은 가장 높은 심각도로 정한다. 점수로 환산하지 않는다.

| 가장 높은 심각도 | 판정 |
|---|---|
| CRITICAL 또는 HIGH | REQUEST CHANGES |
| MEDIUM 이하 | COMMENT |
| 지적 없음 | APPROVE |

점검 항목: TypeScript Strict, Security, Performance, Error Handling, Subscription Cleanup, Accessibility, Code Quality. 확인하지 못한 항목은 NOT CHECKED로 적는다.

## 출력 형식

```
CODE REVIEW REPORT

Verdict: {APPROVE | COMMENT | REQUEST CHANGES}
Files Reviewed: {count}

| Category            | Highest severity | Status |
|---------------------|------------------|--------|
| TypeScript Strict   | {severity} | {icon} |
| Security            | {severity} | {icon} |
| Performance         | {severity} | {icon} |
| Error Handling      | {severity} | {icon} |
| Subscription Cleanup| {severity} | {icon} |
| Accessibility       | {severity} | {icon} |
| Code Quality        | {severity} | {icon} |

Critical Issues ({count}):
- {file}:{line} - {description}

Suggestions ({count}):
- {file}:{line} - {description}

Good Practices:
- {description}
```

## Auto-Fix Commands

```bash
npm run lint -- --fix
npm run type-check
npm test -- --findRelatedTests {changed_files}
```

## Integration

- **Quality Validator**: `quality-validator` 에이전트가 최종 검증
