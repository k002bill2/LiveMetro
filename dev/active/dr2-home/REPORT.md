판정: PARTIAL — N 2/2·A 대부분 완료, A10·A14·A5(05 화면) 부분, 공통·i18n 요청 이관

# REPORT — dr2-home (영역 2 홈·예측·역·길안내·노선도·알림)

- 브랜치 `design/dr2-home`, 기준 86477c39 → 초안 a5aaff73 → 최종 HEAD(아래 커밋 목록). push 안 함.
- 작업 원본: qa-native/REPORT.md [영역 2]. 기준 PNG(artifact/ref/01·03)·현재 캡처(shots/01-light)·디자인 HTML(01·03·04·24)은 메인이 직접 대조, 02·04·05·25는 서브에이전트가 같은 입력으로 대조.
- 시뮬레이터·Metro 미사용(금지) — **네이티브 렌더 재확인은 하지 않았다**(Jarvis 병합 후 QA).

## 항목별 상태
| # | 항목 | 상태 | 비고 |
|---|---|---|---|
| N1 | 02 WeeklyPrediction 상태바 겹침 | 완료 | 상단 inset을 불투명 컨테이너(bgSubtlePage) paddingTop으로 이동 → ScrollView가 상태바 아래에서 시작 |
| N2 | 04 TrainSelection 부제 「요」 | 완료 | `lineBreakStrategyIOS="hangul-word"` + caption1 500(14/20) |
| A1 | 01 ML 히어로 하단 2버튼 | 완료(위치 차이) | 「예측 상세 보기」→기존 `handleOpenPrediction`, 「길안내 시작」→기존 `startCommuteGuidance`(null이면 숨김). MLHeroCard(design/)에 footer 슬롯이 없어 **카드 바로 아래**(같은 heroWrap) 배치 — 카드 안 배치는 공통 변경 요청 #2 |
| A2 | 01 「OO 인근」 점 | 완료 | 6×6 statusPositive 점 + positiveText 12/700 |
| A3 | 01 주변 역 환승 배지 | 완료 | `lineIds=[lineId, ...transfers]`(NearbyStationCard 기존 MAX_LINE_BADGES 적용). 데이터 경로 확인: useNearbyStations → trainService.getStationsByLine(로컬 우선 `getLocalStationsByLine`) → stationsDataService가 transfers를 lineId와 같은 `convertLineNumToLineId` 형식으로 채움. 렌더 테스트 추가(red→green) |
| A4 | 01 HomeFavoriteRow | 제외(Jarvis 결정) | dr2-shell 소유 |
| A5 | 02/05 승차 행 원 노선색 | 부분 | 02 예측 화면 행만(`getSubwayLineColor`, 아이콘 labelOnColor). 05 길안내 행은 상태색(완료·진행 중) 레일 노드와 의미가 겹쳐 미변경 — 확인 필요 |
| A6 | 02 「전체 경로」 캡션 제거 | 완료 | |
| A7 | 03 헤더 중앙 제목 제거 | 완료 | 뒤로·공유·즐겨찾기 유지 |
| A8 | 03 영문명·역코드 메타 | 완료 | 번들 로컬 데이터 기존 함수 `getLocalStationsByLine`(seoulStations.json, 동기) — 노선별로 찾아 환승역 오매칭 방지, 없으면 기존 mapCacheService 폴백. 새 네트워크·서비스 수정 없음. 「Gangnam ・ 222」 |
| A9 | 03 방향 세그먼트 「상행 ・ 도봉산」 | 완료 | 04 TrainSelection도 같은 「 ・ 」(U+30FB)로 통일(디자인 04 HTML 「상행 ・ 서울대입구」) |
| A10 | 03 시간표 카드 구조 | 부분 | 완료: 첫/막차 「첫차 05:31 ・ 막차 23:47」 13/18 500을 제목 바로 아래 부제로, 시계 아이콘 제거, 그리드 한 장 카드(bgBase·lineSubtle·r16, hairline 행 구분), 현재 시 행 primaryBg 전폭 + accent 시 라벨, 다음 출발 칩 글자 labelOnColor 토큰화, 범례(왼쪽)+「전체 시간표 보기」(오른쪽) 한 행, 다크 요일 탭 선택 칸 테두리. **미완**: 카드 머리 행(배지+방면+「현재 HH:MM」 — 「현재」는 제목 행에 유지), 범례·토글을 카드 안 바닥으로(카드 경계가 TimetableGrid 소유라 구조 변경 필요), 「다음 출발」 2→1개(분류 테스트 단언이 2개 고정 — 동작 단언이라 보류, 확인 필요) |
| A11 | 03/04 다크 세그먼트 대비 | 완료(임시) | 컴포넌트 = src/components/station/DirectionSegment.tsx(design/ 아님). 다크 선택 칸에만 lineNormal 1px 테두리(두 상태 모두 1px 자리 → 레이아웃 불변). 시간표 요일 탭도 같은 처리. 근본 원인은 공통 변경 요청 #3 |
| A12 | 03 ArrivalCard 「OO 방면」+「곧 도착」 | 완료 | 제목 「잠실행」→「잠실 방면」. 「곧 도착」 배지는 기존 판정(첫 카드·<60초·ETA 있음) 그대로, Pill sm(12px, 디자인 11px와 1px 차) |
| A13 | 04 역명 옆 메타·LIVE 위치 | 완료 | 메타 「2호선 ・ 222」 — 역코드는 A8과 같은 번들 로컬 데이터 노선별 조회(stationName+lineId, stationId 무관), 없으면 노선만. 「실시간」 배지를 히어로 행 오른쪽 끝으로, 점 statusPositive·글자 positiveText(디자인 --pos-text, 하드코딩 green500 제거), 문구 「LIVE」→「실시간」(디자인 04 HTML 원문). 스택 헤더 오른쪽 배치는 dr2-shell 소관 |
| A14 | 04 카드 상태 줄 「곧 도착/운행 중」 | 부분 | 「정시 운행」→ 기존 `hasEta && showImminentOnly`면 「곧 도착」, 아니면 「운행 중」(지연 우선 유지). 디자인처럼 1분 47초에도 「곧 도착」을 보이려면 새 임계값이 필요해 만들지 않음 — 확인 필요 |
| A15 | 05 GuidanceHeader ETA 24h·「N분 남음」 한 줄 | 완료 | 오전/오후 제거, HH:MM tabular 44/44 800, 28/32 800 + 15/700 accentText (코드 대조, 미캡처) |
| A16 | 25 Alerts 뒤로+대제목+「모두 읽음」 한 행 | 완료 | 뒤로 44×44·role button·label「뒤로」 → 기존 `navigation.goBack`(useCallback). SafeAreaView edges에 'top' 추가(dr2-shell headerShown:false 짝) |
| A17 | 24 노선도 역 검색 아이콘 | 해당 없음 | qa-native 지시 위치가 RootNavigator.tsx headerRight(영역 1·dr2-shell) |
| A+1 | 05 「길안내 종료」 | 완료 | 버튼 글자·accessibilityLabel 「안내 종료」→「길안내 종료」, onExit 불변 |
| C1 | 01 「평소보다 -3분」→「3분 빠름」 | 이관 | 문구가 src/components/design/MLHeroCard.tsx:58 — 공통 변경 요청 #1 |
| C2 | 01 날짜 형식 | 완료 | 「2026. 5. 6. (수) ・ 08:32」(24시간제) — homeTimeFormat.ts |
| C3 | 01 주변 역 부제 | 이관 | i18n 변경 요청 |
| C4 | 02 「오늘 출근은 약」 | 완료 | |
| C5 | 03 CTA 「탑승할 열차 선택」 | 완료 | 글자·accessibilityLabel |
| C6 | 25 「읽지 않음」 | 완료 | |
| — | 01 바로가기 5→4칸 / 02 CTA 출발 시각 / 「bundang호선」·성수지선 순서 | 제외(Jarvis 결정) | 기능·의미 변경 또는 디자인 외 버그 |

