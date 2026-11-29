판정: PASS_WITH_ISSUES — 실측 33/38 (r1 06·07, r2 09–14, r3 01–05·15·17–19·22·24–38, r4 재확인 18개), FAIL 0 / MINOR 25 / PASS 8 / UNREACHABLE 5(08·16·20·21·23)

병합 권고: YES — 이번 변경(fix3a·fix3b 포함)이 만든 P1·P2 FAIL 없음. fix3 13개 항목 중 12개가 화면에 반영됨. **단 D1(하단 탭바 라벨 잘림, P2·기존 결함)은 dr-fix3a 보정이 웹에서 효과가 없어 그대로 열려 있음**(라벨 7px로 r3와 같음, 악화 아님). 출시 전 재보정 필요(아래 수정 지시 1번).
선택: ★D1 비차단 유지(기존 결함, 7→7로 악화 없음 — 브리프 NO 조건 「이번 변경 원인 P1·P2 FAIL」에 해당하지 않음)

# QA REPORT r4 (최종, r1–r4 통합) — design refresh (design/refresh-20261129 @ 20ef1702, dr-fix1·2·3a·3b 포함)

- QA 실행: 2026-11-29 09:58–10:11 KST, worktree `.claude/worktrees/qa-design-refresh`(detached 20ef1702, 시작 시 `git status` clean), 웹 빌드 http://localhost:8095 (Jarvis가 20ef1702로 재기동한 것 — 재기동·종료 안 함)
- 서빙 확인: 탭바 컨테이너 계산 높이 68px = 20ef1702의 `height: 68 + bottomInset`(e4f330a9는 60) → 서빙 번들이 fix3a를 포함함을 DOM으로 확인. 번들은 dev(`index.bundle?platform=web&dev=true`)
- 브라우저: ego-browser v2.2.1, 새 TaskSpace 16(종료 시 `finish({keep: []})`). ego lite는 샌드박스 안에서 기동 실패(「Failed to start ego lite」) → Bash `dangerouslyDisableSandbox`로 실행. 프롬프트·confirm 「위치 권한이 필요합니다」는 이번에 한 번도 안 뜸
- 뷰포트: CDP `Emulation.setDeviceMetricsOverride` 390×(아트보드 높이), mobile=true, DPR 2(출력 PNG 390px 폭). 스크립트마다 CDP 세션이 새로 열려 override를 매번 다시 설정함(첫 D1 측정이 1991px 데스크톱 폭에서 잡혀 버리고 390에서 다시 잼)
- 다크: CDP `Emulation.setEmulatedMedia` prefers-color-scheme: dark (앱 테마 설정 「시스템 설정 따름」 미변경)
- 비교: 보정 12개는 6열 몽타주(기준 L | r3 L | r4 L | 기준 D | r3 D | r4 D), 회귀 6개는 3열(기준 L | r3 L | r4 L) — `shots/_cmp-NN.png`. 육안 비교 + DOM 실측(evaluate)

## 수용 기준 표

| 기준 | 결과 | 증거 |
|---|---|---|
| 1. ego-browser → production-artifact-visual-qa, 390 폭, 라이트/다크(CDP) | PASS | shots/NN-light.png·NN-dark.png |
| 2. 보정 대상 12개(01·04·17·18·22·26–31·34) 재캡처·기준·r3 비교·판정 갱신 | PASS — 12/12 캡처, 판정 갱신(FAIL 0) | 38행 표 r4 행, shots/_cmp-NN.png |
| 2a. 레인 REPORT 항목별 화면 반영 | 13항목 중 12 반영 / **1 미반영(D1, 웹)** | 아래 「fix3 항목별 반영」 |
| 3. 회귀(02·05·15·24·33·35 라이트) | PASS — 깨짐·겹침·잘림 0(D1 기존 잘림 제외) | shots/_cmp-02·05·15·24·33·35.png |
| 4. D1 탭바 라벨 DOM 실측 | **FAIL(기존 결함 미해소)** — 라벨 box는 탭 안에 있으나 높이 7px로 잘림(scrollHeight 16) | 아래 「D1」, shots/tabbar-844.png·tabbar-844-crop.png |
| 5. 기능 불변(`git diff e4f330a9..20ef1702 -- src`) | PASS — 핸들러·조건 분기·내비게이션·i18n·카피 변경 0. 훅 변경 1건(NotificationTime deps)은 동작 불변 | 아래 「기능 불변」 |
| 콘솔 에러 | 이번 변경 원인 0건(측정 범위 한정) | 아래 「콘솔」 |
| 외부 쓰기 | QA가 누른 버튼 기준 외부 쓰기 경로 없음 — 네트워크 요청 미측정 | 아래 「누른 버튼」 |

## fix3 항목별 반영 (화면 기준)

| 레인 | # | 항목 | 화면 반영 | 증거 |
|---|---|---|---|---|
| fix3a | 1 | D1 탭바 라벨 잘림 | **미반영(웹)** — 라벨 높이 7px(r3와 동일) | 아래 D1 실측, shots/tabbar-844-crop.png |
| fix3a | 2 | D2 JourneyStrip 짧은 구간 라벨·밝은 호선 대비 | 반영 — 36–39px pill이 「6분」「2분」 등 숫자만, scrollWidth=clientWidth, 밝은 호선 pill 글자 rgb(0,0,0) | shots/17-light.png, _cmp-17 |
| fix3a | 3 | 01 홈 빈 상태 카드 | 반영 | shots/_cmp-01.png |
| fix3a | 4 | 04 하단 요약 카운트다운 | 반영(육안 — 숫자 굵게·단위 작게, 기준 위계와 일치) | shots/_cmp-04.png |
| fix3a | 5 | 17 선택 카드 테두리 + aria 반올림 | 반영 — 첫 카드 border 2px rgb(0,102,255), aria-label 「72분 경로」 | 17 행 실측 |
| fix3a | 6 | 18 대제목·필터 칩 한 줄 | 반영 — 「내 노선만」 right 342 < 390. 대제목 크기는 육안만 | shots/_cmp-18.png |
| fix3b | 1 | 27·29 헤더 「저장」 | 반영 — 15px·Bold·primaryNormal·paddingRight 16 (기준 우측 20과 4px 차, P3) | 27·29 행 실측 |
| fix3b | 2 | 30 알림 방식 bare + 이벤트 틴트 | 반영 | shots/_cmp-30.png |
| fix3b | 3 | 31 닫기 a11y | 반영 — role=button·「닫기」·44×44 | 31 행 실측 |
| fix3b | 4 | 34 스와치 4열 + 카드 푸터 | 반영 — 4×2 실측 좌표 | 34 행 실측 |
| fix3b | 5 | 28 「5분 이상 지연」 회색 | 반영 — rgb(112,115,124) | 28 행 실측 |
| fix3b | 6 | 26 프로필 부제 말줄임 | 반영 — nowrap·ellipsis, 1줄 | 26 행 실측 |
| fix3b | 7 | 22 분류 아이콘 타일 | 반영(+신규 P3 단어 중간 줄바꿈) | shots/_cmp-22.png |

