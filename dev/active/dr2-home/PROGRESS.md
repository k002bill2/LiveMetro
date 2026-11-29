# PROGRESS — dr2-home (영역 2 홈·예측·역·길안내·노선도·알림)

기준: design/dr2-home @ 86477c39. 시작 2026-11-29 18:41 KST.

## N (최우선)
- [ ] N1 · 02 WeeklyPredictionScreen 스크롤 시 상태바 겹침 → SafeArea top (agent P)
- [ ] N2 · 04 TrainSelectionScreen 부제 「요」 한 글자 줄바꿈 → hangul-word (agent T)

## A / A+
- [ ] A1 · 01 HomeScreen ML 히어로 하단 2버튼(기존 WeeklyPrediction 이동·startCommuteGuidance) (main)
- [ ] A2 · 01 HomeScreen 「OO 인근」 Pill 앞 6×6 positive 점 (main)
- [ ] A3 · 01 HomeScreen 주변 역 카드 lineIds에 transfers 포함 (main)
- [x] A4 · 01 HomeFavoriteRow 환승 배지 — 제외(Jarvis 결정, dr2-shell 소유)
- [ ] A5 · 02/05 GuidanceStepRow 승차 행 아이콘 원 노선색 (agent P)
- [ ] A6 · 02 WeeklyPrediction 카드 안 「전체 경로」 캡션 제거 (agent P)
- [ ] A7 · 03 StationDetailHeader 중앙 제목 제거 (agent S)
- [ ] A8 · 03 영문명·역코드 메타(로컬 번들 데이터만) (agent S)
- [ ] A9 · 03 방향 세그먼트 「상행 ・ 도봉산」 형식 (agent S)
- [ ] A10 · 03 StationTimetableSection + TimetableGrid 카드 구조·범례 (agent S)
- [ ] A11 · 03/04 다크 방향 세그먼트 대비 (agent S)
- [ ] A12 · 03 ArrivalCard 「OO 방면」 제목 + 「곧 도착」 배지 (agent S)
- [ ] A13 · 04 TrainSelection 역명 옆 메타·LIVE 헤더 오른쪽 (agent T)
- [ ] A14 · 04 SelectableTrainCard 상태 줄 「곧 도착/운행 중」 (agent T)
- [ ] A15 · 05 GuidanceHeader ETA 24시간제·「N분 남음」 한 줄 (agent P)
- [ ] A16 · 25 AlertsScreen 뒤로+대제목+「모두 읽음」 한 행 (agent P)
- [ ] A17 · 24 노선도 역 검색 아이콘 (main, 표에만 있음 — 확인)
- [ ] A+1 · 05 GuidanceControls 「길안내 종료」 (agent P)

## 카피
- [ ] C1 · 01 MLHeroCard 「평소보다 -3분」→「3분 빠름」 (src/components/design → 공통 변경 요청 예정)
- [ ] C2 · 01 homeTimeFormat 날짜 형식 (main)
- [ ] C3 · 01 translations.ts:303 주변 역 부제 → i18n 변경 요청 (main)
- [ ] C4 · 02 제목 「오늘 출근은 약」 (agent P)
- [ ] C5 · 03 CTA 「탑승할 열차 선택」 (agent S)
- [ ] C6 · 25 「읽지 않음」 띄어쓰기 (agent P)

## 제외(Jarvis 결정)
- [x] 01 바로가기 5→4칸 — 제외(기능 제거)
- [x] 02 CTA 도착→출발 시각 — 제외(의미 변경)
- [x] 「bundang호선」·2호선 성수지선 순서 — 제외(디자인 외 버그, 별건)

## 통합·게이트
- [ ] 서브에이전트 결과 통합(cherry-pick)
- [ ] tsc / eslint / jest / lint-typography
- [ ] REPORT 최종화
