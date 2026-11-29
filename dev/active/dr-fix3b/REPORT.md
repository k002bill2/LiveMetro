# REPORT — dr-fix3b: QA r3 시각 보정 B (설정·의견 보내기)

기준: `design/refresh-20261129` @ e4f330a9 → 브랜치 `design/dr-fix3b` (미푸시). 서브에이전트: 사용 안 함 — 항목이 작고(각 1–3파일) 30·34가 `src/components/settings`를 공유해 직접 순차 처리가 빨랐음.

## 항목별 상태

| # | 아트보드 | 상태 | 커밋 | 변경 |
|---|---|---|---|---|
| 1 | 27·29 헤더 「저장」 | 완료 | 57fc9a30 | 새 `src/components/settings/HeaderSaveLabel.tsx`(15px·700·`primaryNormal`·paddingRight 16). CommuteSettings는 focus effect 안 인라인 Text(17px·blue[500]·우측 4)만 `<HeaderSaveLabel />`로 교체 — `useFocusEffect`·`useCallback([])`·ref 구조·핸들러 불변. 라벨이 스스로 테마를 구독해 콜백 deps를 늘리지 않음(재등록 루프 주석 준수). NotificationTime은 `styles.headerSave` 제거 → 같은 컴포넌트, useLayoutEffect deps에서 `styles.headerSave`만 빠짐 |
| 2 | 30 소리 설정 | 완료 | 79006a52 (+cd7da7f1·1fb18722 테스트 타입/lint) | `SettingSection`에 optional `bare`(기본 false=기존 카드). 알림 방식 섹션에 `bare` + 그리드 padding 제거(카드가 페이지 여백 20에 정렬). `SettingToggle`에 optional `iconTint {bg,fg}`(생략=기존 중립). 이벤트별: 열차 도착=primaryBg/accentText, 지연 발생=negativeBg/negativeText, 실시간 제보=cautionaryBg/cautionaryText |
| 3 | 31 진동 패턴 시트 | 완료 | 711271ca | 닫기 TouchableOpacity에 `accessibilityRole="button"`·`accessibilityLabel="닫기"`. 44pt는 기존 `closeButton` 44×44 그대로 |
| 4 | 34 테마 | 완료 | 4555b86f | `AccentColorSwatches` 4열(셀 25%)·카드/그리드 분리·optional `footer`. 테마 화면의 안내 문구(문구 불변)를 `footer`로 넘겨 기존 `cardFooter`(회색 bgSubtle 푸터) 스타일 적용. 사용처가 없어진 `sectionCaption` 스타일 제거 |
| 5 | 28 지연 알림 | 완료 | 7d04d7dc | 「N분 이상 지연」 색 primaryNormal → labelAlt(굵기 700 유지) |
| 6 | 26 설정 | 완료 | 0ad6adc8 | 프로필 부제 `numberOfLines={1}`·`ellipsizeMode="tail"`(부모 `profileInfo` flex:1 확인) |
| 7 | 22 의견 보내기 | 완료 | 9d2669b9 | 분류 카드 = 36×36 r5 아이콘 타일 + 텍스트 행. lucide 선택: 버그=`Bug`, 제안=`Sparkles`, 정보 오류=`Database`, 기타=`MessageCircle`. 틴트 버그=negativeBg/negativeText, 제안=primaryBg/accentText, 정보=cautionaryBg/cautionaryText, 기타=bgSubtle/labelNeutral. 타일은 스크린리더에서 숨김(라벨은 카드 버튼의 기존 accessibilityLabel) |

## 게이트 (최종 fresh 재실행, 로그 `dev/active/dr-fix3b/logs/gate-*.log`)
- `npx tsc --noEmit -p . ; echo EXIT=$?` → **EXIT=0**
- `npx eslint --no-eslintrc -c .eslintrc.js --max-warnings 0 <변경 17파일> ; echo EXIT=$?` → **EXIT=0** (중간 1회 EXIT=1: 내 테스트의 `Array<T>` 경고 1건 → 1fb18722로 수정)
- `npx jest <settings 6개 화면 테스트> src/components/settings src/screens/feedback --watchman=false --maxWorkers=2 ; echo EXIT=$?` → **EXIT=0**, 25 suites / 353 tests passed
- `npm run --silent lint:typography ; echo EXIT=$?` → **EXIT=0**

