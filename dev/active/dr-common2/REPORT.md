# REPORT — dr-common2 (초안)

기준: design/refresh-20261129 @ 3a248c40. 브랜치: design/dr-common2.

## 항목별 상태
| # | 항목 | 상태 | 커밋 |
|---|------|------|------|
| 1 | semantic 토큰 | 진행 중 | |
| 2 | 다크 page bg | 진행 중 | |
| 3 | Pill | 진행 중 | |
| 4 | FavoriteRow | 미착수 | |
| 5 | JourneyStrip | 미착수 | |
| 6 | LegalDocumentScreen | 미착수 | |
| 7 | GuidanceStepRow | 미착수 | |
| 8 | 토큰 교체 후속 | 미착수 | |
| 9 | jest lucide 매핑 | 재현됨 — 수정 중 | |

## 9번 재현 증거
이 worktree에는 `node_modules`가 없음(`ls node_modules` → No such file). 수정 전 `npx jest src/components/design` →
`Could not locate module lucide-react-native mapped as: …/worktrees/dr-common2/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js` (5 suites failed).
수정: `require.resolve('lucide-react-native')` — Node의 "require" export 조건이 `dist/cjs/lucide-react-native.js`로 해석(실측: `/Users/…/LiveMetro/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js`). 일반 체크아웃(CI)에서도 같은 경로를 반환.

## 대비 표 (1번)
(작성 예정)

## 영향 화면 목록
(작성 예정)

## 디자인에만 있는 요소(미구현)
(작성 예정)

## 금지 경로라 바꾸지 않은 8번 대상
(작성 예정)

검증: (작성 예정)
위험·영향 범위: (작성 예정)
되돌리는 법: (작성 예정)
사용 스킬: (작성 예정)
테스트: (작성 예정)
기존 실패: (작성 예정)
