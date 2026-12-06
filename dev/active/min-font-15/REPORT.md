# min-font-15 REPORT — 앱 전체 최소 글자 크기 15px

## 결론
- `src/**`(테스트·.bak 제외)의 15 미만 `fontSize` 0줄, CommuteSettingsScreen 0줄. 토큰·헬퍼·가드가 15 기준.
- 게이트 4종(tsc·eslint·jest 전체·typography audit) 전부 EXIT=0.
- 선택: ★스크립트 일괄 치환 + 메인 직접 처리(사유: 기계적 치환이라 4초에 끝나고, 25분 상한에서 worktree 3개 분할·병합 비용이 더 큼). 서브에이전트 0개.

## 커밋 (base 2264116d, main 5c5ef3e1 이후)
| SHA | 내용 |
|---|---|
| cc2a1f40 | test(ui): 토큰 15·LineBadge 22dp 하한·가드 강화 (RED) |
| 3ab6d4f8 | fix(ui): src 전체 15px 치환·lineHeight 20·고정 높이 배지 보정·테스트 기대값 갱신 |
| 802c559b | docs(min-font-15): REPORT 초안 |
| 573aca70 | fix(ui): 토큰(caption2) 경유로 15px가 된 텍스트의 lineHeight 20·배지 minHeight 22 |
| (이 커밋) | docs(min-font-15): REPORT 갱신 |

## 치환 집계 (dev/active/min-font-15/logs/replace-stats.json)
- 파일 98개 · 451건: `fontSize: 13` 362건, `fontSize: 14` 86건, 상수 3건(`INFO_FONT_SIZE` 13, `LINE_CHIP_FONT_SIZE` 13, `BODY_FONT_SIZE` 14 → 15).
- 같은 스타일 객체의 `lineHeight` < 20 → 20: 126건(대부분 18 → 20).
- 상위: CommuteSettingsScreen 20, StationNavigatorScreen 18, GuidanceNowCard 16, StationSearchModal 13, CommutePredictionCard 13.
- **CommuteSettingsScreen**: base에서 `fontSize: 13/14` 20건(나머지 `\b1[34]\b` 매치는 아이콘 `size={14}`·주석 패딩 표기) → 0건.
- 줄바꿈된 `fontSize:\n 13`·`fontSize={…}`·삼항 리터럴: 치환 전 0건(가드로 확인).

추가 전수 조사(리터럴 외 경로, 모두 0줄):
```
$ grep -rniE "font[a-z]*size\s*(:\s*\w+\s*)?=\s*1[0-4]\b" src | grep -v __tests__   → 0줄 (camelCase 상수)
$ grep -rnE 'fontSize="[0-9]' src | grep -v __tests__                                  → 0줄 (SVG 문자열 prop)
$ grep -rnE "fontSize:\s*[A-Za-z_.]+\[" src | grep -v __tests__                        → 0줄 (인덱스 조회)
$ (토큰 사용 파일 66개) xargs grep -nE "lineHeight:\s*1[0-9]\b"                         → 수정 후 0줄
```
- `TrainMarkerOverlay.tsx:38 ARROW_SIZE = 14`는 `<Chevron size>` 아이콘 크기(글자 아님) → 무변경.

최종 재집계:
```
$ grep -rnE "fontSize:\s*([0-9]|1[0-4])(\.[0-9]+)?\b" src --include=*.ts --include=*.tsx | grep -v __tests__ | grep -v .bak | wc -l
0
$ grep -nE "fontSize:\s*([0-9]|1[0-4])(\.[0-9]+)?\b" src/screens/settings/CommuteSettingsScreen.tsx | wc -l
0
```

## 토큰·헬퍼 변경
| 위치 | 이전 → 이후 |
|---|---|
| src/styles/modernTheme.ts `MIN_FONT_SIZE` | 13 → 15 |
| modernTheme `TYPOGRAPHY.fontSize.xs / sm` | 13 / 14 → 15 / 15 |
| modernTheme `WANTED_TOKENS.type.caption1` | 14·lh20 → 15·lh21 (tracking·weight 유지) |
| modernTheme `WANTED_TOKENS.type.caption2` | 13·lh18 → 15·lh20 (하단 탭 라벨이 이 토큰 사용) |
| src/utils/themeUtils.ts `TYPOGRAPHY.sizes.xs / sm` | 13 / 14 → 15 / 15 |
| src/utils/fontFloor.ts | 이미 `MIN_FONT_SIZE` 참조 → 15로 자동 상향, 주석만 갱신 |
| src/components/design/LineBadge.tsx `fontSizeFor` | ≤18:13, ≤24:13, ≤32:15, else 18 → ≤32: `MIN_FONT_SIZE`, else 18 |
| LineBadge 박스 | 신규 `MIN_BADGE_SIZE=22`, `badgeBoxSize(size)=max(size,22)` — 요청 size 18·20 배지도 지름 22로 렌더 |
| src/components/design/routeSummaryLayout.ts | `NAME_FONT_SIZE` 13 → `MIN_FONT_SIZE`; `estimateBadgeWidth`가 `badgeBoxSize` 사용; `TIME_FONT_SIZE`는 기존대로 `MIN_FONT_SIZE`(=15) |

