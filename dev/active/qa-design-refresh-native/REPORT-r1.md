판정: PASS_WITH_ISSUES

# REPORT — qa-native: iOS 시뮬레이터 캡처로 「디자인 미적용」 전수 조사

- 실행: 2026-11-29 18:00–18:37 KST, worktree `.claude/worktrees/qa-native`(detached 86477c39, 시작·종료 `git status --short` 빈 출력), 앱 = 개발 클라이언트 `com.livemetro.app` ← Metro 127.0.0.1:8081(main 86477c39, 재기동·종료 안 함)
- 기기: iPhone 16 Pro / iOS 18.5 시뮬레이터 `5FB03952-…`, 캡처 1206×2622(402pt×3). 조작 = Appium 3.9.0 + XCUITest 12.22.8, W3C REST(curl) 직접 호출(`forceAppLaunch:false`, `noReset:true`, `autoAcceptAlerts:false`)
- 다크: `xcrun simctl ui … appearance dark` → 같은 스크롤 위치에서 라이트·다크 연속 캡처 → 매번 `light`로 원복. 앱 테마 = 「시스템」(shots/34-dark.png 상단 「시스템」 체크 — 시스템 따름 확인)
- 비교: `shots/_cmp-NN.png`(기준L | 네이티브L 1..n | 기준D | 네이티브D 1..n, 390px 폭 정규화, `scripts/montage.py`로 재생성 가능). 차이 판정은 원본 해상도 개별 shot 기준
- 계정 보호: 화면 이동·스크롤·시트 열기/닫기·검색어 입력(경로 탭 역 선택 = 로컬 상태)·편집 모드 진입/해제(로컬 state, `FavoritesScreen.tsx:83-96` 확인)만 수행. 저장·전송·토글·로그아웃·「탑승 시작」·길안내 시작·dev 버튼 누르지 않음. 헤더 뒤로(SettingsHome)는 저장 경로 아님(`beforeRemove`/blur 저장 없음 grep 확인)

## 수용 기준

| 기준 | 결과 | 증거 |
|---|---|---|
| 1. 도달 가능 아트보드 라이트·다크 캡처 | PASS — 25/38 캡처(01–04·15–19·22·24–38), 13 UNREACHABLE(사유 아래) | shots/NN-light*.png, NN-dark*.png |
| 2. 기준 PNG 대비 디자인 요소 단위 차이 | PASS — 25개 캡처 + 13개 코드 대조 | shots/_cmp-NN.png, logs/sub-g1..g4.md |
| 3. A/A+/B/N/D 분류 + r4 「의도된 미구현」 재분류 | PASS | 아래 38행 표·구현 지시·B 목록 |
| 4. 탭바 D1 iOS 확인 | PASS(픽셀·코드 근거) / Appium rect 방식은 미검증 | 아래 「D1」 |
| 금지 동작 | 위반 0 (누른 버튼 목록 = 위 계정 보호 줄) | logs/(세션 기록은 REPL) |

## D1 탭바 라벨 (iOS)
- **잘림 없음.** `shots/tabbar-home-crop.png`: 5개 라벨 「홈·즐겨찾기·경로·제보·설정」 모두 완전 표시.
- 픽셀 실측(`scripts/tabmeasure.py shots/tabbar-home.png`): 탭 버튼 rect y772–832pt(높이 60, Appium). 아이콘 잉크 y780–802, 라벨 **잉크** y807.7–818.0(10.7pt) — 버튼 하단(832) 안쪽 14pt 여유. ※ 잉크 높이는 글리프 높이지 라벨 박스 높이가 아님.
- 코드 값: `src/navigation/RootNavigator.tsx:187-189` `tabBarLabelStyle` = caption2 `size 12 / lineHeight 16`(`src/styles/modernTheme.ts:406`) → 라벨 라인박스 16 = 목표 ≥16 충족(코드 근거).
- 미검증: 브리프의 「Appium element rect로 라벨 높이」 — iOS 탭 버튼이 accessible 요소라 자식 StaticText가 트리에 노출되지 않음(predicate `StaticText AND label IN {홈,…}` → 0건). 웹 r4의 7px 잘림은 iOS 네이티브에서 재현되지 않음.

## 아트보드 38행

