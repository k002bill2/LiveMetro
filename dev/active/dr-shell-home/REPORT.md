# REPORT — dr-shell-home (레인 1: 공통 셸 + 홈 + ML 출퇴근 예측)

## 요약
- 아트보드 1(홈)·2(ML 출퇴근 예측) 모두 **부분 완료** — 레이아웃·간격·타이포·표면(흰 카드+line-subtle 테두리) 위계를 디자인 값으로 맞춤. 데이터·기능이 없는 디자인 요소는 미구현 목록으로 남김.
- 커밋: `513a209` style(home) · `8a3830d` style(prediction) (서브에이전트 커밋 d68b00d 체리픽) · `af5a818` style(home) 히어로 Pill 다크 대비 보정. push 안 함.

## 아트보드별 상태
| # | 제목 | 상태 | 비고 |
|---|---|---|---|
| 1 | 홈 | 부분(주요 시각 완료) | ML 히어로 흰 카드화, 헤더/바로가기/섹션 헤더/주변 역/즐겨찾기 그룹 카드/실시간 제보/탭바. 출근 경로 카드는 별도 카드로 유지(아래 미구현 1) |
| 2 | ML 출퇴근 예측 | 부분(주요 시각 완료) | 페이지·카드 표면, 히어로(64pt·범위 바), 섹션 순서, 하단 고정 CTA, 예측 요소·주간 추이 카드. 시간대별 혼잡도 차트·구간 행 모양은 미구현 |

## 변경 파일
아트보드 1 (메인 직접):
- `src/components/design/MLHeroCard.tsx` — 그라디언트 → bg-base 카드(radius 20, padding 20, gap 16), Pill 배지(primary/pos/neutral), 64pt 숫자. Placeholder도 같은 표면 + primary CTA. **export·props 불변**. af5a818: Pill 글자색을 테마별로 골라 4.5:1 확보(측정 라이트/다크 — 태그 7.3/6.2, 빠름 10.4/6.0, 중립 10.4/12.2)
- `src/components/design/HomeTopBar.tsx` — 패딩 20/20/16, label2/heading1, 벨 44pt, 점 색 `statusNegative` 토큰(하드코딩 제거)
- `src/components/design/QuickActionsGrid.tsx` — 72pt 타일, radius 16, caption1 600
- `src/components/design/SectionHeader.tsx` — 상단 24, headline1 700 / label2 500, 하단 정렬
- `src/components/design/NearbyStationCard.tsx` · `CommunityDelayCard.tsx` · `FavoriteRow.tsx` — 패딩·타이포 디자인 값
- `src/screens/home/HomeScreen.tsx` — 섹션 흰 띠 제거(페이지 배경 위 카드), 즐겨찾기 목록을 그룹 카드 + 구분선으로, 전체 보기 링크 label2·터치 패딩
- `src/screens/home/HomeFavoriteRow.tsx` — optional `style` prop 추가(FavoriteRow로 전달, 기본 동작 불변)
- `src/navigation/RootNavigator.tsx` — 탭바 paddingTop 6, 라벨 caption2(11). 라우트·화면 등록 불변
아트보드 2 (서브에이전트, worktree 격리):
- `src/screens/prediction/WeeklyPredictionScreen.tsx` · `src/components/prediction/PredictionFactorsSection.tsx` · `src/components/prediction/WeeklyTrendChart.tsx`

## 게이트 (fresh, 통합 후 이 worktree)
| 게이트 | 명령 | 결과 |
|---|---|---|
| tsc | `npx tsc --noEmit -p .` | EXIT=0 |
| eslint | `npx eslint --no-eslintrc -c .eslintrc.js src/components/design src/screens/home src/screens/prediction src/components/prediction src/navigation/RootNavigator.tsx` | EXIT=0 |
| jest | `npx jest -c dev/active/dr-shell-home/logs/jest.wrapper.config.js src/components/design src/screens/home src/navigation src/screens/prediction src/components/prediction src/styles --watchman=false --maxWorkers=2` | EXIT=0 — 18 suites, 224 passed, 23 skipped(HomeScreen.test 기존 skip) |
| lint:typography | `git diff main --name-only -- src \| xargs node scripts/lint-typography.cjs` (파일 인자 모드, 변경 13개 파일 전부) | EXIT=0 — 체리픽은 pre-commit 훅을 거치지 않아 스테이징 모드 대신 파일 인자로 재검사 |
| 금지 경로 diff | `git diff main -- src/services src/hooks src/models src/navigation` | RootNavigator 탭바 스타일 3줄만 |

- jest 래퍼 사유: 중첩 worktree에 node_modules가 없어 `jest.config.js`의 `<rootDir>/node_modules/lucide-react-native` 매핑이 실패(6 suites "Could not locate module"). 래퍼는 lucide 경로만 상위 체크아웃으로 바꿈. 리포 파일 수정 없음.
- eslint를 파일 목록 대신 디렉터리로 돌린 사유: 파일 경로 문자열(…DelayCard…)이 전역 훅 패턴에 오탐돼 Bash가 거부됨. 같은 이유로 스테이징은 `git add -u <dir>`로 함.

