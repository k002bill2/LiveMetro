# REPORT — rc-d: 홈 ML 히어로 「노선 안내」 D안(요약 + 펼치기)

상태: **완료** (시각 확인은 Jarvis의 병합 후 네이티브 QA 몫 — 시뮬레이터 사용 금지).
브랜치 `design/route-card-d`, 기준 main @ 84c290eb. 커밋: eea941e6 → 89b5f6b3 → becb8486 → 83995616(REPORT) → 81910020 (+ REPORT 갱신 커밋).

## 구현 항목별 상태
| # | 항목 | 상태 | 비고 |
|---|------|------|------|
| 1 | 카드 순서: 헤더 → 큰 분·delta·부제 → 경로 영역 → 구분선 → 통계 3칸 → 버튼 2개 | 완료 | 통계가 있으면 구분선은 통계 위(`.st3` border-top), footer 자체 테두리는 제거 |
| 2a | 환승 0회 → `JourneyStrip` | 완료(확인 필요) | 아래 「확인 필요 ②」 |
| 2b | 환승 1회+ → D안 요약 행 + 회색 환승 줄 「환승 N회 ・ 교대, 양재 … 경로 보기 ⌄ / 접기 ⌃」 | 완료 | `RouteSummary.tsx` |
| 2c | 환승 줄 press → 세로 타임라인(기본 접힘) | 완료 | `RouteTimeline.tsx`, `useState` 로컬만 |
| 2d | 접근성: role=button, state={expanded}, 라벨 「경로 보기, 환승 N회」, minHeight 44 | 완료 | 장식 아이콘은 Pressable/accessible 행 안에 묶여 개별 노출 없음. 요약 행 라벨은 「경로: …」(저녁 레그에도 히어로가 나오므로 「출근」 고정 금지) |
| 3 | 데이터: 기존 route에서만 파생 | 완료 | `useCommuteRouteSummary`에 `legs`(읽기 전용) 추가 |
| 4 | 통계 3칸을 히어로 안으로 | 완료 | 「N회 / N개 역 / N원」 (디자인 띄어쓰기 「개 역」), 미확정 값은 「—」 |
| 4' | CommuteRouteCard 대체 | **보류 — 확인 필요** | 아래 「확인 필요 ①」 |
| 5 | Placeholder·경로 없음 상태 | 불변 | `route`는 `routeSummary.ready`일 때만 전달, 없으면 카드가 예전 그대로 |
| 6 | 라이트·다크 토큰 | 완료 | primaryBg/primaryNormal/accentText/labelOnColor/bgSubtle/lineSubtle/labelAlt, 노선색은 `getSubwayLineColor`/`LineBadge` |

## 생략한 데이터 (가짜 값 금지)
- 출발역→승강장 「도보 n분」 행: 경로 모델에 도보 시간 없음 → **행 자체 생략**.
- 환승역 「환승 ・ 도보 n분」의 도보 분: transfer segment의 `estimatedMinutes`는 환승 가중 시간이지 도보 시간으로 보장되지 않음 → **「환승」만 표시**.
- 환승역 통과 시각(08:33·08:39): 구간별 시각 데이터 없음 → **생략**. 출발·도착 시각은 기존 hero의 `departureTime`/`arrivalTime` 그대로.
- 부제 「지금 출발하면 09:00 도착」(디자인 문구): **기존 「07:30 출발 시 08:46 도착」 유지**. 코드 주석상 새벽에 「지금 출발하면」이 거짓 사실 주장이 되어 바꾼 이력이 있음 → COMMON 카피 규칙(사실 주장 문구 변경 금지).

## 확인 필요
0. **작업 목록 원본**: 지시문은 `dev/active/rc-d/qa-native/REPORT.md`를 원본으로 지목했지만 이 레인 폴더에 `qa-native/`가 없다(`ls dev/active/rc-d` = artifact·BRIEF·COMMON·logs). BRIEF.md를 작업 목록 원본으로 사용했다.
1. **CommuteRouteCard 유지**: 홈의 `CommuteRouteCard`에는 히어로에 없는 고유 동작 「경로 변경 ›」(`onPressEdit` → `handleOpenCommuteSettings`)이 있고, hero 예측이 없을 때(`effectiveHero` null)에도 단독 렌더된다. BRIEF 4항에 따라 카드를 지우지 않았다. 그 결과 예측이 있을 때 홈에서 환승/이동/요금이 **히어로와 카드에 두 번** 보인다. 제거하려면 「경로 변경」 진입점을 어디로 옮길지 결정 필요(★추천: 히어로 헤더 또는 요약 행 옆에 기존 `handleOpenCommuteSettings` 링크를 두고 카드 제거).
2. **환승 0회 표시**: BRIEF는 「현재 JourneyStrip 가로 표시 유지」라고 했지만, 기준 커밋의 히어로에는 JourneyStrip이 없었다(현재 앱 캡처 `app-home-now.png`도 텍스트 「산곡 → 선릉」만). 디자인 01은 노드형 가로 행(집 아이콘 → 도보 → 노선 배지 → 열차 → 도착)이다. BRIEF 문구대로 기존 `JourneyStrip` 컴포넌트(노선색 바 「2 ・ 18분」)를 넣고 「출발 → 도착」 텍스트 줄을 유지했다. 01 노드형으로 바꿀지 결정 필요.
3. 시각 검증 미실시: 시뮬레이터 금지로 렌더 대조(D-light/D-dark/D-expanded-*)는 코드상 px·토큰 대조만 했다. 병합 후 네이티브 QA에서 확인 필요.

