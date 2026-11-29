판정: FAIL
병합 권고: YES
사유: **FAIL은 QA 절차 위반 때문이다. 제품 결함 때문이 아니다.** 브리프 금지 목록의 「dev 버튼」을 1회 우발적으로 눌렀다(dev 기어가 토스트 × 위에 겹친 상태에서 자동 탭). 서버 쓰기는 없었다(아래 「사고 기록」). 제품 판정만 보면 이렇다:
- r2 회귀 R1–R5·위험 W1이 모두 해소됐다. R1·R2·R4·R5는 렌더, R3·W1은 코드와 테스트로 확인했다.
- r2 수정 지시 N 8–12, A 13–19도 해소 또는 의도된 제외다. r2 대비 새 깨짐은 0건이다.
- 남은 것은 P2 2건과 PM·P3다. P2 2건 중 W2는 r2 수정 지시 7에서 값 출처를 PM 결정으로 지정해 개발 잔여가 아니다. 24 성수지선은 r1부터 있던 디자인 범위 밖 별건이라 병합 기준에서 뺐다.

그래서 병합 권고는 YES다. **아래 「환경 블로커」(브리프의 앱 실행 경로가 dr3 이전 번들을 서빙)를 Jarvis가 꼭 읽어야 한다.**

# REPORT — qa-native r3: 3차 보정 확인 + 최종 화면 재캡처

- 실행: 2026-11-29 21:53–22:55 KST. worktree `.claude/worktrees/qa-native` detached **fa81f8c1**. 시작·종료 시 `git status --short` 출력은 비어 있었다.
- 기기: iPhone 16 Pro / iOS 18.5 시뮬레이터 `5FB03952-…`, 1206×2622(402pt×3). 조작은 Appium 3.9.0 XCUITest W3C REST(`noReset:true`, `forceAppLaunch:false`, `autoAcceptAlerts:false`). 로그는 `~/.hermes/profiles/jarvis/cache/scratch/qa-native-r3-appium(-2).log`.
- 다크: `simctl ui appearance dark`. 같은 스크롤 위치에서 라이트·다크를 연속 캡처하고 매번 `light`로 되돌렸다. 종료 시 `light`를 확인했다.
- 데이터 상태: 서울 실시간 API 일일 한도가 소진됐다(03 「오늘 실시간 조회 한도를 모두 사용했어요」). 시뮬레이터 위치 오류(「Location error」 LogBox 반복)로 주변 역이 비어 있다. 04는 진입 CTA가 숨겨져 **미도달**이다(r2와 같음).
- dev 기어: 화면 밖으로는 끌 수 없다(SafeArea 안 좌·우 가장자리에 붙는다). 그래서 **좌하단(홈 탭 위)이나 좌측 y≈690pt**에 두고 찍었다. LogBox 토스트는 매 캡처 직전 ×로 닫았다. 판정에서는 기어를 제외했다.

## 환경 블로커(발견·우회·Jarvis 조치 필요)
1. **증상:** 앱 재실행 직후 설정 아이콘이 r2와 같았다(MessageSquare·FileCheck). 즐겨찾기 편집 「선릉」 폭은 2pt였다.
2. **원인(실측):** 매니페스트 `launchAsset.url` = `index.bundle?platform=ios&dev=true&hot=false&lazy=true&transform.engine=hermes&transform.bytecode=1&transform.routerRoot=app&unstable_transformProfile=hermes-stable`. 이 번들을 받아 grep하니 `legal-section-title`=0, `DISPLAY_APP_VERSION`=0, `QA r2 R1`=0, SettingsScreen 아이콘 = MessageSquare/FileCheck였다. 반면 `index.bundle?platform=ios&dev=true&minify=false`(새 그래프)에서는 같은 마커가 1/3/1, 아이콘 = MessageCircle/FileText였다. Metro(PID 64380)는 19:29에 시작했고 dr3 병합 4건은 20:58이다. Metro watcher가 병합 변경을 받지 못해 **hermes 변형 그래프가 842c68b1 상태로 남아 있다**(추정: watcher 이벤트 누락. 디스크 파일은 fa81f8c1과 일치).
3. **우회(이 레인):** Metro는 재기동하지 않았다(금지). 앱만 `simctl terminate` 후 `openurl …expo-development-client/?url=<encode(http://127.0.0.1:8081/index.bundle?platform=ios&dev=true&minify=false)>`로 재실행했다. 26 아이콘 crop(`shots/_try-fresh-26-icons.png`)으로 dr3 코드가 도는 것을 확인한 뒤 **전체를 처음부터 재캡처**했다. 그 전에 찍은 낡은 캡처 52장은 `shots/_stale-pre-dr3/`에 격리했다(판정에 쓰지 않음).
   - 이 번들은 hermes 변환 프로필이 아닌 기본 변환이다. 화면 결과는 같다고 보지만 바이트코드 변환 차이는 검증하지 않았다.
