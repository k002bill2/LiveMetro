# min-font-13-route REPORT — 경로 요약·노선 배지 13px + 가드 보강 (2차)

브랜치 `fix/min-font-13` (워크트리 `.claude/worktrees/min-font-13`). push 안 함.

## 커밋
| SHA | 메시지 |
|---|---|
| 726603f8 | test(ui): harden min font guard (RED) |
| d27512f5 | fix(home): route summary and line badges keep 13px minimum (husky 훅 켠 채 커밋. 최초 327f4278은 --no-verify였어서 soft reset 후 재커밋) |
| (이 커밋) | docs(min-font-13-route): add REPORT |

## 체크리스트
- [x] 1. 가드 보강 RED — `src/styles/__tests__/minFontSize.test.ts` (logs/red.log: 2 failed — RouteSummary 111·112·126·127·302, LineBadge `fontSizeFor(≤18)=11`)
- [x] 2. RouteSummary 시간 13px — `TIME_FONT_SIZE = MIN_FONT_SIZE` export, `styles.time` fontSize: TIME_FONT_SIZE, lineHeight 16→18
- [x] 3. 시간 자동 축소 제거 — `adjustsFontSizeToFit`·`minimumFontScale` 2곳 제거, `TIME_MIN_FONT_SCALE` 삭제, `routeTimeFloor(hasTime)` = `ceil(2.8·13·fontScale)`, 75% 하한 주석 교체
- [x] 4. LineBadge `fontSizeFor(size ≤ 18)` 11→`MIN_FONT_SIZE`(13); size 14 사용처 3곳 → 18
- [x] 5. 테스트 갱신 (아래 표)
- [x] 6. 판정표 전/후 + 순수 함수 테스트로 고정 (`RouteSummaryLayout.test.tsx` "decision table (13px time)")
- [x] 검증 (EXIT 표·변이 표)

