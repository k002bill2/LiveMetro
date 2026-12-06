# 홈 — 출퇴근 예측·빠른 실행·주변 역

앱을 열면 보이는 첫 화면. 인사말과 알림 벨, 저장된 출퇴근 경로의 ML 소요 예측 카드(출발·도착 시각, 환승·역 수·요금, 「예측 상세 보기」「길안내 시작」), 빠른 실행 5개(경로검색·노선도·내 위치·제보·증명서), 그 아래 「주변 역」·「즐겨찾는 역」 실시간 도착 섹션이 있다.

## Sub-features

- `home-render` 상단 바(`home-top-bar`, 벨 `home-top-bar-bell`), 예측 카드(`ml-hero-card` 또는 경로 없음 `ml-hero-card-placeholder`), 빠른 실행(`quick-actions-grid`, `quick-action-route`)이 보인다.
- `home-stations` 아래로 스크롤하면 「주변 역」 섹션(`home-stations-section`)이 나온다.
- `home-favorites-arrivals` 즐겨찾는 역 행(`favorite-row-<역명>`, 라벨 `<역>역 즐겨찾기, N분 후 도착`) — 미증명(즐겨찾기 데이터 의존, 아래 Gotchas).

## How to get to it (user POV)

- 앱 실행 직후(로그인 세션 있음) 기본 탭.
- 다른 탭에서 하단 「홈」 탭.

## Driving it with drive.sh

Preconditions:

- `scripts/doctor.sh` → `DOCTOR: HEALTHY`.
- 로그인 세션이 있는 메인 탭 화면(기준 상태).

- **진입.** 하단 「홈」 탭을 누른다. `drive.sh home` 의 `tapTab('홈')` → `~home-screen` 표시.
- **렌더.** `~home-top-bar`·`~home-top-bar-bell`·`~quick-actions-grid`·`~quick-action-route` 표시, `ml-hero-card`/`ml-hero-card-placeholder` 중 하나 존재(로그에 `[verify] hero variant: ml-hero-card`). 증거 `home-1-render.png/.xml`.
- **주변 역.** 아래로 스크롤한다. `scrollToElement('home-stations-section')` → `~home-stations-section` 표시. 증거 `home-2-stations-section.png/.xml`.
- **실행.** `.claude/skills/verify-livemetro/scripts/drive.sh home` → `✓ home-render`, `✓ home-stations`, `[verify] DRIVE OK (home)`.

## Gotchas

- 예측 카드·경로 요약은 계정의 출퇴근 설정에 따라 `ml-hero-card` 또는 placeholder 로 바뀐다. 둘 다 통과로 본다 — 어떤 쪽이었는지는 로그의 `hero variant` 로 보고한다.
- 시뮬레이터엔 위치가 없어 하단에 `Location error: 현재 위치를 가져올 수 없습니다.` 토스트가 뜨고 「주변 역」은 비거나 추정치다. 섹션 존재만 증명하고 주변 역 카드 내용은 증명하지 않는다.
- 즐겨찾는 역 행·주변 역 카드를 누르면 역 상세로 가서 commuteLogs 가 Firestore 에 기록된다 — 누르지 않는다.
- 홈은 30초마다 실시간 도착을 폴링한다(서울 API 쿼터). 증명이 끝나면 바로 Cleanup.
- 화면에 실사용자 이름·경로가 찍힌다. 증거를 커밋하지 않는다.