## 디자인에만 있는 요소(미구현)
1. (데이터 부재가 아니라 **구조 차이로 적용 보류**) 디자인은 구간 막대·환승/역 수/요금 행·「예측 상세 보기」/「길안내 시작」 버튼을 ML 히어로 카드 안에 합쳐 둠. 코드에는 이 데이터와 핸들러(`routeSummary`, `startCommuteGuidance`, `handleOpenPrediction`)가 있으나 별도 `CommuteRouteCard`로 렌더함. `HomeScreen.test.tsx`(667·740·826·830·857행)가 `home-commute-route-card` 존재와 그 안의 내용을 단언하므로, 병합하면 동작 단언이 깨져 COMMON 10 위반 → 카드 분리 유지.
2. 홈 히어로 우상단 「신뢰도 87%」 별도 표기 — 신뢰도는 기존 subtext(테스트 단언 문구)에 그대로 둠.
3. 홈 바로가기: 디자인 4칸 vs 코드 5개 액션(내 위치 포함) — 기능 유지로 5칸.
4. 홈 즐겨찾기 첫 행의 초 단위 카운트다운 — FavoriteRow가 의도적으로 미지원(30초 폴링, 거짓 정밀도).
5. 주변 역 카드의 방면·혼잡·「외 1대」 — 홈은 `nextArrival` 데이터를 넘기지 않음.
6. 실시간 제보 「검증됨」·「N명 확인」 — 지연 감지 데이터에 없음.
7. 예측 화면: 시간대별 혼잡도 막대 차트(범례·「지금」 말풍선) — 데이터 소스 비활성, 준비 중 카드만 스타일 정리.
8. 예측 화면: 경로 헤더 「길안내 시작」 링크(기존 「경로 변경」 유지), CTA의 「알림 설정됨·해제하기」 토글 상태.
9. 탭바 「나」(사람 아이콘) — 코드 라벨이 「설정」이라 카피 불변 원칙으로 Settings 아이콘 유지.

## 공통 변경 요청 (이 레인이 공통 담당이지만, 범위·위험 때문에 보류한 것)
1. `src/styles/modernTheme.ts` 다크 `bgSubtlePage` #14191E vs 디자인 `--page` #0F1115 — `--page`는 `:root`가 아닌 `.lm` 로컬 변수라 BRIEF 기준(:root 값 불일치)에 해당하지 않아 변경 보류. 전 화면 영향이라 Jarvis 결정 필요.
2. 상태 텍스트 토큰(`--pos-text` #007A29/#3DD46C, `--warn-text`, `--accent-text`) 부재 — 지금은 Pill의 고정 green700 등 사용. 다크 대비가 약함. 새 토큰 추가 여부 결정 필요.
3. `Pill` 아톰이 테마 비의존(라이트 색 고정) — 다크 PNG의 배지 톤과 차이. 테마 인지형으로 바꾸면 모든 레인 화면에 영향.
4. `src/components/guidance/GuidanceStepRow.tsx`(쓰기 경로 밖) — 예측 화면 구간 리스트(원형 아이콘·오른쪽 분 값) 디자인 반영용 variant 필요.
5. 다른 레인 참고: `SectionHeader` 상단 패딩 16→24, 제목 heading2(20)→headline1(18) 700, 부제 caption1→label2로 바뀌었음(디자인 공통 섹션 헤더 값). `MLHeroCard`는 흰 카드가 됨.

## 서브에이전트 기록
- 남은 워크트리(정리 필요, 직접 삭제하지 않음): `/Users/younghwankang/Work/LiveMetro/.claude/worktrees/agent-a5d4e938b3a6e9432`, 브랜치 `worktree-agent-a5d4e938b3a6e9432`(d68b00d — 이미 8a3830d로 체리픽됨)
- 1개(worker, isolation: worktree): 아트보드 2 담당 → 커밋 d68b00d, 게이트 4종 EXIT=0 보고. 메인이 diff 확인(핸들러·testID·접근성 라벨·조건 분기는 재들여쓰기만) 후 체리픽, 통합 게이트를 메인이 다시 실행.

검증: 위 게이트 4종 + 금지 경로 diff를 통합 후 fresh 실행(전부 EXIT=0). **실기기·시뮬레이터·웹 렌더로 PNG와 픽셀 대조는 하지 않음** — 코드 값을 디자인 HTML 인라인 스타일과 대조한 것까지만.
위험·영향 범위: 공통 아톰(SectionHeader·MLHeroCard·FavoriteRow·NearbyStationCard·CommunityDelayCard·QuickActionsGrid·HomeTopBar)과 하단 탭바를 import하는 모든 화면의 간격·타이포가 바뀜. 예측 화면은 CTA가 하단 고정 바로 옮겨져 Android 하단 inset 처리 경로가 달라짐(실기기 확인 필요). 기능·카피·라우트는 불변(테스트 텍스트·동작 단언 수정 0건).
되돌리는 법: `git revert af5a818 8a3830d 513a209` (최신 → 과거 순). 개별로는 해당 SHA 하나만 revert(af5a818은 513a209에 의존).
사용 스킬: superpowers:verification-before-completion → 최종 보고 전 게이트 4종·범위 검사를 통합 후 fresh 재실행하고, 스테이징 모드에서 0개 파일을 검사했던 lint:typography를 파일 인자 모드로 다시 돌려 증거를 교체함. 그 밖의 스킬(react-native-development·test-automation)은 미로드 — 순수 스타일 변경이라 디자인 HTML 인라인 값과 직접 대조함.
테스트: 해당 없음 — 순수 스타일 변경, 기존 테스트 수정·추가 없음(기존 단언 그대로 통과).
기존 실패: 없음(HomeScreen.test의 skip 23건은 기존 skip).