## 아트보드 38행 (최신 판정 — r4에서 다시 본 행은 「(r4)」 표기)

| # | 제목 | 라이트 | 다크 | 판정 | 차이 요약 | 캡처 |
|---|---|---|---|---|---|---|
| 01 | 홈 | ✅ | ✅ | MINOR (r4) | **fix3a-3 반영**: 즐겨찾는 역·실시간 제보 빈 상태가 bgBase 카드(r16·lineSubtle) 안으로 들어감 — 라이트/다크 모두 다른 섹션과 표면 언어 일치(r3 P3 해소). 그 밖은 r3 그대로: ML 히어로 구간 막대·버튼 없음, 바로가기 5칸, 주변 역 방면/혼잡 없음 = 의도된 미구현, 빈 상태 = 데이터 없음. 탭바 라벨 잘림 = D1(아래 — 보정 미반영) | shots/01-light.png, shots/01-dark.png (비교: shots/_cmp-01.png = 기준·r3·r4 6열) |
| 02 | ML 출퇴근 예측 | ✅(r4) | ✅(r3) | PASS (r3 유지, r4 회귀 확인) | **r4 회귀 확인(라이트)**: r3 캡처와 레이아웃·간격·잘림 차이 없음(시간·분 등 데이터 값만 다름). r3 판정 근거: 헤더(‹ 홈·설정 아이콘)·ML 배지·64pt 히어로·범위 바·신뢰도 행·경로 헤더+「경로 변경」·전체 경로 행(원형 아이콘·우측 분)·예측 요소 카드·하단 고정 CTA 위계 일치(라이트/다크). 시간대별 혼잡도 차트=준비 중 카드(의도된 미구현), 이번 주 추이 「데이터 부족」(데이터 없음). 카피 차이(「오늘 출근, 약」) 허용. 관찰(P3·데이터 표기): 환승 행 「bundang호선 인… | shots/02-light.png (r4), r3/shots-r3/02-dark.png (비교: shots/_cmp-02.png = 기준·r3·r4 라이트) |
| 03 | 역 상세 (강남) | ✅ | ✅ | MINOR | 헤더(뒤로·공유·별)·노선 배지·역명 700·방향 세그먼트·첫 카드 primary 2px 테두리·카운트다운 위계·「탑승 열차 선택」 primary CTA·섹션 제목 일치(라이트/다크). 차이: 상단 중앙 「역 상세정보」 제목·「열차 위치 보기」 보조 버튼(코드 유지 의도), 영문명/역코드 메타·칸별 혼잡도·범례·시간표 첫/막차·방면 칩 없음(의도된 미구현 — dr-station-guidance). 시간표 그리드는 「모바일 앱에서 확인」 안내=웹 전용 차이. 출구 안내 「정보 없음」 빈 상태(산곡 — 데이터 없음, 카드형 빈 상태로 디자인 언어 일치). 강남 대신 산곡(주변 역 — 데이터 차이) — 수정 지시 없음 — 허용 차이만 | r3/shots-r3/03-light.png, r3/shots-r3/03-dark.png (비교: r3/shots-r3/_cmp-03.png) |
| 04 | 탑승 열차 선택 | ✅ | ✅ | MINOR (r4) | **fix3a-4 반영**: 하단 요약 카운트다운이 「1분 10초 후」처럼 숫자 굵게+단위 작게로 바뀌어 기준(「1분 47초 후」)과 같은 위계(r3 P3 해소 — 숫자 16/800은 코드값, 픽셀은 육안만). 나머지 r3 그대로(스택 헤더·「2호선·222」 메타·칸 선택 막대 대신 「혼잡도 정보 준비 중」·카드 상태 줄 = 의도된 미구현/데이터, 스위치 = 웹 기본 렌더). 이번엔 실시간 열차 데이터가 있어 산곡 상행(도봉산 방면) 1분대·14분대 카드 표시 | shots/04-light.png, shots/04-dark.png (비교: shots/_cmp-04.png) |
| 05 | 실시간 길안내 | ✅(r4) | ✅(r3) | MINOR (r3 유지, r4 회귀 확인) | **r4 회귀 확인(라이트)**: r3 캡처와 레이아웃·간격·잘림 차이 없음(시간·분 등 데이터 값만 다름). JourneyStrip 미사용 화면, 하단 탭 없음. r3 판정 근거: 헤더(∨·초록 점 제목)·도착 예정 시각 44pt·남은 분 primary·진행 바·Now 카드(LineBadge+상태 pill)·「전체 경로」 레일(완료/진행/예정 노드)·하단 버튼 위계 일치(라이트/다크). 상태가 「탑승 대기」(기준은 「탑승 중」)라 Now 카드 내용·레일 완료 단계 없음=데이터/상태 차이. 차이: 공유 버튼·「정시 운행」, 빠른 하차 칸/현재 칸 혼잡도 2열, 진동 알림… | shots/05-light.png (r4), r3/shots-r3/05-dark.png (비교: shots/_cmp-05.png = 기준·r3·r4 라이트) |
| 06 | 로그인 | ✅(r1) | ✅(r1) | MINOR (r1) | r1 판정 유지: 레이아웃·색 위계·다크 일치, 「처음이신가요? 회원가입」 링크 없음(의도된 미구현·범위 밖), 줄바꿈 차이, Apple 버튼 없음(웹 정상). **r2 재확인(LoginHero 글리프)**: 화면 UNREACHABLE — 브라우저가 게스트 로그인 상태라 로그인 화면으로 가려면 로그아웃(금지)이 필요. 코드 diff로 TrainFront→TramFront 반영 확인(src/components/auth/LoginHero.tsx:11,72) | r1/shots-r1/06-* |
| 07 | 회원가입 1/3 (본인 인증) | ✅(r1) | ✅(r1) | PASS (r1) | r1 판정 유지. dr-fix1은 07 관련 변경 없음. r2 재캡처는 로그아웃 필요라 생략 | r1/shots-r1/07-* |
| 08 | 회원가입 2/3 (계정) | — | — | UNREACHABLE | 세션이 이미 3/3(완료)에서 시작. 2/3으로 가려면 로그아웃 후 1단계 「인증 요청」(NICE/SMS 외부 호출, 금지) 필요 | — |
| 09 | 회원가입 3/3 (완료) | ✅ | ✅ | MINOR (r2) | 구조·간격·색 위계 일치. ① 헤더 좌측 뒤로(‹) 버튼 없음 ② 다크에서 「지금」 pill이 기준(흰 바탕·파란 글자)과 달리 파란 틴트 ③ 이름·이메일·보너스 문구 줄바꿈은 데이터/카피 차이(허용) — **r3 메모**: ①은 기존·PM 판단, ② 다크 「지금」 pill은 dr-fix2에서 흰 바탕+파란 글자로 코드 수정(화면 미확인) | r2/shots-r2/09-light.png, r2/shots-r2/09-dark.png (비교: r2/shots-r2/_cmp-09.png) |
| 10 | 온보딩 1/4 — 환영 | ✅ | ✅ | MINOR (r2) | 레이아웃·카드·노트·CTA 일치. 단계 수 4→5와 우상단 「1/5」 카운터는 의도된 유지(dr-onboarding). ① 히어로 아이콘 글리프가 기준(사각 열차 정면)과 다름 ② 다크 CTA가 기준보다 밝은 파랑(다크 primary 토큰 — 09·10 공통) — **r3 메모**: ① 히어로 글리프는 dr-fix2에서 TramFront로 코드 수정(화면 미확인) | r2/shots-r2/10-light.png, r2/shots-r2/10-dark.png (비교: r2/shots-r2/_cmp-10.png) |
| 11 | 온보딩 2/4 — 출퇴근 경로 | ✅ | ✅ | PASS (r2) | 헤더(뒤로·진행바·건너뛰기)·STEP 라벨·경로 카드(출발/환승/도착 행, 점·chevron) 위계 일치. 리드 문단·출근 시간 카드·요일 칩은 「의도된 미구현」(dr-onboarding — 시간은 CommuteTime 단계). 빈 상태(역 미선택)라 CTA 비활성은 데이터 차이 | r2/shots-r2/11-light.png, r2/shots-r2/11-dark.png (비교: r2/shots-r2/_cmp-11.png) |
| 12 | 온보딩 2/4 — 역 선택 | ✅ | ✅ | MINOR (r2) | 기준 12의 「환승역 추천」 상태는 앱에서 CommuteRoute(출발·도착 선택 후)에 해당 — 헤더·STEP·경로 카드·검색·추천 카드(선택 테두리 primary 2px·라디오) 위계 일치. 차이: ① 경로 요약 「홍대입구 → 강남 · 직행」이 CTA 아래(기준은 위, 회색 하단 바 위) ② 슬롯 아이콘 타일·노선 배지 우측 정렬 없음 ③ 추천 1개(데이터). ①②는 dr-onboarding 「의도된 미구현」(3슬롯 카드·하단 고정 요약 바). 역 선택 서브화면은 r2/shots-r2/12a-picker-*, 12b-direct-light | r2/shots-r2/12-light.png, r2/shots-r2/12-dark.png (비교: r2/shots-r2/_cmp-12.png) |
| 13 | 온보딩 3/4 — 알림 권한 | ✅ | ✅ | MINOR (r2) | 제목·리드·잠금화면 미리보기 카드·알림 3행(아이콘 타일·추천 배지)·CTA 위계 일치. ① 「STEP 3 / 4」 라벨 없음=의도된 미구현(새 문자열) ② 스위치가 작은 트랙+청록 thumb=RN-web Switch 기본 렌더(웹 전용 차이, 네이티브는 OS 스위치) ③ 「다음에」 링크·5단계 진행바는 기존 기능 유지(의도). 수치(32분·08:30)는 데이터 차이 — **r3 메모**: 잠금화면 미리보기 아이콘도 dr-fix2에서 TramFront로 코드 수정(화면 미확인) | r2/shots-r2/13-light.png, r2/shots-r2/13-dark.png (비교: r2/shots-r2/_cmp-13.png) |
| 14 | 온보딩 4/4 — 즐겨찾기 | ✅ | ✅ | PASS (r2) | 헤더·STEP·검색·「추천 / N개 선택됨」·선택 카드(primary 테두리·채운 별 타일·체크)·미선택 카드·하단 CTA 위계 일치. 카피 차이(「전체 역 검색」, 「2개 추가하고」 띄어쓰기)는 허용·의도. 별도 관찰(P3, 디자인 무관): 선택된 홍대입구·강남이 아래 「주변 역」 행으로 한 번 더 나옴(중복 표시 — 기존 동작 여부 확인 필요) | r2/shots-r2/14-light.png, r2/shots-r2/14-dark.png (비교: r2/shots-r2/_cmp-14.png) |
| 15 | 즐겨찾기 | ✅(r4) | ✅(r3) | MINOR (r3 유지, r4 회귀 확인) | **r4 회귀 확인(라이트)**: r3 캡처와 레이아웃·간격·잘림 차이 없음(시간·분 등 데이터 값만 다름). 탭바 높이 변경 후에도 콘텐츠·하단 탭 겹침 없음(라벨 잘림 = D1 그대로). r3 판정 근거: 데이터 없음(즐겨찾기 0개) — 빈 상태 판정: 큰 제목(title)·「+」 무배경 44pt·하트 아이콘+제목 700+보조문+primary 「역 찾아보기」 pill 버튼, 라이트/다크 토큰 일치. 즐겨찾기 0개라 「편집」·검색창·노선 칩·카드 미표시(정상 동작). 차이: 라이트 페이지 배경이 흰색(기준 #F7F8FA 회색 페이지 위 흰 카드) — 빈 상태라 카드가 없어 판단 보류. 탭바 라벨… | shots/15-light.png (r4), r3/shots-r3/15-dark.png (비교: shots/_cmp-15.png = 기준·r3·r4 라이트) |
| 16 | 즐겨찾기 편집 | — | — | UNREACHABLE | 즐겨찾기 0개라 「편집」 버튼 미노출. 즐겨찾기 추가(저장)는 금지 범위 → 도달 불가 | — |
| 17 | 경로 비교 | ✅ | ✅ | MINOR (r4) | **fix3a-5 반영**: 첫(길안내 대상) 카드에 primary 2px 테두리(실측 borderTopWidth 2px, rgb(0,102,255); 나머지 1px lineSubtle), aria-label 「72분 경로」 등 정수(D3 부동소수점 해소). **D2 반영**: 짧은 구간 pill(폭 36–39px)이 「6분」「2분」「3분」「4분」「7분」 숫자만 표시 — scrollWidth=clientWidth(18–19px)라 잘림 없음, 밝은 호선색(3호선 주황 등) pill은 어두운 글자(rgb(0,0,0)). 관찰(P3·a11y): 선택 카드 `aria-selected` 웹 미노출(전 카드 null) — 선택이 테두리로만 구분됨(네이티브 accessibilityState는 미검증). 나머지 r3 그대로(탭 루트 대제목·최적 탭 = 기존, 혼잡·편안함 태그·양 끝 도보 = 의도된 미구현) | shots/17-light.png, shots/17-dark.png (비교: shots/_cmp-17.png) |
| 18 | 지연 제보 피드 | ✅ | ✅ | MINOR (r4) | **fix3a-6 반영**: 필터 칩 5개가 한 줄에 들어감(실측 「전체」 x20–68, 「내 노선만」 x268–342 < 390), 대제목이 r3보다 커짐(육안 — 28/700은 코드값, 계산 스타일 측정은 셀렉터 빗나가 못 함). 데이터 없음(제보 0건) 빈 상태 그대로. 차이: 「제보하기」 텍스트 pill → 아이콘 원형 버튼(의도된 미구현), 「내 노선만」 칩이 흐린 비활성 표시(r3와 동일 — 내 노선 미설정 상태로 추정) | shots/18-light.png, shots/18-dark.png (비교: shots/_cmp-18.png) |
| 19 | 지연 제보 입력 | ✅ | ✅ | MINOR | 헤더(×·제목·임시저장)·제보 대상 배너(중립 카드)·노선 점 28+선택 링·역 입력 48h·선택 칩 primaryBg·방면 세그먼트 36h·유형 3열 그리드(선택 primary 2px)·상세 입력·익명 카드·GPS 노트·하단 바(북마크+전송 48h) 위계 일치(라이트/다크). 상태 차이: 유형 「신호장애」 선택이라 「지연 시간」 스테퍼 미표시(기준은 「지연」 선택), 역 선택 후 추천칩 접힘. 차이: 유형 아이콘·라벨(운행 중단/사고 vs 무정차/안전사고)=의도된 미구현(기존 아이콘·카피 유지). 스위치=RN-web 기본 렌더. 입력만 하고 「제보 등록」·「임시저장」 누르지 않음 — 수정 지시 없음 — 허용 차이만 | r3/shots-r3/19-light.png, r3/shots-r3/19-dark.png (비교: r3/shots-r3/_cmp-19.png) |
| 20 | 제보글 상세 | — | — | UNREACHABLE | 제보 0건(피드 빈 상태)이라 진입할 제보글 없음. 제보 작성 전송은 금지 범위 | — |
| 21 | 제보 피드백 (댓글·반응) | — | — | UNREACHABLE | 20과 같은 사유(제보글 상세에서 진입) | — |
| 22 | 의견 보내기 | ✅ | ✅ | MINOR (r4) | **fix3b-7 반영**: 분류 카드 4개에 틴트 아이콘 타일(버그=빨강 Bug·제안=파랑 Sparkles·정보 오류=노랑 Database·기타=중립 MessageCircle) — 라이트/다크 모두 기준 색 계열과 일치. **신규 P3(fix3b 원인)**: 타일 때문에 텍스트 폭이 줄어 「기능 제안」 부제 「있었으면 하는 기 / 능」, 「정보 오류」 부제 「잘못된 시간·역 정 / 보」가 단어 중간 줄바꿈(기준도 정보 오류는 2줄이나 기능 제안은 1줄). 나머지 r3 그대로(별점 미선택 → CTA 비활성, 「스크린샷 첨부」 칩 없음 = 의도된 미구현, 「Android · web」 = 웹 데이터) | shots/22-light.png, shots/22-dark.png (비교: shots/_cmp-22.png) |
| 23 | 통계 대시보드 | — | — | UNREACHABLE | StatisticsDashboardScreen이 어떤 네비게이터에도 등록돼 있지 않음(`grep -rln StatisticsDashboard src App.tsx` → 화면 파일 자신뿐, 0f233ca도 동일) — 앱 진입 경로 없음(기존 상태, 이번 변경 원인 아님) | — |
| 24 | 노선도 | ✅(r4) | ✅(r3) | MINOR (r3 유지, r4 회귀 확인) | **r4 회귀 확인(라이트)**: r3 캡처와 레이아웃·간격·잘림 차이 없음(시간·분 등 데이터 값만 다름). r3 판정 근거: 노선 칩 바(배지+이름 pill·선택=labelStrong 반전)·「2호선 역 목록」 대제목·역 행(레일 28·노드 링 일반/환승·국문/영문명·환승 배지·chevron·구분선) 위계 일치(라이트/다크). 차이: 네이티브 스택 헤더(← 좌측 제목)·역 검색 버튼 없음=의도된 미구현(navigation 소관), 「총 N개 역 중 25개 표시」 대신 「총 51개 역」(카피 불변), 전체 역 표시라… | shots/24-light.png (r4), r3/shots-r3/24-dark.png (비교: shots/_cmp-24.png = 기준·r3·r4 라이트) |
| 25 | 알림 목록 | ✅ | ✅ | MINOR | 데이터 없음(알림 0건) — 빈 상태 판정: 종 아이콘+제목 700+보조문+primary pill 버튼, 필터 칩(선택=labelStrong 반전·다크 흰 pill)·대제목 위계가 디자인 언어와 일치(라이트/다크). 차이(P3): 네이티브 스택 헤더 「← 알림」과 화면 대제목 「알림」이 이중으로 표시(기준은 ‹+대제목 한 줄, 기존 구조 — 이번 diff 원인 아님), 「모두 읽음」은 알림 0건이라 미표시, 「+」·「테스트 알림 추가」는 dev 전용(누르지 않음, 「+」는 접근성 이름 없음) | r3/shots-r3/25-light.png, r3/shots-r3/25-dark.png (비교: r3/shots-r3/_cmp-25.png) |
| 26 | 설정 | ✅ | ✅ | MINOR (r4) | **fix3b-6 반영**: 프로필 부제 「anonymous@livemetro.app · 누적 1…」 한 줄 말줄임(실측 white-space nowrap·text-overflow ellipsis, 높이 20 = 1줄). 나머지 r3 그대로(보안·진단·OTA·개발자 도구 섹션·로그아웃 위치 = 기존 기능, 그룹 라벨 카피 불변) | shots/26-light.png, shots/26-dark.png (비교: shots/_cmp-26.png) |
| 27 | 출퇴근 설정 | ✅ | ✅ | MINOR (r4) | **fix3b-1 반영**: 헤더 「저장」 15px·Pretendard-Bold·rgb(0,102,255)(primaryNormal)·paddingRight 16 → 글자가 화면 끝에서 16px 떨어짐(r3는 0). 기준 우측 20과 4px 차(P3, 비차단). 나머지 r3 그대로(환승 추가 = 의도된 미구현, 시간 선택 카드 = 기존 기능, 스위치 = 웹 기본) | shots/27-light.png, shots/27-dark.png (비교: shots/_cmp-27.png) |
| 28 | 지연 알림 | ✅ | ✅ | MINOR (r4) | **fix3b-5 반영**: 「5분 이상 지연」 rgb(112,115,124)(labelAlt)·Pretendard-Bold — 기준 회색 굵은 글씨와 일치(r3 P3 해소). 나머지 r3 그대로(「전체 노선」 상태 = 데이터, 「상세 알림 종류」 = 기존 기능) | shots/28-light.png, shots/28-dark.png (비교: shots/_cmp-28.png) |
| 29 | 알림 시간대 | ✅ | ✅ | MINOR (r4) | **fix3b-1 반영**: 헤더 「저장」 27과 같은 값(15px·Bold·primaryNormal·우측 16). 화면 본문은 r3와 동일(깨짐·겹침 없음). 나머지 r3 그대로(방해 금지 OFF 상태 = 설정 상태, 길안내 알림 = 기존 기능) | shots/29-light.png, shots/29-dark.png (비교: shots/_cmp-29.png) |
| 30 | 소리 설정 | ✅ | ✅ | MINOR (r4) | **fix3b-2 반영**: 알림 방식 2×2 그리드가 바깥 카드 없이 페이지 위에 바로 놓임(카드 안 카드 해소, 좌우가 페이지 여백 20에 정렬), 이벤트별 아이콘 타일 틴트(열차 도착=파랑·지연 발생=빨강·실시간 제보=노랑) — 라이트/다크 기준과 일치. 차이: 「진동만」 아이콘 글리프(의도된 미구현), 볼륨 80%(데이터), 스위치 = 웹 기본 | shots/30-light.png, shots/30-dark.png (비교: shots/_cmp-30.png) |
| 31 | 진동 패턴 시트 (열림) | ✅ | ✅ | PASS (r4) | 시트 시각은 r3와 동일(기준과 거의 같음). **fix3b-3 반영**: 닫기 × 실측 role=button·aria-label 「닫기」·44×44(r3 a11y P3 해소) | shots/31-light.png, shots/31-dark.png (비교: shots/_cmp-31.png) |
| 32 | 지연증명서 | ✅ | ✅ | MINOR | 데이터 없음(지연 이력 0건) — 빈 상태 판정: 히어로 자리 빈 상태 카드(문서 아이콘+제목 700+보조문)·세그먼트 「발급 가능 0 / 발급 내역 0」·「최근 지연 이력」 빈 카드·증명서 안내 3행(틴트 아이콘 타일)+회색 푸터 위계가 디자인 언어와 일치(라이트/다크). 차이: 네이티브 스택 헤더(← 좌측 제목, 기준은 가운데 제목), 안내 2행 카피 차이(「PDF 저장·공유」 vs 「이메일 자동 발송」 — 기존 카피). 「샘플 데이터 추가 (개발용)」 버튼 노출은 dev 빌드 동작(누르지 않음) | r3/shots-r3/32-light.png, r3/shots-r3/32-dark.png (비교: r3/shots-r3/_cmp-32.png) |
| 33 | 언어 | ✅(r4) | ✅(r3) | MINOR (r3 유지, r4 회귀 확인) | **r4 회귀 확인(라이트)**: r3 캡처와 레이아웃·간격·잘림 차이 없음(시간·분 등 데이터 값만 다름). 탭바 높이 변경 후에도 콘텐츠·하단 탭 겹침 없음(라벨 잘림 = D1 그대로). SettingSection/SettingToggle 기본값(카드형·중립 아이콘) 유지 — 새 optional prop 영향 없음. r3 판정 근거: 헤더·그룹 라벨·라디오 카드(36 아이콘 칩·제목 700·부제·.rd 라디오)·카드 내 회색 푸터 위계 일치(라이트/다크). 차이: 「저장」 버튼·「자동」 섹션·6개 언어·「번역 옵션」 섹션 없음, KO/EN 코드 대신 국기 이모지 = 의도된 미구현(dr-settings-b) — 수정 지시 없음 — 허용 차이만… | shots/33-light.png (r4), r3/shots-r3/33-dark.png (비교: shots/_cmp-33.png = 기준·r3·r4 라이트) |
| 34 | 테마 | ✅ | ✅ | MINOR (r4) | **fix3b-4 반영**: 강조 색상 스와치 4×2(실측 x 45/128/211/294 × y 534/598, 52px), 안내 문구가 카드 안 회색 푸터(라이트/다크). 차이: 「현재 적용된 테마」 캡션 = 기존 기능, 스위치 = 웹 기본 | shots/34-light.png, shots/34-dark.png (비교: shots/_cmp-34.png) |
| 35 | 위치 권한 | ✅(r4) | ✅(r3) | PASS (r3 유지, r4 회귀 확인) | **r4 회귀 확인(라이트)**: r3 캡처와 레이아웃·간격·잘림 차이 없음(시간·분 등 데이터 값만 다름). 탭바 높이 변경 후에도 콘텐츠·하단 탭 겹침 없음(라벨 잘림 = D1 그대로). SettingSection/SettingToggle 기본값(카드형·중립 아이콘) 유지 — 새 optional prop 영향 없음. r3 판정 근거: 히어로 카드(56 원형 초록 아이콘·「허용됨」 배지·18/700 제목·시스템 설정 버튼)·목적 4행(36 아이콘·15/700)·세부 설정 토글 카드·개인정보 .note 링크 위계가 라이트/다크 모두 기준과 일치. 차이는 데이터(「항상 허용」)·버튼 아이콘(설정 톱니 vs 슬라이더)·목적 카드 하단 문구(새 카피 — 의도된 미구현)뿐. 스위치=RN-web 기본… | shots/35-light.png (r4), r3/shots-r3/35-dark.png (비교: shots/_cmp-35.png = 기준·r3·r4 라이트) |
| 36 | 도움말 | ✅ | ✅ | MINOR | 검색 입력·문의 2열 그리드 카드·FAQ 아코디언 카드(Q 마커·chevron)·「그 외」 행 카드 위계 일치(라이트/다크). 차이: 카카오톡 상담 → 이메일/전화, 「그 외」 4행 → 의견 보내기 1행 = 의도된 미구현, FAQ 14개(데이터). 기준의 첫 FAQ 펼침 상태는 캡처 상태 차이(누르지 않음) — 수정 지시 없음 — 허용 차이만 | r3/shots-r3/36-light.png, r3/shots-r3/36-dark.png (비교: r3/shots-r3/_cmp-36.png) |
| 37 | 개인정보처리방침 | ✅ | ✅ | PASS | 메타 카드(36 아이콘 타일·「버전」 15/700·개정일)·목차 그룹 라벨+행 카드(24 배지·chevron)·「제 N 조」 primary eyebrow+18/700 제목+15/26 불릿·회색 .note 푸터가 라이트/다크 모두 기준과 거의 동일. PDF 버튼·푸터 메일 아이콘·「앱 내 도움말」 밑줄 링크 없음=의도된 미구현 | r3/shots-r3/37-light.png, r3/shots-r3/37-dark.png (비교: r3/shots-r3/_cmp-37.png) |
| 38 | 서비스이용약관 | ✅ | ✅ | PASS | 37과 같은 LegalDocumentScreen — 메타·목차 6행·조항·푸터 위계 일치(라이트/다크). PDF·푸터 링크=의도된 미구현 | r3/shots-r3/38-light.png, r3/shots-r3/38-dark.png (비교: r3/shots-r3/_cmp-38.png) |

추가 증거 캡처(r4): `shots/tabbar-844.png`·`tabbar-844-crop.png`·`tabbar-844-dark.png`(D1). r3 증거: `r3/shots-r3/17-strip-*.png`(D2 이전 상태).

## 결함

### [P2] D1 하단 탭바 라벨이 잘림 — dr-fix3a 보정이 웹에서 효과 없음 (기존 결함, 이번 변경으로 악화되지 않음)
- 재현: 1) http://localhost:8095 홈을 390×844(CDP)로 연다 2) 하단 탭바를 본다
- 기대: 「홈/즐겨찾기/경로/제보/설정」 라벨 전체가 보임(fix3a 산식: 아이콘 28 + 라벨 16 = 44 ≤ 46)
- 실제: 라벨 윗부분만 보임. DOM 실측(390 폭, 5개 탭 모두 같음): 라벨 div clientHeight **7** / scrollHeight 16(font 12px·line-height 16px·overflow hidden). 라벨 box는 탭 아이템 box 안에 있음(inside=true) — 잘려서 들어가 있는 것
- 원인(DOM 체인 실측): 탭바 컨테이너 68(padding 6/8) → 테두리 1 → tablist 53 → `tabBarItemStyle`의 padding 4/4가 **바깥 래퍼 div**에 붙어 45 → 그 안의 탭 `<a>`가 uikit 기본 padding 5/5를 그대로 유지해 콘텐츠 35 → 아이콘 28 + 라벨 **7**. fix3a REPORT의 산식은 padding 4가 기본 5를 「교체」한다고 봤지만 웹에서는 두 padding이 「누적」됨(그리고 테두리 1을 빠뜨림). 결과적으로 높이 +8이 아이템 padding +8에 그대로 먹힘
- 판정 근거: r3 라벨 7px → r4 7px(악화 아님, 개선도 아님). 네이티브(iOS/Android)에서 `tabBarItemStyle`이 어디에 붙는지는 미검증(에뮬레이터 금지)
- 부수 영향: 탭바 전체가 8pt 높아져 모든 탭 화면의 콘텐츠 영역이 8pt 줄었으나, 웹에서는 라벨 이득이 없음
- 증거: shots/tabbar-844-crop.png, 이 REPORT의 실측 수치(ego evaluate 출력)

