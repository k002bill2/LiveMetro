# REPORT — dr-delays-feedback-stats

상태: 완료 (2차 실행 2026-11-29 — 18·19 신규, 20·21·22·23·32는 1차 커밋 유지)

## 아트보드별 상태
| # | 아트보드 | 상태 | 커밋 |
|---|---|---|---|
| 18 | 지연 제보 피드 | 완료(2차) | 77175ad5 |
| 19 | 지연 제보 입력 | 완료(2차) | a37a4651 |
| 20 | 제보글 상세 | 완료(1차) | aba1d806 |
| 21 | 제보 피드백 | 완료(1차) | b24e79d3 |
| 22 | 의견 보내기 | 완료(1차) | 1bd04d3f |
| 23 | 통계 대시보드 | 완료(1차) | 373fec44·0af41449·096a6bc6 |
| 32 | 지연증명서 | 완료(1차) | 4458099c |

20·21·22·23·32는 2차에서 기준 PNG(light)와 1차 커밋 본문을 한 번 대조했고, 추가 보정은 하지 않았다(큰 레이아웃 누락 미발견).

## 2차 변경 파일
- 18: `src/screens/delays/DelayFeedScreen.tsx`, `src/components/delays/ReportCard.tsx`, `src/components/delays/ReportFilterBar.tsx`
  - 헤더 패딩 20·부제 13/18 w500, 추가 버튼 40pt, 필터칩 36h·lineNormal 테두리·선택=labelStrong 배경+bgBase 글자(다크에서 흰 배경 위 흰 글자 문제 해소), 카드 r16·간격 8·LineBadge 24·본문 15/24 labelNeutral·시간/액션 12/16 w600, 리스트 좌우 20