| # | 제목 | L/D | A · A+ · B · N | 요약 | 캡처 |
|---|---|---|---|---|---|
| 01 | 홈 | ✅/✅ | 7 · 0 · 5 · 0 (+카피 3) | 신뢰도 위치·히어로 하단 버튼·환승 배지·즐겨찾기 배지 칸 고정, 노선 약칭 「분당/수인분당」 혼재 | shots/01-light(-2,-3), 01-dark(-2,-3), _cmp-01 |
| 02 | ML 출퇴근 예측 | ✅/✅ | 4 · 0 · 2 · **1** | **N: 스크롤 시 콘텐츠가 상태바 시계와 겹침**, 승차 행 아이콘 노선색, 「bundang호선」 라벨(비디자인 버그) | shots/02-light(-2,-3), 02-dark(-2,-3), _cmp-02 |
| 03 | 역 상세 | ✅/✅ | 8 · 0 · 3 · 0 | 중앙 제목 제거, 영문명·역코드 메타 미표시, 시간표 카드 구조·범례, 다크 세그먼트 대비 | shots/03-light(-2..-4), 03-dark(-2..-4), _cmp-03 |
| 04 | 탑승 열차 선택 | ✅/✅ | 3 · 0 · 2 · **2** | **N: 루트 스택 헤더 시스템 폰트·iOS 파랑 chevron·hairline, 부제 「요」 한 글자 줄바꿈** | shots/04-light(-2), 04-dark(-2), _cmp-04 |
| 05 | 실시간 길안내 | —/— | 2 · 1 · 4 · — | UNREACHABLE, 코드 대조: ETA 12h→24h, 「분 남음」 한 줄 | ref만 |
| 06 | 로그인 | —/— | 0 · 1 · 0 · — | UNREACHABLE, 코드 대조: 「처음이신가요? 회원가입」 | ref만 |
| 07 | 회원가입 1/3 | —/— | 0 · 0 · 0 · — | UNREACHABLE, 코드상 일치 | ref만 |
| 08 | 회원가입 2/3 | —/— | 1 · 3 · 0 · — | UNREACHABLE, 뒤로 버튼·일치 캡션·로그인 링크 | ref만 |
| 09 | 회원가입 3/3 | —/— | 1(PM) · 0 · 0 · — | UNREACHABLE, 뒤로 버튼(가입 완료 후라 PM 판단) | ref만 |
| 10 | 온보딩 1 환영 | —/— | 0 · 0 · 0 · — | UNREACHABLE, 코드상 일치(5단계는 의도) | ref만 |
| 11 | 온보딩 2 경로 | —/— | 0 · 0 · 1 · — | UNREACHABLE, 요일 칩 = B | ref만 |
| 12 | 온보딩 2 역 선택 | —/— | 3 · 0 · 0 · — | UNREACHABLE, 슬롯 아이콘 타일·배지 우측·하단 요약 바 | ref만 |
| 13 | 온보딩 3 알림 | —/— | 0 · 1 · 0 · — | UNREACHABLE, STEP 라벨 | ref만 |
| 14 | 온보딩 4 즐겨찾기 | —/— | 0 · 0 · 0 · — | UNREACHABLE, 코드상 일치 | ref만 |
| 15 | 즐겨찾기 | ✅/✅ | 3 · 0 · 1 · 0 | 실데이터 3건으로 첫 확인: 노선 배지 세로 쌓임→가로, 별칭 배지 위치, 「⋯」 | shots/15-light, 15-dark, _cmp-15 |
| 16 | 즐겨찾기 편집 | ✅/✅ | 3 · 2 · 0 · 0 | r4 UNREACHABLE → 이번 도달. 제목 「즐겨찾기 편집」·안내문·+ 숨김·카드 간격 | shots/16-light, 16-dark, _cmp-16 |
| 17 | 경로 비교 | ✅/✅ | 3 · 1 · 2 · 0 | 맨 앞 짝 없는 「→」, 선택 카드 구간 상세 줄, 태그 띄어쓰기 | shots/17-light(-2), 17-dark(-2), _cmp-17 |
| 18 | 지연 제보 피드 | ✅/✅ | 1 · 1 · 0 · 0 | 「제보하기」 원형 아이콘→텍스트 pill, 부제 구분자 | shots/18-light(-2), 18-dark(-2), _cmp-18 |
| 19 | 지연 제보 입력 | ✅/✅ | 2 · 2 · 1 · 0 | 글자 수 hint 위치, 신호장애 아이콘, 「유형」·placeholder | shots/19-light(-2,-3), 19-dark(-2,-3), _cmp-19 |
| 20 | 제보글 상세 | —/— | 1 · 0 · 1 · — | UNREACHABLE(제보 0건), 하단 반응 버튼 행 | ref만 |
| 21 | 제보 피드백 | —/— | 0 · 0 · 0 · — | UNREACHABLE(제보 0건), 코드상 요소 모두 있음 | ref만 |
| 22 | 의견 보내기 | ✅/✅ | 6 · 1 · 2 · **1** | **N: 진단 스위치 iOS 기본 초록**, 칩 크기(3줄), 섹션 제목 13/700, 메타 줄. 웹 r4의 단어 중간 줄바꿈은 iOS 미재현 | shots/22-light(-2,-3), 22-dark(-2,-3), _cmp-22 |
| 23 | 통계 대시보드 | —/— | 1 · 2 · 1 · — | UNREACHABLE(네비게이터 미등록), 우선순위 낮음 | ref만 |
| 24 | 노선도 | ✅/✅ | 2 · 0 · 0 · **1** | N(공통 헤더), 역 검색 아이콘, **2호선 성수지선이 본선 순서에 끼어듦(비디자인 버그)** | shots/24-light(-2), 24-dark(-2), _cmp-24 |
| 25 | 알림 목록 | ✅/✅ | 2 · 0 · 1 · **1** | N(공통 헤더), 헤더「알림」+대제목 이중 표시, 칩 라벨 | shots/25-light, 25-dark, _cmp-25 |
| 26 | 설정 | ✅/✅ | 1 · 3 · 0 · 0 | 앱 정보 값/chevron, 하단 캡션, 그룹 라벨(카피) | shots/26-light(-2..-4), 26-dark(-2..-4), _cmp-26 |
| 27 | 출퇴근 설정 | ✅/✅ | 6 · 1 · 1 · 0 | 시간 카드 x 16→20, 요일 섹션 간격, 아이콘 틴트 2, 「저장」 우측 여백 ≈33pt | shots/27-light(-2,-3), 27-dark(-2,-3), _cmp-27 |
| 28 | 지연 알림 | ✅/✅ | 0 · 0 · 0 · 0 | 기준과 일치 | shots/28-light(-2), 28-dark(-2), _cmp-28 |
| 29 | 알림 시간대 | ✅/✅ | 4 · 0 · 0 · **1** | N: 부제 한 글자 줄바꿈(`lineBreakStrategyIOS`), 퇴근 배지 색, 타임라인 「일반」 다크 대비 | shots/29-light(-2), 29-dark(-2), _cmp-29 |
| 30 | 소리 설정 | ✅/✅ | 1 · 0 · 0 · 0 | 「진동만」 아이콘 Smartphone→Vibrate | shots/30-light(-2,-3), 30-dark(-2,-3), _cmp-30 |
| 31 | 진동 패턴 시트 | ✅/✅ | 0 · 0 · 0 · 0 | 일치. 6행(「없음」 포함) 모두 표시 — 토스트 제거 후 재캡처 | shots/31-light, 31-dark, _cmp-31 |
| 32 | 지연증명서 | ✅/✅ | 1 · 0 · 1 · **1** | N(공통 헤더), 안내 행 타이포 | shots/32-light(-2), 32-dark(-2), _cmp-32 |
| 33 | 언어 | ✅/✅ | 1 · 1 · 4 · 0 | 국기 이모지→KO/EN 코드 칩, 그룹 라벨·개수 힌트 | shots/33-light(-2), 33-dark(-2), _cmp-33 |
| 34 | 테마 | ✅/✅ | 4 · 0 · 0 · 0 | 링 라디오, 스와치 선택 링 색, 아이콘 틴트 | shots/34-light(-2), 34-dark(-2), _cmp-34 |
| 35 | 위치 권한 | ✅/✅ | 0 · 1 · 0 · 0 | 목적 카드 푸터 문구(사실 주장 — PM 확인) | shots/35-light(-2), 35-dark(-2), _cmp-35 |
| 36 | 도움말 | ✅/✅ | 1 · 0 · 4 · 0 | 검색창 고정 → 스크롤 콘텐츠로 | shots/36-light(-2,-3), 36-dark(-2,-3), _cmp-36 |
| 37 | 개인정보처리방침 | ✅/✅ | 1 · 1 · 1 · 0 | note 메일 아이콘·「앱 내 도움말」 링크 | shots/37-light(-2..-5), 37-dark(-2..-5), _cmp-37 |
| 38 | 서비스이용약관 | ✅/✅ | 1 · 1 · 1 · 0 | 37과 같은 컴포넌트·같은 수정 | shots/38-light(-2..-5), 38-dark(-2..-5), _cmp-38 |

