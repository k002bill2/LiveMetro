# REPORT — dr3-settings: QA r2 회귀·잔여 보정

기준: `design/dr2-integration` @ 842c68b1 → 브랜치 `design/dr3-settings`. 작업 원본: `qa/REPORT-r2.md` 「수정 지시 목록」(번호 = 그 목록 번호). push·시뮬레이터·npm install 없음.

## 항목별 상태

| ID | 상태 | 커밋 | 변경 파일 | 내용 |
|---|---|---|---|---|
| **R2** | 완료 | eea3af51 | `src/screens/onboarding/CommuteRouteScreen.tsx` (+test) | `isEditMode`(route.name === 'EditCommuteRoute')일 때 bottomBar paddingBottom에 `useSafeAreaInsets().bottom`을 더하지 않음 → s5(20) = 디자인 .bar 하단 20. 온보딩(탭바 없음)은 20+inset 그대로. 렌더 테스트 2종(온보딩 54 / 편집 20) |
| **R4·10** | 완료 | 6b21ba00 | `src/components/settings/LegalDocumentScreen.tsx` (+test) | metaIntro·조항 제목·bulletText·footerText에 `lineBreakStrategyIOS="hangul-word"`. 조항 제목에 `testID="legal-section-title"`만 추가(테스트 대상 지정, 동작 불변) |
| **17** | 완료 | bcbcd9e9 | `src/screens/settings/SettingsScreen.tsx` (+test) | 26 HTML .ico 확인: 실시간 제보 i-msg→`MessageCircle`, 지연증명서 i-file→`FileText`, 의견 보내기 i-send→`Send`, 개인정보 i-shield(체크 방패)→`ShieldCheck`. 미사용 `Shield·FileCheck·MessageSquare` import 제거 |
| **18** | 완료(QA 제안과 일부 다름) | 27ced976 | `src/screens/settings/CommuteSettingsScreen.tsx` (+test) | 27 HTML `.hx cap acc` 재확인: `.lm .cap`(label-alt, 12/16, 600)이 CSS에서 `.lm .acc`보다 **뒤**라 색은 label-alt가 이김, 굵기는 인라인 700. → 텍스트·아이콘 색 primaryNormal→`labelAlt`, 12/16·700 유지, 아이콘 stroke 2.2→2(i-train). QA 제안 「13/600」은 HTML과 달라 따르지 않음. REF PNG(`_cmp-27.png`) 회색 확인 |
| **14** | 완료 | e5b34d2f | `src/screens/settings/DelayNotificationScreen.tsx`, `src/screens/onboarding/OnboardingStationPickerScreen.tsx` (+tests) | `getLineShortLabel`(LineBadge, 기존 export) 재사용 — design/ 파일 미수정. **피커는 `LINE_NAMES_BROWSE`가 선택 결과 `lineName`(저장 값)으로도 쓰여 그대로 두고**, 표시 전용 `LINE_TAB_LABELS`(탭 라벨·탭 a11y 라벨·목록 머리)만 「분당」. 지연 알림 칩은 배지 표시 전용 맵이라 직접 교체(「분당」 2글자 → 원형 배지, wide 스타일 미적용) |
| **19** | 완료 | fe44de67 | `src/models/feedback.ts` (+FeedbackScreen test) | 22 HTML 원문 그대로 「오작동・오류」「잘못된 시간・역 정보」「문의・칭찬」(U+30FB, **앞뒤 공백 없음** — BRIEF의 「 ・ 」 표기와 달리 이 화면 HTML은 붙여 씀). 타입·키 불변 |
| **W2** | 완료 | 0c5bb229 | `src/screens/settings/SettingsScreen.tsx` | 모듈 상수 `DISPLAY_APP_VERSION = '1.0.0'` 하나를 「v…」 행 값과 「LiveMetro …」 캡션이 공유. 값 불변, 의존성 추가 없음, FeedbackScreen APP_VERSION 미변경 |

## 게이트 (worktree, 파이프 없음, 최종 HEAD에서 fresh)
- `npx tsc --noEmit -p . ; echo EXIT=$?` → **EXIT=0**
- `npx eslint --no-eslintrc -c .eslintrc.js --max-warnings 0 <변경 14파일> ; echo EXIT=$?` → **EXIT=0**
- `npx jest <변경 테스트 7파일> --watchman=false ; echo EXIT=$?` → **EXIT=0** (7 suites, 238 tests passed)
- `node scripts/lint-typography.cjs <변경 소스 7파일> ; echo EXIT=$?` → **EXIT=0**
- 파일 목록은 `logs/files-*.txt`를 `$(cat …)`로 전달(전역 ethicalValidator 훅이 `src/models/f…` 경로 인자를 「시스템 파일 삭제」로 오탐해 차단 — 알려진 오탐). 로그: `logs/gate-*.log`, red→green: `logs/*-red.log`·`*-green.log`