### [P3] 22 분류 카드 부제가 단어 중간에서 줄바꿈 (fix3b 원인, 신규)
- 재현: 1) 설정 → 의견 보내기 2) 「분류」 카드 4개를 본다
- 기대: 기준 22처럼 「있었으면 하는 기능」이 한 줄
- 실제: 아이콘 타일(36) 때문에 텍스트 폭이 줄어 「있었으면 하는 기 / 능」, 「잘못된 시간·역 정 / 보」로 끊김
- 영향: 가독성(기능 영향 없음). 증거: shots/22-light.png, _cmp-22

### [P3] 17 선택 카드의 선택 상태가 웹 접근성 트리에 노출되지 않음 (관찰)
- 실측: 경로 카드 5개 모두 `aria-selected` null — fix3a REPORT의 `accessibilityState.selected`가 RN-web에서 role=button에 반영되지 않는 것으로 보임. 선택이 테두리 색으로만 구분됨(react-native-patterns 규칙 「색으로만 구분 금지」). 네이티브 스크린리더 노출은 미검증

r3 결함 상태: D2 → **해소**(fix3a-2). D3 3건 → 경로 카드 부동소수점 **해소**, 진동 시트 닫기 **해소**, 알림 목록 dev 「+」 이름 없음은 범위 밖(미변경).

