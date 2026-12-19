# congestion-ui-fix — REPORT (2026-12-19)

판정: 완료. D1·D2·D3·D4·D5·D6 반영, after 캡처 3장 생성. 커밋 4개(로컬, push 안 함).

## 커밋
- CP1 `d4fcb0c3` fix(congestion): 칸 값 단위 없는 숫자·단위 캡션 1회·정보 없음 빈 트랙 (QA D1·D6)
- CP2 `6f2699c8` fix(congestion): 실시간 첫 응답 기준 로딩·제보 폴백 등급명·미측정 칸 전체 등급 제외 (QA D2·D3·D4·D5)
- CP3 `24197a1e` fix(congestion): 열차 전환 시 이전 실시간 상태 1프레임 노출 제거·폴백 툴팁 % 제거 (QA D2·D3 보완) — advisor 검토 반영
- REPORT `f772ecd6` + 이 갱신 커밋
- BASE(이번 레인 시작점) `f35cd687`

## 결함별 반영
| 결함 | 변경 | 테스트(RED→GREEN) | 실측 |
|---|---|---|---|
| D1 P1 10량 % 잘림 | 칸 값 = 단위 없는 숫자(`carBarValueText`, 공통 헬퍼 `src/utils/congestionDisplay.ts`). "%"는 실시간 캡션에 1회("… · 단위 %"). 막대 행 간격 4/3 → 2(두 카드 통일). 폰트 MIN_FONT_SIZE 유지, 신규 토큰 없음, adjustsFontSizeToFit 미사용 | congestionDisplay.test "bare integer", congestionBars.realtime.test "10량 … 145" | 390px DOM: 10량 열 폭 SelectableTrainCard 30.4px·ArrivalCard 30.6px, "145" scrollWidth=clientWidth=30/28 (말줄임 없음), "12" 20/19. 8량 열 38.5~38.8px. 캡션 1줄(h 21, sw=cw 322~324). 문서 가로 넘침 없음(docW 390) |
| D2 P2 로딩 기준 | `useRealtimeTrainCongestion` → `{summary, loading}`(첫 응답/실패 전까지 true, 폴링 불가면 false). `useCongestion`이 `realtimeLoading` 노출. 두 화면 `showEmptyCongestion = congestionEnabled && !realtimeLoading` (Firestore loading 미사용). (CP3) 결과를 열차 키(line|train|direction)와 함께 저장하고 렌더 중 파생 → 열차 전환 첫 렌더부터 loading=true·이전 막대 미노출 | useCongestion.realtime.test D2 4건(Firestore 먼저 응답·Firestore 무응답·폴링 불가·열차 전환 매 렌더 기록), TrainSelection (c)/(b), StationDetailScreen.congestion (c)/(b) | 캡처 05-c(로딩=빈 행 숨김) |
| D3 P3 폴백 % | (CP3) ArrivalCard 길게 누르기 툴팁도 "N호차 · 여유 · 이용자 제보". rate 없는 칸 `CarBar.reportedLevelName`(getCongestionLevelName 재사용) → 값 텍스트 등급명(2줄 허용), 라벨 "N호차 여유(이용자 제보)", 추천 라벨도 % 없음 | congestionDisplay.test D3 3건, congestionBars.realtime.test D3 | 캡처 05-e: 보통/혼잡/매우 혼잡/여유, 라벨 DOM 확인 |
| D4 P3 전체 등급 | `toTrainCongestionSummary`: rate 0 칸은 cars에 남기고 overall 계산에서 제외, 측정 칸 0개면 null | realtimeCongestionService.test D4 2건 | — |
| D5 테스트 공백 | `StationDetailScreen.congestion.test.tsx` 신규: 비지원(8호선) autoSubscribe:false + 행 없음 | (a)는 기존 동작 커버 테스트라 처음부터 PASS(공백 메움 목적) | — |
| D6 P3 정보 없음 | null 칸 채움 높이 100% → 0%(빈 트랙) + "–" | congestionBars.realtime.test D6 (ArrivalCard 6호차, Selectable 10호차) | 캡처 02/04/05 6·8호차 빈 트랙 |
| D7 | 범위 밖(브리프) | — | 열 폭 30~39px, 44pt 미달 그대로 |

RED/GREEN 로그: `dev/active/congestion-ui-fix/logs/cp1-red.log`(6 failed) → `cp1-green.log`(24 passed), `cp2-red.log`(13 failed) → `cp2-green.log`, `cp3-red.log`(2 failed: 툴팁 %, 열차 전환) → `cp3-green.log`(61 passed), 최종 `final-jest.log`.