## 레이아웃 보정 표
| 파일:행 | 이전 → 이후 | 이유 |
|---|---|---|
| src/components/design/LineBadge.tsx (`badgeBoxSize`) | size 18·20 원 → 지름 22 | 15px 라벨이 원에 들어가도록(브리프: 지름 ≥ 22) |
| src/components/design/Pill.tsx:105 | `lineHeight: max(18, fs+2)` → `max(20, fs+2)` | 15px 글자 줄 높이 20 하한(높이는 #515에서 이미 minHeight) |
| src/components/train/SelectableTrainCard.tsx tierBadge | `height: 20` → `minHeight: 22` | caption2 15px 라벨 잘림 방지 |
| src/screens/auth/SignupStep3Screen.tsx nowPill | `height: 20` → `minHeight: 22` | 15px 라벨 |
| src/screens/settings/LocationPermissionScreen.tsx heroPill | `height: 20` → `minHeight: 22` | 15px·lh20 라벨 |
| src/screens/settings/DelayNotificationScreen.tsx lineBadge | `minWidth 20 / height 20` → `minWidth 22 / minHeight 22` | 노선 배지 원 지름 ≥ 22 |
| 확인만(무변경) | RoutePreview transferBadge 16, ThemeModePreviewCard lineBadge 12, OnboardingStationPicker searchClear 18 | 아이콘/색 블록만 있고 글자 없음 |
| 확인만(무변경) | ExitInfoSection categoryIcon `width: 20` | 15px 이모지 1자, 20 폭에 들어감(실렌더 확인 권장) |
| 하단 탭(RootNavigator.tsx:188) | 라벨 caption2 13 → 15, lh 20 | 라벨 '홈·즐겨찾기·경로·제보·설정' 최장 4자 ≈ 57dp < 375/5=75dp → 한 줄 유지(코드 계산). 영어 'Favorites'는 ≈ 70dp라 320dp 폭 기기에서 빠듯 — 실렌더 확인 필요 |

| src/components/guidance/TrainSelectSheet.tsx estimatedBadge | `height: 20` → `minHeight: 22` | caption2(13→15) 라벨 |
| src/screens/feedback/FeedbackScreen.tsx diagnosticsMetaText·footerInfo | `lineHeight 18` → 20 (2곳) | caption2 15px |
| src/screens/delays/DelayCertificateScreen.tsx listFooterNote·dataSourceNote | `lineHeight 17` → 20 (2곳) | caption2 15px |
| src/components/delays/DelayReportForm.tsx linePillText | `lineHeight 18` → 20 | `LINE_CHIP_FONT_SIZE` 13→15 상수 경유 |
| 확인만(무변경) | CongestionBadge·DelayBadge 크기표(xs/sm 토큰) | 패딩 기반·고정 높이 없음, CongestionDot은 글자 없음 |

점검 방법: (1차) 리터럴이 바뀐 파일 111개, (2차) 토큰 `typeStyle('caption1|2')`·`fontSize.xs|sm`·`sizes.xs|sm`·`type.caption1|2` 사용 파일 66개에서 `height/width/minHeight/minWidth` 12~21 값 중 주변 6줄에 Text·badge·pill·chip 단서가 있는 곳을 스크립트로 뽑아(logs/scan.cjs) 전부 열람.

## 갱신한 테스트 (실제로 값이 바뀐 것만)
| 테스트 | 변경 |
|---|---|
| src/styles/__tests__/minFontSize.test.ts | 15 기준, 상수 규칙·줄바꿈 규칙·`minimumFontScale={0.8}` 케이스·배지 지름 ≥ 22 추가, allowlist 빈 채 유지 |
| src/utils/__tests__/fontFloor.test.ts | 0.82/0.65/0.5 → 0.94/0.75/0.58, it.each에서 14·15 제외, 끔 경계 13/12 → 15/14 |
| src/utils/__tests__/themeUtils.test.ts | xs/sm 13/14 → 15/15 |
| src/styles/__tests__/modernTheme.test.ts | caption1 14 → 15, caption2 13·lh18 → 15·lh20 |
| src/screens/settings/__tests__/CommuteSettingsScreen.test.tsx | hero eyebrow 13·lh18 → 15·lh20 |
| src/screens/settings/__tests__/DelayNotificationScreen.test.tsx | 배지 탐색 minWidth 20 → 22 |
| src/components/design/__tests__/RouteSummaryLayout.test.tsx | 경계 재계산(임시 프로브로 200~420dp 전수 스캔): full 302/334 → 317/355, 시간 표시 6dp 288/320 → 303/341, 3dp 282/314 → 297/335, 이름폭 262/286 → 273/303; 행 329·1.3 시간 표시 true → **false**; chain minWidth 114/128/138/104/70/57 → 119/133/145/111/77/62 |
| src/components/design/__tests__/RouteSummary.test.tsx | pill 식의 13 → 15(Σ 94 → 99, incheon1 47 → 52), maxWidth 82/94.5/74 → 79.5/92/70.5, routeChainCompact 경계 317/355, 시간·이름 fontSize 13 → 15 |

## EXIT 표 (로그: dev/active/min-font-15/logs/)
| 명령 | 결과 |
|---|---|
| RED: `CI=1 npx jest --watchman=false src/styles/__tests__/minFontSize.test.ts` (커밋 cc2a1f40 시점) | 1 failed / 6 passed, 위반 451줄 (red.log) |
| `npx tsc --noEmit` (573aca70 시점) | EXIT=0 (tsc.log) |
| `npx eslint --no-eslintrc -c .eslintrc.js --no-ignore --max-warnings 0 <변경 src 111개>` | EXIT=0 (eslint.log) |
| `CI=1 npx jest --watchman=false --silent --maxWorkers=2` (573aca70 시점) | Test Suites: 1 skipped, 428 passed, 428 of 429 total · Tests:       25 skipped, 7930 passed, 7955 total · EXIT=0 (jest.log) |
| `npm run lint:typography:audit` | EXIT=0 (typography.log) |
| 재집계 grep (src 전체 / CommuteSettingsScreen) | 0 / 0 |

참고: 브리프 명령 그대로의 `--maxWorkers` 미지정 jest 대신 `--maxWorkers=2` 사용(메모리: 무제한=SIGSEGV 이력). 치환 직후 1차 전체 실행은 27건 실패(전부 위 표의 기대값 고정 테스트) → 갱신 후 0건.

검증: tsc·eslint(변경 파일)·jest 전체·typography audit·재집계 grep을 fresh 실행해 전부 EXIT=0/0줄. 실렌더(시뮬레이터·에뮬레이터·Metro)는 브리프대로 하지 않음 — 배지·pill·탭 라벨의 실제 잘림 여부, 15px로 커진 텍스트의 줄바꿈·말줄임은 미검증(Jarvis 담당). Codex 리뷰 미실행.
위험·영향 범위: 98개 파일의 13/14px 텍스트가 15px로 커져 좁은 행·카드에서 말줄임·줄바꿈이 늘 수 있음. LineBadge size 18·20 사용처(19곳)는 지름 22로 커져 주변 정렬이 2~4dp 밀릴 수 있음. 홈 경로 요약은 411dp·글자 1.3배에서 행 안 시간 표시가 숨겨짐(카드 보조문구·a11y 라벨에는 남음). 하단 탭 영어 라벨 'Favorites'는 320dp 폭에서 빠듯.
되돌리는 법: `git revert 573aca70 3ab6d4f8 cc2a1f40` (REPORT 커밋은 문서만이라 함께 revert하거나 그대로 둬도 됨).

사용 스킬: 없음 — 스킬 로드 생략(25분 상한·기계적 치환 작업이라 브리프 지시와 리포 규칙만 따름). react-native-development/test-automation/verification-before-completion: 미로드.
테스트: minFontSize.test.ts 강화(상수·줄바꿈·minimumFontScale 리터럴·배지 지름). RED: 토큰만 15로 올린 커밋 cc2a1f40에서 위반 451줄로 FAIL(logs/red.log) → 치환 후 GREEN(7/7).
기존 실패: 없음 (최종 전체 jest 0 failed).

## 확인 필요
0. 가드는 camelCase 상수(`bodyFontSize = 13`)·토큰 경유 lineHeight < 20은 잡지 않음(현재 0건, 재발 방지 미강제).
1. 실렌더에서 LineBadge 22dp 상향이 홈 경로 요약·지연 알림 화면 정렬에 문제없는지.
2. 하단 탭 영어 라벨(Favorites) 320dp 폭 한 줄 유지 여부.
3. ExitInfoSection categoryIcon(width 20)에 15px 이모지가 잘리지 않는지.
