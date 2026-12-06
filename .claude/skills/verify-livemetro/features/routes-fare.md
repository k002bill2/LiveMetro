# 경로 검색·요금

출발역·도착역을 골라 최적·최소시간·최소환승·최소요금 경로를 비교하고, 경로 카드에서 소요 시간·환승 수·도보 시간·요금을 본다. 출퇴근 경로가 저장돼 있으면 「현재 이동 경로」와 「제안 노선」이 바로 보인다.

## Sub-features

- `routes-render` 경로 탭 화면(`routes-tab-screen`) — **증명**(`drive.sh tabs` 의 tab-routes).
- `routes-pick-stations` 출발역(`search-bar-from-row`, 「출발역 선택」)·도착역(`search-bar-to-row`) → 역 선택 모달(`station-picker-modal`, 입력 `station-picker-search-input`, 항목 라벨 `<역> 선택`) — 미증명.
- `routes-sort` 정렬 탭 `route-sort-tabs-optimal|-fastest|-min-transfer|-min-fare` — 미증명.
- `routes-fare` 경로 카드(`route-card`, 라벨 `<n>분 경로`) 한 줄 `환승 N · 도보 M분 · X원` — 미증명(화면엔 보이나 단언 없음).

## How to get to it (user POV)

- 하단 「경로」 탭.
- 홈 빠른 실행 「경로검색」(`quick-action-route`).

## Driving it with drive.sh

Preconditions:

- `scripts/doctor.sh` → HEALTHY, 로그인 세션.

- **화면 진입.** `drive.sh tabs` 의 `tab-routes` 단계가 `~routes-tab-screen` 표시와 `~search-bar-from-row` 존재를 증명한다. 증거 `tabs-2-routes.png`(저장된 출퇴근 경로가 있으면 카드에 `환승 1 · 도보 7분 · 2,000원` 류 요금 줄이 찍힌다).
- **역 선택·검색.** 미증명 — 전용 spec 없음. 추가하려면 `scripts/specs/routes.spec.ts` 를 만들고 `search-bar-from-row` → `station-picker-search-input` 입력 → `label == "<역> 선택"` → `route-card` 대기 순으로 쓴다.

## Gotchas

- 역 검색은 한글 입력이 필요하다. e2e 하네스는 한글 IME 입력을 의도적으로 피한다(`station-search-modal.component.ts`). XCUITest `setValue` 로 한글이 들어가는지는 미확인.
- 경로 계산은 기기 내부지만 탑승역 실시간 도착은 서울 API 를 부른다 — 반복 실행 금지.
- 「이 경로로 길안내 시작」(`route-start-cta`)은 길안내 세션을 시작하고 상태를 영속화한다 — 누르지 않는다.
- 경로 탭은 이전 스크롤 위치를 유지한다.