## 캡처 (390×844 @2x, ego-browser CDP, Expo web 하니스) — 파일은 gitignored, 로컬 worktree에만 존재(커밋 안 됨)
- `dev/active/congestion-ui-fix/captures/after-02-station-detail.png` — 7호선 8량 첫 카드(S7388 값), 두 번째 카드 막대 없음
- `dev/active/congestion-ui-fix/captures/after-04-train-selection.png` — 선택 카드 ★3번, 6·8호차 빈 트랙
- `dev/active/congestion-ui-fix/captures/after-05-states.png` — 05-a 비지원 / b 없음 / c 로딩 / d 8량·10량(145 포함, 두 카드) / e 폴백 (뷰포트 2700 높이로 촬영)
- DOM 실측 원본: `captures/dom-measure.json`
- 방법: 임시 `src/QaCongestionHarnessTmp.tsx`(fixture 값 인라인) + `index.js` 진입점 교체, `CI=1 npx expo start --web --offline --port 19106`(샌드박스 밖). `page.screenshot` 대신 `Page.setWebLifecycleState active` 후 `Page.captureScreenshot`. 종료 후 하니스 삭제·`git checkout -- index.js`·Expo 중지(19106 응답 000)·`git status --short` 빈 출력 확인.

## 확인 필요
1. 10량 "145" 여유가 0.4px(열 30.4 vs 텍스트 30, iOS 15pt 기준). 1000% 같은 4자리나 큰 글자 접근성 배율에선 말줄임될 수 있음. 실 API rate 최댓값 분포 확인 권장. Android는 MIN_FONT_SIZE 14라 여유가 더 있음.
2. 단위 "%"를 캡션 끝("· 단위 %")에 둠 — 문구 톤은 디자인 확인 필요.
3. 폴백 등급명 "매우 혼잡"은 10량 폭에서는 2줄로 감김(numberOfLines 2). 폴백 10량은 렌더하지 않음.
4. (해소, CP3) 열차 전환 직후 1프레임 이전 열차 막대/빈 행 노출 → 키 기반 파생으로 제거.
5. 숫자 배열 `carCongestion=` 경로(캡션 없음 → "%" 표기 없음)의 프로덕션 호출부: `rg -n "carCongestion=" src` 결과 테스트 파일만(ArrivalCard.test·SelectableTrainCard.test), 프로덕션 0건.

## 검증
검증: 다음 명령 fresh 실행.
- `npx jest src/screens/station src/components src/hooks src/services/congestion src/utils src/models src/styles/__tests__ --watchman=false --maxWorkers=2` (HEAD 24197a1e, 파이프 없이) → exit 0, Test Suites: 226 passed, 226 total / Tests:       3135 passed, 3135 total
- `npm run type-check` → exit 0
- `npx eslint --no-eslintrc -c .eslintrc.js <f35cd687 이후 변경 ts/tsx 14개> --max-warnings 0` → exit 0
- 주의: CP1 커밋 직전 tsc·eslint는 `| tail` 뒤라 exit 판정이 무효였음 → 이후 파이프 없는 실행(위)으로 재확인. 캡처는 CP3 이전 코드(표시 로직 동일, 훅·툴팁만 변경)
- 렌더: 위 캡처 3장 + DOM 실측. 미검증: 실기기(iOS/Android)·다크 테마·큰 글자 배율·실 API·전체 화면(StationDetail/TrainSelection) 웹 렌더·전체 jest(브리프 범위 밖 디렉터리).
위험·영향 범위: ArrivalCard·SelectableTrainCard 막대 행(간격 2, 값 텍스트 형식), 실시간 캡션 문구, useCongestion 반환 필드 추가(realtimeLoading)·useRealtimeTrainCongestion 반환 형태 변경(호출부는 useCongestion.ts 2곳뿐), 실시간 전체 등급(rate 0 제외 → 헤더 등급이 올라갈 수 있음, 전 칸 0이면 실시간 null → 크라우드 폴백/빈 행).
되돌리는 법: `git revert 24197a1e 6f2699c8 d4fcb0c3` (또는 브랜치를 `f35cd687`로 되돌림).

사용 스킬:
- superpowers:test-driven-development → CP1·CP2 모두 실패 테스트 먼저 작성·RED 로그 확보 후 구현
- react-native-development → 테마 토큰·StyleSheet·접근성 라벨 유지 체크
- ego-browser(CLI 가이드 v2.3.1) → 390×844 @2x 캡처·DOM 실측
- superpowers:verification-before-completion → 최종 게이트를 파이프 없이 재실행해 exit code 직접 확인
테스트: congestionDisplay.test(+5), congestionBars.realtime.test(+4, 1 수정), useCongestion.realtime.test(+4), realtimeCongestionService.test(+2), TrainSelectionScreen.congestionDisabled.test(1 수정 +1), StationDetailScreen.congestion.test(신규 3). RED→GREEN 로그 위 참조.
기존 실패: 없음 (브리프 jest 범위 전부 통과)
서브에이전트: 사용 안 함 — 표시·훅 파일이 겹쳐 순차, 캡처는 구현 후 단일 흐름.
선택: ★단위 없는 숫자 + 캡션 "단위 %" 1회(브리프 권장안), 간격 축소로 폭 확보(adjustsFontSizeToFit 미사용).
