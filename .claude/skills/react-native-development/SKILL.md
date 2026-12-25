---
name: react-native-development
description: React Native component development with TypeScript, Expo, and React Navigation. Use when creating UI components, screens, or implementing navigation flows. 단, 순수 데이터/서비스 로직은 subway-data-processor·station-info·api-integration, 테스트 생성은 test-automation, 테마 시스템 자체 구축은 theme-i18n-system 소관.
---

# React Native Development (LiveMetro)

## When to Use
- 새 RN 컴포넌트 / 화면 생성
- 네비게이션 구성 / 화면 전환
- 커스텀 훅 작성
- Expo SDK 기능 통합
- 반응형 디자인 / StyleSheet 작업

## Checklists
- `.claude/checklists/rn-specific.md` — useEffect, 상태관리, 네비게이션, 리스트/이미지 최적화, Expo 특화

## Core Principles (요약)

| 원칙 | 패턴 |
|------|------|
| 컴포넌트 구조 | `memo` + `displayName` + interface props (JSDoc) |
| 스타일 | `StyleSheet.create()` — 인라인 금지 |
| 타입 | TS strict, `any` 금지, `unknown` + type guard |
| 성능 | `memo` / `useMemo` / `useCallback` — 비싼 경우만 |
| 네비게이션 | `NativeStackScreenProps<...>` 타입드 props |
| 에러 | `setError` state + 사용자 친화 메시지 |
| 반응형 | `useWindowDimensions()` (모듈 레벨 `Dimensions.get` 금지) |

코드 예제 전체: [references/code-patterns.md](references/code-patterns.md)

## BANNED Patterns (Hard Failures)

### Code
| BANNED | USE INSTEAD | WHY |
|--------|-------------|-----|
| `style={{...}}` 인라인 | `StyleSheet.create()` | 매 렌더마다 새 객체 → 성능 저하 |
| `<ScrollView>{items.map()}` | `<FlatList />` | 전체 렌더링 → 메모리 폭발 |
| 상대 경로 `../../` | `@/` path alias | 리팩토링 시 경로 파손 |
| `any` 타입 | `unknown` + type guard | 타입 안전성 무력화 |
| `console.log()` in prod | 제거 또는 `__DEV__` 가드 | 성능 저하 + 정보 노출 |
| `useEffect` 무 cleanup | return cleanup | 메모리 누수 |
| `setTimeout/Interval` 무 clear | `clearTimeout/Interval` in cleanup | 언마운트 후 크래시 |
| `memo` 자식에 넘기는 인라인 핸들러 | `useCallback` | 매 렌더마다 새 함수라 `memo` 가 무효 |
| 하드코딩 색상 `'#007AFF'` | `colors.primary` (테마) | 다크모드 미지원 |
| `Dimensions.get` 모듈 레벨 | `useWindowDimensions()` | 회전 시 미갱신 |
| `fontWeight: '700'` 단독 | `weightToFontFamily('700')` | Pretendard PostScript name 매칭 — pre-commit `lint:typography` 차단 |

### Architecture
| BANNED | USE INSTEAD | WHY |
|--------|-------------|-----|
| 800줄 초과 파일 | 유틸/서브컴포넌트로 분리 | 응집도 저하 (golden-principles 파일 한도) |
| Props drilling 3단계+ | Context 또는 composition | 중간 컴포넌트 결합 → 리팩토링 취약 |
| 컴포넌트에 비동기 로직 직접 | 커스텀 훅 추출 | 렌더 책임 혼재 → 테스트/재사용 어려움 |

## 완료 전

- 접근성·색상 토큰·글꼴은 `.claude/rules/react-native-patterns.md` 를 따른다
- iOS·Android 키보드 dismiss 를 처리한다
- 확인하지 못한 플랫폼은 미확인으로 보고한다
