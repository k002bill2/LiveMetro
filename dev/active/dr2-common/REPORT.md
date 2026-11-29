# REPORT — dr2-common: 2차 레인 공통·i18n 변경 요청 처리

판정: DONE — BRIEF 할 일 1~5 완료, 게이트 전부 EXIT=0.
기준: `design/dr2-integration` @ 70006816 → 브랜치 `design/dr2-common`.
입력 메모: 이 레인 폴더에는 `qa-native/`가 없어(shots/·artifact/ref/·lane-reports/만 존재) BRIEF 「할 일」과 `lane-reports/*.md`의 공통·i18n 요청을 작업 목록으로 썼다. 기준 PNG `artifact/ref/01-light.png`·`03-dark.png`와 현재 캡처 `shots/01-light.png`·`03-dark.png`를 직접 보고 대조했다.

## 항목별 상태
| # | 항목 | 상태 | 커밋 | 내용 |
|---|---|---|---|---|
| 1 | MLHeroCard delta 문구 + footer | 완료 | 2079e7ad | 「평소보다 -N분/+N분」→「평소보다 N분 빠름/느림」(디자인 01). 0분 「평소와 비슷」 유지, 계산(truncateMinutes·부호) 불변. `footer?: ReactNode` 추가 — 카드 안, lineSubtle 1px 구분선(borderTop) + paddingTop s4 아래 렌더. footer가 없으면 기존 Pressable 구조 그대로. footer가 있으면 카드 표면을 View(`ml-hero-card-surface`)로 옮기고 본문 Pressable(`ml-hero-card`)과 footer를 형제로 둔다 → footer 버튼이 카드의 접근성 요소(button)에 묻히지 않고, 눌러도 카드 onPress가 안 불린다 |
| 2 | HomeScreen 히어로 버튼 → footer | 완료 | b33a3675 | `home-hero-actions` View를 MLHeroCard `footer`로 이동. 핸들러(`handleOpenPrediction`·`startCommuteGuidance`)·testID·조건부(`startCommuteGuidance &&`, effectiveHero일 때만) 그대로. heroActions의 marginTop s3 제거(구분선+padding이 대신함) |
| 3 | transferLabel 「분당」 | 완료 | ceea4a5e | `'수인분당선': '분당'`. 같은 `LINE_NAMES`를 쓰는 `SubwayMapScreen.tsx:99` `line.name`도 「분당」이 된다. 확인한 소비처(전부 표시): `SubwayMapScreen.tsx:215`(칩 accessibilityLabel)·`:225`(칩 라벨)·`:241`(「… 역 목록」 제목)·`:354`(LineFavoritePicker `lineLabel`). 즐겨찾기 매칭·저장은 lineId·station.name만 씀(`lineFavoriteResolver.ts:26-32` findStationCdByNameAndLine) → 기능 불변. 노선도 디자인 24도 「분당」 표기(`artifact/24-…light.html`) |
| 4 | i18n 문구 | 완료 | 46dd9d76 | 아래 표 |
| 5 | 다크 bgBase | 완료 | a9924381 | `semantic.dark.bgBase` #1B1C1E → #14191E, bgElevated #1B1C1E 유지. DirectionSegment·StationTimetableSection 요일 탭의 다크 임시 테두리 제거(근거 아래). StationTimetableSection은 BRIEF 5에 이름이 적힌 파일이라 같은 임시 테두리를 함께 수정 |

### 4. i18n 변경 (키·구조 불변)
| 키 | 이전 | 이후 |
|---|---|---|
| home.nearbySubtitle ko | GPS 기반 · 도보 거리순 | 현재 위치 기준 ・ 도보 거리순 |
| home.nearbySubtitle en | GPS based · walking distance | Near you ・ by walking distance |
| languageSettings.title ko | 언어 설정 | 앱 표시 언어 |
| languageSettings.title en | Language | App language |
- `languageSettings.title` 사용처: `src/screens/settings/LanguageSettingsScreen.tsx:57` 한 곳뿐(grep) → 변경. 설정 목록 행은 다른 문자열.
- 히어로 「예측 상세 보기」「길안내 시작」: `t.home.*`에 해당 키 없음(`routes.startGuidance`는 「이 경로로 길안내 시작」으로 문구가 달라 재사용 안 함) → BRIEF대로 하드코딩 유지, 새 키 추가 안 함.

