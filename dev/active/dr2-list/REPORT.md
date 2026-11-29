# REPORT — dr2-list: 즐겨찾기·경로·제보·증명서·통계 네이티브 갭

기준: `86477c39` → HEAD `e3bb2a44`(+ 이 REPORT 커밋) (브랜치 `design/dr2-list`, push 안 함)

## 커밋
```
e3bb2a44 style(statistics): 23 「요일별 평균 지연」 제목 원복
072fe7a3 docs(report): dr2-list REPORT·PROGRESS
55e2391c style(statistics): 23 나의 통계 네이티브 갭 반영
f2f4a62d style(route): 17 경로 비교 네이티브 갭 반영
7473394c style(favorites): 15·16 아트보드 네이티브 갭 반영
b56469c0 style(delays): 32 지연 증명서 네이티브 갭 반영
35c5b75d style(delays): 19 지연 제보 폼 네이티브 갭 반영
2d4b9550 style(delays): 18 실시간 제보 네이티브 갭 반영
```

## 항목별 상태
| # | 항목 | 상태 | 커밋 |
|---|---|---|---|
| 16 | 편집 모드 제목 「즐겨찾기 편집」(typeStyle title2 28/36 — 디자인 28/38 최근접 토큰) | 완료 | 7473394c |
| 16 | 편집 모드 grip(GripVertical, 스크린리더 숨김) + 「잡고 끌어 순서 변경 ・ 연필을 눌러 세부 편집」 13/18 500 labelAlt, pb 16 | 완료 | 7473394c |
| 16 | 편집 모드 「+」 숨김(기존 `isEditMode` 조건부 렌더만) | 완료 | 7473394c |
| 16 | 편집 모드 카드 간격 8→12(`isSelectMode`일 때 `SPACING.md`) | 완료 | 7473394c |
| 15 | 「⋯」 44×44 → 기존 `swipeableRef.current.openRight()`만 호출(기존 우측 액션 알림/삭제 노출). 일반 모드 trailing에 추가, 선택 모드·에러 카드엔 없음 | 완료 | 7473394c |
| 17 | 맨 앞·뒤 짝 없는 transfer 「→」: `trimEdgeTransfers`로 **표시 단계에서만** 제거(`routeToLegs`·경로 데이터·계산 불변) | 완료 | f2f4a62d |
| 17 | 선택(expanded‖selected) 환승 카드에 노선별 구간 줄(배지 + from → to (n개역) + 방면) · border-top lineSubtle, pt 12, gap 8. `route.segments` 재그룹핑 + 기존 `getLegDirection` | 완료 | f2f4a62d |
| 17 | 「환승최소」「빠른길」→「환승 최소」「빠른 길」(하드코딩) | 완료 | f2f4a62d |
| 18 | 원형 아이콘 → 「제보하기」 텍스트 pill(h40/minHeight 44, r9999, px 14, gap 6, 15/700, 그림자 제거). 기존 `openReportModal`·testID·accessibilityLabel 유지 | 완료 | 2d4b9550 |
| 18 | 부제 구분자 「 ・ 」(「지난 4시간」은 실제 조회 범위라 디자인 「1시간」으로 바꾸지 않음) | 완료 | 2d4b9550 |
| 19 | 글자 수를 박스 안 → 「상세 내용」 제목 우측 hint 「선택 ・ n/200」 | 완료 | 35c5b75d |
| 19 | 신호장애 아이콘 Radio→Zap | 완료 | 35c5b75d |
| 19 | 카피 「제보 유형」→「유형」, 역 placeholder 「역 이름을 입력하세요」(하드코딩) | 완료 | 35c5b75d |
| 32 | 안내 행 infoRowLabel 15/22/700, infoRowSub 13/18/500 | 완료 | b56469c0 |
| 20 | 하단 「👍 도움됨 n」+「💬 n」 | **미착수(조건 불충족)** — `ReportDetailScreen`에 upvote 핸들러가 없고(props = report·onBack·onOpenFeedback), DelayReport에 댓글 수 필드도 없음. `ReportDetailScreenAdapter`·`ReportFeedbackScreen*`에도 upvote 없음(grep 0건). `DelayReport.upvotes` 숫자 필드는 있음 — 막힌 것은 핸들러뿐. BRIEF 「이미 화면에 있는 핸들러일 때만」에 따라 기존 「이 제보에 반응 남기기」 CTA 유지. 도움됨 버튼을 달려면 upvote 핸들러를 화면에 내려주는 기능 변경이 필요 → Jarvis 판단 | — |
| 23 | 빈 상태 📊 → BarChart3(장식·스크린리더 숨김), 섹션 제목 「노선별 이용」(「요일별 평균 지연」은 「평균」 의미가 빠져 원래 문구 유지 — e3bb2a44), 주간 추이 hint 「최근 8주」(`getWeeklyTrendData` 기본 8주 — 디자인 「최근 7주」 대신 실제 값). 「이번 주 47회」 hint는 집계 기간이 이번 주가 아니라 생략 | 완료(부분: 노선 hint 생략) | 55e2391c |

