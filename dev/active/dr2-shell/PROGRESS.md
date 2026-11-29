# PROGRESS — dr2-shell (영역 1 공통 셸)

기준: design/dr2-shell @ 86477c39. 작업 목록 원본: qa-native/REPORT.md [영역 1] + BRIEF.

## N (네이티브 결함)
- [x] N1 루트 스택 헤더 통일(04·24·25·32) — 5aad48c5

## A (시각)
- [x] A1 SettingsNavigator 헤더 bgSubtlePage·구분선 없음·제목 600 — 5aad48c5
- [x] A2 25 Alerts headerShown:false — 5aad48c5 (dr2-home AlertsScreen 헤더 행과 함께 병합 필요)
- [x] A3 24 SubwayMap 역 검색 아이콘 — 제외: 기존 진입 경로 없음(근거 REPORT)
- [x] A4 LineBadge 수인분당선 「분당」 — 58cfa877
- [x] A5 FavoriteRow 배지 가로/홈 세로·별칭 위치 — 2e36eb82
- [x] A6 HomeFavoriteRow 환승 배지 — 2e36eb82
- [x] A7 MLHeroCard 신뢰도 위치 — e9210f78

## 제외 (Jarvis 결정)
- [x] 26 5번째 탭 「설정」→「나」+user 아이콘 — 제외(Jarvis 결정)
- [x] modernTheme 전역 타입 스텝 — 제외(Jarvis 결정)

## 마무리
- [x] 게이트 tsc / eslint / jest / lint-typography — 전부 EXIT=0 (logs/final-*.log)
- [x] REPORT 최종화
