판정: 완료 (N 1/1, A 6/7 + 1 제외, A+ 1 제외)

# REPORT — dr2-shell: 공통 셸(네비게이션 헤더·디자인 아톰) 네이티브 갭

- 브랜치 `design/dr2-shell`, 기준 86477c39. 커밋 4개(아래). push 안 함.
- 입력: qa-native/REPORT.md [영역 1], artifact/ref·qa-native/shots(_cmp-01·04·15 직접 확인), artifact HTML(01·04·15·24·25·32·33)에서 px·토큰 추출.

## 항목별 상태
| # | 분류 | 아트보드 | 항목 | 상태 | 커밋 |
|---|---|---|---|---|---|
| N1 | N | 04·24·25·32 | 루트 스택 헤더: 제목 headline2(17) 600 labelStrong + weightToFontFamily, chevron labelNeutral(디자인 `.ib`), `headerShadowVisible:false`, 배경 bgSubtlePage(디자인 `--page`) — 라이트·다크 토큰 | 완료 | 5aad48c5 |
| A1 | A | 26–38 | SettingsNavigator 헤더: 같은 공통 헬퍼(배경 페이지색·구분선 없음·제목 600) | 완료 | 5aad48c5 |
| A2 | A | 25 | Alerts `headerShown:false` — **dr2-home AlertsScreen 헤더 행과 함께 병합 필요** | 완료(짝 필요) | 5aad48c5 |
| A3 | A | 24 | SubwayMap headerRight 역 검색 아이콘 | 제외 — 기존 진입 경로 없음 | — |
| A4 | A | 01·02·15·24 | LineBadge `'수인분당선'` 약칭 「수인분당」→「분당」(표시 문자열만, id·색 불변) | 완료 | 58cfa877 |
| A5 | A | 01·15·16 | FavoriteRow: 노선 배지 기본 가로(24pt, gap 4), 홈용 `lineBadgeLayout="stack"`(22pt 세로, 44pt 고정 칸), 별칭·출퇴근 배지를 역명 뒤로 | 완료 | 2e36eb82 |
| A6 | A | 01 | HomeFavoriteRow:91 환승 배지 — `[station.lineId, ...station.transfers]` 중복 제거·최대 2(즐겨찾기 탭과 같은 짝) | 완료 | 2e36eb82 |
| A7 | A | 01 | MLHeroCard 신뢰도를 배지 행 오른쪽(space-between), 13/18 600 labelAlt. 도착 부제에서 신뢰도 분리 | 완료 | e9210f78 |
| — | A+ | 26 | 5번째 탭 「설정」→「나」+user 아이콘 | 제외(Jarvis 결정) | — |
| — | 참고 | — | modernTheme 전역 타입 스텝 | 제외(Jarvis 결정) | — |

### 세부 결정
- 헤더 공통화: `src/navigation/headerOptions.ts` `buildStackHeaderOptions(semantic)` 신설 → RootNavigator(인증 후 스택)·SettingsNavigator 둘 다 사용. native-stack `headerTitleStyle`은 fontFamily/fontSize/fontWeight/color만 받아 typeStyle() spread 대신 값을 명시.
- 헤더 배경 이음매 방지: 본문이 bgBase인 `TrainPosition`·`CurrentLocationMap`(Root)·`EditProfile`(Settings)은 화면 options에서 헤더 배경을 bgBase로 개별 지정. 나머지 헤더 노출 화면(TrainSelection·SubwayMap·DelayCertificate·DelayFeed(push)·설정 하위 화면)은 컨테이너가 bgSubtlePage임을 grep으로 확인.
- `useSemanticTokens()`는 RootNavigatorContent의 early return 위에서 호출(훅 순서 불변).
- FavoriteRow 기본값을 가로로 둔 이유: `DraggableFavoriteItem`(쓰기 경로 밖)이 기본값으로 15·16을 그리므로. 홈(01)은 디자인상 세로 쌓기라 HomeFavoriteRow만 opt-in.
- A3 제외 근거: `StationSearchModal`은 `FavoritesScreen.tsx:661`·`FavoritesOnboardingScreen.tsx:450` 안의 로컬 state로만 열리는 컴포넌트이고 역 검색 라우트는 없음. `SubwayMapScreen.tsx`에는 검색 state·핸들러가 없음(grep `navigation|Search` → StationDetail 이동만). 연결하려면 새 상태·새 진입 경로가 필요 → COMMON 1항(기능 불변) 위반이라 만들지 않음.

## 병합 주의 (★)
- **A2는 dr2-home의 AlertsScreen 헤더 행(뒤로+대제목)과 함께 병합해야 한다.** `AlertsScreen.tsx:397,408`의 SafeAreaView가 `edges={['left','right','bottom']}`(top 없음)라, 이 레인만 단독 병합하면 알림 화면에서 뒤로 버튼이 사라지고 콘텐츠가 상태바 밑으로 들어간다(iOS 스와이프 뒤로는 유지).
- LineBadge 「분당」은 LineBadge·`getLineShortLabel` 소비처 전부(홈·즐겨찾기·노선도·JourneyStrip·DelayReportForm 노선 라벨)에 반영된다.