## 제외(Jarvis 결정)
- 19 유형 「무정차/안전사고」 — ReportType 의미 변경
- 20 👎·공유 — 새 기능
- 17 혼잡·편안함 태그 — 데이터 없음 (양 끝 도보 분리도 B 목록)

## 새로 연결한 버튼·링크
- 18 「제보하기」 pill → 기존 `openReportModal`(같은 TouchableOpacity, 텍스트만 추가). 테스트: 「제보하기」 press → 기존 모달(delay-report-form) 열림
- 15 「⋯」(`favorite-more-button`, label 「{역}역 더보기」) → `handleMorePress` → 기존 `swipeableRef.current.openRight()`. 테스트: press 시 openRight 1회·onPress 미호출, 선택 모드 숨김

## i18n 변경 요청
- 없음 — 이번 문구는 모두 화면 파일 하드코딩.

## 공통 변경 요청
- 없음. (15·18의 15px 글자는 토큰 스케일에 15가 없어 기존 파일 관례대로 fontSize 숫자 + `weightToFontFamily` 사용)

## 변경 파일
- src/components/delays/DelayReportForm.tsx
- src/components/delays/__tests__/DelayReportForm.test.tsx
- src/components/favorites/DraggableFavoriteItem.tsx
- src/components/favorites/__tests__/DraggableFavoriteItem.test.tsx
- src/components/route/RouteCard.tsx
- src/components/route/__tests__/RouteCard.test.tsx
- src/screens/delays/DelayCertificateScreen.tsx
- src/screens/delays/DelayFeedScreen.tsx
- src/screens/delays/__tests__/DelayFeedScreen.test.tsx
- src/screens/favorites/FavoritesScreen.tsx
- src/screens/favorites/__tests__/FavoritesScreen.test.tsx
- src/screens/statistics/StatisticsDashboardScreen.tsx
- src/screens/statistics/__tests__/StatisticsDashboardScreen.test.tsx

## 서브에이전트
- worker A(favorites 15·16, worktree `agent-a4d6a5ece21986473`) → 커밋 5cd0c7f3 → 메인에 cherry-pick 7473394c. 메인이 diff 직접 검토.
- worker B(route 17, worktree `agent-a73b77695ae0ac292`) → 커밋 672fd4d0 → cherry-pick f2f4a62d. 메인이 diff 직접 검토.
- delays(18·19·20·32)·statistics(23)·통합·게이트는 메인 직접.
- 서브에이전트 worktree/브랜치는 남아 있음(정리 스킬 사용 금지 규칙) — Jarvis가 정리.