### 5. 임시 테두리 제거 판단 근거 (WCAG 상대휘도 대비, 계산 스크립트로 산출)
- 세그먼트 트랙 = bgSubtle(white 6%)이 페이지 `bgSubtlePage` #0F1115 위에 얹힘 → ≈ #1D1F23.
- 선택 칸 vs 트랙: 구 bgBase #1B1C1E = **1.037:1**(사실상 동일 → 안 보임), 신 bgBase #14191E = **1.075:1**(더 어둡고 차가운 색으로 구분). 신 값은 디자인 다크(`artifact/03-…dark.html` `--bg-base: #14191e`, `--bg-subtle: rgba(255,255,255,0.06)`, `--page:#0F1115`)와 같은 조합이고, 라이트 디자인의 같은 관계는 1.10:1.
- 선택 상태는 색만이 아니라 라벨(labelStrong 700 vs labelAlt 600)과 `accessibilityState.selected`로도 전달된다.
- 결론: 디자인과 같은 값이 됐으므로 dr2-home A11 임시 테두리(다크 선택 칸 lineNormal + 양 상태 borderWidth 1)를 두 컴포넌트에서 모두 제거해 디자인 원형으로 되돌렸다. StationTimetableSection 요일 탭도 같은 트랙/선택 구조(bgSubtle 트랙 + bgBase 선택, `StationTimetableSection.tsx` tabRow/tabPill)라 같은 값으로 해소된다.
- 하드코딩 다크 bgBase 테스트: `HomeScreen.test.tsx:406`은 자체 mock 팔레트(값 단언 아님)라 깨지지 않아 그대로 둠.

## 변경 파일
- src/components/design/MLHeroCard.tsx, src/components/design/__tests__/hero.test.tsx
- src/screens/home/HomeScreen.tsx, src/screens/home/__tests__/HomeScreen.test.tsx
- src/utils/transferLabel.ts, src/utils/__tests__/transferLabel.test.ts
- src/services/i18n/translations.ts
- src/styles/modernTheme.ts, src/components/station/DirectionSegment.tsx, src/components/station/StationTimetableSection.tsx, src/components/station/__tests__/DirectionSegment.test.tsx, src/components/station/__tests__/StationTimetableSection.test.tsx

## 새로 연결한 버튼·링크
없음 — 히어로 2버튼은 위치만 옮김(기존 `handleOpenPrediction`→WeeklyPrediction, `startCommuteGuidance`). 기존 테스트 'hero footer buttons reuse the existing prediction + guidance handlers (dr2 01)'가 그대로 통과하고 「버튼 행이 ml-hero-footer 안」 단언을 추가.

## 테스트 (red→green, 로그 `dev/active/dr2-common/logs/`)
- 1: hero.test — 문구 2건 갱신 + 0분·footer 3건 추가. RED `item1-red.log` 4 failed / GREEN `item1-green.log` 20 passed
- 2: HomeScreen.test — footer 포함 단언 추가. RED `item2-red.log` (Unable to find ml-hero-footer) / GREEN `item2-green.log` 41 passed
- 3: transferLabel.test 단언 갱신. RED `item3-red.log` EXIT=1 / GREEN `item3-green.log` EXIT=0
- 4: `item4.log` i18n·LanguageSettingsScreen 18 passed
- 5: DirectionSegment·StationTimetableSection 다크 무테두리 단언 각 1건. RED `item5-red.log`·`item5-red-tt.log` / GREEN `item5-green.log` 45 passed

## 게이트 (HEAD a9924381, fresh 실행)
| 명령 | 결과 |
|---|---|
| `npx tsc --noEmit -p .` | EXIT=0 (`gate-tsc.log`) |
| `npx eslint --no-eslintrc -c .eslintrc.js --max-warnings 0 <변경 12파일>` | EXIT=0 (`gate-eslint.log`) |
| `node scripts/lint-typography.cjs <변경 소스 7파일>` | EXIT=0 (`gate-typo.log`) |
| `npx jest --watchman=false --silent --maxWorkers=2` (전체) | EXIT=0 — Suites 384 passed/1 skipped, Tests 7022 passed/25 skipped, 0 failed (`gate-jest-full.log`; 기준 7016 + 신규 6) |
| 각 커밋 husky pre-commit(tsc) | 통과 |