## 변경 파일 (src, 28개)
- 홈: src/screens/home/HomeScreen.tsx, homeTimeFormat.ts (+ HomeScreen.test.tsx, homeTimeFormat.test.ts)
- 예측: src/screens/prediction/WeeklyPredictionScreen.tsx (+test)
- 역: src/screens/station/StationDetailScreen.tsx, TrainSelectionScreen.tsx (+tests), src/components/station/{StationDetailHeader,DirectionSegment,ArrivalCard,StationTimetableSection,TimetableGrid}.tsx (+tests)
- 열차: src/components/train/SelectableTrainCard.tsx (+test)
- 길안내: src/components/guidance/{GuidanceStepRow,GuidanceHeader,GuidanceControls}.tsx (+tests), src/screens/guidance/__tests__/RouteGuidanceScreen.test.tsx(ETA 단언만)
- 알림: src/screens/alerts/AlertsScreen.tsx (+test)

## 커밋 (oldest first)
a5aaff73 REPORT 초안 → da620895 home 01 → ece14804·592268fc·e7f83e77 station 03 → 842c8b67 train 04 → 5b7604e2 prediction 02 → 18d6c365 guidance 05 → 64414a4e alerts 25 → 3016f6ee 04 구분자·25 useCallback → d0b1f73b 03 그리드 카드 → 3a3edf69·ae4a300a 문서 → 0486d4db 04 역코드·실시간 색·01 환승 테스트 → 3f181920 03 시간표 섹션 배치 → (REPORT 최종 커밋)

