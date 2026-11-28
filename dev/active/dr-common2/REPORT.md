# REPORT — dr-common2 (공통 토큰·아톰 2차)

기준: `design/refresh-20261129` @ 3a248c40. 브랜치: `design/dr-common2`. push 안 함.

## 항목별 상태
| # | 항목 | 상태 | 커밋 |
|---|------|------|------|
| 1 | semantic 토큰 추가(라이트·다크·고대비) | 완료 | da22f2e5 |
| 2 | 다크 bgSubtlePage #14191E→#0F1115 (라이트 #F7F8FA는 디자인과 동일→불변) + 테스트 | 완료 | da22f2e5 |
| 3 | Pill 테마 인지형 + optional `shape: 'pill'\|'rect'`(rect=높이 24·r6) | 완료 | 150f4d02, a1e3e0c1(라이트 primary 대비 보정) |
| 4 | FavoriteRow `selected`/`leading`/`trailing`/`minutesSize` + 편집 모드 연필을 카드 안으로 | 완료 | dc6968a9 |
| 5 | JourneyStrip 28pt 노선색 막대·막대 안 라벨·화살표 | 부분 | 6fcdb47d |
| 6 | LegalDocumentScreen 37·38 (제안본 검토 후 적용) | 완료 | 1bf0a03a, adc7b114(푸터 대비 보정) |
| 7 | GuidanceStepRow `variant='prediction'` + 예측 화면 연결 | 완료 | 4e183623 |
| 8 | 알파 파생값·하드 스크림 → 새 토큰 | 완료(금지 경로 대상 없음, 일부 남김 — 아래) | 2df96255, 43cd7bc0, b001684a |
| 9 | jest lucide 매핑 `require.resolve` | 완료(재현됨) | 93f783f2 |

커밋 목록(오래된 순 아님):
```
adc7b114 fix(settings): Legal 푸터 이메일 라이트 대비 4.5:1 유지
b001684a style(tokens): GuidanceStepRow 완료 상태 green700 → positiveText
106b629b docs(dr-common2): REPORT·PROGRESS 최종화
43cd7bc0 style(tokens): FavoriteRow 곧 도착 하드 색 → statusPositive/positiveText
a1e3e0c1 fix(design): Pill primary 라이트 글자색 대비 4.5:1 유지
dc6968a9 style(favorites): 15·16 즐겨찾기 목록·편집 디자인 리프레시
1bf0a03a style(settings): 개인정보처리방침·이용약관(37/38) 디자인 리프레시
4e183623 style(prediction): 02 예측 화면 구간 리스트 디자인 리프레시
6fcdb47d style(design): 17 경로 비교 JourneyStrip 디자인 리프레시
2df96255 style(tokens): 알파 파생 틴트·하드 스크림을 새 semantic 토큰으로 교체
e6602a14 docs(dr-common2): REPORT 초안·PROGRESS
150f4d02 style(design): Pill 테마 인지형 + optional shape='rect'
da22f2e5 style(tokens): 디자인 .lm semantic 토큰 추가 + 다크 page 배경 #0F1115
93f783f2 fix(test): lucide moduleNameMapper를 require.resolve로 (중첩 worktree에서 깨짐 재현)
(+ 이 REPORT 최종 커밋)
```