## 새로 연결한 버튼·링크
없음 (A3 제외).

## i18n 변경 요청
없음 — 이 레인에서 바꾼 문구(「분당」, 신뢰도 위치)는 하드코딩 문구.

## 화면 쪽 헤더 덮어쓰기 확인
없음 — `grep -rnE "headerStyle|headerTintColor|headerTitleStyle|headerShadowVisible"` (src/screens/{station,map,settings,feedback,delays}, src/components/settings, 테스트 제외) 결과 0건. headline2 = 17/24 600(`modernTheme.ts:400`)으로 디자인 `.tt` 17과 일치.

## 공통 변경 요청
- `src/utils/transferLabel.ts:17` `'수인분당선': '수인분당'` — LineBadge는 이제 「분당」. 환승 배지 라벨도 디자인 원문 「분당」으로 통일하려면 utils 소유 레인이 바꿔야 함(이 레인 쓰기 경로 밖, `transferLabel.test.ts:19-20` 단언 동반).

## 변경 파일
- src/navigation/headerOptions.ts (신규), src/navigation/RootNavigator.tsx, src/navigation/SettingsNavigator.tsx, src/navigation/__tests__/headerOptions.test.ts (신규)
- src/components/design/LineBadge.tsx, src/components/design/FavoriteRow.tsx, src/components/design/MLHeroCard.tsx
- src/components/design/__tests__/atoms.test.tsx, FavoriteRow.test.tsx, hero.test.tsx
- src/screens/home/HomeFavoriteRow.tsx, src/screens/home/__tests__/HomeFavoriteRow.test.tsx

## 게이트 (이 worktree, fresh, 최종 HEAD e9210f78)
- `npx tsc --noEmit -p . ; echo EXIT=$?` → EXIT=0 (logs/final-tsc.log)
- `npx eslint --no-eslintrc -c .eslintrc.js --no-ignore --max-warnings 0 <변경 12파일>` → EXIT=0 (logs/final-eslint.log)
- `node scripts/lint-typography.cjs <변경 12파일>` → EXIT=0 (logs/final-typo.log)
- `npx jest <design·home·navigation·favorites + 변경 컴포넌트를 참조하는 테스트 27개> --watchman=false --maxWorkers=2` → EXIT=0, Test Suites 35 passed, Tests 791 passed / 23 skipped (logs/final-jest.log)
- 기준선(86477c39, 편집 전): tsc EXIT=0, jest 관련 14 suites 258 passed / 23 skipped (logs/base-*.log)

테스트: headerOptions.test.ts 신규(라이트·다크 매핑 — RED: 모듈 없음 EXIT=1 → GREEN), atoms.test 「분당」(RED 1 실패 → GREEN), FavoriteRow 레이아웃·배지 순서 4건 + HomeFavoriteRow 환승 배지 3건(RED 7 실패 → GREEN 39/39), hero.test 신뢰도 위치 2건(RED 2 실패 → GREEN). 로그: logs/red-*.log, logs/green-*.log. 동작 단언(onPress·내비게이션·분기)은 바꾸지 않음.
기존 실패: 없음.

검증: 위 게이트 4종 fresh 실행 EXIT=0. 미검증 — iOS/Android 네이티브 렌더(시뮬레이터 사용 금지, Jarvis 병합 후 재캡처 QA 필요): 헤더 실제 폰트·chevron 색·hairline 제거, 설정 하위 화면 헤더 높이(디자인 min-height 60 — native-stack 기본 높이 그대로), FavoriteRow 가로 배지가 긴 역명과 함께 들어가는 폭.
위험·영향 범위: 루트 스택·설정 스택에서 네이티브 헤더를 쓰는 모든 화면(TrainSelection·TrainPosition·DelayCertificate·DelayFeed(push)·SubwayMap·CurrentLocationMap·설정 하위 14화면)의 헤더 색·폰트가 바뀐다. Alerts는 dr2-home 짝 없이 병합하면 뒤로 버튼이 사라진다. FavoriteRow는 즐겨찾기 탭·편집 모드·홈 모두에 쓰인다. LineBadge 「분당」은 앱 전역 표시이며 수인분당선 배지 접근성 라벨도 「수인분당호선」→「분당호선」('bd'/'bundang'과 같은 값).
되돌리는 법: 묶음별 `git revert e9210f78`(MLHeroCard) / `git revert 2e36eb82`(FavoriteRow·홈 환승 배지) / `git revert 58cfa877`(LineBadge) / `git revert 5aad48c5`(헤더·Alerts). 전체는 `git revert 86477c39..f4da2c11`(docs 커밋 f4da2c11 포함).

사용 스킬:
- react-native-development → 테마 토큰·StyleSheet·접근성(배지 순서만 이동, 기존 label 유지) 체크
- test-automation → 각 묶음 RED→GREEN 테스트 먼저 작성, 스텁 mock 확장 패턴
- 서브에이전트: 분할 안 함 — 대상 6개 파일이 작고 헤더 헬퍼를 두 네비게이터가 공유해, worktree 통합 비용이 병렬 이득보다 큼(시간 상한 50분). 실제 구현 시간 약 15분.
