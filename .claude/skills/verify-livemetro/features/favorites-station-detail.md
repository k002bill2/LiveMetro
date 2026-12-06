# 즐겨찾기·역 상세 실시간 도착

즐겨찾기 탭에서 자주 가는 역 목록을 보고, 역을 눌러 역 상세에서 방향별 실시간 도착 열차·출구 안내·시간표를 본다. 「+」로 역 검색 모달을 열어 즐겨찾기를 추가한다.

## Sub-features

- `fav-render` 즐겨찾기 화면 + 추가 버튼(`favorites-add-button`) — **증명**(`drive.sh tabs` 의 tab-favorites).
- `fav-list` 즐겨찾기 행(`favorite-row-<역명>`), 편집(`favorites-edit-button`) — 미증명.
- `fav-search-modal` 역 검색 모달(`station-search-input`, `station-line-filter-<노선>`, `station-search-item-<역>`, 닫기 `station-search-close`) — 미증명.
- `station-detail` 역 상세(`station-detail-header`, 도착 `station-detail-arrival-<i>`, 빈 상태 `station-detail-empty`, 오류 `station-detail-error`) — 미증명.

## How to get to it (user POV)

- 하단 「즐겨찾기」 탭 → 행 선택 → 역 상세.
- 홈 「즐겨찾는 역」 행 또는 「주변 역」 카드 → 역 상세.
- 즐겨찾기 「+」(라벨 「즐겨찾기 추가」) → 역 검색 모달.

## Driving it with drive.sh

Preconditions:

- `scripts/doctor.sh` → HEALTHY, 로그인 세션.

- **목록 화면.** `drive.sh tabs` 의 `tab-favorites` 가 `~favorites-add-button` 표시를 증명한다. 증거 `tabs-1-favorites.png`.
- **역 검색 모달 열기.** 미증명. 모달을 여는 것 자체는 쓰기가 없지만, 항목을 누르면 즐겨찾기가 Firestore(`users/{uid}.preferences.favoriteStations`)에 저장된다 — 연 뒤 `station-search-close` 로만 닫는 spec 으로 추가할 수 있다.
- **역 상세.** 미증명 — 아래 Gotchas 의 쓰기 때문에 실사용자 계정에서는 실행하지 않는다.

## Gotchas

- 역 상세는 방문할 때마다 `useAutoCommuteLog` 가 commuteLogs 를 Firestore 에 `addDoc` 한다 — 실사용자 계정의 통계를 오염시킨다. 테스트 계정·에뮬레이터가 생기기 전에는 실행하지 않는다.
- 즐겨찾기 추가·삭제·순서 변경·알림 토글은 모두 `users/{uid}` 에 쓴다.
- 기존 `e2e/specs/station/station-detail.spec.ts` 는 즐겨찾기를 추가·삭제한다(운영 쓰기) — 이 스킬에서 재사용하지 않는다.
- 역 상세 도착 대기는 실시간 API 상황에 따라 `arrivals|empty|error` 셋 중 하나다(`station-detail.page.ts` `waitForArrivalState`, 최대 90초).