## 커밋 주의
- 79006a52(항목 2) 단독 시점은 tsc 실패(테스트 타입 오류) — cd7da7f1에서 수정. 항목 2는 **79006a52 + cd7da7f1 + 1fb18722 세 커밋 묶음**으로만 cherry-pick/revert.
- 항목 1 테스트는 마지막 커밋(HeaderSaveLabel.test.tsx)에 추가.

## 디자인에만 있는 요소(미구현)
- 22: 상세 입력 안 「스크린샷 첨부」 칩(기능 없음).
- 30: 「진동만」 카드 아이콘이 기준(진동 글리프)과 다름 — 브리프 범위 밖이라 기존 아이콘 유지.

## 공통 변경 요청
- 없음(모든 변경이 쓰기 경로 안).

## 확인 필요
- 화면 렌더(웹 390px 라이트/다크)는 이 레인에서 보지 않았다 — 다음 QA 회차에서 27·29 저장 여백, 30 그리드 정렬, 34 4열 간격, 22 타일 확인 필요.
- 1번 헤더 우측 여백: 네이티브 스택이 headerRight에 자체 여백을 주는 플랫폼(iOS)에서는 16이 더해져 기준(20)보다 넓어질 수 있음(추정, 미측정).

테스트: HeaderSaveLabel 1건(15px·primaryNormal·우측 16) + 새 optional prop 단언 추가 — SettingSection `bare` 2건, SettingToggle `iconTint` 2건, AccentColorSwatches `footer` 1건, FeedbackScreen 틴트 1건. RED→GREEN: `bare` 분기를 지운 상태에서 `npx jest src/components/settings/__tests__/SettingSection.test.tsx` → EXIT=1(✕ renders children without the outer card when bare), 복원 후 EXIT=0(7 passed). FeedbackScreen 테스트는 lucide mock에 새 아이콘 이름 4개만 추가(기존 단언 불변).
기존 실패: 없음.
사용 스킬:
- superpowers:verification-before-completion → 최종 보고 전 게이트 4종을 fresh 재실행해 EXIT 값 재확인, 다크 대조 누락을 보완
- test-driven-development: 미로드 — 순수 스타일 변경이라 새 prop에 대해 테스트 추가 + SettingSection bare RED→GREEN만 수동 확인(사유: 판단, 시간 아님)

검증: 위 게이트 4종 EXIT=0(fresh). 기준 PNG 22·30·34 라이트/다크, 28 라이트를 Read로 대조: 다크 틴트 토큰(negativeText #FF8080·cautionaryText #FFC233·accentText #6FA8FF, bg는 반투명 틴트)이 다크 기준 PNG 타일 글리프 색 계열과 일치, 34 다크 기준도 푸터가 bgSubtle 회색 띠라 같은 `cardFooter` 스타일. 28 기준의 「5분 이상 지연」은 굵은 회색 → 700 유지가 맞음. 실행 안 함: 앱 렌더(웹·iOS·Android) 육안 확인.
위험·영향 범위: `SettingSection`·`SettingToggle`·`AccentColorSwatches`는 공유 settings 컴포넌트지만 새 prop은 optional이고 기본값=기존 모습. 단 AccentColorSwatches 4열·카드 구조 변경은 기본 동작 변경(사용처는 ThemeSettings 1곳뿐 — grep 확인). 헤더 저장 라벨이 잘못되면 27·29 헤더 표시만 영향(핸들러 불변).
되돌리는 법: 레인 전체는 `git revert --no-edit e4f330a9..HEAD`(미푸시, 또는 브랜치를 버리면 됨). 항목별: 1=57fc9a30(+테스트 커밋), 2=79006a52+cd7da7f1+1fb18722 묶음, 3=711271ca, 4=4555b86f, 5=7d04d7dc, 6=0ad6adc8, 7=9d2669b9.
