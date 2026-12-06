# LiveMetro 검증 지도 (iOS 시뮬레이터 · Android 실기기)

이 디렉터리는 LiveMetro 의 사용자 기능을 실제 앱에서 증명하는 레시피의 원본이다. 앱을 조작하기 전에 이 색인을 읽고, 해당 기능 파일을 레시피로 쓴다. 실행 수단은 [../SKILL.md](../SKILL.md) 의 Launch → Doctor → Drive → Cleanup.

## 기준 상태 (baseline)

- `scripts/launch-ios.sh` 로 띄운 Debug dev client 가 이 스킬의 Metro 에 연결돼 있고 `scripts/doctor.sh` 가 `DOCTOR: HEALTHY`.
- 앱은 **로그인 세션이 있는 메인 탭 화면**이다. 대상 시뮬레이터(5FB03952…)는 실사용자 세션이 남아 있어 그대로 홈으로 들어간다(2026-12-06 실측).
- 세션이 없으면(Auth 랜딩) 메인 탭 기능은 `PRECONDITION: 로그인 세션 없음` 으로 실패한다. 이때 둘러보기(익명 가입)를 자동으로 누르지 않는다 — 운영 Firebase 에 Auth 사용자와 `users/{uid}` 문서를 만든다. 사람 승인 후에만.
- 이 스킬이 띄운 인스턴스가 아니면 조작하지 않는다(doctor 가 Metro PID 소유를 확인한다).
- Android: `VERIFY_PLATFORM=android` + `scripts/launch-android.sh`(SKILL.md §9). 기기(R3CMC08YHMX) 설치본에 실사용자 세션이 있어 홈으로 들어간다(2026-12-06 실측). 설치본 구동 모드라 **설치된 앱 버전(1.3.0)을 증명**하며 worktree 코드 변경은 증명하지 않는다.

## 조작 규칙

- 하나의 drive 는 기준 상태에서 시작해 기준 상태(홈 탭)로 끝낸다.
- 셀렉터 우선순위: testID(`~<testID>`) → 고정 라벨(predicate `label == / BEGINSWITH`) → 좌표 금지.
- 하단 탭은 `tapTab('<탭>')`(iOS 라벨 `"<탭>, tab, n of 5"`, Android 는 화면 하단 15% 안의 탭 텍스트). e2e 의 bottom-tab.component 는 쓰지 않는다(빠른 실행 「제보」에 잘못 매칭).
- 서버에 쓰는 버튼(추가·삭제·저장·토글·제보·길안내 시작·역 상세 진입)은 누르지 않는다. 필요한 여정은 해당 파일에 `미증명(사유)`로 남긴다.
- 서울 API 쿼터: 홈·경로 화면이 실시간 도착을 부른다. 같은 기능을 반복 실행하지 않는다.

## 증명과 누락 보고

- 단계마다 스크린샷(`<feature>-<step>.png`)과 접근성 트리(`.xml`)를 남긴다 — 행동 결과 화면을 남기고, 최종 화면만 남기지 않는다.
- 증거와 함께 기능 ID·진입 경로를 보고한다. 도달하지 못한 경로는 시도한 명령과 충족되지 않은 전제를 적는다. 다른 경로로 대신 증명하고 증명했다고 쓰지 않는다.

## 기능 파일 계약

각 파일: H1 제목 + 사용자 관점 한 문단, 그리고 이 순서의 H2 네 개 — `Sub-features`, `How to get to it (user POV)`, `Driving it with drive.sh`(`Preconditions:` 로 시작), `Gotchas`.

## 기능

| 기능 | drive | iOS 상태(2026-12-06) | Android 상태(2026-12-06, 설치본 1.3.0) |
|---|---|---|---|
| [홈 — 출퇴근 예측·빠른 실행·주변 역](./home.md) | `drive.sh home` | **증명** (2/2) | **증명** (2/2) |
| [하단 탭 이동 — 즐겨찾기·경로·제보·설정](./tabs.md) | `drive.sh tabs` | **증명** (5/5) | **증명** (5/5) |
| [경로 검색·요금](./routes-fare.md) | 화면 렌더만 `tabs` 에 포함 | 역 선택·검색 미증명(한글 입력) | 화면 렌더만(`tabs`) |
| [즐겨찾기·역 상세 실시간 도착](./favorites-station-detail.md) | 목록 렌더만 `tabs` 에 포함 | 역 상세 미증명(Firestore 쓰기) | 목록 렌더만(`tabs`) |
| [인증 진입 — Auth 랜딩·이메일 로그인·둘러보기](./auth-entry.md) | 없음 | 미증명(로그인 세션 상태라 도달 불가) | 미증명(같은 이유) |