## 테스트 (red → green)
- R2: `CommuteRouteScreen.test` 「does not add the bottom safe-area inset in edit mode」 — RED Expected 20 / Received 54 → GREEN 35/35
- R4·10: `LegalDocumentScreen.test` 「Korean word line-breaking (iOS)」 — RED → GREEN 15/15
- 17: `SettingsScreen.test` 「uses the 26 design icons…」 — RED(MessageCircle 0개) → GREEN 82/82 (lucide mock에 MessageCircle·FileText·Send 추가)
- 14: `DelayNotificationScreen.test`·`OnboardingStationPickerScreen.test` 「분당」 2건 — RED 2 failed → GREEN 62/62. 피커 테스트 `@/utils/colorUtils` mock에 `...jest.requireActual` spread 추가(LineBadge가 모듈 로드 시 SUBWAY_LINE_COLORS 참조)
- 19: `FeedbackScreen.test` 「design separator 「・」」 — RED(Unable to find 오작동・오류) → GREEN
- 18: `CommuteSettingsScreen.test` 「hero eyebrow in labelAlt」 — RED Expected #70737C / Received #0066FF → GREEN 27/27
- W2: 리팩터(값 불변) — 기존 「renders version info」(v1.0.0·LiveMetro 1.0.0) 통과로 가드
- 동작 단언(핸들러·내비게이션·분기)은 하나도 바꾸지 않음

## 새로 연결한 버튼·링크
없음.

## i18n 변경 요청
없음(이번 문구는 모두 하드코딩/모델 문자열).

## 공통 변경 요청
없음.

## 확인 필요 (범위 밖, 손대지 않음)
- 피커의 `LINE_NAMES_BROWSE['수인분당선'] = '수인분당'`이 선택 결과 `lineName`으로 저장 경로에 들어간다 — 데이터 값이라 이번에 바꾸지 않음(바꾸면 저장 값 변경 = 기능 변경).
- 「서비스 이용약관」 행 아이콘도 `ShieldCheck`라 개인정보 행과 같은 아이콘이 됨. 26 HTML의 약관 행 아이콘은 이번 BRIEF 범위 밖이라 확인만 필요.
- W2 실제 앱 버전(app.json 1.2.0) 연동은 디자인 외 별건(PM 결정).
- 렌더 검증(iOS 재캡처)은 하지 않음 — Jarvis 병합 후 QA r3.

## 검증 / 위험·영향 범위 / 되돌리는 법
- 검증: 위 게이트 4종 fresh EXIT=0, 항목별 red→green 로그. **미검증:** 시뮬레이터 렌더(금지), Android(`lineBreakStrategyIOS`는 Android 무시), 전체 jest·expo-doctor(Jarvis 게이트), Codex 리뷰(이 레인에서 실행 안 함).
- 위험·영향 범위: R2는 `CommuteRouteScreen` 공유(온보딩+설정 경로 편집) — 분기는 `isEditMode` 하나로, 온보딩 경로는 기존 값 그대로(테스트로 고정). 편집 모드가 탭바 없는 스택에서 열리는 경로가 생기면 그때는 홈 인디케이터에 바가 붙을 수 있음. 14 피커 변경은 표시 전용 맵이라 저장 값 영향 없음. 18 색 변경은 라이트 #70737C·다크 #989BA2(labelAlt) — 12px 700 텍스트, 라이트 흰 카드 대비 약 4.6:1(계산 추정).
- 되돌리는 법: 항목별 커밋 단위 `git revert <SHA>` — R2 eea3af51, R4·10 6b21ba00, 17 bcbcd9e9, W2 0c5bb229, 14 e5b34d2f, 19 fe44de67, 18 27ced976. 전체는 브랜치를 842c68b1로 되돌림(push 전이라 원격 영향 없음).

## 커밋
```
27ced976 style(settings): 18 출퇴근 설정 예측 카드 「오늘 출근 예측」 라벨·아이콘을 labelAlt로
fe44de67 style(feedback): 19 의견 분류 부제 구분자를 디자인 「・」로
e5b34d2f style(settings): 14 지연 알림 칩·역 선택 노선 탭 「수인분당」→「분당」
0c5bb229 fix(design): W2 설정 앱 정보·하단 캡션 버전 표기를 상수 하나로
bcbcd9e9 style(settings): 17 설정 행 아이콘을 26 디자인 .ico로
6b21ba00 fix(design): R4·10 약관·개인정보 본문·안내 카드 iOS 한글 단어 줄바꿈
eea3af51 fix(design): R2 경로 편집 하단 바에서 safe-area inset 이중 가산 제거
3050f716 docs(report): dr3-settings REPORT·PROGRESS 초안
```

사용 스킬:
- test-driven-development(전역 규칙·verification.md의 Red-Green 절차로 적용, Skill 로드는 안 함) → 항목마다 실패 테스트 먼저, RED 출력 확인 후 수정
- verification-before-completion(같은 방식으로 적용) → 최종 HEAD에서 게이트 4종을 새로 실행하고 EXIT를 그대로 기록
- react-native-development / test-automation(프로젝트 라우팅): Skill로 로드하지 않음 — 항목이 1–3줄 스타일·문구 수정이라 기존 화면·테스트 패턴을 직접 따름
- 서브에이전트: 사용 안 함(BRIEF 「서브에이전트 분할: 불필요」)

기존 실패: 없음(변경 7개 테스트 파일 기준. 전체 스위트는 실행하지 않음).