## 회귀 확인 (공통 컴포넌트 — 라이트만, r3 대비)

| # | 사용 공통 컴포넌트 | 결과 |
|---|---|---|
| 02 | JourneyStrip 계열 없음(경로 행 목록)·스택 화면 | 차이 없음(데이터 값만) |
| 05 | 길안내 레일 | 차이 없음 |
| 15 | 탭바(D1) | 빈 상태·버튼 위치 동일, 탭바와 겹침 없음 |
| 24 | 노선 칩·역 행 | 차이 없음 |
| 33 | SettingSection(기본값) | 카드형 유지(bare 영향 없음) |
| 35 | SettingSection·SettingToggle(기본값) | 카드형·중립 아이콘 유지(iconTint 영향 없음) |

추가로 홈(01)의 출근 경로 카드와 17 경로 카드에서 JourneyStrip이 정상 표시됨(긴 구간은 「7 · 36분」 전체 라벨, 짧은 구간만 숫자). 가로 넘침(scrollWidth−clientWidth): r4 캡처 전 화면 0, 깨진 이미지 0.

## 기능 불변

- r1: `git diff 0f233ca..350d095d -- src/screens src/components` 101파일 — 의심 0건. fix1(5파일) 0건(r2). fix2(3파일) 0건(r3).
- **fix3(`git diff e4f330a9..20ef1702 -- src`, 27파일 +463/−99, 테스트 7파일 포함)**:
  - 메인 직접 확인: 비테스트 diff에서 `navigation.`/`navigate(`/`onPress=`/`useEffect`/`useLayoutEffect`/`useFocusEffect`/`t('`/`i18n`/`if (` 가 들어간 +/− 줄 **0건**(grep).
  - **CommuteSettingsScreen.tsx**(직접 diff): focus effect 안 headerRight의 `<TouchableOpacity accessibilityLabel="저장하고 돌아가기" hitSlop=…>`는 그대로이고, 자식 `<Text style={{color: blue[500], fontSize: 17, …}}>저장</Text>`만 `<HeaderSaveLabel />`로 바뀜. onPress·deps(`[]`)·ref 구조 불변 → 동작 불변. 표시만 17px/blue[500] → 15px/primaryNormal(다크에서 색 값이 테마 토큰을 따르게 됨)
  - **NotificationTimeScreen.tsx**(직접 diff): `useLayoutEffect` deps `[navigation, handleSavePress, styles.headerSave]` → `[navigation, handleSavePress]`. 빠진 것은 스타일 객체뿐 — 핸들러(`handleSavePress`)는 deps에 남아 stale closure 없음. 테마 변경 시 예전엔 styles가 바뀌어 setOptions를 다시 불렀지만, 이제 `HeaderSaveLabel`이 테마를 스스로 구독하므로 표시도 따라감. 재렌더 루프 요인 추가 없음
  - 서브에이전트(analyzer, 읽기 전용) 분류: 핸들러·분기·내비게이션·i18n·카피 변경 없음, 테스트 assert 삭제 없음(삭제 줄은 import만). 레이아웃/스타일·표시 변경(기능 아님): 탭바 높이 68·tabBarItemStyle(RootNavigator), JourneyStrip 로컬 onLayout state로 라벨 축약(표시 전용), RouteCard optional `selected`·aria 반올림, SettingSection `bare`·SettingToggle `iconTint`·AccentColorSwatches `footer`(모두 optional, 기본값=기존 모습), TrainSelection 카운트다운 문자열을 숫자/단위로 분할(문구 동일), FeedbackScreen 아이콘 타일(스크린리더 숨김), VibrationPicker 닫기 a11y 추가, 색 토큰 교체(DelayNotification), 말줄임(Settings)
  - 서브에이전트가 남긴 참고(결함 아님): TrainSelection 주석 「digits ≈15」 vs 실제 body2 16 — 레인 REPORT가 「15 토큰 없어 16 사용」으로 설명함