## i18n 변경 요청
없음 — 「경로 보기」「접기」「개 역」은 `translations.ts`에 키가 없어(grep 0건) 컴포넌트 하드코딩(기존 히어로 문구와 같은 방식).

## 공통 변경 요청
없음.

## 새로 연결한 버튼·링크
- 환승 줄 토글(`route-summary-toggle`) — 로컬 UI state만, 핸들러·라우트 연결 없음. 기존 히어로 `onPress`(WeeklyPrediction)·footer 버튼은 그대로.

## 변경 파일
- `src/hooks/useCommuteRouteSummary.ts` — `CommuteRouteLeg`, `deriveRouteLegs`, `legs?` 필드(추가만)
- `src/components/design/RouteSummary.tsx`(신규), `RouteTimeline.tsx`(신규), `MLHeroCard.tsx`(optional `route` prop), `index.ts`(export 추가)
- `src/screens/home/HomeScreen.tsx` — `route={routeSummary.ready ? routeSummary : undefined}` 한 줄
- 테스트: `src/hooks/__tests__/useCommuteRouteSummary{,.integration}.test.ts`, `src/components/design/__tests__/{RouteSummary,hero}.test.tsx`

## blast radius (공유 훅 변경)
`useCommuteRouteSummary` 호출부: `useCommuteHeroEstimate`(HomeScreen·WeeklyPredictionScreen 공유), `useCommuteDiagnostics`(routeSummary 수신). 필드 **추가만** — 기존 필드 값·ready 판정 불변. 기존 단위 테스트의 exact `toEqual` 1곳에 `legs: expect.any(Array)`만 추가.

## 게이트 (fresh, 이 worktree, 최종 커밋 기준)
- `npx tsc --noEmit -p . ; echo EXIT=$?` → **EXIT=0**
- `npx eslint --no-eslintrc -c .eslintrc.js --no-ignore --max-warnings 0 <변경 11파일> ; echo EXIT=$?` → **EXIT=0**
- `node scripts/lint-typography.cjs <변경 11파일> ; echo EXIT=$?` → **EXIT=0**
- `npx jest src/screens/home src/components/design src/hooks --watchman=false --maxWorkers=2 ; echo EXIT=$?` → **EXIT=0** (58 suites, 1046 passed, 23 skipped)
- 로그: `dev/active/rc-d/logs/` (커밋 안 함)

테스트:
- 훅 legs 4건(단위 3 + 실그래프 산곡↔선릉 1: 7호선→강남구청→`bundang`) — RED(5 failed, legs undefined) → GREEN(20/20).
- RouteSummary/RouteTimeline 11건(실경로 bundang 구간 「수인분당선 ・ 2개 역」/배지 「분당」 정확값 포함), hero 분기 6건 — 기본값 `useState(true)` 변조 시 3건 FAIL → 원복 PASS.
- HomeScreen 연결 2건(ready=true → 히어로 안 route-summary·통계 / ready=false → 없음) — HomeScreen의 `route=` 줄 제거 시 1건 FAIL → 원복 PASS. 테스트 목(`lucide-react-native`)에 새 아이콘 3종 추가(목 누락으로 크래시하던 것, 실제 lib에는 존재).
- 기존 히어로 버튼·CommuteRouteCard 핸들러 테스트 불변.
기존 실패: 없음.

사용 스킬:
- test-automation — 테스트 위치·패턴(ThemeProvider wrap, testID 우선) 적용
- react-native-development — memo+displayName, StyleSheet, 접근성 체크리스트 적용
- verification-before-completion — 최종 보고 전 4종 게이트·jest fresh 재실행, 변조로 RED 재확인
- test-driven-development: 별도 로드 안 함 — 훅은 RED→GREEN 순서로 진행, 컴포넌트는 변조(mutation)로 RED 확인
- 서브에이전트 분할: 안 함 — 4파일이 한 타입 체인(hook legs → RouteTimeline → RouteSummary → MLHeroCard)으로 묶여 분할 이득보다 재적재 비용이 큼