4. **Jarvis 조치:** dr2-integration Metro를 `--clear`로 재기동해야 한다. 그러지 않으면 브리프 문서의 URL로 앱을 띄울 때 계속 r2 코드가 돈다. 현재 시뮬레이터 앱은 위 새 그래프 URL로 떠 있다(설정 탭, 라이트).

## 계정 보호 / 사고 기록
- 누른 것:
  - 이동: 탭 이동, 행 진입, 헤더 뒤로, 스크롤
  - 보기·열고 닫기: 「예측 상세 보기」, 즐겨찾기 「편집」→「편집 완료」(순서 변경 없음), 「진동 패턴」 시트 열고 「닫기」, 「제보하기」 폼 열고 「닫기」, 출퇴근 설정 「경로 편집」 진입 후 저장 없이 뒤로
  - 로컬 state: 경로 탭 역 검색 입력과 선택(선릉→산곡)
  - 토스트 ×
- 누르지 않음: 저장·전송·토글·라디오·칩 선택·로그아웃·「길안내 시작」·알림 예약·「다시 시도」·「테스트 알림 추가」·「샘플 데이터 추가」·「저장하고 돌아가기」. iOS 권한 팝업은 없었다.
- **사고 1건(브리프 금지 「dev 버튼」 위반 → 판정 FAIL 사유):**
  1. 무엇이 일어났나: 22:33경 dev 기어를 우하단으로 옮긴 상태였다. 자동 스크립트의 토스트 × 탭(370,812pt)이 그 위에 겹친 기어에 맞아 Expo dev 메뉴가 열렸다. 이어서 React Native Dev Menu도 열렸다.
  2. 메뉴가 열린 동안에도 자동 탭이 계속 실행됐다: 토스트 × 좌표, 「예측 상세 보기」 좌표(119,394pt), 스크롤 스와이프. RN Dev Menu가 뒤이어 열렸으므로 그중 하나가 Expo 메뉴 안의 무언가를 눌렀을 가능성이 있다. **「메뉴 항목을 누르지 않았다」는 증명할 수 없다.**
  3. 확인된 것: Expo 메뉴의 Fast refresh 토글은 ON 그대로(당시 캡처 화면). JS 재로드 없음(홈 스크롤 위치 유지). 마지막에 RN Dev Menu는 「Cancel」(100,812pt)로 닫았다. 서버 쓰기 경로와는 무관하다.
  4. 처리: 그 시점의 01·02 캡처는 같은 파일명으로 다시 찍었다. 그래서 메뉴가 열린 원본 캡처는 남아 있지 않고, 이 세션의 이미지 확인 기록으로만 남았다.
  5. 재발 방지: 기어를 좌측 y≈690pt로 옮기고, 토스트를 닫기 전에 기어와 × 좌표가 겹치면 중단하는 가드를 넣었다.

## 보정 확인 (r2 회귀·위험·수정 지시)