- QA가 누른 버튼(r4): 탭 전환, 설정 하위 화면 열기, 진동 패턴 시트 열기(패턴 선택 안 함), ML 예측 카드, 노선도, 주변 역 카드 → 「탑승 열차 선택」(화면 이동), 「이 경로로 길안내 시작」(navigate + 로컬 예약 알림 취소) → 「길안내 닫기」(로컬 세션 정리), 경로 탭 「도착역 선택」 → 「강남」 입력 → 강남(2호선) 선택(로컬 검색·「최근 검색」 로컬 기록 가능), 페이지 goto·reload. 토글·라디오·저장·전송·별점·로그아웃·「탑승했어요」·dev 버튼 누르지 않음

## 접근성

- r1–r3 결과 유지. r4 실측: 진동 시트 닫기 role=button·「닫기」·44×44(해소), 경로 카드 aria-label 정수(해소), 18 필터 칩 높이 36(+코드 hitSlop 4/4 = 44, 웹 hitSlop 동작 미측정), 하단 탭 아이템 45px(44 충족, 라벨 잘림 = D1)
- 신규 관찰: 17 선택 카드 `aria-selected` 미노출(P3, 위). 22 분류 아이콘 타일은 스크린리더 숨김(코드) — 카드 라벨은 기존 accessibilityLabel
- 미측정: 대비비 픽셀 계산(28 labelAlt·27 primaryNormal·D2 어두운 글자 포함), 폰트 스케일, 스크린리더 포커스 이동

