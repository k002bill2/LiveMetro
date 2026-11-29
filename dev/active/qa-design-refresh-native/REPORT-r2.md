판정: PASS_WITH_ISSUES
병합 권고: NO
사유: 디자인 반영은 대부분 확인됐고 r1 N 8건 중 7건 렌더 해소(04 「요」는 코드만)이나, r2가 만든 회귀 R1(즐겨찾기 편집 역명 사라짐)·R2(경로 편집 하단 빈 띠)·R3(알림 로딩/에러 뒤로 없음)·R4(약관 「통/해」)와 위험 W1이 있다. 모두 1–3줄 국소 수정이라 후속 레인 수정 + 해당 화면 r3 스팟 재캡처 후 YES 권고. FAIL로 두지 않은 이유: 브리프 수용 기준(반영 검증·재판정·회귀 표기·새 버튼·기능 불변 분류) 자체는 수행·충족됐고, 회귀는 모두 우회 가능(P2 이하)·데이터/보안 위험 없음(W1은 재현 안 된 가능성).

# REPORT — qa-native r2: 2차 네이티브 갭 반영 검증 (iOS 시뮬레이터 재캡처)

- 실행: 2026-11-29 19:33–20:12 KST, worktree `.claude/worktrees/qa-native` detached **842c68b1**(시작·종료 `git status --short` 빈 출력). 앱 = dev client `com.livemetro.app` ← Metro 8081(dr2-integration 842c68b1, 재기동·종료 안 함)
- 기기: iPhone 16 Pro / iOS 18.5 시뮬레이터 `5FB03952-…`, 1206×2622(402pt×3). 조작 = Appium 3.9.0 XCUITest, W3C REST(`noReset:true`, `forceAppLaunch:false`, `autoAcceptAlerts:false`). 로그 `~/.hermes/profiles/jarvis/cache/scratch/qa-native-r2-appium.log`
- 다크: `simctl ui appearance dark` → 같은 위치에서 라이트·다크 연속 캡처 → 매번 `light` 원복(종료 시 `light` 확인)
- 비교: `shots/_cmp-NN.png` = **REF | r1 | r2**(라이트 묶음, 다크 묶음). 스크립트 `scripts/montage-r2.py`(`python3 scripts/montage-r2.py . NN`). r1 캡처는 `r1/shots/` 그대로 보존
- 데이터 상태: 서울 실시간 API 일일 한도 소진(앱 문구 「오늘 실시간 조회 한도를 모두 사용했어요」) → 도착 카드·「탑승할 열차 선택」 CTA 숨김 → **04는 이번에 캡처 불가**(코드·r1로만 판정), 03 방면 종착역명·ArrivalCard는 D
- 계정 보호(누른 것 전부): 탭 이동, 행 진입, 헤더 뒤로, 스크롤, 「예측 상세 보기」, 즐겨찾기 「⋯」(액션 노출만, 우측 스와이프로 닫음), 즐겨찾기 「편집」→「편집 완료」(순서 변경 없음), 경로 탭 역 검색·선택(로컬 state), 「제보하기」→ 폼 열고 「닫기」, 진동 패턴 시트 열고 「닫기」, 개인정보·약관 「앱 내 도움말」 링크, 도움말의 「개인정보 처리방침」 행, 출퇴근 설정 「경로 편집」 진입 후 저장 없이 뒤로. **저장·전송·토글·라디오·칩 선택·로그아웃·「길안내 시작」·「출발 시간에 알림 예약」·「다시 시도」·「테스트 알림」·dev 버튼은 누르지 않음.** iOS 권한 팝업 없음
- 주의: dev 기어 버튼을 우측 y≈600pt로 옮겨 둠(판정 제외). LogBox 토스트(push token, SeoulApiError)는 × 로 닫음, 28·29 일부 하단은 토스트에 가림

## 수용 기준

| # | 기준 | 결과 | 증거 |
|---|---|---|---|
| 1 | r1 N 재확인(원본 crop) — r1 표 N 합계 8(02·04×2·22·24·25·29·32) | **PASS — 8건 중 7건 렌더로 해소 확인(04 헤더는 같은 헬퍼의 24·32 렌더로), 04 「요」 1건은 코드로만(데이터로 화면 도달 불가)** | 아래 「r1 N 재확인」, `shots/_n-*.png` |
| 2 | 레인 「완료」 항목 화면 반영(라이트·다크) | **PASS_WITH_ISSUES** — 도달 화면의 완료 항목은 대부분 반영, 부분 4·확인 불가 6 | 아래 「반영 항목 검증」 |
| 3 | 38 아트보드 재판정 + 회귀 표 | **ISSUES — 회귀 4건 + 위험 2건** | 아래 38행 표·회귀 표, `shots/_cmp-NN.png` 24개 |
| 4 | 새 연결 버튼 | **PASS** — 4종 모두 동작, 약관↔도움말 스택 누적 없음 | 아래 「새 연결 버튼」 |
| 5 | 기능 불변 코드 검사 | **PASS_WITH_ISSUES** — diff 줄 분류상 의도 밖 0·판단 필요 9이나, diff가 낳은 동작 변화 R3(로딩·에러 뒤로 없음)·위험 W1(크래시 경로) 있음 | `logs/sub-code-r2.md` |
| 6 | 탭바 높이·SafeArea | **탭바 PASS**(r1과 픽셀 동일) / SafeArea: 02 해소, 경로 편집 하단·알림 로딩/에러 상단 회귀 | `shots/tabbar-home(-crop).png`, R2·R3 |
| — | 금지 동작 | 위반 0 | 위 「계정 보호」 |

## r1 N 7건 재확인

