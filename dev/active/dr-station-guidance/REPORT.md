# REPORT — dr-station-guidance (역 상세 · 탑승 열차 선택 · 실시간 길안내)

## 아트보드별 상태
| # | 제목 | 상태 | 커밋 | 변경 파일 |
|---|---|---|---|---|
| 3 | 역 상세 (강남) | 거의 완료(시간표 방면 칩 미착수) | 60c8daa2, 13550692 | StationDetailScreen, StationDetailHeader, DirectionSegment(공용), ArrivalCard, ExitInfoGrid, StationTimetableSection, __tests__/ExitInfoGrid.test.tsx |
| 4 | 탑승 열차 선택 | 완료(코드 기준) | f49af27e, 6a34d016, 13550692(✨ 복원) | TrainSelectionScreen, SelectableTrainCard, guidance/TrainSelectSheet |
| 5 | 실시간 길안내 | 완료(코드 기준) | 60e50d67 | RouteGuidanceScreen, GuidanceNowCard, GuidanceHeader, GuidanceStepRow |

주요 변경 요약
- 3: 탑승 열차 선택·열차 위치 보기 버튼을 도착 카드 아래로 이동(핸들러·testID·a11y 동일), 헤더 배지 28·역명 700·44×44 아이콘 버튼, 방향 세그먼트 36높이/caption1, 도착 카드 첫 카드 2px 테두리(그림자 제거)·"곧 도착" 배지를 목적지 옆으로(0초 단독 표시 동작 유지), 출구 안내 2열 그리드(primaryBg/primaryNormal → 다크 대응), 섹션 제목 headline1·상단 32.
- 4: 역명 title3, 알림 행 종 아이콘 타일, 하단 CTA 세로 배치(요약 줄 + 전체 폭 48 버튼), 선택 카드 2px primary 테두리·라디오 링·카운트다운 위계, 혼잡도 막대 36·추천 칸 초록 테두리, 추천 칸 번호 대비 보정(labelStrong), 추천 배너 ✨ 이모지는 카피 불변 규칙으로 메인이 복원(13550692, 디자인의 체크 아이콘은 미구현 목록), TrainSelectSheet 행 카드형 r8 + 하드코딩 fontSize/radius → typeStyle·토큰.
- 5: Now 카드 호선색 띠 → 흰 카드 헤더(LineBadge 26 + labelStrong 제목 + 상태 pill), padding 20·r10, 헤더 ETA 위계(44/28), 단계 레일 green700 2px 연속선·진행 노드 primaryBg 링, 「전체 경로」 headline1.
- 하드코딩 `#FFFFFF` 버튼 글자 → `semantic.labelOnColor` (3·4).

## 게이트 (통합 HEAD 기준, 이 worktree에서 실행 — 로그: logs/)
| 게이트 | 결과 |
|---|---|
| `npx tsc --noEmit -p .` | EXIT=0 |
| `npx eslint --no-eslintrc -c .eslintrc.js <변경 14파일>` | EXIT=0 |
| `npm run --silent lint:typography` | EXIT=0 |
| `npx jest <6개 영역> --watchman=false --maxWorkers=2` (지정 명령 그대로) | EXIT=1 — 24 suites "Configuration error: Could not locate module lucide-react-native mapped as <rootDir>/node_modules/..." (중첩 worktree에 node_modules 없음, 환경 문제). 실행된 8 suites 100 tests 전부 통과 |
| `npx jest -c dev/active/dr-station-guidance/logs/jest.wt.config.js <같은 6개 영역> --watchman=false --maxWorkers=2` (lucide 매핑만 상위 node_modules로 바꾼 래퍼) | EXIT=0 — 32 suites passed, 526 passed, 1 skipped |
| 시간표 수정(13550692) 후 재실행 | tsc 0 / eslint(변경 15파일) 0 / lint:typography 0 / jest 래퍼 32 suites·526 pass |
| `git diff main -- src/services src/hooks src/models src/navigation` | 비어 있음 |
| 하드코딩 색 추가 grep (`^\+.*'#hex'\|rgba(`) | 0건 |
| a11y/testID 삭제 grep | 삭제 없음(testID 이동 1건, GuidanceNowCard countdown은 색만 변경) |
| ArrivalCard 「곧 도착」 조건 대조 | 기존: !showImminentOnly 분기 안에서 showImminentBadge → 신규: showImminentBadge && !showImminentOnly. 표시 조건 동일, 위치만 이동 |
| 카피 점검: `git diff 0ad1160 HEAD -- src` 한글 문자열 행 | 이동·스타일 인자 추가만, 문구 변경 없음 |