검증: tsc·eslint·lint-typography·jest(home/design/hooks) 전부 EXIT=0(최종 커밋 기준 fresh). D-dark·D-expanded-dark PNG를 직접 보고 토큰 대응(primaryBg/primaryNormal/accentText/bgSubtle) 확인. **미검증**: iOS/Android 실제 렌더(시뮬레이터 금지), 픽셀 대조, Codex 리뷰(브리프 미요청).
위험·영향 범위: 홈 ML 히어로 카드 레이아웃(예측이 있고 경로가 계산될 때만 경로 영역·통계 표시). 잘못되면 히어로 카드의 높이·배치가 깨지거나 환승 줄 토글이 동작하지 않음. WeeklyPrediction은 훅 반환에 필드가 하나 늘어날 뿐 표시 불변. 데이터·네비게이션·저장 경로 변경 없음.
되돌리는 법: `git revert 81910020 becb8486 89b5f6b3 eea941e6` (또는 HomeScreen의 `route=` 한 줄 제거로 히어로만 예전 모습).


## r2 (BRIEF-r2: 확인 필요 ①② 반영)

| 항목 | 상태 |
|---|---|
| ① 히어로가 경로를 보여줄 때(예측 + 요약 ready + legs ≥ 1) 홈 `CommuteRouteCard` 미렌더, 그 외엔 기존대로 렌더 | 완료 |
| ① 히어로 「경로 변경 ›」 링크(`MLHeroCard.onPressEditRoute` → 기존 `handleOpenCommuteSettings`, role link, 라벨 「경로 변경」, 44pt, accentText) | 완료 |
| ② 환승 0회 → 디자인 01 노드형 `RouteDirect`(출발 원형+역명+시각 / 노선 배지+N호선+환승 없음 / k개 역 ・ m분 / 도착 원형+역명+시각). 도보 분은 데이터 없어 생략. 「출발 → 도착」 텍스트 줄 제거 | 완료 |
| `JourneyStrip` 파일 | 유지(RouteCard 등 다른 화면 사용). 히어로에선 origin/destination 없는 단일 구간일 때만 폴백 |

- 선택: ★ 카드 숨김 조건에 `legs.length > 0` 포함 — legs 없으면 히어로에 경로 영역·링크가 없어 「경로 변경」 진입점이 사라지기 때문.
- 변경 파일: components/design/{RouteDirect.tsx(신규),MLHeroCard.tsx,index.ts}, screens/home/HomeScreen.tsx, 테스트 hero.test.tsx·HomeScreen.test.tsx.
- 게이트: tsc EXIT=0 / eslint(ESLINT=0) / lint-typography EXIT=0 / jest src/screens/home src/components/design src/hooks → 58 suites, 1049 passed, EXIT=0.
- 테스트: 노드형 행 렌더·JourneyStrip 미렌더·폴백·링크 핸들러(hero), 히어로+legs 시 카드 숨김 + 링크→CommuteSettings(HomeScreen). 시각 검증(시뮬레이터)은 금지라 미수행.
- 검증: 위 명령 실행. 미검증: 실기기/시뮬레이터 렌더.
- 위험·영향 범위: 홈 히어로+경로 요약 ready 상태에서 카드의 「이 경로로 길안내 시작」 CTA가 사라짐(히어로 footer 「길안내 시작」이 같은 핸들러로 대체). 링크 위치(marginBottom 음수)는 시각 확인 필요.
- 되돌리는 법: 이 r2 커밋 `git revert <SHA>`.
- 사용 스킬: 없음 — 소규모 직접 구현(TDD 순서는 테스트와 병행).

## r3 — 시뮬레이터 대조 갭 2건

- 갭1 타임라인 레일: 원인 = `RouteTimeline` 레일이 `alignSelf:'stretch'`(열 방향 axis에서는 너비만 늘림)라 높이 0pt. `flex:1`(너비 4)로 교체, 역 행(출발·환승·도착)에 위/아래 stub(4px, 인접 구간 노선색)을 추가해 노드 사이를 연속 선으로 연결. testID `route-timeline-rail-<i>`. 도보 점선 행은 도보 데이터가 모델에 없어 미표시(기존 방침).
- 갭2 부제 간격·경로 변경 링크: 부제가 있을 때 링크를 부제와 같은 줄 오른쪽 끝으로 끌어올림(height 24, marginTop -(16+24), marginBottom -4 → 부제 아래 12pt 뒤 요약 행). hitSlop {10,8}로 44pt 터치. 부제 없을 때는 기존 스타일 유지. 라벨·role·testID·핸들러 불변.
- 변경 파일: MLHeroCard.tsx, RouteTimeline.tsx, __tests__/RouteSummary.test.tsx(레일 style 단언 추가).
- 검증: tsc EXIT=0, eslint EXIT=0, lint-typography EXIT=0, `jest src/screens/home src/components/design src/hooks --watchman=false` 58 suites pass EXIT=0. 시뮬레이터 재캡처는 미검증(Jarvis 몫).
- 위험·영향 범위: 홈 ML 히어로 레이아웃(링크 음수 마진은 subtext 24pt 줄높이 가정), RouteTimeline 사용처(RouteSummary 펼침).
- 되돌리는 법: 이 커밋 `git revert <SHA>`.
- 사용 스킬: 없음 — 순수 스타일 2건.