## 가드 보강 내용 (minFontSize.test.ts)
- (a') `fontSize\s*(:|={)` 뒤 식(첫 `,`/`;`/`}`까지)의 **모든** 숫자 리터럴 중 < 13 → 실패. 삼항 양쪽·`fontSize :` 공백 변형 포함. 같은 줄 형제 키(`lineHeight: 10`)는 제외.
- (c') `src/utils/fontFloor.ts`·테스트 밖에서 `adjustsFontSizeToFit`/`minimumFontScale` 토큰 자체 → 실패(값 리터럴/식별자 무관, 주석 줄 포함). 주석에서 토큰을 언급하던 StationDetailScreen.tsx:738을 "자동 축소(autoShrinkProps)"로 바꿈(코드 변경 없음).
- allowlist 빈 목록. 추가로 `fontSizeFor(12…40) ≥ 13` 단언과 규칙 자체 단위 테스트(삼항·공백·단독 prop·주석 제외) 추가.

## 판정표 (chooseRouteLayout, hasTime=true) 변경 전 → 후
rowWidth: 278 = 360dp, 329 = 411dp(기존 테스트 기준), **320 = 홈 402pt** — 코드로 계산: HomeScreen ScrollView(패딩 없음) → `styles.heroWrap` paddingHorizontal s5 20×2 (HomeScreen.tsx:708-710) → MLHeroCard `styles.card` borderWidth 1×2 + padding s5 20×2 (MLHeroCard.tsx:408-412) → `styles.summary`(rowGap만) → RouteSummary container(rowGap만, RouteSummary.tsx:225) → summaryRow. 402 − 40 − 2 − 40 = **320**. 기기 onLayout 실측은 안 함. 주의: 7·3·신분당 fontScale 1.3은 정확히 compact 경계(320)라 실측이 1dp만 작아도 stacked.

| 경로 | 278·1.0 | 278·1.3 | 320·1.0 | 320·1.3 | 329·1.0 | 329·1.3 |
|---|---|---|---|---|---|---|
| 7·3 | full → full | full → full | full → full | full → full | full → full | full → full |
| 7·3·신분당 | **compact → stacked** | stacked → stacked | full → full | compact → compact | full → full | **full → compact** |
| 7·2·경의·GTX-A | stacked → stacked | stacked → stacked | **compact → stacked** | stacked → stacked | **compact → stacked** | stacked → stacked |
| 산곡→선릉 7·분당 | full → full | **full → stacked** | full → full | full → full | full → full | full → full |

경계 이동(7·3·신분당): fontScale 1.0 compact 266→**288**, full 296→**302** / 1.3 compact 290→**320**, full 326→**334**. 의도대로 좁은 폭에서 글자를 줄이는 대신 stacked가 더 일찍 선택된다.

## LineBadge 호출처 (size ≤ 18)
전수 확인: `rg -n -A4 '<LineBadge' src | rg 'size='` (여러 줄 JSX 포함). 식별자/삼항 size는 FavoriteRow(22/24)·RouteDirect(NODE_SIZE)·RouteSummary(BADGE_SIZE 22)뿐이라 ≤18 아님. 남은 ≤18 사용처는 아래 표가 전부.
| 파일:줄 | size 전→후 | 판단 |
|---|---|---|
| src/components/design/NearbyStationCard.tsx:181 | 18 (유지) | 1자 13px / 18 원 — 글자 높이(lineHeight 13) < 18, 폭 1자 숫자 ≈0.6em·13≈8dp → 원 안. 2자 이상은 pill이라 자동 확장 |
| src/components/guidance/GuidanceStepRow.tsx:130, :200 | 18 (유지) | 동일 |
| src/components/delays/certificate/DelayCertEligibleRow.tsx:64 | 18 (유지) | 동일 |
| src/screens/onboarding/CommuteRouteScreen.tsx:950 | **14 → 18** | 14 원에 13px는 여유 0.5dp/side로 넘칠 위험 → 브리프대로 18 |
| src/components/onboarding/TransferRouteOption.tsx:147, :158 | **14 → 18** | 동일 |

잔여 위험: LineBadge Text는 font scaling 허용 — fontScale 1.3이면 13→약 17px로 18 원에 거의 꽉 참(1차 이전 11px도 같은 성격, 22 크기 13px 배지도 기존부터 같은 비율). 실렌더 확인은 Jarvis 몫.
pill 추정: `estimateBadgeWidth`가 `fontSizeFor`를 쓰므로 ≤18 배지 pill 폭도 자동으로 13px 기준 추정 — 확인함(코드 경로, routeSummaryLayout.ts:66-75). RouteSummary는 BADGE_SIZE 22라 영향 없음.

## 갱신 테스트
| 파일 | 테스트 | 전 → 후 | 사유 |
|---|---|---|---|
| RouteSummaryLayout.test.tsx | time floor | 26/33 → 37/48 | 13px 자연 폭, 축소 없음 |
| 〃 | 3 legs 7·3·신분당 | 278·1.0 compact→stacked, 329·1.3 full→compact | 판정표 |
| 〃 | floor boundary ±1dp | 266/265, 290/289 → 288/287, 320/319 | 경계 이동 |
| 〃 | layout modes it.each | [278,1,compact] → [290,1,compact] | 278은 이제 stacked |
| 〃 | stacked 트리 — 시간 auto-shrink | true/0.75 → undefined | 자동 축소 제거 |
| 〃 | (신규) decision table (13px time) | — | §6 판정표 고정 |
| RouteSummary.test.tsx | compact inner rails | row 278 → 290 | 278은 stacked |
| 〃 | auto-shrinks times | true/0.75 → undefined + fontSize 13 단언 | 자동 축소 제거 |
| 〃 | compact cap | 278→76 → 290→82 | 동일 |
| 〃 | routeChainCompact 주석·경계 | 296/326 → 302/334, comfort 78/88 → 81/92 | 13px |
| minFontSize.test.ts | 가드 | (a')(c') + LineBadge + 규칙 단위(주석 줄도 검출) | 브리프 §1 |

LineBadge 전용 테스트(LineBadge.bundleIds.test.ts)는 fontSize 기대치가 없어 변경 없음.

## 가드 변이 (logs/mutations.log)
| 변이 | 결과 | 검출 메시지 |
|---|---|---|
| AlternativeRouteCard.tsx:83 `{ fontSize: size === 'small' ? 10 : 12 }` | FAIL (1 failed, 6 passed) | `[fontSize < 13 literal]` |
| RouteSummary.tsx time `fontSize : 12,` | FAIL | `RouteSummary.tsx:298 [fontSize < 13 literal]` |
| RouteSummary.tsx `<Text … adjustsFontSizeToFit>` 단독 | FAIL | `RouteSummary.tsx:111 [adjustsFontSizeToFit/minimumFontScale outside fontFloor]` |
각 변이 후 `git checkout -- <file>` 원복, `git status --short` 비어 있음 확인.

## EXIT (logs/)
| 명령 | EXIT | 비고 |
|---|---|---|
| `npx tsc --noEmit` | 0 | tsc.log 빈 출력 |
| `npx eslint --no-eslintrc -c .eslintrc.js <변경 9파일> --max-warnings 0` | 0 | |
| `CI=1 npx jest --watchman=false --silent --maxWorkers=2` (전체) | 0 | Suites 428 passed·1 skipped / Tests 7919 passed·25 skipped |
| `npm run lint:typography:audit` | 0 | |
| RED: `npx jest src/styles/__tests__/minFontSize.test.ts` (726603f8) | 1 | 2 failed, 5 passed (red.log) |

검증: 위 4개 게이트를 d27512f5에서 fresh 재실행 EXIT 0, RED→GREEN, 변이 3건 FAIL 확인. 실렌더(시뮬레이터·에뮬레이터·Metro)·홈 402pt 실제 rowWidth 실측·Codex 리뷰는 하지 않음(Jarvis 담당).
위험·영향 범위: 경로 요약이 좁은 폭(360dp 3환승, fontScale 1.3 2환승 pill 경로 — 실제 홈 산곡→선릉 포함)에서 1행 → 2행(stacked)으로 바뀌어 카드 높이가 늘어남. ≤18 LineBadge 글자가 11→13px로 커짐(원 18 기준, fontScale 1.3에서 원을 거의 채움). 온보딩 경로 화면·환승 옵션의 14 배지가 18로 커져 행 높이가 소폭 증가할 수 있음.
되돌리는 법: `git revert <REPORT 커밋> d27512f5 726603f8` (또는 `git reset --hard ca90f492` — 미푸시 로컬 브랜치 한정). 1차 변경(a2a5b123 등)은 영향 없음.

사용 스킬: superpowers:verification-before-completion → 완료 주장 전 게이트 4종·변이 3건을 최종 커밋에서 fresh 재실행. TDD는 스킬 로드 없이 RED 커밋→GREEN 순서로 적용. react-native-development·test-automation 미로드(25분 상한).
테스트: minFontSize.test.ts 보강(RED 726603f8: 2 failed → GREEN d27512f5: 7 passed), RouteSummaryLayout decision table 신규, 기존 기대치 갱신(위 표).
기존 실패: 없음 (전체 jest EXIT 0).
선택: ★주석 줄도 검출(브리프 "토큰 자체" 그대로) — 설명 주석 1곳을 고쳐 맞춤.
확인 필요: RouteSummary.tsx의 기존 상대 경로 import(`./LineBadge`, `./RouteTimeline`)는 path-alias 규칙 위반이나 범위 밖이라 그대로 둠.

## 서브에이전트
분할 안 함 (브리프: 서브에이전트 분할 불필요).