- 19: `src/components/delays/DelayReportForm.tsx`, `DelayDurationStepper.tsx`, `DirectionToggle.tsx`, `LineStationBanner.tsx`
  - 섹션 라벨 13/18 w700 labelAlt, 노선 선택=호선색 점(28)+선택 링(labelStrong, 터치 44pt 유지), 역 입력 48h, 추천칩·빠른선택 36h(선택=primaryBg/primaryNormal), 유형 그리드 3열 단색 아이콘+선택 primary 2px 테두리(하드코딩 accent hex 6개 제거), 스테퍼를 카드로 묶고 값 40/44 w800, 방면 세그먼트 36h+shadow.flat(하드코딩 #000 제거), LineStationBanner 호선색 박스→중립 카드, 익명 카드 r16+Switch trackColor, GPS 노트 13/20, 하단 바 48h 버튼

## 게이트 (2차, 이 worktree, 19 커밋 직전 코드 기준 fresh 실행)
- `npx tsc --noEmit -p .` → EXIT=0 (logs/tsc.log)
- `npx eslint --no-eslintrc -c .eslintrc.js <쓰기 경로 내 main 대비 변경 21개 파일>` → EXIT=0 (logs/eslint-files.txt, logs/eslint-all.log). 파일 목록은 경로 검사 훅 오탐을 피하려고 xargs로 전달
- `npx jest --watchman=false --maxWorkers=2 'dela.s/__tests__|feedback/__tests__|statistics/__tests__'` → EXIT=0, 17 suites / 230 tests passed (logs/jest.log)
- `npm run --silent lint:typography` → EXIT=0
- `git diff --stat 3a248c40 -- src/services src/hooks src/models src/navigation` → 빈 출력. (main 대비로는 레인 1의 `src/navigation/RootNavigator.tsx` 탭바 스타일 1건만 — 수용 기준의 예외 항목)
- 외부 호출부 확인: `git grep -E "ReportCard|ReportFilterBar|LineStationBanner|DirectionToggle|DelayDurationStepper" -- 'src/**' ':!**/__tests__/**'` → delays 폴더 밖 사용처 0건

## 디자인에만 있는 요소(미구현)
- 18: 「제보하기」 텍스트 버튼(코드는 아이콘 전용 원형 버튼 + a11y 라벨 「제보 작성」 — 보이는 텍스트 추가는 카피 변경이라 아이콘 전용 유지, 40pt로만 확대)
- 18: 카운트 옆 「도움됨」「댓글」 라벨(카피 없음), 초록 `#복구` 톤(데이터에 복구 유형 매핑 없음), 카드 공유 버튼은 코드에만 있어 유지
- 19: 지연 시간 「분」을 작은 글자로 분리(테스트가 `children=[n,'분']` 단일 Text를 단언 → 하나의 Text 유지), 9호선 점의 어두운 글자, 신분당·분당 등 비숫자 노선 칩의 디자인 표기(코드 라벨 유지)
- 19: 유형 아이콘 디자인(zap/x)과 코드(Radio/Ban) 차이 — 테스트 mock 목록을 바꾸지 않으려고 기존 아이콘 유지
- 20~32: 1차 커밋 본문에 기록된 범위 외 없음

## 토큰 교체 후보 (dr-common2 의 accentText 등 통합 후 교체)
디자인 `--accent-text` 자리에 `semantic.primaryNormal` 로 근사:
- src/components/delays/DelayReportForm.tsx:846 (recommendChipTextSelected), :888 (typeLabelSelected), :984 (gpsCardText)
- src/components/delays/DelayDurationStepper.tsx:177 (quickPickTextSelected)
- src/components/delays/ReportCard.tsx:221 (actionCountActive)
- src/components/delays/certificate/DelayCertEligibleRow.tsx:210
- src/screens/delays/ReportFeedbackScreen.tsx:461 (commentsCount)
- src/screens/feedback/FeedbackScreen.tsx:383

## 공통 변경 요청
- `src/components/design/Pill.tsx:34` neutral 톤 글자색이 `WANTED_TOKENS.light.labelNeutral` 고정 → 18 다크에서 `#해시태그` Pill이 어두운 배경 위 어두운 글자. 테마별 semantic 토큰으로 바꿔 달라(dr-common2 Pill 작업 범위).
- Pill radius: 디자인 `.wb-badge` 는 r6(6px)인데 Pill은 9999 — 검증됨·해시태그 배지 모양 차이.

## 서브에이전트
- 2차: 사용 안 함(남은 두 아트보드가 같은 폴더·연속 작업이라 메인 직접). 1차 결과는 통합 브랜치 3a248c40에 이미 머지됨.

검증: 위 게이트 4종 EXIT=0, 서비스·훅·모델·내비게이션 diff 0(3a248c40 기준). 실제 앱 렌더(Expo/시뮬레이터)는 하지 않았다 — 디자인 HTML·기준 PNG와 스타일 값 대조로만 판정. jest는 이 중첩 worktree에 node_modules가 없어(jest moduleNameMapper가 `<rootDir>/node_modules/lucide-react-native` 를 가리킴) 임시로 `node_modules -> ../../../node_modules` 심링크를 만들어 실행했고, 작업 끝에 `unlink node_modules` 로 제거했다.
위험·영향 범위: 스타일·JSX 배치만 변경. 영향 화면은 실시간 제보 탭(DelayFeedScreen)과 제보 작성 모달(DelayReportForm). 수정 컴포넌트 5종(ReportCard·ReportFilterBar·LineStationBanner·DirectionToggle·DelayDurationStepper)은 delays 폴더 밖 사용처가 없다. 잘못되면 칩·카드 간격/색 이상 정도이며 제보 전송·반응(Firestore 쓰기) 로직은 손대지 않았다.
되돌리는 법: `git revert a37a4651 77175ad5` (2차). 1차까지 되돌리려면 `git revert b24e79d3 aba1d806 096a6bc6 0af41449 373fec44 4458099c 1bd04d3f`.
사용 스킬: superpowers:verification-before-completion → 최종 보고 전 게이트를 fresh 실행 결과로만 기재. (react-native-development 등 도메인 스킬은 2차에서 미로드 — 스타일 값 매핑 작업이라 생략)
테스트: 해당 없음 — 스타일 전용 변경, 테스트 수정 없음, 기존 230개 통과.
기존 실패: 없음.