### 항목별 메모
- **3 Pill**: 라이트 `accentText`(#0066FF)는 `primaryBg`(#EAF2FE) 위 4.29:1로 12pt 텍스트 4.5:1 미달 → 라이트(고대비 포함)는 기존과 같은 `primaryPress`(#0044BB), 다크만 `accentText`. 판별은 토큰 세트의 `labelStrong` 값으로 해 추가 훅 없음(화면 테스트들의 `@/services/theme` 부분 mock 호환). cool 톤은 디자인 짝 토큰이 없어 기존 cyan 10% 유지.
- **4 FavoriteRow**: 카드 스펙(bgBase·lineSubtle·r16·14/16·16/700·별칭 primary sm Pill·분 22/800)은 이미 일치. 추가: `selected`(primaryNormal 2px, 패딩 1px 보정), `leading`/`trailing` 슬롯, `minutesSize: 'md'|'sm'`(22/18). `DraggableFavoriteItem`이 편집 모드 연필 버튼을 `trailing`으로 카드 안에 넣고(같은 onEditPress·라벨·testID·44pt), 편집 중 카드에 `selected={isEditing}`, 편집 모드 분 18. `FavoritesScreen.tsx`는 변경 불필요. 테스트 스텁이 trailing을 그리도록만 수정(단언 불변).
- **5 JourneyStrip**: 탑승 구간 28pt pill 막대(호선색, 안쪽 「호선 · 분」 labelOnColor caption2/700), 도보 구간은 회색 배경 제거·발자국 14pt+분, 화살표 14 labelAlt. 하드 `#FFFFFF`·rgba 제거. **부분 사유**: 양 끝 도보 아이콘·분은 호출부(`RouteCard.tsx:59`, `AlternativeRouteCard.tsx:21`의 `routeToLegs`)가 walk 구간을 만들지 않아 표시 안 됨(새 데이터 금지·쓰기 경로 밖). 01(홈)·02(예측)는 PNG 대조 결과 JourneyStrip이 아닌 다른 요소(홈=구간 진행 막대, 예측=구간 리스트)이고 코드상 JourneyStrip 사용처는 RouteCard·AlternativeRouteCard 둘뿐 → 01·02는 이 아톰 대상 아님. 가운뎃점은 텍스트 대신 3pt 원형 View(기존 텍스트 단언 보존).
- **6 Legal**: 제안본 대비 변경 — 아이콘·「제 N 조」·푸터 이메일 색 `primaryNormal`→`accentText`(디자인 `--accent-text`), eyebrow/제목 `typeStyle` 토큰화, 하단 여백 64→32(디자인), 푸터 Mail 아이콘 제외(Privacy/Terms 화면 테스트의 lucide mock에 Mail 없음 — 쓰기 경로 밖). testID·접근성·onPress·onLayout·scrollTo·한글 문구 줄 전후 비교 동일.
- **7 GuidanceStepRow**: `variant?: 'guidance'|'prediction'`(기본 guidance=현재 모습). prediction=40px 원형 bgSubtle 아이콘, 제목 15/22/700, 부제 13/18 labelAlt, 행 구분선 lineSubtle, 오른쪽 분 값 16/800 + 「분」. `WeeklyPredictionScreen`이 이미 GuidanceStepRow 사용 → variant 전달 + 카드 내부 패딩만 조정. 오른쪽 분 값은 부제에 이미 있는 `durationMinutes`를 같은 반올림으로 보여주는 것(새 데이터 아님, BRIEF 7이 요구). 0분 스텝은 숨김.
- **8 토큰 교체**: 시트 스크림 `rgba(0,0,0,0.5)`→`semantic.sheetBackdrop` (DestinationFilterSheet·StationRebaseSheet·TrainSelectSheet·SettingPicker·VibrationPicker), `statusPositive+1A`→`positiveBg`(SelectableTrainCard), `green+1A`→`positiveBg`(TrainSelectionScreen LIVE 배지), AlertsScreen `tintOf()` 앞에 negative/cautionary/positive Bg 매핑(그 외 색은 기존 tintOf 유지), DelayNotificationScreen 틴트 상수→`negativeBg`/`cautionaryBg`(두 테마 값 동일), LocationPermissionScreen `statusColor+'20'`→상태별 Bg, FavoriteRow 곧 도착 `#00A84D/#008F30`→`statusPositive/positiveText`, GuidanceStepRow 완료 상태 `green700`(노드·레일·메타)→`positiveText`(b001684a).

## 9번 재현 증거
이 worktree에 `node_modules` 없음(`ls node_modules` → No such file). 수정 전 `npx jest src/styles src/components/design` → `Could not locate module lucide-react-native mapped as: …/worktrees/dr-common2/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js`, **Test Suites: 5 failed, 3 passed**. 수정 후 같은 명령 **8 passed / 86 tests passed**. `node -e "require.resolve('lucide-react-native')"` → `…/LiveMetro/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js`(Node "require" 조건 = 기존에 고정했던 CJS 경로와 동일 파일). 일반 체크아웃(CI)에서도 같은 파일로 해석(추정 — CI 실행은 안 함).

## 대비 표 (1번, WCAG 2.x, 틴트 배경은 bgBase 위 합성)
| 세트 | 토큰 | 텍스트 | 배경(합성) | 대비 | bgBase 위 대비 |
|---|---|---|---|---|---|
| light | positiveText | #007A29 | rgba(0,191,64,0.10) on #FFFFFF | 4.99 | 5.50 |
| light | negativeText | #C42727 | rgba(255,66,66,0.10) on #FFFFFF | 5.04 | 5.73 |
| light | cautionaryText | #8A5A00 | rgba(255,180,0,0.16) on #FFFFFF | 5.38 | 5.93 |
| light | violetText | #6541F2 | rgba(151,71,255,0.12) on #FFFFFF | 4.98 | 5.85 |
| light | accentText | #0066FF | primaryBg #EAF2FE on #FFFFFF | 4.29 | 4.83 |
| dark | positiveText | #3DD46C | rgba(0,191,64,0.10) on #1B1C1E | 7.59 | 8.80 |
| dark | negativeText | #FF8080 | rgba(255,66,66,0.10) on #1B1C1E | 6.35 | 7.03 |
| dark | cautionaryText | #FFC233 | rgba(255,180,0,0.16) on #1B1C1E | 7.54 | 10.57 |
| dark | violetText | #B79BFF | rgba(151,71,255,0.12) on #1B1C1E | 6.65 | 7.43 |
| dark | accentText | #6FA8FF | primaryBg rgba(0,102,255,0.16) on #1B1C1E | 6.16 | 7.08 |
| lightHC | positiveText | #005C1F | rgba(0,191,64,0.16) on #FFFFFF | 7.05 | 8.23 |
| lightHC | negativeText | #9E1515 | rgba(255,66,66,0.16) on #FFFFFF | 6.64 | 8.17 |
| lightHC | cautionaryText | #5C3C00 | rgba(255,180,0,0.24) on #FFFFFF | 8.63 | 9.99 |
| lightHC | violetText | #4A26C9 | rgba(151,71,255,0.16) on #FFFFFF | 7.02 | 8.71 |
| lightHC | accentText | #0044BB | primaryBg #D4E3FE on #FFFFFF | 6.37 | 8.25 |
| darkHC | positiveText | #6BF294 | rgba(0,191,64,0.20) on #000000 | 11.48 | 14.75 |
| darkHC | negativeText | #FFA8A8 | rgba(255,66,66,0.20) on #000000 | 9.47 | 11.42 |
| darkHC | cautionaryText | #FFD666 | rgba(255,180,0,0.24) on #000000 | 9.73 | 15.06 |
| darkHC | violetText | #D2C2FF | rgba(151,71,255,0.20) on #000000 | 11.05 | 12.90 |
| darkHC | accentText | #A3C8FF | primaryBg rgba(111,168,255,0.24) on #000000 | 8.63 | 12.26 |

- 추가 행(accentText의 다른 배경):
| 세트 | 텍스트 | 배경 | 대비 |
|---|---|---|---|
| light | accentText #0066FF | page #F7F8FA | 4.55 |
| light | accentText #0066FF | bgSubtle over #FFFFFF | 4.39 |
| light | accentText #0066FF | bgSubtle over page | 4.14 |
| light | primaryPress #0044BB | bgSubtle over page | 7.07 |
| dark | accentText #6FA8FF | page #0F1115 | 7.85 |
| dark | accentText #6FA8FF | bgSubtle over bgBase / page | 6.00 / 6.83 |
- 미달 처리: 라이트 `accentText`는 `primaryBg`(4.29)·`bgSubtle`(4.14~4.39) 위에서 4.5 미달 → Pill primary(a1e3e0c1)와 Legal 푸터 이메일(adc7b114)은 라이트(고대비 포함)에서 `primaryPress`, 다크는 `accentText`. Legal의 「제 N 조」 eyebrow는 bgBase(4.83)·page(4.55) 위라 그대로.
- 고대비 세트는 모두 6.3:1 이상.

## 영향 화면 목록 (공통 아톰·토큰 변경이 닿는 곳)
- **다크 bgSubtlePage**: bgSubtlePage를 쓰는 모든 다크 화면 배경(홈·즐겨찾기·설정·알림·역·길안내 등 — 토큰 사용처 전부).
- **Pill**: HomeScreen, WeeklyPredictionScreen, CommuteSettingsScreen, CommuteAlertRow, MLHeroCard, CommunityDelayCard, FavoriteRow(→홈 즐겨찾기·즐겨찾기 화면), ArrivalCard, SelectableTrainCard, 그리고 금지 경로 화면 ReportFeedbackScreen·ReportDetailScreen·ReportCard·FavoritesOnboardingScreen(아톰 변경으로 다크에서 색이 테마를 따름).
- **FavoriteRow**: 홈 즐겨찾기 행(HomeFavoriteRow — 새 prop 미전달, 외형 불변), 즐겨찾기 화면(편집 모드 변경).
- **JourneyStrip**: RouteCard·AlternativeRouteCard(경로 탭·대안 경로 화면).
- **GuidanceStepRow**: 길안내(기본 variant, 불변), 주간 예측(prediction variant).
- **sheetBackdrop**: 길안내 3개 시트, 설정 피커 2종(값 동일 → 외형 불변).

## 1차 레인 「공통 변경 요청」 대조
| 레인 | 요청 | 처리 |
|---|---|---|
| shell-home 1 | 다크 bgSubtlePage → #0F1115 | 반영 da22f2e5 |
| shell-home 2 | pos/warn/accent 텍스트 토큰 | 반영 da22f2e5 |
| shell-home 3 | Pill 테마 인지형 | 반영 150f4d02·a1e3e0c1 |
| shell-home 4 | GuidanceStepRow 예측 variant | 반영 4e183623 |
| shell-home 5 | SectionHeader/MLHeroCard 변경 참고 | 정보 공유(요청 아님) — 조치 없음 |
| station-guidance 1 | positiveText/positiveBg; 05 중립 pill·04 statusPositive+1A 근사 | 토큰 반영 da22f2e5, 04 SelectableTrainCard·TrainSelectionScreen 2df96255, 05 GuidanceStepRow 완료색 b001684a. 05 「중립 pill」(RouteGuidanceScreen/GuidanceNowCard 등)의 tone 변경은 색 값 교체가 아니라 톤 선택 변경이라 보류 — 해당 화면 레인 후속 |
| station-guidance 2 | accentText·다크 page | 반영 da22f2e5 |
| station-guidance 3 | 15·13·32px 타입 토큰 부재 | 보류 — BRIEF 범위 밖(새 토큰 금지) |
| station-guidance 4 | jest lucide require.resolve | 반영 93f783f2 |
| fav-route-map-alerts 1·2 | FavoriteRow·JourneyStrip | 반영 dc6968a9·6fcdb47d(5는 부분) |
| fav-route-map-alerts 3 | RootNavigator SubwayMap 헤더 | 보류 — `src/navigation/**` 수정 금지(BRIEF diff 비어 있어야 함) |
| fav-route-map-alerts 4·5 | 다크 page·틴트 토큰·AlertsScreen tintOf | 반영 da22f2e5·2df96255 |
| settings-a 1 | negative/cautionary Bg·warn/neg Text·accentText·backdrop | 반영 da22f2e5, 사용처 2df96255(DelayNotification 틴트·피커 backdrop) |
| settings-a 2 | 15·13px 타입 토큰 | 보류 — 새 토큰 금지 |
| settings-a 3 | Pill 출근/퇴근 rect(24·r6) | 반영 150f4d02 — 디자인 `.wb-badge` `height:24px;border-radius:6px` 확인(27 HTML). 6은 토큰 r2(4)·r4(8)와 등거리라 디자인 원값 유지. **CommuteSettingsScreen/CommuteAlertRow에 `shape="rect"` 연결은 쓰기 경로 밖 → 설정 A 후속** |
| settings-a 4·5 | 레인 내부 후속 | 이 레인 대상 아님 |
| settings-b 1 | LegalDocumentScreen 37·38 | 반영 1bf0a03a·adc7b114 |

## 다크 page 이음매 점검
`grep -rn 14191E src App.tsx app.json` → `src/styles/modernTheme.ts`의 `WANTED_TOKENS.cool[900]` 팔레트 정의 1건뿐, `cool[900]` 사용처 0건. 하드코딩된 다크 루트/내비게이션 배경 없음(테스트 mock `HomeScreen.test.tsx:406`의 #14191E는 mock 값이라 무관).

## 디자인에만 있는 요소(미구현)
- 15: 행별 `⋯` 더보기, 카드 내 알림 끄기/삭제 버튼(현재 스와이프). 16: 「잡고 끌어 순서 변경 · 연필을 눌러 세부 편집」 안내 문구(새 카피).
- 17: 양 끝 도보 구간(호출부 데이터 없음).
- 02: 승차 행 호선색 원 아이콘, 「도보/대기/승차/도보」 구성·「혼잡」 칩·출구 정보, 섹션 헤더 「길안내 시작」.
- 37·38: PDF 다운로드 버튼, 푸터 「앱 내 도움말」 링크, 푸터 메일 아이콘.

## 금지 경로라 바꾸지 않은 8번 대상
- 스캔(`git diff 0f233ca..HEAD -- src` 알파 접미·rgba 패턴) 결과 금지 경로(auth·onboarding·delays·feedback·statistics) 안의 대상 **없음**. 해당 경로의 Pill 사용처는 아톰 변경으로 자동 반영.
- 남긴 것(색 값 교체가 아니거나 짝 토큰 없음): `TrainArrivalCard.tsx:125` 호선색+'20'(호선 틴트), `MarkdownViewer.tsx:183`·`DelayNotificationScreen.tsx:737` `rgba(0,102,255,0.10)`(primary 10% — primaryBg와 값 다름), `DelayNotificationScreen.tsx:93` amber700 글자(모듈 상수라 테마 분기 불가 — 화면 리팩터링 필요), (GuidanceStepRow green700은 b001684a에서 교체 완료.)

## 게이트 (이 worktree, HEAD 기준 fresh)
- `npx tsc --noEmit -p .` → EXIT=0 (logs/tsc-final2.log, 마지막 코드 커밋 adc7b114 이후)
- `npx eslint --no-eslintrc -c .eslintrc.js --max-warnings 0 <변경 26파일>` → EXIT=0 (logs/eslint-final2.log)
- `npm run --silent lint:typography` → EXIT=0
- 전체 `npx jest --watchman=false --silent --maxWorkers=2` → EXIT=0, `Test Suites: 1 skipped, 380 passed, 380 of 381 total` / `Tests:       25 skipped, 6925 passed, 6950 total` (logs/jest-full2.log)
- `git diff design/refresh-20261129 -- src/services src/hooks src/models src/navigation App.tsx` → 비어 있음

## 서브에이전트
| 항목 | 브랜치 | 커밋 → 통합 | 결과 |
|---|---|---|---|
| 4 | worktree-agent-aec72f971118898f1 | 45bc092d → dc6968a9 | 게이트 4종 EXIT=0, 141 tests |
| 5 | worktree-agent-af899d16547c13fbf | a956ce81 → 6fcdb47d | 게이트 4종 EXIT=0, 110 tests(23 skipped) |
| 6 | worktree-agent-ab5d65b5b8691c4d3 | 9b75cbe3 → 1bf0a03a | 게이트 4종 EXIT=0, 19 tests |
| 7 | worktree-agent-a9611264188efd7d1 | c61e0f81 → 4e183623 | 게이트 4종 EXIT=0, 39 tests |
서브에이전트 worktree·브랜치 4개는 남아 있음(정리는 Jarvis 몫).

## 확인 필요
- 실기기/시뮬레이터 렌더 대조는 하지 않음(PNG·HTML 수치 대조와 테스트 스타일 단언까지).
- JourneyStrip 짧은 구간(예: 「신분당 · 3분」)이 분 비례 폭·최소 36pt라 말줄임될 수 있음. 밝은 호선색(경의중앙·수인분당) 위 흰 글자 대비 4.5 미달 가능.
- FavoriteRow `selected` 기준을 편집 폼이 열린 카드(`isEditing`)로 함 — 체크박스 선택까지 넓힐지 결정 필요.
- Codex 검증(/codex:review)은 이 레인에서 실행하지 않음 — Jarvis 게이트 필요.

검증: 위 게이트 5종을 HEAD에서 fresh 실행(결과 위). 실기기·웹 렌더 대조·CI 실행·Codex 리뷰는 미실행.
위험·영향 범위: 다크 페이지 배경이 전 화면에서 #14191E→#0F1115로 더 어두워짐. Pill 색이 다크에서 디자인 텍스트 토큰으로 바뀜(금지 경로 화면 포함). 즐겨찾기 편집 모드 연필 위치·테두리, 경로 카드 막대 모양, 예측 화면 구간 행, 법률 문서 화면 레이아웃 변경. 로직·카피 불변이 의도이며, 틀렸다면 해당 화면의 외형만 영향.
되돌리는 법: `git revert --no-edit 93f783f2^..HEAD`(레인 전체; 또는 `git reset --hard 3a248c40`로 브랜치를 기준점으로 — 파괴적이므로 Jarvis 판단) 또는 항목별 커밋 revert(위 표). jest.config만 되돌리려면 `git revert 93f783f2`.
사용 스킬: 없음(Skill 미호출) — 45분 상한 안에서 BRIEF 지시와 repo 규칙(.claude/rules) 직접 적용, 검증은 verification-before-completion 원칙(fresh 실행 증거)대로 수동 수행.
테스트: modernTheme.test(토큰 값·다크 page·HC 키 완전성), atoms.test(Pill 토큰 색·rect·라이트 primary 대비, ThemeProvider 래핑), FavoriteRow.test(+3), JourneyStrip.test(+1), GuidanceStepRow.test(+3), DraggableFavoriteItem.test 스텁 갱신. red→green: 9번은 수정 전 5 suites FAIL → 수정 후 PASS. 나머지는 신규 단언 추가 후 PASS(별도 red 기록 없음).
기존 실패: 없음(9번 lucide 매핑은 이 worktree에서만 재현되던 환경 문제로 수정함).