## 새로 연결한 버튼·링크 (기존 핸들러/라우트만)
- 홈 히어로 「예측 상세 보기」 → `handleOpenPrediction`(navigate('WeeklyPrediction')) · testID home-hero-prediction-detail
- 홈 히어로 「길안내 시작」 → `startCommuteGuidance`(useStartCommuteGuidance 반환값, CommuteRouteCard CTA와 동일) · testID home-hero-start-guidance
- 알림 뒤로 → `navigation.goBack` · testID alerts-back
- 각각 「같은 기존 핸들러 호출」 테스트 추가(HomeScreen.test 'hero footer…', AlertsScreen.test 뒤로).

## i18n 변경 요청 (translations.ts 미수정)
| 키 | 현재 | 디자인 원문 |
|---|---|---|
| home.nearbySubtitle (ko, translations.ts:303) | GPS 기반 · 도보 거리순 | 현재 위치 기준 ・ 도보 거리순 |
| (신규 키 제안) home.heroPredictionDetail | HomeScreen 하드코딩 「예측 상세 보기」 | 예측 상세 보기 (en 필요 — 이 화면은 t.home.* 사용, 영어 로케일에서 한국어 혼재) |
| (신규 키 제안) home.heroStartGuidance | HomeScreen 하드코딩 「길안내 시작」 | 길안내 시작 (en 필요) |
| (신규 키 제안) common.back | AlertsScreen 하드코딩 accessibilityLabel 「뒤로」 | 뒤로 (en 필요) |