※ 서브에이전트가 「카피 변경」 성격 항목도 A로 센 곳이 있어, 아래 구현 지시에서는 `카피`·`기능 소지` 표시로 따로 묶었다(COMMON.md 「카피 불변」 원칙과 충돌 → PM 결정).

## 구현 지시 목록 (파일 영역별)

형식: `분류 · 아트보드 · 대상 파일 · 지시 · 디자인 값`. 파일 경로·줄은 서브에이전트가 grep으로 확인한 값(줄 번호는 86477c39 기준).

### [영역 1] 공통 셸 — `src/navigation/**`, `src/components/design/**` (한 레인 전용)
- **N · 04/24/25/32 · src/navigation/RootNavigator.tsx:322-325(Stack screenOptions)** · 루트 스택 헤더에 `headerTitleStyle`(headline2 + `weightToFontFamily`)·`headerTintColor`(label 토큰)·`headerShadowVisible:false`·`headerStyle` bg 토큰 지정 — SettingsNavigator.tsx:42-60과 동일 방식 · 디자인 `.tt` 17/24 600 label-strong 가운데, 뒤로 `.ib` 44 label-neutral, 구분선 없음 (증거: shots/04-light.png 상단 파랑 chevron·hairline)
- A · 33–38(+26–32) · src/navigation/SettingsNavigator.tsx:41-58 · 헤더 배경 페이지색(bgSubtlePage), `headerShadowVisible:false`, 제목 600 · `.top{min-height:60px}` `.tt{17px/24px/600}`
- A · 25 · RootNavigator.tsx:421-427 · Alerts `headerShown:false` (화면 쪽 헤더 행은 영역 2) · 이중 헤더 해소
- A · 24 · RootNavigator.tsx:405-410 · SubwayMap `headerRight` 역 검색 아이콘(기존 StationSearchModal 재사용) · `.ib` 44, aria 「역 검색」
- A · 01/02/24 · src/components/design/LineBadge.tsx:31,43 · 수인분당 약칭을 한 가지로 통일(현재 「분당」/「수인분당」 혼재) · 디자인 원문 「분당」
- A · 01/15/16 · src/components/design/FavoriteRow.tsx:142-167,242-246 · 노선 배지 세로 쌓기→가로 `gap 4`, 배지 칸 고정 폭, 별칭·출퇴근 배지를 역명 뒤로 · `.lb` h24, `wb-badge sm` gap 6 (증거: shots/15-light.png)
- A · 01 · src/components/design/MLHeroCard.tsx:105-113,128-131 · 신뢰도를 배지 행 오른쪽으로 · 「신뢰도 87%」 13/18 600 label-alt, space-between
- A+ · 26 · 탭 네비게이터(src/navigation/**) · 5번째 탭 「설정」→「나」+user 아이콘 — **카피·IA 변경, PM 결정**
- 참고(변경 보류 권장): src/styles/modernTheme.ts:399-406 타입 스텝이 디자인보다 1–3px 큼(caption1 12↔14, label2 13↔16, label1 14↔17 등). 전역 변경 대신 깨지는 곳만 HTML px 국소 적용.

### [영역 2] 홈·예측·역·길안내·노선도·알림 — `src/screens/{home,prediction,station,guidance,map,alerts}`, `src/components/{station,train,guidance}`
- **N · 02 · src/screens/prediction/WeeklyPredictionScreen.tsx:122-127,330-334** · 스크롤 시 콘텐츠가 상태바 아래로 비침 → `SafeAreaView edges={['top']}` 또는 불투명 상단 inset (증거: shots/02-light-2.png 「산곡에서 7호선 탑승」×「6:03」 겹침)
- **N · 04 · src/screens/station/TrainSelectionScreen.tsx:340** · 부제 마지막 「요」 한 글자 줄바꿈 → `lineBreakStrategyIOS="hangul-word"` 또는 1줄 보장 · 디자인 14/20 500 label-alt 1줄 (증거: shots/04-light.png)
- A · 01 · src/screens/home/HomeScreen.tsx:413-461 · ML 히어로 하단 2버튼 행(「예측 상세 보기」→기존 WeeklyPrediction, 「길안내 시작」→기존 startCommuteGuidance) · flex 1, gap 8
- A · 01 · HomeScreen.tsx:496-501 · 「OO 인근」 Pill 앞 6×6 status-positive 점 · gap 6
- A · 01 · HomeScreen.tsx:544-546 · 주변 역 카드 `lineIds`에 `station.transfers` 포함 · 배지 22px/pill 12/800
- A · 01 · src/screens/home/HomeFavoriteRow.tsx:91 · 환승 배지(FavoriteRow 변경과 짝 — 영역 1 완료 후)
- A · 02/05 · src/components/guidance/GuidanceStepRow.tsx · 승차 행 아이콘 원 노선색 채움 · 40×40 r9999 bg 노선색, 글자 #fff(→ 토큰)
- A · 02 · WeeklyPredictionScreen.tsx:~531 · 카드 안 「전체 경로」 캡션 제거(디자인에 없음)
- A · 03 · src/components/station/StationDetailHeader.tsx:96 · 중앙 「역 상세정보」 제목 제거
- A · 03 · src/screens/station/StationDetailScreen.tsx:137-156,333-347 · 영문명·역코드 메타를 로컬 역 데이터 기준으로 표시(현재 mapCacheService 의존으로 미표시) · 「Gangnam ・ 222」 13/18 600 label-alt
- A · 03 · StationDetailScreen.tsx:352-365 · 방향 세그먼트 「상행 ・ 도봉산」 형식(TrainSelectionScreen.tsx:160-167과 동일)
- A · 03 · src/components/station/StationTimetableSection.tsx:197-327 + TimetableGrid.tsx · 첫/막차 부제화, 그리드 카드(bg-base·line-subtle·r16), 머리 행(배지+방면+「현재 HH:MM」), 현재 시 행 primary-bg, 「다음 출발」 칩 1개, 바닥 범례 행 · 제목 18/26 700, 부제 13/18 500, 범례 12/16 600
- A · 03/04 · 방향 세그먼트(다크) · 다크에서 선택 세그먼트가 트랙과 구분 안 됨(shots/03-dark.png) — 컴포넌트 위치 미확인, 레인이 grep `station-detail-direction-up`로 확인
- A · 03 · src/components/station/ArrivalCard.tsx:~177 · 「OO 방면」 제목 + 「곧 도착」 배지 · 16/24 700, 배지 h20 11px accent
- A · 04 · TrainSelectionScreen.tsx:323-333 · 역명 옆 메타 「7호선 ・ 코드」, LIVE→헤더 오른쪽 · 점 6px status-positive
- A · 04 · src/components/train/SelectableTrainCard.tsx:188 · 상태 줄 「곧 도착/운행 중」(도착 시각 파생)
- A · 05 · src/components/guidance/GuidanceHeader.tsx:33-40,84-98 · ETA 24시간제, 「N분 남음」 한 줄 · 44/44 800 tabular, 28/32 800 accent + 15/700 (코드 대조, 미캡처)
- A · 25 · src/screens/alerts/AlertsScreen.tsx:~430-456 · 뒤로+대제목+「모두 읽음」 한 행 · padding 16 8 8 20, `.big` 28/38 700
- A+ · 05 · src/components/guidance/GuidanceControls.tsx:84-88 · 「길안내 종료」
- 카피(PM 결정) · 01 · MLHeroCard.tsx:52-61 「평소보다 -3분」→「3분 빠름」 / homeTimeFormat.ts:75-86 날짜 형식 / translations.ts:303 주변 역 부제 / 02 제목 「오늘 출근은 약」 / 03 CTA 「탑승할 열차 선택」 / 25 「읽지 않음」 띄어쓰기
- 기능 소지(PM 결정) · 01 바로가기 5→4칸(「내 위치」 제거) / 02 CTA 시각(도착→출발 시각, 의미 변경)

### [영역 3] 즐겨찾기·경로·제보·증명서·통계 — `src/screens/{favorites,delays,statistics}`, `src/components/{favorites,route,delays}`
- A+ · 16 · src/screens/favorites/FavoritesScreen.tsx:532 · 편집 모드 제목 「즐겨찾기 편집」 28/38 700
- A+ · 16 · FavoritesScreen.tsx(헤더 아래, 편집 모드만) · grip 아이콘 + 「잡고 끌어 순서 변경 ・ 연필을 눌러 세부 편집」 13/18 500 labelAlt, pb 16
- A · 16 · FavoritesScreen.tsx:553-561 · 편집 모드에서 「+」 숨김(「완료」 pill만)
- A · 16 · src/components/favorites/DraggableFavoriteItem.tsx:379 · 편집 모드 카드 간격 8→12
- A · 15 · DraggableFavoriteItem.tsx:314-339 · 「⋯」 44×44 → 기존 Swipeable 액션 열기(`openRight()`) — 기존 핸들러 재사용
- A · 17 · src/components/route/RouteCard.tsx:64-98 · 맨 앞·뒤 transfer leg 제거(카드가 짝 없는 「→」로 시작 — shots/17-light.png)
- A · 17 · RouteCard.tsx:125-137,215-226 · 선택 카드는 환승 경로도 구간별 상세 줄 · border-top line-subtle, pt 12, 줄 간격 8
- A+ · 17 · RouteCard.tsx:24 · 「환승 최소」「빠른 길」 띄어쓰기
- A · 18 · src/screens/delays/DelayFeedScreen.tsx:56-66,263-275 · 원형 아이콘 버튼→「제보하기」 텍스트 pill(기존 핸들러) · `wb-btn--md solid` r9999 padding 0 14, 그림자 없음
- A+ · 18 · DelayFeedScreen.tsx(header subtitle) · 구분자 「 ・ 」
- A · 19 · src/components/delays/DelayReportForm.tsx:556-559,598 · 글자 수를 섹션 제목 우측 hint로 · 「선택 ・ {n}/200」
- A · 19 · DelayReportForm.tsx:135 · 신호장애 아이콘 Radio→Zap
- A+ · 19 · DelayReportForm.tsx:512, :465 · 「유형」, placeholder 「역 이름을 입력하세요」 (카피 성격 — PM 확인)
- A · 32 · src/screens/delays/DelayCertificateScreen.tsx:657-664 · infoRowLabel 15/22/700, infoRowSub 13/18/500
- A · 20 · src/screens/delays/ReportDetailScreen.tsx:270-281 · 하단 단일 CTA → 「👍 도움됨 n」(기존 upvote)+「💬 n」(기존 onOpenFeedback) (코드 대조)
- A/A+ · 23 · src/screens/statistics/StatisticsDashboardScreen.tsx:99,189,197,205 · 빈 상태 아이콘, 섹션 제목·hint — 진입 경로 없어 최하위

### [영역 4] 설정·피드백·인증·온보딩 — `src/screens/{settings,feedback,auth,onboarding}`, `src/components/settings/**`, `src/components/auth/**`
- **N · 22 · src/screens/feedback/FeedbackScreen.tsx:234** · `<Switch>` trackColor 미지정 → iOS 초록. SettingToggle.tsx:65-66과 같은 trackColor(false=lineNormal, true=primaryNormal) · `.sw[aria-checked=true]` primary 48×28 (증거: shots/22-light-2.png)
- **N · 29 · src/components/settings/SettingToggle.tsx(부제 Text)** · 한글 한 글자 줄바꿈 → `lineBreakStrategyIOS="hangul-word"`(공유 컴포넌트)
- A · 22 · FeedbackScreen.tsx tagChip/tagText · 칩 h36·padding 0 14·13/600(현재 40·16·14 → 3줄 줄바꿈)
- A · 22 · FeedbackScreen.tsx sectionTitle · 13/700 labelAlt
- A · 22 · FeedbackScreen.tsx:243 · 메타 줄 「iOS」 표기, 이메일 우측 정렬 · 12/500 labelAlt
- A · 22 · FeedbackScreen.tsx:137-140 · 미선택 별 회색 채움 / 진단 아이콘 Info→FileText / 비활성 CTA 글자색(다크)
- A · 26 · src/screens/settings/SettingsScreen.tsx:748-754 · 앱 정보 값 「v1.0.0」+chevron
- A+ · 26 · SettingsScreen.tsx 하단 · 캡션 「LiveMetro 1.0.0」 12/600 가운데
- A · 27 · src/components/settings/TimePickerCard.tsx:302 · 좌우 16→20(온보딩 CommuteTime도 사용)
- A · 27 · src/screens/settings/CommuteSettingsScreen.tsx:1195 · 요일 섹션 상단 24
- A · 27 · CommuteSettingsScreen.tsx:848, :946 · iconTint primary / violet
- A · 27 · src/components/settings/SettingPicker.tsx:138 (+CommuteSettingsScreen.tsx:962) · 아이콘 칸 r10, 값 `.val` 우측
- A · 27/29 · src/components/settings/HeaderSaveLabel.tsx:20 · 「저장」 화면 끝 여백 ≈33pt→20
- A+ · 27 · SettingPicker 부제 「집/회사 근처에서 자동 알림」
- A · 29 · src/screens/settings/NotificationTimeScreen.tsx:362 · 퇴근 배지 neutral
- A · 29 · src/components/settings/NotificationTimeline.tsx:340-342 · 「일반」 구간 blue-100 계열 토큰(다크 대비), 구간 gap 2, h36 r10
- A · 29 · src/components/settings/TimeFieldBox.tsx:177 · 읽기 전용 박스 배경(PM 판단)
- A · 30 · src/screens/settings/SoundSettingsScreen.tsx:52 · Smartphone→Vibrate
- A · 33 · src/screens/settings/LanguageSettingsScreen.tsx:32-35,76-82 · 국기 이모지→「KO」「EN」 코드 칩 36×36 r10 12/800
- A+ · 33 · LanguageSettingsScreen.tsx:59-61 · 「앱 표시 언어」 + 「N개 언어」 hint
- A · 34 · src/components/settings/ThemeModePreviewCard.tsx:98-105 · 링 라디오(2px lineNormal / 선택 6px primary)
- A · 34 · src/components/settings/AccentColorSwatches.tsx:46 · 선택 링 = bgBase 2px + labelStrong 4px
- A · 34 · src/screens/settings/ThemeSettingsScreen.tsx:150, :216 · 보라 iconTint, Aperture→RefreshCw
- A+ · 35 · src/screens/settings/LocationPermissionScreen.tsx:392-415 · 카드 푸터 「위치 정보는 기기 내에서만 처리되며 외부로 전송되지 않아요.」 — 개인정보 사실 주장, PM 확인 필수
- A · 36 · src/screens/settings/HelpScreen.tsx:125,151 · 검색창을 ScrollView 첫 요소로(shots/36-light-3.png에서 FAQ 행이 고정 검색창 밑에서 잘려 보임)
- A+ · 37/38 · src/components/settings/LegalDocumentScreen.tsx:136-140 · note 앞 Mail 16 아이콘, row gap 8
- A · 37/38 · LegalDocumentScreen.tsx:139 · 「앱 내 도움말」 밑줄 링크 → `navigate('Help')`(기능 소지 — PM)
- A+ · 06 · src/screens/auth/AuthScreen.tsx:332-338 · 「처음이신가요? 회원가입」(기존 SignupStep1 경로) (코드 대조)
- A · 08 · src/screens/auth/SignupStep2Screen.tsx:226 · SignupHeader `onBack` (코드 대조)
- A+ · 08 · SignupStep2Screen.tsx:375, :481-497 · 「비밀번호가 일치해요.」, CTA 「가입하고 시작하기」, 「이미 계정이 있으신가요? 로그인」 (코드 대조, CTA는 카피 변경)
- A(PM) · 09 · src/screens/auth/SignupStep3Screen.tsx:206 · 뒤로 버튼
- A · 12 · src/screens/onboarding/CommuteRouteScreen.tsx:913,925-930,1069-1103 · 슬롯 36 아이콘 타일(home/swap warn/bldg primary), 배지 행 우측, 요약을 CTA 위 + bar border-top (코드 대조)
- A+ · 13 · src/screens/onboarding/NotificationPermissionScreen.tsx:~192 · STEP 라벨(디자인 「STEP 3 / 4」, 앱 5단계 체계상 「STEP 4 / 5」 — PM 확인) · 12/16 700 accent-text

## 레인 제안 (파일 겹침 없음)
1. **L-shell (영역 1)** — `src/navigation/**`, `src/components/design/**` 전담. 루트 스택 헤더 N부터. LineBadge·FavoriteRow는 홈·즐겨찾기에 파급 → 먼저 병합하고 L-home/L-list에 알린다. `src/styles/**`는 변경 보류.
2. **L-home (영역 2)** — home·prediction·station·guidance·map·alerts 화면과 station/train/guidance 컴포넌트. N 2건(02 SafeArea, 04 줄바꿈) 우선. HomeFavoriteRow는 L-shell 병합 후.
3. **L-list (영역 3)** — favorites·route 컴포넌트·delays·statistics.
4. **L-settings (영역 4)** — settings·feedback·auth·onboarding + `src/components/settings/**`(TimePickerCard는 온보딩도 써서 같은 레인에 둠). N 2건(22 스위치, SettingToggle 줄바꿈) 우선.
공통 `src/services/i18n/translations.ts`가 필요한 카피 항목은 PM 결정 후 한 레인(L-settings)에만 배정.

## B 목록 (제외 — 새 데이터·기능 필요)
- 01: 주변 역 방면·혼잡·도착분(역별 실시간 호출=API 한도), 출구 번호, 히어로 구간 막대(도보 데이터), 즐겨찾기 혼잡도, 실시간 제보 「내 경로 영향」(useDelayDetection disabled)
- 02: 시간대별 혼잡도 차트·범례, 예측 요소 값
- 03: 칸별 혼잡도·「N번 칸 여유」·범례·「10량」, 환승 노선 방향 시간표
- 04: 「10량 ・ 혼잡」, 칸 선택 막대·추천 칸
- 05: 공유 버튼, 「정시 운행」, 빠른 하차 칸/현재 칸 혼잡 2열, 하차 전 진동 알림 토글
- 11: 온보딩 「출근하는 요일」 칩(저장 경로가 activeDays 미수용)
- 15: 방면별 혼잡도 / 17: 경로별 혼잡 태그·편안함 태그, 양 끝 도보 분리
- 19: 유형 「무정차/안전사고」(ReportType enum 의미 변경) / 20: 👎·공유
- 22: 스크린샷 첨부, 기기 모델명(expo-device 미의존) / 23: 전주 대비 비교 줄·평균 출퇴근
- 25: 「정보」→「제보」 필터 분류 / 27: 「환승 추가」 펼침 라디오
- 33: 자동(시스템 언어), 번역 옵션, 언어 6개, 헤더 「저장」 / 36: 카카오톡 상담, 공지사항, 고객센터 웹, 사용 가이드 / 37·38: PDF 다운로드
- 03·24·25: 디자인은 하단 탭바 노출, 앱은 루트 스택 위 화면 — 네비게이션 구조 변경이라 B

## 디자인 외 결함 (별건 — 이번 「디자인만」 범위 밖, Jarvis 판단)
- [P2] 24 노선도 2호선 역 순서에 성수지선(용답·신답·용두·신설동)이 성수↔건대입구 사이에 끼어듦 — `src/screens/map/SubwayMapScreen.tsx:61,80`(getLocalStationsByLine). 증거 shots/24-light-2.png
- [P3] 02 경로 행 「bundang호선 인천 방면」 — `src/models/route.ts:330-347` getLineName이 비숫자 id에 「호선」 부착(웹 r4도 관찰)
- [P3] 홈 주변 역 「데이터가 없습니다」 + LogBox 「Location error」 — 시뮬레이터 위치(선릉) 설정·권한 grant 상태에서도 발생. 조사 안 함
- [관찰] dev 빌드 LogBox 「Error getting Expo push token(aps-environment)」 — 시뮬레이터 dev client 엔타이틀먼트, 앱 결함 아님
- [관찰] 36 전화 문의 번호 「1234-5678」 자리표시자 의심 / 08 약관 행 chevron 무동작

## UNREACHABLE
- 05 실시간 길안내: 시작 시 세션 영속·commuteLog 동기화 경로(`src/hooks/useGuidanceCommuteLogSync.ts:50-53,102`, `useStartCommuteGuidance.ts`) — 실계정 서버 기록 가능성으로 미실행
- 06–14 로그인·회원가입·온보딩: 실계정 로그인 상태, 로그아웃 금지
- 20·21 제보글 상세·피드백: 제보 0건(shots/18-light.png 「지난 4시간 · 실시간 제보 0건」), 제보 전송 금지
- 23 통계 대시보드: 네비게이터 미등록(웹 r4 grep 결과와 동일)

## 캡처 환경 부작용·주의 (로컬 전용)
- Expo dev 메뉴 플로팅 기어 버튼이 캡처에 겹침: 01–04·24·32 우상단(01 알림 벨, 03 공유·별 가림), 15–19·25 하단 y≈780pt, 22·26–38 우측 y≈476pt. 판정에서 제외. 버튼 위치를 드래그로 옮겼다(dev client 로컬 UI).
- 설정 탭 탭이 기어에 맞아 dev 메뉴가 열리고 「Toggle performance monitor」가 켜졌다 → 즉시 같은 메뉴로 끔. 그 사이 찍힌 26 캡처는 재캡처로 덮어씀.
- LogBox 토스트 2종(Location error / Expo push token)을 × 로 닫음. 22·28–30·32–38 일부 캡처 하단(탭바 부근)은 push token 토스트에 가려 그 영역 N 판정 제외. 31은 토스트 제거 후 재캡처.
- 경로 탭에 선릉→산곡 검색 상태(로컬 state)가 남아 있음. 앱은 홈 탭, 시뮬레이터 appearance = light.
- Appium 서버가 `node_modules/.cache/appium` 해시 디렉터리를 생성(캐시, 추적 대상 아님).

## 검증 / 위험·영향 범위 / 되돌리는 법
- 검증: `xcrun simctl io … screenshot`로 25개 아트보드 라이트·다크 126장 캡처(shots/), `python3 scripts/montage.py` 26개 몽타주, `python3 scripts/tabmeasure.py shots/tabbar-home.png`(D1), Appium `GET /source`로 화면 도달 확인(testID·라벨), 종료 시 `curl localhost:4723/status` → APPIUM_DOWN, `simctl ui appearance` → light, `git status --short` → 빈 출력. 직접 원본 확인한 N: 02(상태바 겹침)·04(chevron·「요」)·31(6행) — shots/_spot.png. 그 외 차이 판정은 읽기 전용 서브에이전트 4개가 원본 shot·HTML·코드로 한 것을 통합(logs/sub-g1..g4.md). 미검증: 06–14·20·21·23·05 렌더(코드 대조만), 실기기(시뮬레이터만), Android, 줄 번호는 86477c39 기준이며 레인이 재확인 필요, 서브에이전트 수치(px·카운트)는 메인이 전수 재측정하지 않음.
- 위험·영향 범위: 이 레인은 소스 변경 없음. 구현 지시가 틀리면 영향은 지시를 받은 레인 화면 한정. 특히 RootNavigator·LineBadge·FavoriteRow·SettingToggle·TimePickerCard는 다화면 공유라 파급이 큼. 카피·기능 소지 항목은 「기능 불변·카피 불변」 원칙과 충돌 가능.
- 되돌리는 법: 해당 없음 — 저장소 추적 파일 변경 0(산출물은 git 미추적 `dev/active/qa-native/`). 시뮬레이터 상태는 appearance light 원복 완료, dev 기어 위치·경로 탭 검색 상태는 앱 재실행 시 초기화.

## 사용 스킬
- mobile-service-qa → iOS 시뮬레이터 기기 흐름 QA 절차(관측 범위·금지 동작·증거 분리) 적용
- principle-prove-it-works(pstack Read) → 판정마다 캡처 경로·재실행 가능한 스크립트(montage.py·tabmeasure.py) 근거
- principle-explain-the-number(pstack Read) → D1 수치에서 잉크 높이 vs 라벨 박스 높이 구분, 측정 한계 명시
- ego-browser / production-artifact-visual-qa: 미사용 — 웹이 아닌 네이티브 시뮬레이터 대상
- 서브에이전트(general-purpose, 읽기 전용) 4개: g1(01–05·24·25) 완료, g2(15–21·23·32) 완료, g3(22·26–31) 완료, g4(06–14·33–38) 완료 — 시뮬레이터·Appium 미접촉

## 미검증
- 05·06–14·20·21·23 네이티브 렌더(도달 불가) — 코드 대조만
- D1 Appium rect 방식(라벨 요소 미노출) — 픽셀·코드 근거로 대체
- 기어·토스트에 가린 영역(01 벨, 03 공유·별, 일부 하단 탭바 부근)
- iOS 실기기·Android