## lane-reports 요청 중 미처리 (사유)
- dr2-home 신규 키 제안 `home.heroPredictionDetail`·`home.heroStartGuidance` — 미처리. BRIEF 4가 「이미 있는 키가 없으면 그대로 둔다」로 정함(하드코딩 유지).
- dr2-home 신규 키 제안 `common.back`(AlertsScreen 「뒤로」) — 미처리. BRIEF 할 일에 없음(범위 밖).
- dr2-settings 29 「일반」 구간 semantic 별칭 — 미처리. BRIEF 「제외」 목록.
- dr2-list — i18n·공통 요청 「없음」(lane-reports/dr2-list.md 46-50행).

## i18n 변경 요청 / 공통 변경 요청
없음 (이 레인이 처리 주체).

## 확인 필요
- `bgTranslucent` 다크 'rgba(27,28,30,0.6)'은 옛 bgBase(#1B1C1E) 기반 — BRIEF 범위 밖이라 유지. 디자인 값 확인 후 별건.
- `src/hooks/useMLPrediction.ts:61`·`src/utils/dateUtils.ts:61` 주석의 「평소보다 ±N분」 예시는 옛 문구(주석만, 쓰기 경로 밖).
- footer 구분선 아래 간격 16(s4): 디자인은 구분선 → 12 → 요약 행(B 항목, 미구현) → 16 → 버튼. 요약 행이 없어 16 하나로 둠.
- 네이티브 재캡처는 하지 않음(시뮬레이터 금지) — 병합 후 Jarvis QA에서 01(카드 안 버튼)·03 다크(세그먼트·요일 탭) 확인 필요.

검증: 위 게이트 4종 + 전체 jest를 fresh 실행(전부 EXIT=0), 항목별 red→green 확인. 시뮬레이터/실기기 렌더·Codex 리뷰는 하지 않음(레인 규칙상 금지/Jarvis 담당).
위험·영향 범위: 다크 bgBase는 전역 토큰이라 다크 모드에서 bgBase를 쓰는 모든 카드·화면 배경이 #1B1C1E→#14191E(약간 더 어둡고 차가움)로 바뀜. 세그먼트 선택 칸 구분이 실기기에서 부족하면 03·요일 탭이 다시 안 보일 수 있음. MLHeroCard는 footer 사용 시 구조가 View+Pressable로 바뀜(홈 화면만 사용). SubwayMapScreen 노선 칩·목록 제목·환승 노선 라벨 「수인분당」→「분당」(표시만, 디자인 24와 일치).
되돌리는 법: 항목별 `git revert` — a9924381(다크 bgBase·테두리), 46dd9d76(i18n), ceea4a5e(분당), b33a3675(홈 footer 이동), 2079e7ad(MLHeroCard; b33a3675를 먼저 revert).

사용 스킬:
- superpowers:test-driven-development → 항목마다 실패 테스트를 먼저 쓰고 RED 로그를 남긴 뒤 구현.
테스트: 위 「테스트」 절 — 신규 6건·갱신 3건, red→green 로그 보존.
기존 실패: 없음 (기준 70006816 전체 jest 7016 통과, BRIEF 기재).

## 커밋
a9924381 style(theme): 다크 bgBase를 디자인 값 #14191E로, 세그먼트 임시 테두리 제거
46dd9d76 style(i18n): 주변 역 부제·언어 화면 제목 디자인 문구 반영
ceea4a5e style(utils): 수인분당선 환승 배지 라벨을 「분당」으로 통일(dr2-shell 요청)
b33a3675 style(home): 01 히어로 버튼 행을 MLHeroCard footer로 이동
2079e7ad style(design): 01 MLHeroCard delta 문구·footer 슬롯 네이티브 갭 반영