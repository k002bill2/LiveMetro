# REPORT — dr-fix3a: QA r3 시각 보정 A

기준: design/refresh-20261129 @ e4f330a9 → 브랜치 design/dr-fix3a. push 안 함.

## 커밋
```
5cdfadce style(station): 숫자 없는 카운트다운(곧 도착·운행 중)은 숫자 크기 유지 (04)
4b7e9263 docs(dr-fix3a): REPORT 최종화
a92fd31e style(delays): 제보 피드 대제목 title2(28/700)·필터 칩 패딩 s3+hitSlop 44pt (18)
f11f3217 style(route): 길안내 대상 카드 primary 2px 테두리·aria-label 분 반올림 (17)
c4132785 style(station): 열차 선택 하단 요약 카운트다운 숫자 16/800·단위 caption (04)
7ee47abd style(home): 즐겨찾기·실시간 제보 빈 상태를 bgBase 카드 안으로 (01)
66dff3b7 style(design): JourneyStrip 짧은 구간 라벨 숫자만 폴백·밝은 호선색 대비 (D2)
ea6cdbec style(nav): 하단 탭바 라벨 잘림 수정 (D1)
6f8f62db docs(dr-fix3a): REPORT·PROGRESS 초안
(+ 이 REPORT 갱신 커밋)
```

## 항목별 상태
| # | 항목 | 상태 | 파일 |
|---|---|---|---|
| 1 | D1 탭바 라벨 잘림 | 완료 | src/navigation/RootNavigator.tsx |
| 2 | D2 JourneyStrip 짧은 구간 라벨·대비 | 완료 | src/components/design/JourneyStrip.tsx (+test) |
| 3 | 홈 빈 상태 bgBase 카드 (01) | 완료 | src/screens/home/HomeScreen.tsx |
| 4 | 열차 선택 하단 카운트다운 (04) | 완료 | src/screens/station/TrainSelectionScreen.tsx |
| 5 | 경로 카드 선택 테두리 (17) + aria 반올림 | 완료 | src/components/route/RouteCard.tsx (+test), src/screens/route/RoutesTabScreen.tsx |
| 6 | 제보 피드 대제목·필터 칩 (18) | 완료 | src/screens/delays/DelayFeedScreen.tsx, src/components/delays/ReportFilterBar.tsx |

### 1. D1 근거 (@react-navigation/bottom-tabs 7.21.0 소스 확인)
- `tabBarVariant` 기본값 'uikit'(BottomTabBar.tsx:181) — iOS·Android·웹 공통. uikit 세로 탭 아이템 padding 5(BottomTabItem.tsx tabVerticalUiKit), 아이콘 래퍼 높이 28(TabBarIcon.tsx ICON_SIZE_TALL).
- `tabBarStyle.height`가 숫자면 그대로 쓴다(getTabBarHeight, BottomTabBar.tsx:141–147) → bottomInset 자동 가산 없음. 그래서 코드가 height·paddingBottom 양쪽에 `bottomInset`을 더한다(기존 패턴 유지).
- 이전: 60 − 6 − 8 = 46, 아이템 padding 5×2 → 36, 아이콘 28 → 라벨 8pt(잘림).
- 이후: height 68+inset, padding 6/8+inset → 콘텐츠 54, `tabBarItemStyle.paddingVertical: 4` → 46, 아이콘 28 + 라벨 lineHeight 16(caption2.lh) = 44 ≤ 46. inset이 height와 paddingBottom에 같이 더해지므로 iOS(홈 인디케이터 34)·Android(제스처/3버튼, inset 0 또는 값) 모두 콘텐츠 54pt로 같다. 총 높이 68(+inset) — 기준 ≈75는 홈 인디케이터 포함 추정.
- 라벨 크기: 토큰 caption2 = 12/16 (기준 11은 토큰에 없음 → 기존 값 유지).

### 2. D2
- 각 구간 pill이 onLayout으로 실측 폭을 받고, 「라벨 · N분」 추정 폭(caption2 기준 한글 1em·숫자 0.6em + 패딩·점·gap)보다 작으면 「N분」만 표시. 레이아웃 전엔 전체 라벨.
- 대비: `getContrastingColor(lineColor)`(기존 colorUtils)가 'black'인 밝은 호선색(경의·수인분당·3호선 등)은 글자·점 색을 `WANTED_TOKENS.light.labelStrong`(테마 무관 어두운 토큰)으로. 그 외 `labelOnColor`(흰색) 유지. pill 배경이 테마 무관 호선색이라 light 팔레트 토큰을 고정 사용.
- **기준 PNG와 의도적으로 다름:** 17 PNG는 경의 pill에 흰 글자. 흰 글자 on #77C4A3 대비 ≈2.1:1이라 브리프 「부족하면 보정」 적용. 어두운 글자로 바뀌는 호선(colorUtils 휘도 > 0.5): 3·5·6·9·수인분당(bd)·경의(gj)·경춘·의정부·에버라인·서해·김포·우이신설·인천1·인천2·신림. 같은 카드의 LineBadge(공통 아톰)는 여전히 흰 글자 — 통일은 공통 변경 요청.
- 잔여 위험: 압축 모드에서도 2자리 분(「12분」≈24pt)은 최소폭 36pt pill(좌우 패딩 16)에 다 안 들어갈 수 있음(비차단).
- 영향: RouteCard(경로 비교)·AlternativeRouteCard·RoutePreview(홈/예측) — 관련 테스트 전부 PASS.