## 웹 콘솔 (addScriptToEvaluateOnNewDocument 훅, 한 세션: 홈 로드 → 즐겨찾기·경로·제보·설정 탭 → 출퇴근 설정)

- **이번 변경 원인: 0건.** 목록이 r3와 같음
- React DOM 「<button> cannot contain a nested <button>」 1건 — 경로 탭 StationSearchBar 중첩(기존, r3 확인)
- 기존(웹 비호환): ExpoSecureStore.deleteValueWithKeyAsync 미지원 ×3, Notifications.getAllScheduledNotificationsAsync/scheduleNotificationAsync 웹 미지원 ×8, push token 리스너 미지원, vapidPublicKey 없음. RN-web 경고(shadow*·pointerEvents·useNativeDriver), 개발 로그 `[HomeScreen.commuteDiag]`
- 페이지 에러·unhandled rejection 0건
- **측정 범위 한정**: 17 경로 결과(JourneyStrip 새 onLayout state)·04·22·30·31·34 화면은 콘솔 훅이 꺼진 세션에서 캡처함(ego 스크립트마다 CDP 세션이 새로 열려 훅이 사라짐 — 첫 수집 시도 null로 확인) → 이 화면들의 콘솔은 미측정

## 수정 지시 목록 (후속 Developer 레인용, r4 기준)

