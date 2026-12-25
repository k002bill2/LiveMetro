# CLAUDE.md

This file provides guidance to Claude Code when working with this repository.

## Project Overview

**LiveMetro**: React Native Expo app for Seoul subway real-time arrivals.

| Technology | Version |
|------------|---------|
| React Native | 0.83 (New Architecture) |
| Expo SDK | ~55 |
| React | 19 |
| TypeScript | 5.1+ (strict) |
| Firebase | Auth, Firestore, Functions |
| Navigation | React Navigation 7.x (`navigate` pushes; use `pop: true`/`popTo` to return to a route already in the stack) |

## Essential Commands

| Command | Purpose |
|---------|---------|
| `npm start` | Start Expo dev server |
| `npm test` | Run Jest tests |
| `npm run lint` | ESLint with auto-fix (파일을 고친다) |
| `npm run type-check` | TypeScript check |
| `npm run build:production` | Production build (EAS 클라우드) |

## Architecture

```
실시간 도착: 서버가 수집한 Firestore 캐시 → (없음·만료 시) Seoul API 직접 호출 → AsyncStorage 캐시
Navigation: RootNavigator → Main (BottomTabs) → Home | Favorites | Routes | DelayFeed | Profile
            SubwayMap·Alerts 는 탭이 아니라 바깥 스택에 있다
State:      Context (I18n·Accessibility·Theme·Auth·Favorites) + Custom Hooks (no Redux)
```

도착 소스 전환의 정본은 `src/services/arrival/arrivalSource.ts` 다.

## Rules

`.claude/rules/` 가 항상 로드되며 각 규칙의 정본이다. 여기에 복사하지 않는다.
테스트·커버리지 규칙은 `test-automation` 스킬에, Firebase Functions 규칙은 `functions/CLAUDE.md` 에 있다. 커버리지 게이트는 `jest.config.js` 의 `coverageThreshold` 다.

## Workflow

- **구현 전 스킬 호출 (필수)**: 작업 유형별 스킬은 `.claude/rules/livemetro-workflow.md` 의 표를 따른다.
- **검증 후 커밋**: 코드 변경은 `/verify-app` 통과 후에만 커밋한다. 깨진 빌드는 커밋하지 않는다. PR 전에는 `/check-health` 를 실행한다. 리팩토링은 검증 전에 끝낸다.
- **2-Strike Rule**: 같은 수정을 2회 시도 후 실패하면 멈추고 근본 원인을 분석한다.
- **계획**: 범위가 불확실하면 Plan 모드로 시작하고, 큰 변경은 작은 커밋으로 나눈다.
- **위임**: 기본은 메인이 직접 한다. 기준은 `~/.claude/CLAUDE.md` "위임 판단" 이다. 편집 파일이 겹치면 순차, 안 겹치면 병렬 + `isolation: "worktree"`.
- **배포**: 체크리스트는 `.claude/rules/livemetro-workflow.md`, Production 빌드는 `/deploy-with-tests`.

## Reference Documentation

- [Architecture](docs/claude/architecture.md) — Data flow, navigation, state management
- [API Reference](docs/claude/api-reference.md) — Seoul Metro API, Firebase collections
- [Development Patterns](docs/claude/development-patterns.md) — Adding screens/hooks/services, anti-patterns
- [Testing Guide](docs/claude/testing.md) — Jest config, coverage, test patterns
- [Automation & Orchestration](docs/claude/automation.md) — Hooks, MCP, multi-agent
- [Development Guide](docs/DEVELOPMENT.md) — Workflows, validation gates, deploy
