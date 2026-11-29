판정: PASS_WITH_NOTES
병합 권고: YES

대상: design/route-card-d @ 9b9b5c2c, 기준 origin/main 84c290eb. 읽기 전용 검증(소스 무수정).

## 항목 표
| # | 항목 | 결과 | 근거 |
|---|------|------|------|
| 1a | 히어로 경로 요약·펼침 = 로컬 useState만 | PASS | RouteSummary.tsx:42-43 (useState/토글만). 신규 네트워크·저장·네비·서비스 호출 없음: src diff 전체 확인(비-테스트 파일 중 서비스 호출 추가는 useCommuteRouteSummary.ts의 기존 route.segments 파생뿐) |
| 1b | 경로 보일 때 CommuteRouteCard 미렌더 + 「경로 변경」 히어로 링크 이동 | PASS | HomeScreen.tsx:474-476 (조건 effectiveHero && ready && legs>0), :424 onPressEditRoute={handleOpenCommuteSettings} — 카드의 :489와 동일 핸들러. MLHeroCard.tsx 링크 testID ml-hero-edit-route |
| 1c | 「이 경로로 길안내 시작」≙히어로 「길안내 시작」 | PASS | 히어로 footer 버튼은 기준(84c290eb)에도 이미 존재하며 동일 startCommuteGuidance, 동일 게이트(startCommuteGuidance &&) — HomeScreen.tsx:445-446. 카드 CTA는 :490 onStartGuidance={startCommuteGuidance ?? undefined} 동일 소스 |
| 2 | 히어로 없을 때 회귀 없음 | PASS | effectiveHero null → 숨김 조건 거짓 → 카드/placeholder 기준과 동일 코드. ready false → route=undefined (HomeScreen.tsx:423), legs 0 → 카드 유지. 테스트: HomeScreen.test.tsx '…unresolved' (히어로에 route 영역/통계 없음), 기존 :968 등. legs 0 단독 케이스는 전용 테스트 없음(코드 경로로만 확인) → NOTE |
| 3 | 데이터 정직성 | PASS | legs = deriveRouteLegs(route.segments) (useCommuteRouteSummary.ts:~48-80) 기존 route에서만 파생. 도보분·구간 시각 미표기(RouteTimeline/RouteDirect 주석+코드). 캡처: 7호선 30 + 분당 2 = 32개 역 = stationCount(non-transfer segments 수, :124)와 일치. 단위 테스트 3종(그룹핑/호선 변경/앞뒤 환승 제거) |
| 4 | 접근성 | PASS | 토글 role=button·accessibilityState.expanded·라벨「경로 보기, 환승 N회」·minHeight 44 (RouteSummary.tsx). 링크 role=link·hitSlop(상하10/좌우8)·라벨 「경로 변경」. 노드 아이콘 no-hide-descendants(RouteDirect), 요약 행은 하나의 text 라벨로 묶음. NOTE: RouteSummary 출·도착 노드 View는 hide 처리 없음(상위 accessible 그룹이라 무해) |
| 5 | 시각 충실도 | PASS(MINOR) | 캡처 rc-d-collapsed/expanded.jpg 비교 — 아래 표 |
| 6 | 게이트 재실행 | PASS | 아래 |

### 시각 충실도 차이 (디자인 vs 앱)
- MINOR: 디자인 펼침의 「도보 N분」·역별 시각은 데이터 부재로 의도적 생략(honesty 우선).
- MINOR: 문구 「지금 출발하면…」 → 앱 「07:23 출발 시 …」 (의도된 예외).
- MINOR: 「경로 변경 ›」 링크는 음수 마진으로 부제 줄에 겹쳐 배치(MLHeroCard.tsx editLinkInline). 큰 글꼴 배율/긴 부제 줄바꿈 시 겹침 위험은 시뮬레이터 캡처 1개 조건에서만 확인(미검증).
- MINOR: 디자인 하단 안내 박스(「기본 높이가 가장 낮아요…」)는 시안 설명용이라 앱에 없음 — 정상.
- MAJOR 없음.

### NOTES (병합 차단 아님)
1. [P3] 캡처에서 ML 예측 101분 vs 타임라인 구간 합(67+4=71분)이 달라 보임. 두 수치는 원래 서로 다른 출처(ML 예측 vs 경로 estimatedMinutes)이며 기존 CommuteRouteCard도 동일했음. 신규 모순은 아니나 사용자에게 보이는 지점이 늘었음.
2. [P3] 카드가 숨겨지며 카드 제목(출근/퇴근, commuteCardTitle)이 홈에서 사라짐 — 히어로는 일반 「ML 출퇴근 예측」 라벨. 기능 손실은 아니고 표기 정보 감소. 영환님이 알고 있으면 충분.
3. [P3] legs 0 + ready true + 히어로 있음 케이스 전용 HomeScreen 테스트 없음(코드 경로상 카드 유지).
4. 캡처의 우하단 톱니 버튼/Location error 토스트는 dev 오버레이(LocationDebugPanel)로 변경분과 무관.

## 게이트 재실행 (fresh)
- `npx tsc --noEmit -p . ; echo EXIT=$?` → EXIT=0
- `npx jest src/screens/home src/components/design src/hooks --watchman=false ; echo EXIT=$?` → Test Suites: 58 passed, 58 total; Tests: 1050 passed, 23 skipped, 1073 total; EXIT=0 (useRouteSearch의 console.error 로그는 기존 에러 경로 테스트 출력)
- `node scripts/lint-typography.cjs <변경 src 6파일> ; echo EXIT=$?` → EXIT=0
- 변경 비-테스트 파일: MLHeroCard, RouteDirect, RouteSummary, RouteTimeline, design/index.ts, useCommuteRouteSummary, HomeScreen (+ 테스트 5)

검증: 위 3개 게이트 fresh 실행 + src diff 전체 정독 + 캡처 2장 직접 확인. 미검증: 실기기/시뮬레이터 직접 조작(금지), 큰 글꼴·Android 렌더, 토글 실제 터치(테스트로만 확인), 변조(mutation) 테스트 미실시.
위험·영향 범위: 홈 화면 ML 히어로 + 경로 카드 노출 조건(HomeScreen.tsx:474-476)에 한정. 틀릴 경우 홈에서 경로 카드가 사라지거나 히어로 레이아웃이 깨짐; 서비스·저장 로직은 무영향.
되돌리는 법: 브랜치 병합 전이면 폐기, 병합 후면 병합 커밋 revert (기능 변경 커밋 범위 eea941e6..9b9b5c2c).
사용 스킬: 없음 — 코드·캡처 직접 검토(mobile-service-qa/visual QA 스킬 미로드, 시뮬레이터 금지 조건)
