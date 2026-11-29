# REPORT — dr2-home (영역 2 홈·예측·역·길안내·노선도·알림) — 초안

상태: 진행 중 (초안). 항목별 체크리스트는 PROGRESS.md.

## 범위
- 쓰기 경로: src/screens/{home,prediction,station,guidance,map,alerts}/**, src/components/{station,train,guidance}/** (+__tests__). 제외: HomeFavoriteRow.tsx.
- 작업 목록 원본: qa-native/REPORT.md [영역 2].

## 분할 계획
- main: HomeScreen(A1–A3, C2–C3), 노선도 24
- agent S (station): StationDetailScreen·StationDetailHeader·StationTimetableSection·TimetableGrid·ArrivalCard·DirectionSegment (A7–A12, C5)
- agent T (train): TrainSelectionScreen·SelectableTrainCard (N2, A13–A14)
- agent P (prediction/guidance/alerts): WeeklyPredictionScreen·GuidanceStepRow·GuidanceHeader·GuidanceControls·AlertsScreen (N1, A5, A6, A15, A16, A+1, C4, C6)

## 제외(Jarvis 결정)
- 01 바로가기 5→4칸, 02 CTA 출발 시각, HomeFavoriteRow 환승 배지, 「bundang호선」·성수지선 순서

## i18n 변경 요청
(작성 중)

## 공통 변경 요청
(작성 중)