## 공통 변경 요청 (쓰기 경로 밖)
1. **src/components/design/MLHeroCard.tsx:58** — delta 문구 「평소보다 -N분 / +N분」 → 「평소보다 N분 빠름 / 느림」(디자인 01 「평소보다 3분 빠름」). dr2-shell 소유.
2. **MLHeroCard footer 슬롯** — 디자인 01은 2버튼 행이 카드 안(구분선 아래). 현재는 HomeScreen이 카드 바로 아래 배치. `footer?: ReactNode` 류 prop이 생기면 HomeScreen의 `home-hero-actions` View를 그대로 넘기면 된다.
3. **semantic.dark.bgBase(#1B1C1E) vs 디자인 --bg-base dark(#14191E)** — 다크에서 bgBase와 bgSubtle 트랙이 거의 같아 세그먼트 선택 칸이 안 보인다(DirectionSegment는 테두리로 임시 해결, StationTimetableSection 요일 탭도 같은 증상 잔존). src/styles/** 전 레인 금지라 요청만.

## 최종 게이트 (HEAD 3f181920, fresh 실행, 로그 dev/active/dr2-home/logs/*-final3.log)
- `npx tsc --noEmit -p .` → EXIT=0
- `npx eslint --no-eslintrc -c .eslintrc.js --max-warnings 0 <변경 28파일>` → EXIT=0
- `npx jest src/screens/{home,prediction,station,guidance,map,alerts} src/components/{station,train,guidance} --watchman=false --maxWorkers=2 --no-cache` → EXIT=0, Test Suites 36 passed / Tests 659 passed, 24 skipped, 0 failed
- `node scripts/lint-typography.cjs <변경 소스 15파일>` → EXIT=0
- 각 커밋 husky pre-commit(tsc) 통과

## 확인 필요 (PM/Jarvis)
- A14 「곧 도착」 임계값(디자인은 1분 47초도 「곧 도착」) — 새 상수 필요 여부
- A10 「다음 출발」 2→1개(분류 테스트 단언 변경 필요 → 동작 단언이라 보류)
- A5 05 길안내 행 승차 원 노선색 여부(현재 상태색 레일과 충돌)
- A13 역코드: 로컬 데이터 역명과 route param stationName이 다르면(별칭·「역」 접미) 노선만 표시 — 의도된 폴백
- WeeklyPrediction N1: iOS `contentInsetAdjustmentBehavior="automatic"`과 컨테이너 paddingTop 조합이 이중 inset을 만들지 않는지 실기기 확인
- AlertsScreen edges 'top' — dr2-shell headerShown:false 병합 전에는 헤더 아래 inset 0이 기대값(react-native-safe-area-context 네이티브 SafeAreaView), 실기기 확인 필요

## 서브에이전트 (worktree 격리, 메인이 cherry-pick 통합)
- dr2-station (agent-a98061979013538c2): 03 — 커밋 3건 통합, A10 부분 보고 → 메인이 그리드 카드 추가
- dr2-train (agent-a0d2951014d90520e): 04 — 커밋 1건 통합, 메인이 구분자 통일 추가
- dr2-predict (agent-ac2115d3dfd5d2bf8): 02·05·25 — 커밋 3건 통합, 메인이 뒤로 핸들러 useCallback 정리
- 세 에이전트 모두 게이트 4종 EXIT=0 보고. 통합 후 메인이 전체 게이트 재실행(아래).

검증: (최종 게이트 절 참조) tsc·eslint·jest(영역 2 화면·컴포넌트 전체)·lint-typography 실행. 미검증 — iOS/Android 실기기·시뮬레이터 렌더(금지), Codex 리뷰(브리프 미요구, Jarvis 게이트).
위험·영향 범위: 시각·문구만 변경. 깨지면 홈 히어로 아래 버튼 행·역 상세(헤더 메타·시간표 카드·도착 카드 제목)·탑승 열차 선택·예측 화면 상단 inset·길안내 헤더 ETA·알림 헤더에 국한. 데이터·저장·내비게이션 로직 불변(새 핸들러 없음).
되돌리는 법: `git revert --no-edit 3f181920 0486d4db d0b1f73b 3016f6ee 64414a4e 18d6c365 5b7604e2 842c8b67 e7f83e77 592268fc ece14804 da620895` (아트보드별 개별 revert 가능 — 커밋 목록 참조). 문서 커밋(a5aaff73·3a3edf69·ae4a300a·최종)은 코드에 영향 없음.
사용 스킬: react-native-development → 토큰·접근성·useCallback 체크리스트로 히어로 버튼·뒤로 버튼 점검(inline arrow 제거) / superpowers:verification-before-completion → 최종 주장 전 게이트 4종을 --no-cache로 fresh 재실행, 서브에이전트 보고 대신 cherry-pick diff 직접 검토 / test-driven-development: 미호출 — 새 버튼·배지 테스트는 red→green 수동 확인으로 대체
테스트: 추가 — HomeScreen 'hero footer buttons reuse…'(red logs/jest-home-red.log 1 failed → green logs/jest-home-green.log 1 passed), HomeScreen 'nearby station card shows transfer line badges'(red logs/jest-a3-red.log 1 failed → green logs/jest-a3-green2.log 1 passed), AlertsScreen 뒤로 goBack(red logs/jest-alerts-red.log 1 failed → green logs/jest-alerts-green.log 40 passed), GuidanceStepRow 승차 원 노선색(red 미확인). 갱신(문구·시각 단언만) — homeTimeFormat 3건, StationDetail 방향 라벨·메타·도착 제목, ArrivalCard, StationDetailHeader, StationTimetableSection 첫/막차, TrainSelection 구분자 4건·메타 「2호선 ・ 222」, SelectableTrainCard 상태 문구, WeeklyPrediction 제목·캡션, GuidanceHeader·RouteGuidanceScreen ETA.
기존 실패: 없음(영역 2 jest 범위 기준).
