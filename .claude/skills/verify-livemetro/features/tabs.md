# 하단 탭 이동 — 즐겨찾기·경로·제보·설정

화면 하단 탭 바(홈·즐겨찾기·경로·제보·설정)로 주요 화면을 오간다. 각 탭은 자기 화면을 띄우고, 홈 탭으로 언제든 돌아온다.

## Sub-features

- `tab-favorites` 「즐겨찾기」 → 즐겨찾기 화면, 추가 버튼(`favorites-add-button`, 라벨 「즐겨찾기 추가」).
- `tab-routes` 「경로」 → 경로 검색 화면(`routes-tab-screen`), 출발역 입력 행(`search-bar-from-row`).
- `tab-reports` 「제보」 → 제보 피드(`delay-feed-header-title`).
- `tab-settings` 「설정」 → 설정 화면(`settings-screen`).
- `tab-home` 「홈」 → 홈(`home-screen`) 복귀.

## How to get to it (user POV)

- 메인 화면 하단 탭 바의 다섯 버튼. iOS 접근성 라벨은 `"<탭>, tab, <n> of 5"`. Android 탭 버튼은 content-desc 가 없고 텍스트(`홈`·`즐겨찾기`…)만 있다.

## Driving it with drive.sh

Preconditions:

- `scripts/doctor.sh` → `DOCTOR: HEALTHY`, 로그인 세션 메인 탭 화면(어느 탭이든).

- **즐겨찾기.** 「즐겨찾기」 탭. `tapTab('즐겨찾기')` → `~favorites-add-button` 표시. 증거 `tabs-1-favorites`.
- **경로.** 「경로」 탭. `tapTab('경로')` → `~routes-tab-screen` 표시, `~search-bar-from-row` 존재. 증거 `tabs-2-routes`.
- **제보.** 「제보」 탭. `tapTab('제보')` → `~delay-feed-header-title` 표시. 증거 `tabs-3-reports`.
- **설정.** 「설정」 탭. `tapTab('설정')` → `~settings-screen` 표시. 증거 `tabs-4-settings`.
- **복귀.** 「홈」 탭. `tapTab('홈')` → `~home-screen` 표시. 증거 `tabs-5-home`.
- **실행.** `.claude/skills/verify-livemetro/scripts/drive.sh tabs` → `5 passing`, `[verify] DRIVE OK (tabs)`.
- **Android.** `VERIFY_PLATFORM=android .claude/skills/verify-livemetro/scripts/drive.sh tabs` → `5 passing`(설치본 1.3.0, 2026-12-06). 증거 `android-tabs-<n>-<탭>.png/.xml`.

## Gotchas

- `e2e/page-objects/components/bottom-tab.component.ts` 의 `label == "제보"` 는 iOS 에서 탭이 아니라 홈의 빠른 실행 「제보」 버튼을 누른다(같은 화면으로 가서 거짓 통과). 탭은 반드시 `tapTab`.
- Android 에서 텍스트 「제보」는 홈 빠른 실행(y=1670)과 탭(y=2061, 1080×2280)에 둘 다 있다 — `tapTab` 은 화면 하단 15% 안의 것만 누른다.
- 경로 탭은 이전 스크롤 위치를 유지한다. 출발역 행이 화면 밖일 수 있어 `toExist` 로 확인한다.
- 각 화면의 쓰기 버튼(즐겨찾기 추가·편집, 제보하기 `delay-feed-add-button`, 설정 토글·로그아웃·계정 삭제)은 누르지 않는다.
- 설정 화면에는 실사용자 이름·이메일이 보인다 — 증거 커밋 금지.