| 우선순위 | 대상(파일) | 지시 | 디자인 값 |
|---|---|---|---|
| P2 (기존·보정 미반영) | src/navigation/RootNavigator.tsx:167–190 | D1 재보정. 웹 실측: 래퍼 padding(tabBarItemStyle 4/4)과 `<a>` 기본 padding 5/5가 누적되고 테두리 1이 더해짐. `tabBarItemStyle`만 빼면 라벨 공간 15px(lineHeight 16에 1px 부족). 예) `tabBarItemStyle` 제거 + 높이 69 이상, 또는 `tabBarItemStyle: { paddingVertical: 0 }`가 `<a>` padding까지 덮는지 확인, 또는 `tabBarIconStyle`/라벨 lineHeight 조정. **웹·iOS·Android 각각 DOM/레이아웃 실측으로 라벨 높이 ≥ 16 확인 필수**(산식만으로 완료 처리 금지) | 기준 탭바 ≈ 75px, 라벨 caption2 |
| P3 (fix3b 원인) | src/screens/feedback/FeedbackScreen.tsx 분류 카드 | 22: 부제 단어 중간 줄바꿈 — 타일 크기 32로 축소·카드 내부 gap 축소, 또는 부제 `numberOfLines={1}`(말줄임) 검토 | 기준 22: 「있었으면 하는 기능」 1줄 |
| P3 | src/components/route/RouteCard.tsx | 17: 선택 카드가 웹에서 aria-selected 미노출 → aria-label에 「선택됨」 포함 또는 웹 role 검토 | — |
| P3 | src/components/settings/HeaderSaveLabel.tsx | 27·29: 우측 여백 16 → 기준 20(iOS 네이티브 헤더 자체 여백과 합산되는지 확인 후) | 기준 우측 20 |
| P3 (r3 이월, 미변경) | 32·04·24 스택 헤더 가운데 정렬, 25 알림 제목 중복, 02·05 「bundang호선」 슬러그, 다크 CTA 토큰 #3385FF vs #0066FF, 알림 목록 dev 「+」 이름 없음, 09·10·13 화면 재확인, SignupStep3 뒤로 버튼, 회원가입 링크, FavoritesOnboarding 중복 | r3 표 그대로(PM 판단) | — |