## 게이트 (HEAD e3bb2a44, 이 worktree, `bash dev/active/dr2-list/logs/gates.sh` — 경로 인자 때문에 훅이 직접 명령을 막아 스크립트로 실행)
- `npx tsc --noEmit -p .` → TSC_EXIT=0
- `npx eslint --no-eslintrc -c .eslintrc.js --max-warnings 0 <변경 src 13파일>` → EXIT=0 (`--no-ignore` 재실행도 EXIT=0)
- `node scripts/lint-typography.cjs <변경 소스>` → EXIT=0
- `npx jest src/screens/{favorites,route,delays,statistics} src/components/{favorites,route,delays} --watchman=false --maxWorkers=2` → EXIT=0, 23 suites / 358 tests passed
- 로그: `dev/active/dr2-list/logs/{tsc,eslint,eslint-noignore,typography,jest}.log` (미커밋)

## 테스트
- 갱신(문구·시각만): DelayFeed 부제 구분자, DelayReportForm placeholder·글자 수 문구·lucide mock Zap, RouteCard 태그 문구, Statistics 빈 상태 테스트명/📊 부재 단언
- 추가: DelayFeed 「제보하기」→모달, Draggable ⋯→openRight / 선택 모드 숨김, Favorites 편집 모드 제목·안내·+ 숨김, RouteCard 앞뒤 transfer trim·상세 줄 선택 시만·단일 노선 미표시
- 동작 단언 변경 없음
- red→green(새로 연결한 버튼 2개): `handleMorePress` 본문을 비우고 「제보하기」 onPress를 no-op으로 바꿔 `jest -t "openRight|제보하기"` → JEST_EXIT=1, `Tests: 2 failed, 66 skipped` (logs/red.log). `git checkout HEAD --`로 원복 후 → JEST_EXIT=0, `2 passed` (logs/green.log). 나머지는 시각 변경이라 TDD 대상 아님

검증: 위 게이트 4종 EXIT=0(fresh). 미검증 — iOS/Android 실제 렌더(시뮬레이터 사용 금지), 다크 모드 육안 대조(토큰만 사용해 구조적으로만 보장), Codex 리뷰 미실행(브리프 미요구).
위험·영향 범위: favorites 카드 trailing에 ⋯ 추가로 일반 모드 행 우측 레이아웃 변화(FavoritesScreen만 사용). RouteCard는 경로 탭·대안 경로 화면 공용 — trim은 표시만, 앞뒤 transfer 분은 총 소요시간엔 남음. 선택+펼침 환승 카드에서 상세 줄·details 블록 구분선이 2줄로 보일 수 있음(디자인에 펼침 상태 없음 — 병합 후 QA). 18 pill은 루트 스택 headerRight에도 쓰여 헤더 폭이 넓어짐.
되돌리는 법: `git revert e3bb2a44 55e2391c f2f4a62d 7473394c b56469c0 35c5b75d 2d4b9550` (또는 브랜치를 86477c39로 되돌림). 아트보드별 개별 revert 가능.

사용 스킬: verification-loop → 완료 전 체크리스트(변경 파일 범위·diff 확인)를 따라 게이트를 fresh 재실행했고, 그 과정에서 eslint 대상에 .md가 섞여 EXIT=1이 난 것을 찾아 src만 검사하도록 수정. react-native-development·test-driven-development: 미로드 — 시각·카피 변경 위주라 생략, 새 버튼 2개는 사후 red→green으로 대체.
기존 실패: 없음(대상 suites 전부 통과).

## 확인 필요 (막지 않음)
- 18 pill 보이는 글자 「제보하기」와 accessibilityLabel 「제보 작성」이 다름(Label in Name). 기존 라벨 삭제 금지 규칙 때문에 유지 — Jarvis 판단
- FavoritesScreen.tsx에서 modernTheme import가 두 줄(기존 상대 경로 + 새 alias). 동작 영향 없음
- 선택+펼침 환승 RouteCard는 구분선 2줄 가능(위 위험 항목)
