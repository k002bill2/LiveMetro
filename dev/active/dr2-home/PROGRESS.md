# PROGRESS — dr2-home (영역 2 홈·예측·역·길안내·노선도·알림)

기준: design/dr2-home @ 86477c39. 시작 2026-11-29 18:41 KST.

## N (최우선)
- [x] N1 · 02 WeeklyPredictionScreen 스크롤 시 상태바 겹침 → SafeArea top (agent P) — 완료
- [x] N2 · 04 TrainSelectionScreen 부제 「요」 한 글자 줄바꿈 → hangul-word (agent T) — 완료

## A / A+
- [x] A1 · 01 HomeScreen ML 히어로 하단 2버튼(기존 WeeklyPrediction 이동·startCommuteGuidance) (main)
- [x] A2 · 01 HomeScreen 「OO 인근」 Pill 앞 6×6 positive 점 (main)
- [x] A3 · 01 HomeScreen 주변 역 카드 lineIds에 transfers 포함 (main)
- [x] A4 · 01 HomeFavoriteRow 환승 배지 — 제외(Jarvis 결정, dr2-shell 소유)
- [x] A5 · 02/05 GuidanceStepRow 승차 행 아이콘 원 노선색 (agent P) — 부분: 02만, 05 행은 BLOCKED: 상태색 레일과 의미 충돌 — PM 확인 필요
- [x] A6 · 02 WeeklyPrediction 카드 안 「전체 경로」 캡션 제거 (agent P) — 완료
- [x] A7 · 03 StationDetailHeader 중앙 제목 제거 (agent S) — 완료
- [x] A8 · 03 영문명·역코드 메타(로컬 번들 데이터만) (agent S) — 완료
- [x] A9 · 03 방향 세그먼트 「상행 ・ 도봉산」 형식 (agent S) — 완료
- [x] A10 · 03 StationTimetableSection + TimetableGrid 카드 구조·범례 (agent S + main) — 부분: 카드·부제·현재 시 행·범례/토글 한 행·다크 탭 완료, BLOCKED: 머리 행·범례를 카드 안으로(TimetableGrid 구조 변경)·다음 출발 1개(동작 단언 고정) — 시간·규칙
- [x] A11 · 03/04 다크 방향 세그먼트 대비 (agent S) — 완료
- [x] A12 · 03 ArrivalCard 「OO 방면」 제목 + 「곧 도착」 배지 (agent S) — 완료
- [x] A13 · 04 TrainSelection 역명 옆 메타·LIVE 헤더 오른쪽 (agent T + main) — 완료(역코드 로컬 데이터, 실시간 배지 우측)
- [x] A14 · 04 SelectableTrainCard 상태 줄 「곧 도착/운행 중」 (agent T) — 부분: 곧 도착/운행 중 반영, BLOCKED: 디자인 임계값에 새 상수 필요 — 확인 필요
- [x] A15 · 05 GuidanceHeader ETA 24시간제·「N분 남음」 한 줄 (agent P) — 완료
- [x] A16 · 25 AlertsScreen 뒤로+대제목+「모두 읽음」 한 행 (agent P) — 완료
- [x] A17 · 24 노선도 역 검색 아이콘 — 해당 없음: qa-native 지시가 RootNavigator.tsx headerRight(영역 1·dr2-shell 소유)
- [x] A+1 · 05 GuidanceControls 「길안내 종료」 (agent P) — 완료

## 카피
- [x] C1 · 01 MLHeroCard 「평소보다 -3분」→「3분 빠름」 — src/components/design/MLHeroCard.tsx:58 → 공통 변경 요청으로 이관
- [x] C2 · 01 homeTimeFormat 날짜 형식 (main)
- [x] C3 · 01 translations.ts:303 주변 역 부제 → i18n 변경 요청으로 이관
- [x] C4 · 02 제목 「오늘 출근은 약」 (agent P) — 완료
- [x] C5 · 03 CTA 「탑승할 열차 선택」 (agent S) — 완료
- [x] C6 · 25 「읽지 않음」 띄어쓰기 (agent P) — 완료

## 제외(Jarvis 결정)
- [x] 01 바로가기 5→4칸 — 제외(기능 제거)
- [x] 02 CTA 도착→출발 시각 — 제외(의미 변경)
- [x] 「bundang호선」·2호선 성수지선 순서 — 제외(디자인 외 버그, 별건)

## 통합·게이트
- [x] 서브에이전트 결과 통합(cherry-pick 7건, EXIT=0)
- [x] tsc / eslint / jest / lint-typography — 전부 EXIT=0 (jest 36 suites·658 passed)
- [x] REPORT 최종화