| ID | 대상 | r3 결과 | 증거 |
|---|---|---|---|
| **R1** | 16 편집 역명 | **해소** — 「선릉」이 보이고 「출퇴근」 pill이 다음 줄로 wrap(행 높이 +≈20pt, 디자인 wrap과 같음) | `shots/_crop-16-light-rows.png`·`_crop-16-dark-rows.png`(r2: `r2/shots/_crop-16-light-rows.png`), `16-light/dark.png` |
| **R2** | 경로 편집 하단 띠 | **해소.** 브리프 지정 방법(Appium rect): 「경로 저장」 y696 h49 → 하단 745pt, 탭 버튼 rect 상단 772pt → **27pt**(r2 같은 방법 61pt). 탭바 시각 상단(hairline)으로 재면 **20pt**(PIL 열 x=200: 745=버튼 끝, 765=#E8E8EA 선. r2 같은 방법 54pt). 디자인 .bar 하단 20 = hairline 기준 일치 | `shots/12edit-light/dark.png`, `_r3-R2-12edit.png` |
| **R3** | 25 로딩·에러 뒤로 | **코드·테스트 해소, 렌더 미검증**(상태 유도 불가) — `AlertsScreen.tsx:404` `renderHeader`를 로딩(:435)·에러(:447)·메인(:461) 세 분기가 공유, edges에 'top' 포함. AlertsScreen.test 통과 | 코드 줄, `logs/r3-jest.log` |
| **R4** | 37·38 안내 카드 | **해소** — 「…앱 내 도움말을 / 통해 보내주세요.」 | `37-light-4.png`, `38-light-4.png`(y≈691–711pt) |
| **R5** | 32 안내 행 | **해소** — 2줄째 「발급 · 본 기록은…」(줄머리 구분점 없음) | `_r3-R5-32info.png`, `32-light.png` |
| **W1** | 01 transfers 가드 | **코드 해소** — `HomeScreen.tsx:584` `...(station.transfers ?? [])`, HomeScreen.test 통과. 렌더 경로 미재현(주변 역 비어 있음) | 코드 줄 |
| **W2** | 26 버전 | **부분(P2 유지)** — 한 상수 `DISPLAY_APP_VERSION='1.0.0'`(`SettingsScreen.tsx:92`)로 통일. 값은 여전히 1.0.0이고 같은 화면 OTA 줄은 「1.2.0 · embedded」, `FeedbackScreen.tsx:34`(진단 payload·22 「v1.0.0」)도 1.0.0. r2와 같은 영향(사용자 화면·진단 payload에 틀린 버전)이라 **P2 유지**. 단 r2 수정 지시 7에서 값 출처(expo-constants 추가 등)를 PM 결정으로 지정했으므로 개발 잔여가 아니라 PM 결정 대기 | `26-light-3/4.png`, `22-light-2.png` |
| N8 | 03 에러 문구 | **해소** — 「…실시간 / 도착정보는…」 | `_r3-N8-03err.png` |
| N9 | 32 「기 / 반으로」 | **해소** — 「데이터를 / 기반으로」(서브에이전트 판독) | `32-light-2.png`, `logs/sub-r3-01.md` |
| N10 | 37·38 본문 | **해소** — 어절 경계 줄바꿈 | `37-light-3/4.png`, `38-light-4.png` |
| N11 | 19 라이트 시트 시계 | **해소** — 검은 띠 위 흰 시계 | `19-light.png`, `logs/_r3c-19-top.png` |
| N12 | 18 「제보하기」 라벨 | **해소** — Appium 트리 `Button|제보하기|280,78,102x44` | 세션 트리 |
| A13 | 25 chevron 색 | **해소** — #37383C/다크 #E2E2E3(32 헤더와 같음, 서브에이전트 PIL) | `_r3-A13-25hdr.png` |
| A14 | 28 「수인분당」 칩 | **해소** — 배지 「분당」(행 이름 「수인분당선」은 노선명 유지) | `_r3-A14-28chips.png` vs `_r2-A14-28chips.png` |
| A15 | 03 시간표 카드 | **해소(브리프 범위)** — 카드 머리 행(배지+「상행」+「현재 22:40」), 범례·「전체 시간표 보기」 카드 바닥 | `_r3-A15-03timetable.png`. 칩 1개 구조는 PM |
| A16 | 04 「실시간」 배지 | **제외 타당(코드)** — `TrainSelectionScreen.tsx:355-358`에 이미 존재(dr3-shell). 렌더 미도달 | 코드 |
| A17 | 26 아이콘 4종 | **해소** — MessageCircle·FileText·Send·ShieldCheck | `_try-fresh-26-icons.png`, `26-light(-2).png` |
| A18 | 27 예측 카드 라벨 | **해소** — 회색 labelAlt | `_r3-A18-27pred.png` |
| A19 | 22 분류 부제 | **해소** — 「오작동・오류」「잘못된 시간・역 정보」「문의・칭찬」 | `22-light.png` |
| 20(선택) | 뒤로 a11y 라벨 / chevron x | **라벨 해소** — XCUI 뒤로 버튼 라벨이 「Main」 → 「뒤로」(24·32·설정 스택). chevron x≈15pt(디자인 ≈30)는 잔존, PM | 세션 트리 `Button|뒤로|0,56,44x45` |

## 회귀 점검 (r2 대비 새 깨짐)
| 결과 | 근거 |
|---|---|
| **새 깨짐 0건** — 잘림·겹침·넘침·SafeArea·단어 중간 줄바꿈 모두 없음 | 서브에이전트 4개 보고(`logs/sub-r3-01.md`, `sub-r3-15.md`, `sub-r3-26.md`, `sub-r3-22.md`) + 메인 crop 재확인(R1·R2·R4·R5·N8·A14·A15) |
| 관찰(결함 아님): 16 편집 행 높이 ≈+20pt(pill wrap, 디자인 .hx wrap과 일치) · 37 metaIntro가 어절 단위로 3→4줄 | `16-light.png`, `37-light.png` |

## 아트보드 38행 (r3 판정)
| # | 제목 | r3 판정 | 요약 | 캡처(shots/) |
|---|---|---|---|---|
| 01 | 홈 | 일치 | r2 상태 유지, W1 코드 해소 | 01-light/dark(-2,-3) |
| 02 | ML 예측 | MINOR | 「bundang호선」 P3 별건 잔존 | 02-*(3) |
| 03 | 역 상세 | MINOR | N8·A15 해소, 방면 칩 1개 PM | 03-*(3) |
| 04 | 탑승 열차 선택 | 미도달 | API 한도 소진으로 CTA 숨김. 코드: 「요」 hangul-word·「실시간」 배지 존재 | — |
| 05 | 실시간 길안내 | 미도달 | r2와 같음(코드 반영) | — |
| 06 | 로그인 | 미도달 | r2와 같음(코드만) | — |
| 07 | 회원가입 1/3 | 미도달 | r2와 같음(코드만) | — |
| 08 | 회원가입 2/3 | 미도달 | r2와 같음(코드만) | — |
| 09 | 회원가입 3/3 | 미도달 | r2와 같음(코드만) | — |
| 10 | 온보딩 1 | 미도달 | r2와 같음(코드만) | — |
| 11 | 온보딩 2 경로 | 미도달 | r2와 같음(코드만) | — |
| 12 | 온보딩 2 역 선택 | 일치(경로 편집으로) | R2 해소 20pt | 12edit-light/dark |
| 13 | 온보딩 3 알림 | 미도달 | r2와 같음(코드만) | — |
| 14 | 온보딩 4 | 미도달 | r2와 같음 | — |
| 15 | 즐겨찾기 | MINOR | 「⋯ 카드 안 펼침」 PM 잔존 | 15-* |
| 16 | 즐겨찾기 편집 | 일치 | R1 해소 | 16-* |
| 17 | 경로 비교 | MINOR | 「환승 최소/빠른 길」 태그 미노출(데이터) | 17-*(2) |
| 18 | 제보 피드 | 일치 | N12 해소 | 18-* |
| 19 | 제보 입력 | 일치 | N11 해소 | 19-*(3) |
| 20 | 제보글 상세 | 미도달 | r2와 같음 | — |
| 21 | 제보 피드백 | 미도달 | r2와 같음 | — |
| 22 | 의견 보내기 | MINOR | A19 해소, W2 값(「v1.0.0」) P3 | 22-*(3) |
| 23 | 통계 | 미도달 | 진입 경로 없음 | — |
| 24 | 노선도 | MINOR | chevron x PM, 성수지선 순서 P2 별건 잔존 | 24-*(2) |
| 25 | 알림 | 일치 | A13 해소, R3 코드 해소 | 25-* |
| 26 | 설정 | MINOR | A17 해소, W2 값 P3 | 26-*(4) |
| 27 | 출퇴근 설정 | 일치 | A18 해소 | 27-*(3) |
| 28 | 지연 알림 | 일치 | A14 해소 | 28-*(2) |
| 29 | 알림 시간대 | MINOR | PM 문구만 | 29-*(2) |
| 30 | 소리 설정 | 일치 | — | 30-*(3) |
| 31 | 진동 패턴 시트 | 일치 | — | 31-* |
| 32 | 지연증명서 | 일치 | R5·N9 해소 | 32-*(2) |
| 33 | 언어 | 일치 | — | 33-*(2) |
| 34 | 테마 | 일치 | A+ 캡션 r2와 같음 | 34-*(2) |
| 35 | 위치 권한 | 일치 | — | 35-*(2) |
| 36 | 도움말 | 일치 | 「1234-5678」 별건 P3 잔존 | 36-*(3) |
| 37 | 개인정보처리방침 | 일치 | R4·N10 해소 | 37-*(4) |
| 38 | 서비스이용약관 | 일치 | R4·N10 해소 | 38-*(4) |

최종 화면 시트 원본: `shots/NN-light.png`·`NN-dark.png`(스크롤 0) 24개 아트보드 + 12edit. 스크롤 이어 찍기는 `-2`… 형식이다. 주의할 점:
- LogBox 토스트 검사: 모든 `shots/NN-*.png`를 PIL로 스캔했다(`toastscan`: x 12–50pt, y 780–840pt 빨간 배지). 걸린 4장(01-dark·25-light·32-light·32-light-2)은 22:53–22:54에 다시 찍었고, 재스캔 결과 0장이다(03-dark·31-dark는 다크 배경 오탐을 육안으로 확인).
- 17-light-2·22-*-3은 스크롤 끝이라 앞 장과 거의 같다.
- 22-*-2/-3은 22:48에 다시 찍었다(첫 시도는 하단 고정 버튼 위에서 스와이프해 스크롤 실패).
- 02-light-2·-3, 03 일부 장에는 기어가 콘텐츠 좌측 가장자리에 걸쳐 있다.

## 탭바·SafeArea
- 탭바: Appium 탭 버튼 rect 5개 모두 y772 h60. `python3 scripts/tabmeasure.py shots/tabbar-home.png` 결과 아이콘 잉크 y≈780–802, 라벨 잉크 **807.7–818.0(10.7pt)**로 5탭 모두 r2와 같은 수치다. (이 캡처는 기어가 좌측 y≈690에 있을 때 찍었다.)
- SafeArea 상단: 캡처 화면 전부에서 콘텐츠가 상태바·헤더 아래에서 잘린다. 19 라이트 시트 시계 문제가 해소됐다.
- SafeArea 하단: 탭바·CTA가 홈 인디케이터 위에 있다. 경로 편집 하단 20pt(R2 해소).

## 남은 항목 (병합 후 처리 가능 — P2 2건은 사유 명시)
1. [P2·PM 결정 대기] W2: `SettingsScreen.tsx:92`·`FeedbackScreen.tsx:34`의 1.0.0을 실제 앱 버전 하나에서 읽기(app.json 1.2.0, expo-constants 직접 의존성 추가 여부는 PM 결정)
2. [PM] 네이티브 뒤로 chevron x≈15pt → 디자인 ≈30pt(`headerOptions.ts` 커스텀 headerLeft 필요)
3. [PM] 03 방면 칩 1개 구조, 15 「⋯ 카드 안 펼침」, 29 문구
4. [별건, r1부터 — 디자인 범위 밖이라 병합 기준에서 제외] 24 성수지선 순서(P2), 02 「bundang호선」(P3), 36 「1234-5678」(P3)
5. [환경] Metro `--clear` 재기동(위 환경 블로커)

## 검증 / 위험·영향 범위 / 되돌리는 법
- 검증:
  - 렌더: `xcrun simctl io … screenshot`으로 24개 아트보드 + 12edit 라이트·다크 캡처(dr3 코드 실행을 26 아이콘으로 확인한 뒤)
  - crop·측정: PIL crop(`_r3-*`, `_crop-16-*`), PIL 열 측정(R2 20pt)
  - Appium: `GET /source`로 rect·a11y 라벨(R2, 뒤로 라벨, 제보하기 라벨)
  - 번들: Metro 번들 2종 curl + grep(환경 원인)
  - jest: `npx jest <dr3 변경 테스트 14종 패턴> --watchman=false --maxWorkers=2` → **21 suites passed, 609 passed / 23 skipped, EXIT=0**(`logs/r3-jest.log`)
  - 탭바: `python3 scripts/tabmeasure.py`
  - 토스트: `python3 logs/toastscan.py shots/` 재스캔 0장(오탐 2). R2 열 측정은 `python3 logs/col.py shots/12edit-light.png 200 735 780`
  - 종료 상태(22:55): `curl localhost:4723/status` = APPIUM_DOWN, `simctl ui appearance` = light, `git status --short` 빈 출력
  - **미검증:** R3·W1 렌더(상태·데이터 유도 불가), 04·05·06–14·20·21·23 렌더(미도달), hermes 변환 번들에서의 dr3 렌더(우회 번들은 기본 변환), Android·실기기, VoiceOver 실제 읽기(트리 라벨만 확인), 전체 jest·tsc·eslint(Jarvis 게이트를 다시 돌리지는 않았고 dr3 관련 jest만 재실행)
- 위험·영향 범위: 이 레인은 소스를 바꾸지 않았다(산출물은 git 미추적 `dev/active/qa-native/`). 판정이 틀리면 영향은 병합 결정에 그친다. 환경 측면에서는 시뮬레이터 앱이 브리프와 다른 번들 URL로 떠 있다. 다음 레인이 그 사실을 모르면 결과가 어긋날 수 있다.
- 되돌리는 법: 저장소 추적 파일 변경은 0이라 되돌릴 것이 없다. 시뮬레이터 앱 원복은 `xcrun simctl terminate 5FB03952-6CD5-43F7-8EDB-D73319E39039 com.livemetro.app && xcrun simctl openurl 5FB03952-6CD5-43F7-8EDB-D73319E39039 "exp+livemetro-subway-app://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081"`(단 Metro 재기동 전에는 r2 코드가 돈다). 낡은 캡처는 `shots/_stale-pre-dr3/`에 있다.

사용 스킬:
- mobile-service-qa: 이번 실행에서는 로드하지 않았다. 시간 제약으로 r2와 같은 절차(관측 범위·금지 동작·증거 분리)를 따랐다.
- principle-prove-it-works(pstack Read, 최종 판정 전): 「proxy가 아니라 실물을 확인」 원칙에 따라 앱이 실제로 받는 번들을 grep해 낡은 번들 문제를 잡았다. 각 해소 줄에는 crop·rect·코드 줄·테스트 출력을 붙였다. 토스트 검사는 재실행할 수 있는 PIL 스크립트로 남겼다.
- ego-browser / production-artifact-visual-qa: 쓰지 않았다(네이티브 시뮬레이터 대상).
- advisor: 2회 자문했다. ① 낡은 번들 발견 직후: 낡은 캡처를 격리하고 새 그래프 URL을 1회 시도해 성공했다. ② 판정 전: 판정을 FAIL로(금지 동작), W2를 P2로 유지, 토스트 재촬영, 38행 분리, R2 Appium 수치 병기, 이 스킬 Read를 반영했다.
- 서브에이전트(general-purpose, 읽기 전용, 시뮬레이터·Appium 미접촉) 4개, 모두 완료:
  - A(26·27·12edit·28–31) → `logs/sub-r3-26.md`
  - B(22·33–38) → `logs/sub-r3-22.md`(22 스크롤 실패를 찾아내 메인이 재캡처)
  - C(01·02·03·24·25·32) → `logs/sub-r3-01.md`
  - D(15–19) → `logs/sub-r3-15.md`
  - 메인이 직접 재확인한 것: R1·R2·R4·R5·N8·A14·A15·A17 crop, W1·W2·R3 코드

미검증:
- R3(알림 로딩·에러)·W1(주변 역 transfers 없음) 렌더, 04·05·06–14·20·21·23, hermes 변환 번들 렌더, Android·실기기, VoiceOver 음성, 전체 tsc·eslint·jest(Jarvis 게이트 재실행 안 함)