## 디자인에만 있는 요소(미구현)
- 3: 카드 부제 「10량 · 다음 역 ○○」(차량 수·다음 역), 「N번 칸이 가장 여유」 칸 강조, 혼잡도 범례 행, 시간표 첫차/막차 부제, 하단 탭바(화면 밖).
- 4: 커스텀 상단바(뒤로·가운데 타이틀·상단 "실시간" 배지), 역명 옆 「2호선 · 222」 메타 줄, 카드 부제의 혼잡 점·라벨과 「곧 도착 · 10량」 상태 줄, 칸 선택 후 「승강장 앞쪽/뒤쪽에서 기다리세요」 안내, 칸별 a11y 라벨 퍼센트.
- 4(추가): 추천 배너의 체크 아이콘(코드는 기존 ✨ 유지).
- 5: 헤더 「정시 운행」 상태·공유 버튼, 「빠른 하차 칸」/「현재 칸 혼잡도」 2열 정보, 「하차 1정거장 전 진동 알림」 스위치 카드, 하단 단일 「길안내 종료」 버튼 배치(기존 이전/다음 보정 GuidanceControls 유지).

## 공통 변경 요청
1. `src/styles/modernTheme.ts`: 긍정 상태 텍스트·배경 semantic 토큰(`positiveText`/`positiveBg`, 라이트·다크) 추가 — 디자인 `--pos-text`/`--pos-bg` 대응. 현재 statusPositive(#00BF40)는 흰 배경 글자 대비 4.5:1 미달이라 5는 중립 pill(bgSubtle+labelNeutral), 4는 `statusPositive + 1A` 알파로 근사.
2. `src/styles/modernTheme.ts`: 디자인 `--accent-text`(다크 #6FA8FF)와 다크 `--page`(#0F1115) 대응 토큰 부재 — 현재 primaryNormal / bgSubtlePage(#14191E) 사용.
3. 타입 스케일 이름 불일치: 디자인 body2=15/22 vs 코드 body2=16/24 등. 이번엔 px 기준으로 가장 가까운 토큰 선택. 32px·13px 대응 토큰 없음(title1 30·caption1 14 사용).
4. `jest.config.js`: lucide 매핑이 `<rootDir>/node_modules` 고정 → node_modules 없는 중첩 worktree에서 지정 jest 명령이 Configuration error로 실패. require.resolve 기반 매핑 권장.

## 남은 차이
- 3: 시간표 요일 탭 caption1·그리드 칩 r6/caption1 600/tabular-nums 반영(13550692). 방면 칩(DestinationChipRow)·시간대 행 배경 강조는 미착수. 코드에만 있는 상단 「역 상세정보」 제목·「열차 위치 보기」 버튼·시계 아이콘 유지.
- 4: 다크 페이지 배경·선택 카운트다운 색(토큰 부재), LIVE 배지 기존 위치·문구 유지.
- 5: 상태 pill 색(토큰 요청 1), 진행 노드 링은 border로 그려 디자인의 바깥 번짐과 약간 다름. GuidanceControls 미수정.
- 공통: DirectionSegment 변경은 TrainSelectionScreen·TrainPositionScreen의 방향 탭에도 반영됨(의도, 테스트 통과).

## 서브에이전트
| 이름 | 범위 | 결과 | 통합 |
|---|---|---|---|
| ab3 (worker, worktree agent-a08ada58c826c345a) | 아트보드 3 | 9b2fb8b 커밋, tsc/eslint/typography 0, jest 래퍼 0 | cherry-pick → 60c8daa2 |
| ab4 (worker, worktree agent-ade83526bbb39703c) | 아트보드 4 | 36fdbfd, 5afeedd 커밋, 게이트 동일 | cherry-pick → f49af27e, 6a34d016 |
| ab5 (worker, worktree agent-a83be1512561169c1) | 아트보드 5 | ac93e40 커밋, 게이트 동일 | cherry-pick → 60e50d67 |
충돌 없음(파일 소유 분리). 통합 후 게이트는 메인이 직접 재실행(위 표).

사용 스킬: react-native-development → 메인 시간표 수정 시 StyleSheet·토큰·a11y 체크리스트 적용. (서브에이전트는 브리프의 규칙 요약으로 작업)
서브에이전트 정리: ab3가 $TMPDIR에 만든 jest 래퍼 설정을 메인이 삭제(COMMON 12). 메인 래퍼는 logs/에 둠(무시 경로, 미커밋).
테스트: ExitInfoGrid.test.tsx 행 폭 단언 '100%'→'48%'(2열 그리드 전환에 따른 순수 레이아웃 값). 동작·텍스트 단언 변경 없음. red→green 해당 없음 — 시각 변경.
기존 실패: 지정 jest 명령의 lucide Configuration error(중첩 worktree node_modules 부재, 변경 전부터 존재하는 환경 문제).

검증: tsc·eslint·lint:typography EXIT=0, jest 래퍼 32 suites/526 pass, 기능 경로 diff 비어 있음, 카피 diff 없음. 미검증: 실제 렌더(시뮬레이터·웹) vs 기준 PNG 나란히 비교, Codex 리뷰(Jarvis 단계).
위험·영향 범위: 역 상세·탑승 열차 선택·실시간 길안내 화면과 TrainSelectSheet의 겉모습. DirectionSegment는 TrainPositionScreen 방향 탭에도 영향. ArrivalCard "곧 도착" 배지 위치 이동 — 0초 표시 분기는 테스트로 유지 확인.
되돌리는 법: `git revert 13550692 60e50d67 6a34d016 f49af27e 60c8daa2` (아트보드별로 개별 revert 가능), 또는 브랜치를 0ad1160으로 되돌림.