| # | r1 N | r2 | 증거 (r1 → r2 crop) |
|---|---|---|---|
| 1 | 02 스크롤 시 상태바 겹침 | **해소** — 스크롤 콘텐츠가 y≈62pt 불투명 띠 아래에서 잘림, 「< 홈」 행 y≈100pt로 r1과 같아 이중 inset 없음 | `shots/_n-02-r1.png`(「산곡에서 7호선 탑승」×「6:03」 겹침) → `_n-02-r2.png`, `02-light-2/02-dark-2.png` |
| 2 | 04 헤더 시스템 폰트·파란 chevron·hairline | **해소(공통 헬퍼 렌더 확인)** — 04 화면 자체는 도달 불가, 같은 `buildStackHeaderOptions`를 쓰는 24·32에서 회색 chevron(#37383C/다크 #E2E2E3)·hairline 0줄·배경=페이지색 확인 | `_n-04-r1.png` / `_n-24-r1→r2`, `_n-32-r1→r2`, `src/navigation/headerOptions.ts` |
| 3 | 04 부제 「요」 한 글자 줄바꿈 | **코드 반영, 렌더 미검증** — `TrainSelectionScreen.tsx:366 lineBreakStrategyIOS="hangul-word"` | 데이터 부족으로 화면 미도달 |
| 4 | 24 헤더 | **해소** | `_n-24-r1.png`(파란 chevron) → `_n-24-r2.png` |
| 5 | 25 헤더(이중 헤더) | **해소** — 「< 알림」 한 행, 네이티브 헤더 없음 | `_n-25-r1.png` → `_n-25-r2.png` (단, 로딩·에러 분기 R3) |
| 6 | 32 헤더 | **해소** | `_n-32-r1.png` → `_n-32-r2.png` |
| 7 | 29 SettingToggle 부제 한 글자 줄바꿈 | **해소** — 「…전에 미리 / 알려드려요」 | `_n-29-r1.png`(「알려드려 / 요」) → `_n-29-r2.png` |
| 8 | 22 진단 스위치 iOS 초록 | **해소** — 파랑(primary) 트랙 | `_n-22-r1.png` → `_n-22-r2.png` |
(r1 38행 표의 N 합계 = 02 1 · 04 2 · 22 1 · 24 1 · 25 1 · 29 1 · 32 1 = **8건**. 브리프의 「7건」은 24·25·32 헤더를 묶은 셈법으로 보임)

## 회귀 표 (r2에서 새로 생긴 깨짐 — 최우선)

| ID | 우선 | 아트보드 | 내용 | 증거 | 원인·위치 |
|---|---|---|---|---|---|
| **R1** | **[P2]** | 16 (15 잠재) | 즐겨찾기 **편집 모드**에서 배지 2개 행(선릉 2+분당)의 역명 「선릉」이 「·」로 줄어 사라짐. r1은 정상 표시 | `shots/_crop-16-light-rows.png`(편집) vs `_crop-15-light-rows.png`(일반), `16-light/16-dark.png` 2·3행 ≈(188,281)(188,367)pt | dr2-shell 2e36eb82: `src/components/design/FavoriteRow.tsx:285-287` stationName `flexShrink:1` + `:271-275` nameRow wrap 없음 + Pill flexShrink 0, 편집 모드 체크박스·연필 폭(`DraggableFavoriteItem.tsx`) |
| **R2** | **[P2]** | 12(설정 › 경로 편집) | 「저장」 버튼 아래~탭바 사이 빈 띠 **61pt(Appium rect 실측)**, 디자인 .bar 하단 20. 원인 「inset 34pt 이중 가산」은 코드 추정. r1 렌더 없음 → **코드 diff 근거 회귀** | `shots/12edit-light.png`, `12edit-dark.png`(저장 버튼 하단 711pt, 탭바 772pt) | dr2-settings 236c0c17/3adbd30f: `src/screens/onboarding/CommuteRouteScreen.tsx` edges에서 bottom 제거 + bottomBar paddingBottom에 `useSafeAreaInsets().bottom` 무조건 가산 |
| **R3** | **[P2]** | 25 | 알림 **로딩·에러 상태**에 뒤로 버튼과 상단 inset이 모두 없음(네이티브 헤더는 dr2-shell이 숨김) → 스와이프 뒤로만 가능, 콘텐츠가 상태바 밑 | 코드 확인(렌더 미캡처 — 상태 유도 불가) | `src/screens/alerts/AlertsScreen.tsx:400-422` 두 분기 `edges={['left','right','bottom']}`, 헤더 행 없음 |
| **R4** | **[P3]** | 37·38 | 안내 카드 「…앱 내 도움말을 통 / 해 보내주세요.」 단어 중간 줄바꿈. r1은 정상 | `shots/_reg-37-r2.png`, `37-light-4.png`, `38-after-back1.png` | Mail 아이콘(16+gap 8)으로 폭 감소, `src/components/settings/LegalDocumentScreen.tsx:167` footerText에 `lineBreakStrategyIOS` 없음 |
| R5 | [P3] | 32 | 안내 행 2줄째가 「· 본 기록은…」 구분점으로 시작(13/18 적용으로 폭 변화) | `32-light.png` ≈(85,671)pt | `DelayCertificateScreen.tsx:406` infoRowSub |
| W1 | [P2 위험] | 01 | 주변 역 `lineIds={[station.lineId, ...station.transfers]}` null 가드 없음 — Firestore 폴백 역에 transfers가 없으면 "undefined is not iterable" 크래시 가능(이번 렌더에서는 재현 안 됨, 로컬 데이터 경로) | 코드 | `src/screens/home/HomeScreen.tsx:584` (같은 변경의 `HomeFavoriteRow.tsx:91`은 `?? []`) |
| W2 | [P2 정합] | 26·22 | 「앱 정보 v1.0.0」·새 캡션 「LiveMetro 1.0.0」이 같은 화면 OTA 줄 「1.2.0 · embedded」(app.json 1.2.0)와 불일치 — 하드코딩이 1곳→2곳으로 늘어남 | `26-light-3.png` | `SettingsScreen.tsx:751,781`, `FeedbackScreen.tsx:34 APP_VERSION`(진단 payload에도 1.0.0) |


## 결함 (§4 형식 — 회귀 표 상세)

**[P2] R1 즐겨찾기 편집 모드에서 배지 2개 역의 역명이 사라짐**
- 재현 단계: 1. 노선 배지 2개인 즐겨찾기(선릉 2호선+분당)가 있는 계정 2. 즐겨찾기 탭 3. 「편집」
- 기대: 「선릉」 역명과 「출퇴근」 pill이 함께 보임(디자인 16은 pill이 다음 줄로 wrap)
- 실제: 역명이 「·」 한 점으로 줄어듦(2·3행), 1행(배지 1개 산곡)은 정상. r1(86477c39)은 정상
- 영향: 편집 중 어느 역인지 식별 불가(같은 역 2개 행 구분 불가). 일반 모드에서도 긴 역명+배지 2개면 같은 원인으로 재발 가능(추정)
- 증거: `shots/_crop-16-light-rows.png`, `shots/16-light.png`, `16-dark.png`, `r1/shots/16-light.png`

**[P2] R2 설정 › 경로 편집 하단 CTA 아래 빈 띠**
- 재현 단계: 1. 설정 2. 출퇴근 설정 3. 출근 「편집」
- 기대: 「저장」 바 하단 패딩 20pt 후 탭바(디자인 .bar 12 20 20)
- 실제: 「저장」 버튼 하단 y=711pt, 탭바 시작 y=772pt → **61pt**(Appium rect 실측). 원인 추정(코드): 편집 모드 edges에서 bottom 제거 + `useSafeAreaInsets().bottom`(≈34pt) 무조건 가산
- 회귀 근거: r1에는 이 화면 렌더가 없어 **코드 diff 근거 회귀**(86477c39는 SafeAreaView edges bottom — 탭바 위에서는 inset 0)
- 영향: 경로 편집 화면 하단 공간 낭비·디자인 불일치(기능 영향 없음)
- 증거: `shots/12edit-light.png`, `12edit-dark.png`

**[P2] R3 알림 화면 로딩·에러 상태에서 뒤로 버튼·상단 inset 없음**
- 재현 단계: 1. 네트워크 오류나 첫 로딩이 길 때 2. 홈 → 알림 벨
- 기대: 「< 알림」 헤더 행(뒤로) + 상태바 아래 시작
- 실제(코드): `AlertsScreen.tsx:400-422` 두 분기에 헤더 행 없음, edges에 'top' 없음, 네이티브 헤더는 dr2-shell이 숨김 → 스와이프 뒤로만 가능, 콘텐츠가 상태바 아래로
- 영향: 오류 상태에서 화면 탈출 버튼 없음(원 지시 「기능 불변」에 대한 동작 변화). 우회: iOS 스와이프 뒤로
- 증거: 코드 줄(렌더 미캡처 — 상태 유도 불가)

**[P3] R4 개인정보·약관 안내 카드 단어 중간 줄바꿈**
- 재현 단계: 1. 설정 2. 개인정보처리방침(또는 서비스 이용약관) 3. 맨 아래로 스크롤
- 기대: 「…앱 내 도움말을 / 통해 보내주세요.」 단어 단위
- 실제: 「…앱 내 도움말을 통 / 해 보내주세요.」. r1은 정상
- 영향: 가독성(폴리시)
- 증거: `shots/_reg-37-r2.png`, `37-light-4.png`, `38-after-back1.png`

**[P3] R5 지연증명서 안내 행 줄 첫머리 구분점**
- 재현 단계: 1. 홈 바로가기 「증명서」 2. 「증명서 안내」
- 기대: 구분점이 줄 끝/중간에 위치
- 실제: 2줄째가 「· 본 기록은…」으로 시작
- 영향: 폴리시 / 증거: `shots/32-light.png` ≈(85,671)pt

**[P2 위험] W1 홈 주변 역 transfers null 가드 없음**
- 재현 단계(가설): 1. 로컬 데이터에 없는 노선 역이 Firestore 폴백으로 주변 역 목록에 들어오고 문서에 transfers 필드가 없을 때 2. 홈 진입
- 기대: 배지 1개로 렌더 / 실제(코드): `[station.lineId, ...station.transfers]` → "undefined is not iterable" 크래시 가능. **재현 안 함**(이번 렌더는 로컬 데이터라 정상)
- 영향: 홈 크래시(ErrorBoundary 범위) / 증거: `src/screens/home/HomeScreen.tsx:584`

**[P2] W2 앱 버전 표기 불일치**
- 재현 단계: 1. 설정 2. 맨 아래로 스크롤
- 기대: 앱 정보·캡션·OTA 줄이 같은 버전 / 실제: 「v1.0.0」「LiveMetro 1.0.0」 vs 「OTA - · 1.2.0 · embedded」(app.json 1.2.0). 진단 payload도 1.0.0
- 영향: 사용자·지원 문의 시 잘못된 버전 / 증거: `shots/26-light-3.png`, `SettingsScreen.tsx:751,781`, `FeedbackScreen.tsx:34`

## 새 연결 버튼 결과

| 버튼 | 결과 | 증거 |
|---|---|---|
| 홈 히어로 「예측 상세 보기」 | **PASS** — WeeklyPrediction 이동, 「뒤로 가기」로 홈 복귀 | `02-light.png`, 세션 로그(tapped 예측 상세 보기) |
| 홈 히어로 「길안내 시작」 | **존재·위치 확인(누르지 않음)** — 카드 안 구분선 아래 오른쪽, rect (205,370) 156×48pt, 「예측 상세 보기」 (41,370) 156×48 | `01-light.png`, Appium 트리 |
| 약관·개인정보 「앱 내 도움말」 | **PASS — 스택 누적 없음.** ① 설정→도움말→「개인정보 처리방침」→「앱 내 도움말」(Help로 pop)을 **3회 왕복** 후 헤더 뒤로 **1회**에 설정 루트(2회째 뒤로 버튼 없음). ② 설정→서비스 이용약관→「앱 내 도움말」(Help 없음 → push) → 뒤로 1회 = 약관(`38-after-back1.png`) → 뒤로 1회 = 설정 루트 | `37-light-helplink.png`, `38-help-arrived.png`, `38-after-back1.png`, `_stack-after-1back.png` |
| 즐겨찾기 「⋯」 | **PASS** — 「알림 끄기 / 삭제」 스와이프 액션 노출(누르지 않음), 우측 스와이프로 닫힘. VoiceOver: 「산곡역 더보기」가 독립 Button 요소(331,265 44×44)로 노출 → 중첩 Pressable 우려 해소 | `15-light-swipe.png`, Appium 트리 |
| 제보 피드 「제보하기」 | **PASS** — 폼(19) 열림, 「닫기」로 저장 없이 닫힘(확인 팝업 없음). 단 accessibilityLabel 「제보 작성」 ≠ 보이는 글자(P3, Label-in-Name) | `19-light.png`, Appium 트리 |
| 알림 「뒤로」 | PASS — 홈 복귀 | 세션 로그(tapped 뒤로) |

## 반영 항목 검증 (레인 「완료」 → 화면)

| 레인 | 항목 | 아트보드 | 결과 | 증거 |
|---|---|---|---|---|
| dr2-common | MLHeroCard footer(2버튼 카드 안) | 01 | 반영 | 01-light/dark |
| dr2-common | delta 「N분 빠름/느림」 | 01 | 확인 불가(D — 그래프 폴백, delta 없음) | 01-light |
| dr2-common | 「분당」 transferLabel | 01·24 | 반영(홈 환승 배지·노선도) — 단 28 지연 알림 칩·온보딩 picker 로컬 맵은 「수인분당」 잔존 | 01-light-2, 24-light, 28-light |
| dr2-common | i18n 주변 역 부제·「앱 표시 언어」 | 01·33 | 반영 | 01-light-2, 33-light |
| dr2-common | 다크 bgBase #14191E + 세그먼트 임시 테두리 제거 | 03·17·28·32 등 | 반영 — 카드 #14191E 렌더, 선택 칸이 트랙보다 어둡게 구분(03 1.075:1 계산, 28 1.173:1 측정), 카드/페이지 1.069:1은 디자인과 같고 테두리로 구분 | 03-dark, 17-dark, 28-dark, 32-dark |
| dr2-shell | 루트·설정 스택 헤더 공통 | 24·32·27–38 | 반영 — 모든 캡처 스택 화면 일관(17/600, 회색 chevron, 구분선 0, 배경=페이지). 남은 차이: chevron x≈15pt(디자인 ≈30), 뒤로 a11y 라벨이 라우트명(「Main」「SettingsHome」「서비스이용약관」, r1부터) | 24/27/32/33–38 |
| dr2-shell | 헤더 개별 지정 화면(bgBase 헤더) | CurrentLocationMap·EditProfile | 반영 — 헤더=본문=bgBase(라이트 #FFFFFF, 다크 #14191E, y30/70/95–110pt PIL 샘플) 이음매 없음. TrainPosition·TrainSelection은 데이터로 미도달, DelayFeed push 변형은 홈 「제보」 바로가기가 탭 전환이라 미도달 | `shots/hdr-currentloc-*.png`, `hdr-editprofile-*.png`, `hdr-delayfeed-from-home-shortcut-*.png` |
| dr2-shell | Alerts headerShown:false | 25 | 반영(정상 분기) / 로딩·에러 분기 R3 | 25-light |
| dr2-shell | LineBadge 「분당」 | 01·15·24 | 반영 | 15-light |
| dr2-shell | FavoriteRow 가로 배지·배지 순서 | 15·16 | 반영 — **16 편집 모드 회귀 R1** | 15/16-light |
| dr2-shell | HomeFavoriteRow 환승 배지 stack | 01 | 반영 | 01-light-3 |
| dr2-shell | MLHeroCard 신뢰도 배지 행 오른쪽 | 01 | 확인 불가(D — 신뢰도 게이트 미만이라 미표시, r1도 미표시) | 01-light |
| dr2-home | N1 02 상태바 / N2 04 「요」 | 02·04 | 반영 / 코드만 | _n-02, TrainSelectionScreen.tsx:366 |
| dr2-home | 01 인근 점·주변 역 환승 배지·날짜 형식 | 01 | 반영 | 01-light(-2) |
| dr2-home | 02 승차 원 노선색·「전체 경로」 제거·「오늘 출근은 약」 | 02 | 반영 | 02-light |
| dr2-home | 03 중앙 제목 제거·영문명·역코드 | 03 | 반영(「Sangok ・ 760」) | 03-light |
| dr2-home | 03 「상행 ・ 종착역」 | 03 | 확인 불가(D — 종착역은 열차 데이터 있을 때만) | 03-light |
| dr2-home | 03 시간표 카드(부분) | 03 | 부분 — 첫/막차 부제·그리드 카드·현재 시 행·범례 한 행 반영, 머리 행·범례 카드 안·칩 1개 미반영(레인도 부분) | 03-light-2 |
| dr2-home | 03 ArrivalCard·CTA 문구 / 04 메타·실시간 배지·상태 줄 | 03·04 | 확인 불가(D) | — |
| dr2-home | 05 ETA 24h·「길안내 종료」 | 05 | 확인 불가(UNREACHABLE, 코드 반영) | GuidanceHeader.tsx:91 |
| dr2-home | 25 뒤로+대제목 한 행·「읽지 않음」 | 25 | 반영 | 25-light |
| dr2-list | 15 「⋯」 / 16 제목·안내·+숨김·간격 12 | 15·16 | 반영 | 15/16-light |
| dr2-list | 17 앞뒤 「→」 제거·구간 상세 줄 | 17 | 반영 | 17-light(-2) |
| dr2-list | 17 「환승 최소」「빠른 길」 | 17 | 확인 불가(태그 미노출) | — |
| dr2-list | 18 「제보하기」 pill·구분자 | 18 | 반영 | 18-light |
| dr2-list | 19 「유형」·Zap·placeholder·「선택 ・ 0/200」 | 19 | 반영 | 19-light |
| dr2-list | 32 infoRow 타이포 | 32 | 반영(R5 부수) | 32-light |
| dr2-settings | 22 스위치·칩 h36·섹션 제목·메타 줄·별·아이콘 | 22 | 반영 | 22-light(-2) |
| dr2-settings | 26 「v1.0.0」·캡션 | 26 | 반영(값 불일치 W2), chevron 미추가(의도) | 26-light-3 |
| dr2-settings | 27 카드 20·요일 24·iconTint·SettingPicker·「저장」 20pt | 27 | 반영 — 「저장」 우측 여백 20.3pt(r1 32.3pt, 서브에이전트 PIL 측정) | 27-light(-3) |
| dr2-settings | 29 줄바꿈·퇴근 배지·「일반」 blue-100·TimeFieldBox | 29 | 반영(다크 밝은 밴드는 REF 다크와 일치) | 29-light/dark |
| dr2-settings | 30 Vibrate / 33 KO·EN·「2개 언어」 / 34 링 라디오·스와치 링·보라·RefreshCw / 36 검색창 스크롤 / 37·38 Mail·링크 | 30–38 | 반영(37·38 R4 부수) | 각 NN-light |
| dr2-settings | 12 슬롯 아이콘·배지 우측·하단 바 | 12(경로 편집) | 반영 — **하단 여백 회귀 R2** | 12edit-light |
| dr2-settings | 08·13 문구 | 08·13 | 확인 불가(UNREACHABLE, 코드 반영) | — |
| dr2-fix-legal | navigate('Help', {pop:true}) | 37·38 | 반영 — 스택 누적 없음 실측 | 위 「새 연결 버튼」 |

## 아트보드 38행 (r2 판정)

r1 대비 변화 위주. A·A+·B·N·D = r2 남은 개수. 캡처 열의 몽타주는 `shots/_cmp-NN.png`(REF|r1|r2).

| # | 제목 | L/D | A · A+ · B · N · D | r2 요약 | 캡처 |
|---|---|---|---|---|---|
| 01 | 홈 | ✅/✅ | 0 · 0 · 5 · 0(+위험 W1) · 3 | r1 A 7 해소. 신뢰도·delta는 데이터로 미표시 | 01-*(3), _cmp-01 |
| 02 | ML 예측 | ✅/✅ | 0 · 0 · 2 · 0 · 3 | **N 해소**(상태바). 「bundang호선」 P3 별건 잔존 | 02-*(3), _cmp-02 |
| 03 | 역 상세 | ✅/✅ | 3 · 1 · 3 · 1 · 2 | 메타·제목·다크 세그먼트 반영. 남은 A=시간표 머리 행·범례 위치·칩 1개. N=에러 문구 「도착정 / 보는」 단어 중간 줄바꿈(`StationDetailScreen.tsx:~509`, r1엔 이 상태 없음) | 03-*(3), _cmp-03 |
| 04 | 탑승 열차 선택 | —/— | 1 · 0 · 2 · 0 · — | **이번 캡처 불가(D: 도착 데이터 없음→진입 CTA 숨김)**. 코드: 헤더·「요」·메타 반영, 「실시간」 배지 헤더 오른쪽 미반영 | r1만 |
| 05 | 실시간 길안내 | —/— | 1(PM) · 0 · 4 · 0 · — | UNREACHABLE, 코드: ETA 24h·「길안내 종료」 반영, 승차 원 노선색 미반영(PM) | — |
| 06 | 로그인 | —/— | 0 · 1 · 0 · — | UNREACHABLE, 회원가입 링크 제외(기존 핸들러 없음) | — |
| 07 | 회원가입 1/3 | —/— | 0 · 0 · 0 · — | 변경 없음 | — |
| 08 | 회원가입 2/3 | —/— | 1 · 1 · 0 · — | UNREACHABLE, 일치 캡션·CTA 반영, 뒤로·로그인 링크 제외(Jarvis 결정 대기) | — |
| 09 | 회원가입 3/3 | —/— | 1(PM) · 0 · 0 · — | 제외(흐름 변경) | — |
| 10 | 온보딩 1 | —/— | 0 · 0 · 0 · — | 변경 없음 | — |
| 11 | 온보딩 2 경로 | —/— | 0 · 0 · 1 · — | B 유지 | — |
| 12 | 온보딩 2 역 선택 | (경로 편집)✅/✅ | 0 · 0 · 0 · **회귀 R2** | 아이콘 타일·배지·하단 바 반영. 같은 컴포넌트의 설정 › 경로 편집에서 하단 빈 띠 | 12edit-light/dark |
| 13 | 온보딩 3 알림 | —/— | 0 · 0(PM: STEP 4/5) · 0 · — | 코드 반영 | — |
| 14 | 온보딩 4 | —/— | 0 · 0 · 0 · — | 변경 없음 | — |
| 15 | 즐겨찾기 | ✅/✅ | 1(PM: ⋯ 카드 안 펼침) · 0 · 1 · 0 · 2 | 가로 배지·배지 순서·⋯ 반영 | 15-*, _cmp-15 |
| 16 | 즐겨찾기 편집 | ✅/✅ | 0 · 0 · 0 · **1(회귀 R1)** · 1 | 제목·안내·+숨김·간격 12 반영, 역명 사라짐 | 16-*, _cmp-16 |
| 17 | 경로 비교 | ✅/✅ | 0 · 2(기존 카피) · 2 · 0 · 0 | r1 A 3 해소, 다크 세그먼트 개선 | 17-*(2), _cmp-17 |
| 18 | 제보 피드 | ✅/✅ | 0 · 0 · 0 · 0(+a11y P3 Label-in-Name) · 1 | pill·구분자 반영 | 18-*, _cmp-18 |
| 19 | 제보 입력 | ✅/✅ | 0 · 0 · 1 · 1(기존) · 0 | 반영. N(기존, r1부터): 라이트 시트 상단 검은 띠에 시계 안 보임(`App.tsx:78` StatusBar dark) | 19-*(3), _cmp-19 |
| 20 | 제보글 상세 | —/— | 0 · 0 · 2 · — | 도움됨 행 **A→B 재분류**(핸들러 없음) | — |
| 21 | 제보 피드백 | —/— | 0 · 0 · 0 · — | 변경 없음 | — |
| 22 | 의견 보내기 | ✅/✅ | 1 · 1 · 2 · 0 · 1 | **N 해소**(스위치). 남은 A=분류 부제 「·」(models/feedback.ts) | 22-*(3), _cmp-22 |
| 23 | 통계 | —/— | 0 · 1 · 1 · — | 코드 반영, 진입 경로 없음 | — |
| 24 | 노선도 | ✅/✅ | 1(chevron 위치) · 0 · 2 · 0 · 0 | **N 해소**(헤더), 역 검색 아이콘 A→B. 성수지선 순서 P2 별건 잔존 | 24-*(2), _cmp-24 |
| 25 | 알림 | ✅/✅ | 1(chevron 색 labelStrong→labelNeutral) · 0 · 2 · **1(회귀 R3)** · 1 | **N 해소**(이중 헤더), 로딩·에러 분기 회귀 | 25-*, _cmp-25 |
| 26 | 설정 | ✅/✅ | 1(아이콘 4종, 신규 발견) · 2 · 2 · 1(정합 W2) · 3 | 「v1.0.0」·캡션 반영(값 불일치) | 26-*(4), _cmp-26 |
| 27 | 출퇴근 설정 | ✅/✅ | 1(예측 카드 라벨 색) · 0 · 2 · 0 · 1 | r1 A 6 해소, 「저장」 20.3pt | 27-*(3), _cmp-27 |
| 28 | 지연 알림 | ✅/✅ | 1(「수인분당」 칩 잔존) · 0 · 0 · 0 · 1 | 헤더 반영 | 28-*(2), _cmp-28 |
| 29 | 알림 시간대 | ✅/✅ | 0 · 1(PM 문구) · 0 · 0 · 1 | **N 해소**, r1 A 4 해소 | 29-*(2), _cmp-29 |
| 30 | 소리 설정 | ✅/✅ | 0 · 0 · 0 · 0 · 1 | Vibrate 반영 | 30-*(3), _cmp-30 |
| 31 | 진동 패턴 시트 | ✅/✅ | 0 · 0 · 0 · 0 · 0 | 일치 | 31-*, _cmp-31 |
| 32 | 지연증명서 | ✅/✅ | 1(R5) · 0 · 1 · 1(기존 「기 / 반으로」) · 2 | **N 해소**(헤더) | 32-*(2), _cmp-32 |
| 33 | 언어 | ✅/✅ | 0 · 1 · 4 · 0 · 0 | KO/EN 칩·hint·라벨 반영 | 33-*(2), _cmp-33 |
| 34 | 테마 | ✅/✅ | 0 · 1(「현재 적용된 테마」 캡션) · 0 · 0 · 0 | r1 A 4 해소 | 34-*(2), _cmp-34 |
| 35 | 위치 권한 | ✅/✅ | 0 · 1(제외 결정) · 0 · 0 · 0 | 헤더만 변화 | 35-*(2), _cmp-35 |
| 36 | 도움말 | ✅/✅ | 0 · 0 · 4 · 0 · 1 | 검색창 스크롤 안으로 반영 | 36-*(3), _cmp-36 |
| 37 | 개인정보처리방침 | ✅/✅ | 0 · 1 · 1 · 2(본문 단어 중간 줄바꿈 기존 + **R4**) · 0 | Mail·링크 반영 | 37-*(4), _cmp-37 |
| 38 | 서비스이용약관 | ✅/✅ | 0 · 1 · 1 · 2(같음) · 0 | 37과 같음 | 38-*(4), _cmp-38 |

## 기능 불변 결과 (`git diff 86477c39..HEAD -- src ':!**/__tests__/**'`, 52파일, 읽기 전용 서브에이전트 + 메인 재확인)
- **의도 43 / 의도 밖 0 / 판단 필요 9.** 원문 `logs/sub-code-r2.md`
- 쓰기 경로(Firestore·AsyncStorage·서비스 호출) 추가·삭제·인자 변경 0, 새 내비게이션은 목록의 것만(Help pop, Alerts goBack, Alerts headerShown:false), 새 구독 0, 삭제된 testID 0, 기존 버튼 가드 불변(편집 모드 「+」 숨김만 의도된 변경)
- 판단 필요: ① `HomeScreen.tsx:584` transfers 가드 없음(W1) ② `ArrivalCard.tsx:167` 「OO행」→「OO 방면」 의미 변경 ③ `DraggableFavoriteItem.tsx:349-357` 「⋯」 중첩 — **iOS 트리에서 독립 요소로 노출됨을 확인, 해소** ④ `DelayFeedScreen.tsx:60,65` Label-in-Name ⑤ `SelectableTrainCard.tsx:190-194` 「정시 운행」→「운행 중/곧 도착」 ⑥ `HelpScreen.tsx:128` keyboardShouldPersistTaps(탭 동작 변화) ⑦ `SettingsScreen.tsx:751,781` 버전 하드코딩(W2) ⑧ `WeeklyPredictionScreen.tsx:128,331` inset — **iOS 이중 inset 없음 렌더 확인**, Android 8pt 감소 미검증 ⑨ `TimeFieldBox.tsx:178` 읽기전용/편집 배경 동일(REF와 일치)
- 메인 직접 확인: `AlertsScreen.tsx:400-422` 로딩·에러 분기 edges·헤더(R3), `LineBadge.tsx:44` 「수인분당」→「분당」(a11y 라벨도 「분당호선」 — 'bd'는 r1부터 같은 값)

## 탭바·SafeArea (할 일 6)
- 탭바: Appium 탭 버튼 rect 5개 모두 y772 h60(r1과 같음). `python3 scripts/tabmeasure.py shots/tabbar-home.png` → 아이콘 잉크 y≈780–802, 라벨 잉크 **y807.7–818.0(10.7pt)** — r1 `r1/shots/tabbar-home.png`와 5개 탭 수치 완전 동일. 라벨 잘림 없음(`shots/tabbar-home-crop.png`)
- SafeArea 상단: 02 해소, 01·03·15–19·22·24–38 정상(스크롤 콘텐츠가 헤더/불투명 띠 아래에서 잘림). 예외 = 25 로딩·에러(R3, 코드), 19 라이트 시트 시계(기존)
- SafeArea 하단: 캡처 화면 전부 탭바·CTA가 홈 인디케이터 위. 예외 = 설정 › 경로 편집(R2)

## 수정 지시 목록 (남은 N·A·회귀만 — 후속 레인용)

### 회귀 (먼저)
1. **R1 · 16 · `src/components/design/FavoriteRow.tsx:271-275,285-287`** — nameRow에 `flexWrap:'wrap'`(디자인 `.hx gap 6px; flex-wrap: wrap`, rowGap 2), stationName의 `flexShrink:1` 제거 또는 minWidth(역명 2글자). 검증: 16 편집 모드 「선릉 + 출퇴근」, 15 긴 역명
2. **R2 · 12/경로 편집 · `src/screens/onboarding/CommuteRouteScreen.tsx` bottomBar** — 편집 모드(탭바 있는 스택)에서는 `useSafeAreaInsets().bottom` 가산 제외(또는 `useBottomTabBarHeight` 존재 시 0). 디자인 .bar padding 12 20 20
3. **R3 · 25 · `src/screens/alerts/AlertsScreen.tsx:400-422`** — 로딩·에러 분기에 메인 분기와 같은 뒤로+제목 헤더 행, edges에 'top'
4. **R4 · 37/38 · `src/components/settings/LegalDocumentScreen.tsx:167`** footerText(+`:142` bulletText, `:99` metaIntro) `lineBreakStrategyIOS="hangul-word"` — 디자인 .note 13/20 500
5. R5 · 32 · `src/screens/delays/DelayCertificateScreen.tsx:406` infoRowSub(+`:436` dataSourceNote) hangul-word

### 위험·정합
6. W1 · `src/screens/home/HomeScreen.tsx:584` → `[station.lineId, ...(station.transfers ?? [])]`
7. W2 · `SettingsScreen.tsx:751,781`, `FeedbackScreen.tsx:34` — 버전을 실제 앱 버전 하나에서 읽기(`expo-constants`는 직접 의존성 아님 → 추가 여부 또는 `expo-updates` runtimeVersion(appVersion 정책) 선택은 PM)

### 남은 N (r1부터 있던 것, 이번에 발견·재분류)
8. 03 · `src/screens/station/StationDetailScreen.tsx:~509` stateText hangul-word(「도착정 / 보는」)
9. 32 · `DelayCertificateScreen.tsx:437` 「기 / 반으로」 hangul-word
10. 37/38 · 본문 단어 중간 줄바꿈(「않 / 습니다」 등) — 4번과 같은 파일
11. 19 · `src/screens/delays/DelayFeedScreen.tsx:217-226` pageSheet Modal이 열린 동안 iOS `<StatusBar style="light" />`
12. 18 · `DelayFeedScreen.tsx:60` accessibilityLabel 「제보하기」(Label-in-Name)

### 남은 A
13. 25 · AlertsScreen ChevronLeft color `labelStrong`→`labelNeutral`(디자인 .ib)
14. 28 · `src/screens/settings/DelayNotificationScreen.tsx:45` 로컬 맵 「수인분당」→「분당」(가능하면 LineBadge 라벨 재사용). `OnboardingStationPickerScreen.tsx:57` 동일
15. 03 · `StationTimetableSection.tsx`·`TimetableGrid.tsx` 카드 머리 행(배지+「OO 방면」+「현재 HH:MM」), 범례·「전체 시간표 보기」를 카드 안 바닥으로(칩 1개는 PM)
16. 04 · `RootNavigator.tsx` TrainSelection `headerRight`로 「실시간」 배지(점 6px statusPositive)
17. 26 · `SettingsScreen.tsx` 아이콘: 실시간 제보 MessageCircle, 지연증명서 FileText, 의견 보내기 Send, 개인정보 ShieldCheck(26 HTML .ico)
18. 27 · CommuteSettings 예측 카드 「오늘 출근 예측」 아이콘·라벨 accent→labelAlt 13/600(HTML 클래스 재확인 필요)
19. 22 · `src/models/feedback.ts` 분류 부제 구분자 「 ・ 」
20. (선택) 네이티브 뒤로 chevron x≈15pt → 디자인 ≈30pt는 `headerOptions.ts` 커스텀 headerLeft 필요, 비용 대비 PM 판단. 뒤로 버튼 a11y 라벨이 라우트명(「Main」「SettingsHome」)인 것도 같은 곳에서 「뒤로」로 정리 가능(r1부터)

## B·UNREACHABLE (r1에서 바뀐 것만)
- A→B 재분류: 20 「👍 도움됨 n」 행(화면에 upvote 핸들러 없음), 24 역 검색 아이콘(기존 진입 경로 없음), 26 앱 정보 chevron(앱 정보 화면 없음), 27 SettingPicker 부제(동작 없는 기능의 사실 주장)
- UNREACHABLE 추가: **04 탑승 열차 선택**(r1 도달 → r2 실시간 API 한도 소진으로 진입 CTA 숨김, 데이터 차이)
- 새로 도달: 12의 공유 컴포넌트를 설정 › 경로 편집으로 렌더 확인(`12edit-*.png`)
- 나머지 UNREACHABLE(05·06–14·20·21·23)는 r1과 같음

## 디자인 외 결함 (별건, r1에서 이어짐)
- [P2] 24 2호선 성수지선 순서 끼어듦 / [P3] 02 「bundang호선」 / [P3] 36 전화 「1234-5678」 자리표시자 의심 — 모두 r2에서도 잔존

## 검증 / 위험·영향 범위 / 되돌리는 법
- 검증: `xcrun simctl io … screenshot`로 24개 아트보드 + 경로 편집 라이트·다크 재캡처(`shots/`), `python3 scripts/montage-r2.py . NN` 24개 몽타주, PIL crop 증거(`_n-*`, `_crop-16*`, `_reg-37-r2`), `python3 scripts/tabmeasure.py` r1·r2 동일 수치, Appium `GET /source`로 화면 도달·버튼 rect·a11y 라벨 확인, 약관/도움말 스택 왕복 3회 + 뒤로 횟수 실측, `sed`로 AlertsScreen 분기·HomeScreen:584 직접 확인. 종료: Appium 세션 DELETE + 서버 TaskStop → `curl localhost:4723/status` = APPIUM_DOWN, `simctl ui appearance` = light, `git status --short` 빈 출력. **미검증**: 04·05·06–14·20·21·23 렌더(데이터/도달 불가 — 코드만), 25 로딩·에러 상태 렌더(R3는 코드 근거), W1 크래시 재현(가능성), 실기기·Android(WeeklyPrediction Android 8pt), `keyboardShouldPersistTaps` 동작, 다크 대비 수치 중 일부(1.075:1은 레인 계산값, 28의 1.173·「저장」 20.3pt는 서브에이전트 PIL 측정 — 메인 재측정 안 함), 전체 jest·tsc(이 레인은 실행하지 않음 — Jarvis 게이트)
- 위험·영향 범위: 이 레인은 소스 변경 없음(산출물은 git 미추적 `dev/active/qa-native/`). 판정이 틀리면 영향은 병합 결정과 후속 레인 지시 범위. 특히 FavoriteRow(즐겨찾기 탭·편집·홈)·CommuteRouteScreen(온보딩+경로 편집)·AlertsScreen 수정 지시는 다화면 공유라 파급 큼
- 되돌리는 법: 해당 없음 — 저장소 추적 파일 변경 0. r1 산출물은 `r1/`에 그대로, r2 캡처는 `shots/`(삭제하면 r2 증거만 사라짐). 시뮬레이터: appearance light, 앱은 홈 탭, 경로 탭 선릉→산곡 검색 상태·dev 기어 위치는 로컬 UI 상태(앱 재실행 시 초기화)

사용 스킬:
- mobile-service-qa: 이번 실행에서 Skill로 로드하지 않음 — r1 REPORT의 절차(관측 범위·금지 동작·증거 분리)를 그대로 따름
- principle-prove-it-works(pstack Read, 최종 판정 전) → 각 PASS 줄을 실물(캡처·crop·Appium 트리·코드 줄)로 재대조, 몽타주는 재실행 가능한 스크립트(`scripts/montage-r2.py`)로 남김
- principle-explain-the-number(pstack Read) → 61pt·20.3pt·1.075:1 등 수치마다 측정 출처(Appium rect / 서브에이전트 PIL / 레인 계산)와 원인 추정 구분, 탭바 수치는 r1과 같은 스크립트로 비교
- ego-browser / production-artifact-visual-qa: 미사용 — 웹이 아닌 네이티브 시뮬레이터 대상
- 서브에이전트(general-purpose, 읽기 전용, 시뮬레이터·Appium 미접촉) 5개: code(기능 불변 52파일) 완료 → `logs/sub-code-r2.md` / g1(01–05·24·25·32) 완료 / g2(15–21·23) 완료 / g3(22·26–31) 완료 / g4(33–38·06–14) 완료 → 요약 `logs/sub-r2-g1..g4.md`. 서브에이전트 주장 중 메인이 직접 재확인한 것: R1(crop), R4(crop), R2(경로 편집 캡처), R3·W1(코드), 「⋯」 a11y(Appium 트리)

미검증:
- 04·TrainPosition 렌더(도착 데이터 없음), DelayFeed push 변형 헤더(진입 경로 미발견), 05·06–14·20·21·23(도달 불가), 25 로딩·에러 상태, W1 재현, iOS 실기기·Android, 기어·토스트에 가린 영역(28·29 하단 일부), 전체 jest·tsc(이 레인 미실행)