### 4. 카운트다운
- 숫자 body2(16/800) — 15 토큰이 없어 가장 가까운 16 사용. 단위 caption2(12/700). 숫자가 없는 「곧 도착」「운행 중」은 숫자 스타일 그대로(작아지지 않게).

### 5. 선택 상태
- 공개 타입 변경: RouteCard Props에 선택적 `selected?: boolean` 추가. 소비처 확인(grep "<RouteCard"): RoutesTabScreen만 전달, 그 외 미전달 시 기존과 동일.
- 새 상태 없음. 기존 `handleStartGuidance`가 쓰는 대상(펼친 카드 ?? 정렬 1위)을 같은 식으로 계산해 `selected` prop으로 전달 → primaryNormal 2px 테두리 + `accessibilityState.selected`(색만으로 구분하지 않음).
- aria-label: `Math.round(route.totalMinutes)` (표시 문자열만).

### 6. 칩
- 칩 paddingHorizontal s4(16)→s3(12). 계산: 390 − 20×2 − gap 8×4 = 318 사용 가능, 글자 ≈186 + 패딩 120 + 테두리 10 = 316 (추정, 실측 아님). 기준 PNG 18의 「전체」 칩 폭 ≈52(패딩 ≈13)와 일치.
- 칩 높이 36 유지 + hitSlop 상하 4 → 터치 44pt.
- 대제목: ScreenTitle(공통, 수정 안 함)에 style로 `typeStyle('title2','700')` = 28/36.

## 게이트 (worktree에서 실행, 로그: dev/active/dr-fix3a/logs/)
- `npx tsc --noEmit -p . ; echo EXIT=$?` → EXIT=0
- `npx eslint --no-eslintrc -c .eslintrc.js --max-warnings 0 <변경 10파일> ; echo EXIT=$?` → EXIT=0
- `npx jest src/components/design src/components/route src/screens/route src/screens/home src/screens/station/__tests__/TrainSelectionScreen*.test.tsx src/screens/delays src/components/delays src/screens/prediction --watchman=false --maxWorkers=2 ; echo EXIT=$?` → EXIT=0 (31 suites, 453 passed, 24 skipped — skip은 기존)
- `npm run --silent lint:typography ; echo EXIT=$?` → EXIT=0 (staged 전용이라 커밋 후 실행은 공허할 수 있어 아래로 재확인)
- `node scripts/lint-typography.cjs <변경 10파일> ; echo EXIT=$?` → EXIT=0 (커밋 시 pre-commit 훅에서도 실행됨)
- 전체 `npx jest --watchman=false --maxWorkers=2 ; echo EXIT=$?` → EXIT=0 (logs/jest-full.log)
- 04 후속 수정 후 `tsc` TSC=0, 해당 파일 eslint ESL=0, TrainSelection 테스트 21 passed

## 디자인에만 있는 요소(미구현)
- 없음(이번 레인 신규 없음). 브리프 「하지 않는 것」 그대로: 스택 헤더 가운데 정렬, 알림 제목 중복, bundang 슬러그, 다크 CTA 토큰.

## 공통 변경 요청
- LineBadge 글자색도 밝은 호선색에서 어둡게 할지(JourneyStrip과 통일) — PM 판단.
- 탭바 라벨 11px(기준) vs 토큰 caption2 12px — 토큰 결정은 PM.
- ScreenTitle(heading1 22/800)이 제보 피드 기준(28/700)과 다름 — 이번엔 화면 style로 덮음. 탭 화면 전체 통일이 필요하면 공통 아톰에서.

사용 스킬:
- superpowers:test-driven-development → D2(3건)·RouteCard(2건) 테스트를 먼저 쓰고 RED 확인 후 구현.
- superpowers:verification-before-completion → 최종 보고 전 전체 jest·typography(변경 파일 인자) 재실행.
- react-native-development(프로젝트 라우팅)·blast-radius: 미로드 — 시간 예산. 대신 JourneyStrip·RouteCard 소비처를 grep하고 전체 jest로 확인.

테스트:
- JourneyStrip.test: 폭 부족 폴백·넓은 폭 유지·밝은 호선색 대비 3건 — RED(3 failed) → GREEN(6/6).
- RouteCard.test: aria 반올림·선택 테두리/selected 2건 — RouteCard.tsx 원복 상태 RED(2 failed) → 복원 GREEN(21/21).
- 도중 회귀 1건 발견·수정: JourneyStrip 모듈 최상위 토큰 접근이 HomeScreen.test 부분 mock에서 TypeError → 함수 안 지연 평가로 수정.

기존 실패: 없음 — 전체 jest 381 suites 중 380 passed·1 skipped, 6931 passed·25 skipped, EXIT=0.

검증: 위 게이트 4종 EXIT=0, 신규 테스트 red→green. 미검증 — 실제 렌더(웹·iOS·Android)에서 탭바·칩 한 줄·JourneyStrip 폴백 픽셀 확인, 대비비 픽셀 계산(휘도 기준은 colorUtils 0.5 임계값 사용).
위험·영향 범위: 탭바 높이 +8pt는 모든 탭 화면 하단 여백에 영향(콘텐츠가 8pt 덜 보임). JourneyStrip 변경은 경로 비교·대안 경로·홈/예측 경로 미리보기 전부에 영향(라벨 생략·밝은 호선 글자색 어둡게). 칩 폭 추정이 틀리면 마지막 칩이 여전히 가로 스크롤(기존 FlatList 스크롤이라 기능 영향 없음).
되돌리는 법: `git revert <커밋>` 항목별(위 커밋 목록), 전체는 `git reset --hard e4f330a9`가 아니라 `git revert e4f330a9..HEAD`.