## 남은 MINOR·의도된 미구현·미검증

- **남은 MINOR(25개)**: 표의 MINOR 행 — 대부분 의도된 미구현·데이터·웹 전용 차이. r4로 해소된 r3 P3: 01 빈 상태 카드, 04 카운트다운, 17 선택 테두리·D2·D3, 18 칩·대제목, 26 말줄임, 27·29 저장 여백, 28 회색 값, 30 카드 안 카드·틴트, 31 닫기 a11y, 34 4열·푸터, 22 아이콘 타일
- **의도된 미구현**(FAIL 아님): r3 목록 그대로 + fix3b 「22 스크린샷 첨부 칩」「30 진동만 글리프」
- **웹 전용 차이**: RN-web 스위치 렌더, 03 시간표 「모바일 앱에서 확인」, 06 Apple 버튼, 22 「Android · web」, 32 dev 버튼
- **미검증**:
  - 08·16·20·21·23 UNREACHABLE(r2·r3 사유 그대로: 인증 요청 금지·즐겨찾기 0개·제보 0건·Statistics 미등록)
  - 06·07·09·10·13 재캡처(로그아웃 금지·온보딩 완료 플래그) — 코드로만 확인(r2·r3)
  - D1·17 aria-selected의 네이티브(iOS·Android) 동작 — 에뮬레이터·Metro 8081 금지
  - 04 카운트다운 16/800·18 대제목 28/700의 계산 스타일 — 측정 셀렉터가 빗나가 육안만
  - 17·04·22·30·31·34 화면 콘솔(위 「측정 범위 한정」)
  - 회귀 6개 화면의 다크(브리프 범위가 라이트만)
  - 대비비 픽셀 계산, 폰트 스케일, 실기기 렌더, 외부 쓰기 네트워크 측정
  - tsc·eslint·lint:typography는 Jarvis 확인분 인용(브리프 지시로 재실행 안 함), jest 재실행 안 함

## 서브에이전트 결과
- analyzer 1개(읽기 전용, 기능 불변 diff 분류) — 완료. 결론 「P1 없음, 핸들러·분기·내비·i18n·카피 변경 없음, 테스트 약화 없음」. 브리프가 지목한 두 화면(CommuteSettings·NotificationTime)은 메인이 직접 diff를 다시 읽어 확인. 서브에이전트가 P2로 표시한 탭바 높이·TrainSelection 주석은 레이아웃/주석 사항이라 기능 결함에서 제외(탭바는 D1로 별도 판정)

검증: ego-browser TaskSpace 16에서 보정 12개 라이트/다크 + 회귀 6개 라이트 캡처(shots/NN-*.png) → 기준·r3와 6열/3열 몽타주(shots/_cmp-NN.png) 육안 비교. DOM 실측: D1 탭바 체인(390 폭), 27·29 저장 라벨 계산 스타일, 28 값 색, 26 말줄임, 31 닫기 role·크기, 34 스와치 좌표, 17 카드 테두리·aria-label·pill scrollWidth, 18 칩 좌표, 화면별 scrollWidth·깨진 이미지. 콘솔 훅 1세션. `git -C <worktree> diff e4f330a9..20ef1702 -- src/screens/settings/CommuteSettingsScreen.tsx src/screens/settings/NotificationTimeScreen.tsx` 직접 확인, 핸들러/훅/내비/i18n 줄 grep 0건. 증거 경로 존재를 `test -s`로 전수 확인(누락 0). ego는 샌드박스 밖에서 실행(샌드박스 안 기동 실패). 실행 안 함: 네이티브 렌더, tsc/eslint/jest 재실행, 08·16·20·21·23.
위험·영향 범위: QA는 소스 변경 없음. 커밋은 이 REPORT.md 1개 — 잘못돼도 문서만 영향. 브라우저 쪽: 게스트 프로필 localStorage에 경로 탭 「최근 검색(강남)」이 남을 수 있음, 길안내 세션은 「길안내 닫기」로 정리. 판정 오류 가능 지점: D1 네이티브는 웹과 다를 수 있음(웹 실측만 근거).
되돌리는 법: `git revert <이 커밋 SHA>`(미푸시). 「최근 검색」 기록은 경로 탭 검색 모달에서 지우거나 그대로 둬도 무해.
사용 스킬:
- ego-browser → TaskSpace 16에서 8095 조작·CDP 뷰포트/다크·캡처·snapshot·DOM 실측·콘솔 훅, 끝나고 finish
- production-artifact-visual-qa → 서빙 모드 고정(기존 8095, 재기동 없음)·서빙 번들이 20ef1702인지 DOM(탭바 68px)으로 확인·런타임/시각 증거 분리·잘림 실측(라벨 clientHeight vs scrollHeight)·넘침 실측·ignored 경로(dev/active/, r3에서 git check-ignore 확인)
- principle-prove-it-works: 미로드 — 시간 예산. 대신 PASS 행 증거 경로를 `test -s`로 전수 확인
- design-visual-qa / mobile-service-qa / feature-liveness-audit: 미사용 — 점수 루브릭 요구 없음, 에뮬레이터 금지, 진입 경로 판정은 r3 유지
