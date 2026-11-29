# REPORT — dr3-home: QA r2 회귀·잔여 보정

기준: `design/dr2-integration` @ 842c68b1 → 브랜치 `design/dr3-home`. 작업 원본: `qa/REPORT-r2.md` 「수정 지시 목록」 R3·W1·13·8·15.
(사용자 프롬프트의 `qa-native/REPORT.md` 는 이 레인 폴더에 없음 — BRIEF가 지정한 `qa/REPORT-r2.md`·`qa/shots/` 사용. 기준 PNG 디렉터리 `artifact/ref/` 도 없어 `qa/shots/_cmp-03.png`(REF|r1|r2)와 `artifact/03-*.light.html` 값으로 대조)

## 항목별 상태
| ID | 상태 | 커밋 | 변경 |
|---|---|---|---|
| R3 | 완료 | b20f7cdf | `AlertsScreen.tsx`: 뒤로+제목 헤더 행을 `renderHeader(actions?)` 일반 함수로 묶어 로딩·에러·메인 세 분기가 공유(인라인 컴포넌트 아님 → 리마운트 없음). 액션 묶음(dev +, 모두 읽음, 휴지통)은 메인 분기만. 로딩·에러 분기 edges에 'top' 추가 |
| 13 | 완료 | 1648aee7 | ChevronLeft `labelStrong`→`labelNeutral` |
| W1 | 완료 | 894fd555 | `HomeScreen.tsx:584` `[station.lineId, ...(station.transfers ?? [])]` |
| 8 | 완료 | a13db028 | `StationDetailScreen.tsx` stateText 3곳(로딩·에러·빈 상태) `lineBreakStrategyIOS="hangul-word"` |
| 15 | 완료(브리프 범위) | b887b755 | `TimetableGrid`에 `header`/`footer` 슬롯(카드 안 렌더). `StationTimetableSection`: 카드 머리 행(LineBadge 20 + 방면 14/20 700 + 「현재 HH:MM」 12/16 600 tabular, padding 12 16, gap 8), 바닥 행(bgSubtle·top hairline·padding 2 8 2 16, 범례 swatch 10×10 r3 + 전체 시간표 보기 minHeight 44). 칩 1개 구조 변경 없음 |

선택: ★머리 행 「방면」 = 선택된 방면 칩 → 없으면 종착역이 1개일 때 그 역 → 둘 다 아니면 `directionToDisplay(direction, lineId)`(상행/하행·내선순환/외선순환)를 「방면」 없이 표시(사유: 종착역이 여럿인데 첫 종착역을 「OO 방면」으로 쓰면 사실 주장이 됨 — COMMON 2·3).
「현재 HH:MM」: 카드가 보일 때는 카드 머리 행에만, 카드가 없는 상태(로딩·에러·빈 시간표)에서는 기존처럼 제목 행에 — 항상 정확히 한 번.

### 15 남은 차이(브리프 범위 밖, 미변경)
- 토글 문구 「접기」 vs 디자인 「간단히 보기」, 토글 13/700 accentText vs 현재 label1 600 primaryNormal
- 범례: 디자인은 「지난 열차」 글자 자체 취소선·점/「00」 샘플 없음 — 기존 범례 구성 유지
- 시간 행 패딩(디자인 10 16, 시 라벨 폭 32) 미변경
- LineBadge size 20 글자 13px(디자인 .lb 11px) — `src/components/design/**` 쓰기 금지라 토큰 근사
- 칩 1개(노선+방면 칩 구조)는 PM 결정 대기 그대로

## 게이트 (최종, 이 worktree, HEAD b887b755)
- `npx tsc --noEmit -p . ; echo EXIT=$?` → TSC_EXIT=0 (`logs/final-tsc.log`)
- `npx eslint --no-eslintrc -c .eslintrc.js --max-warnings 0 <변경 8파일> ; echo EXIT=$?` → ESLINT_EXIT=0
- `npx jest src/screens/alerts src/screens/home src/screens/station src/components/station --watchman=false --maxWorkers=2 ; echo EXIT=$?` → JEST_EXIT=0, Suites 20/20, Tests 387 passed·24 skipped (`logs/final-jest.log`)
- `node scripts/lint-typography.cjs <변경 소스 6파일> ; echo EXIT=$?` → TYPO_EXIT=0

## i18n 변경 요청
없음 — 바꾼 문구 없음(새 문구 「OO 방면」은 하드코딩, translations.ts 미접촉).

## 공통 변경 요청
- (선택) `LineBadge` size 20에서 글자 11px 단계 — 현재 `fontSizeFor(20)`=13. 디자인 03 .lb(20px/11px)와 2px 차이. dr2-shell 소유.

## 새로 연결한 버튼·링크
- 알림 로딩·에러 상태의 「뒤로」(testID `alerts-back`) → 기존 `handleBack`(`navigation.goBack`). 새 핸들러·라우트 없음.

## 테스트
- R3: `AlertsScreen.test.tsx` describe.each 로딩·에러 × (뒤로·제목 존재 / goBack 1회) 4건. red: `logs/r3-red.log` 4 failed → green: `logs/r3-green.log` 44 passed
- W1: `HomeScreen.test.tsx` transfers 없는 주변 역 렌더. red: `logs/w1-red.log` 1 failed("Unable to find node on an unmounted component" = 크래시) → green: `logs/w1-green.log` 42 passed
- 15: `StationTimetableSection.test.tsx` 4건(단일 종착역 「잠실 방면」 / 다중 종착역 시 「상행」 폴백 / 「현재」 정확히 1회 / 범례·토글 모두 숨으면 바닥 행 없음). 신규 동작이라 red 단계 없음(구현 후 작성) — 기존 단언 수정 0
- 13·8: 순수 시각 변경, 테스트 추가 없음(기존 통과)

## 기존 실패
없음 — 수정 전 기준선 `logs/baseline-jest.log` 9 suites 통과(229 passed). StationTimetableSection의 act(...) console.error 경고는 기준선부터 있음.

## 확인 필요(범위 밖, 미변경)
- 렌더 미검증: 시뮬레이터 금지라 R3·15·8의 iOS 실제 렌더는 Jarvis 병합 후 r3 재캡처 필요(특히 15 카드 머리/바닥 행, 다크)

검증: 위 게이트 4종 EXIT=0, R3·W1 red→green 로그. 미검증 — iOS/Android 실제 렌더(시뮬레이터 금지), 전체 jest 스위트(변경 영역 4 디렉터리만 실행), Codex 리뷰 미실행(브리프 미요청).
위험·영향 범위: AlertsScreen 헤더 구조 변경 → 알림 화면 메인 분기 헤더 배치가 틀어질 수 있음(같은 JSX를 함수로 옮김). TimetableGrid header/footer 슬롯은 선택 prop이라 다른 소비처 영향 없음(현재 소비처 StationTimetableSection 하나). 시간표 카드 하단 배치가 틀리면 역 상세(03) 시간표 영역만 영향.
되돌리는 법: `git revert b887b755 a13db028 894fd555 1648aee7 b20f7cdf` (항목별 개별 revert 가능), 또는 브랜치를 842c68b1로.

사용 스킬:
- test-automation(프로젝트 로컬) → 테스트 파일 수정 전 로드, describe.each·waitFor 패턴과 기존 mock 재사용
- test-driven-development: R3·W1은 실패 테스트 먼저(red 로그) 후 수정. 별도 Skill 로드는 안 함 — 시간 절약, 절차만 적용
- verification-before-completion: 별도 로드 안 함 — 최종 게이트 fresh 실행 출력으로 대체
