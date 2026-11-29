# REPORT — dr2-settings (영역 4: 설정·피드백·인증·온보딩 네이티브 갭)

상태: **완료(일부 제외·부분)** — 기준 86477c39(main), 브랜치 `design/dr2-settings`, 소스 마지막 커밋 1e216e75. push 안 함.

## 항목별 상태
### N (최우선)
| # | 항목 | 상태 | 위치·근거 |
|---|---|---|---|
| 22 | FeedbackScreen `<Switch>` trackColor | 완료 | `src/screens/feedback/FeedbackScreen.tsx` 진단 Switch에 SettingToggle과 같은 `trackColor{false:lineNormal,true:WANTED_TOKENS.blue[500]}`·`ios_backgroundColor`·thumb(labelOnColor). 테스트 red→green |
| 29 | SettingToggle 부제 한 글자 줄바꿈 | 완료 | `src/components/settings/SettingToggle.tsx` 부제 Text `lineBreakStrategyIOS="hangul-word"`. 테스트 red→green |

### 22 의견 보내기 (메인)
- 완료 · 칩 h36·padding 0 14·13/600(labelNormal, 선택 accentText 700) — QA 원문 「현재 40·16·14 → 3줄 줄바꿈」 해소 목적(렌더 미확인)
- 완료 · 섹션 제목 13/700 labelAlt
- 완료 · 메타 줄 「v1.0.0 ・ iPhone ・ iOS 18.x」 + 이메일 우측(marginLeft auto) 12/500 — 전송 payload(buildDiagnostics) 불변, 표시만
- 완료 · 미선택 별 lineNormal 채움 / 진단 아이콘 Info→FileText(타일 r10) / 비활성 CTA 글자·아이콘 labelDisabled(다크에서 활성처럼 보이던 문제)
- 카피 · 「어떤 점이 좋았나요, 아쉬웠나요?」, 「버전・기기・로그 (개인정보 제외)」 (하드코딩, 의미 동일)

### 26 설정 (메인)
- 부분 · 앱 정보 값 「버전 1.0.0」→「v1.0.0」 완료. **chevron은 미추가** — 이 행 `onPress={() => {}}`(no-op)라 chevron을 붙이면 이동 착시(의미 변화). 앱 정보 화면이 생기면 붙인다.
- 완료 · 하단 캡션 「LiveMetro 1.0.0」 12/600 labelAlt 가운데(`SettingsScreen.tsx` versionCaption)

### 27/29 출퇴근·알림 시간 (서브 B, logs/sub-B.md)
- 완료 · 27 TimePickerCard 좌우 16→20(s5) — 온보딩 CommuteTime도 같이 바뀜(의도)
- 완료 · 27 CommuteSettings 「출근하는 요일」 상단 24 (시간 카드 있을 때만 — 경로 섹션 하단 20과 겹쳐 44 되는 것 방지)
- 완료 · 27 iconTint: 출퇴근 알림 사용 primary(primaryBg/accentText), ML 예측 violet(violetBg/violetText)
- 완료 · 27 SettingPicker 아이콘 칸 r10, 선택값 행 우측 13/600 (사용처는 CommuteSettingsScreen 하나)
- 완료 · 27/29 HeaderSaveLabel paddingRight 16→4(s1). **실측 근거:** 현재 캡처 27·29 라이트·다크 4장 모두 「저장」 글자 끝→화면 끝 98px@3x = 32.7pt. 디자인 20pt. 32.7−16 = 16.7pt가 iOS 네이티브 헤더 자체 우측 inset → 남은 ≈3.3pt에 가장 가까운 토큰 s1(4) → 예상 ≈20.7pt. 터치 영역은 호출부 hitSlop 12로 44pt 유지
- 제외 · 27 SettingPicker 부제 「집/회사 근처에서 자동 알림」 — 기존 부제·prop 없음, `autoDepartureDetection`은 저장만 되고 실제 동작이 없어 문구가 사실 주장이 됨
- 완료 · 29 퇴근 배지 neutral
- 완료 · 29 NotificationTimeline 「일반」 구간 primaryBg→`WANTED_TOKENS.blue[100]`(디자인 --blue-100은 라이트·다크 같은 값, 기존 다크 primaryBg는 대비 소실), 구간 경계 2pt(bgBase 구분선 — absolute 밴드라 gap 불가), h36·r10은 기존 충족
- 완료 · 29 TimeFieldBox 읽기 전용 배경 bgSubtle→bgBase (PM 판단 항목: 편집 가능/읽기 전용이 이제 배경 같고 값 글자색으로만 구분)

### 30/33/34/36/37/38 (서브 C, logs/sub-C.md)
- 완료 · 30 「진동만」 Smartphone→Vibrate
- 완료 · 33 국기 이모지→「KO」「EN」 코드 칩 36×36 r10 12/800(장식, 스크린리더 숨김)
- 부분 · 33 「2개 언어」 hint 완료(`LANGUAGE_OPTIONS.length`, 가짜 데이터 없음). 「앱 표시 언어」는 i18n 요청(아래)
- 완료 · 34 ThemeModePreviewCard 링 라디오(미선택 2px lineNormal / 선택 6px primaryNormal)
- 완료 · 34 AccentColorSwatches 선택 링 bgBase 2px + labelStrong 바깥 4px
- 완료 · 34 ThemeSettings 보라 iconTint, Aperture→RefreshCw
- 완료 · 36 Help 검색창을 ScrollView 첫 요소로(검색 로직 불변). `keyboardShouldPersistTaps="handled"` 추가 — 검색창이 스크롤 안으로 들어가며 키보드 열린 상태에서 지우기 버튼이 두 번 탭 필요해지는 것 방지(부수효과: 키보드 열린 채 행 탭 시 바로 실행. 되돌리려면 이 prop만 삭제)
- 완료 · 37/38 note 앞 Mail 16(장식 숨김), row gap 8
- 완료 · 37/38 「앱 내 도움말」 밑줄 링크 → `navigation.navigate('Help')` — 근거: `src/navigation/SettingsNavigator.tsx:131` Help, :143·:148 PrivacyPolicy·TermsOfService 같은 스택

### 06/08/12/13 인증·온보딩 (서브 A, logs/sub-A.md)
- 제외 · 06 「처음이신가요? 회원가입」 — AuthScreen 안의 navigate는 `navigate('EmailLogin')` 하나뿐(`AuthScreen.tsx:279`). SignupStep1 navigate는 `EmailLoginScreen.tsx:251`에만 있음. BRIEF 조건(AuthScreen에 기존 핸들러가 있을 때만) 불충족 → 문구도 미추가
- 제외 · 08 SignupHeader onBack — SignupStep2는 로그인 후 스택의 첫 화면(`RootNavigator.tsx:293-306`), Step1은 로그인 전 스택이라 로그인 시 사라짐(`:263-272`) → Step1식 `canGoBack()` 방식은 항상 no-op 버튼. 기존 테스트 불변식 「never goBack to SignupStep1」(`SignupStep2Screen.test.tsx:12`)과 충돌
- 제외 · 08 「이미 계정이 있으신가요? 로그인」 — 로그인 후 스택에 로그인 화면 라우트 없음(연결하려면 로그아웃이라는 새 동작 필요)
- 완료 · 08 「비밀번호가 일치해요.」(기존 `passwordsMatch`일 때만, caption2·positiveText), CTA·accessibilityLabel 「동의하고 계속하기」→「가입하고 시작하기」. handleSubmit·canSubmit·입력 속성 불변(diff 확인)
- 완료 · 12 CommuteRoute 슬롯 36 원형 아이콘 타일(출발 Home 중립 / 환승 ArrowLeftRight cautionary / 도착 Building2 primary, 장식 숨김), 노선 배지 행 우측, 요약을 CTA 위 + 하단 바 bgBase·border-top lineSubtle, 하단 inset 보정. **설정 > 경로 편집도 같은 컴포넌트라 같이 바뀜**
- 완료 · 13 STEP 라벨 「STEP 4 / 5」 12/16 700 accentText. **근거:** `src/navigation/OnboardingNavigator.tsx:58-82`(Welcome→CommuteRoute→CommuteTime→NotificationPermission→Favorites), `NotificationPermissionScreen.tsx:182-183` `currentStep={4} totalSteps={5}`, 다른 단계 라벨 Welcome 「STEP 1 / 5」·CommuteRoute 「STEP 2 / 5」·CommuteTime 「STEP 3 / 5」·Favorites 「STEP 5 / 5」

## 제외 (Jarvis 결정)
- 35 위치 권한 카드 푸터 문구 — 제외(Jarvis 결정): 개인정보 사실 주장
- 09 SignupStep3 뒤로 버튼 — 제외(Jarvis 결정): 흐름 변경
- 33 자동·번역 옵션·6개 언어·헤더 저장, 36 카카오톡 상담 등 B 목록 — 제외(Jarvis 결정)

## i18n 변경 요청
- `languageSettings.title` · 현재 ko 「언어 설정」 / en 「Language」 · 디자인 원문 「앱 표시 언어」 (사용처 `LanguageSettingsScreen.tsx:56` 한 곳)

## 공통 변경 요청
- 29 「일반」 구간용 semantic 별칭(라이트·다크 모두 #D4E3FE). 현재 팔레트 `WANTED_TOKENS.blue[100]` 직접 사용

## 새로 연결한 버튼·링크
- 37/38 LegalDocumentScreen 「앱 내 도움말」 → 기존 `Help` 라우트(SettingsStack) `navigation.navigate('Help')`. 테스트: `navigates to the existing Help route when the 앱 내 도움말 link is pressed`(onPress 제거 시 FAIL→복원 PASS 확인), `exposes the link with a link role, label and a 44pt minimum height`. 44pt를 위해 안내문 카드 전체가 링크(이메일 글자는 원래 비활성 텍스트)
- 그 외 새 연결 없음(06·08 링크는 제외)

## 게이트 (통합 브랜치, fresh 실행, 로그는 logs/gate-*.log)
| 명령 | 결과 |
|---|---|
| `npx tsc --noEmit -p .` | EXIT=0 |
| `npx eslint --no-eslintrc -c .eslintrc.js --max-warnings 0 <변경 34파일>` | EXIT=0 |
| `node scripts/lint-typography.cjs <변경 소스 20파일>` | EXIT=0 |
| `npx jest src/components/settings src/screens/settings src/screens/feedback src/screens/auth src/screens/onboarding --watchman=false --maxWorkers=2` | EXIT=0 · 47 suites / 741 tests 통과 |
| `npx jest --findRelatedTests <변경 소스 20파일> --watchman=false --maxWorkers=2` (공유 컴포넌트 바깥 사용처 포함) | EXIT=0 · 29 suites / 522 tests 통과 |

## 테스트
- 추가(red→green): FeedbackScreen 스위치 트랙 토큰(trackColor 줄 제거 시 Received undefined로 FAIL → 복원 PASS), SettingToggle 부제 hangul-word(구현 전 FAIL → PASS), Legal 「앱 내 도움말」 navigate('Help')(서브 C가 red→green 확인)
- 추가(시각·문구): SignupStep2 일치 캡션·CTA 문구, STEP 4 / 5, CommuteRoute 하단 바 padding, Language KO/EN 칩·hint, ThemeModePreviewCard 라디오 테두리, AccentColorSwatches 링, Help 검색창 위치, Settings 캡션
- 갱신(문구·시각 단언만): Feedback 섹션 제목 문구·lucide mock(Info→FileText), Settings 「버전 1.0.0」→「v1.0.0」, HeaderSaveLabel paddingRight 16→4. 동작 단언 변경 0건
- mock 추가: lucide Mail·ArrowLeftRight, useNavigation, safe-area-context

## 서브에이전트 결과
- A(06·08·12·13, worker·worktree): 완료 — 커밋 4개 cherry-pick, 06·08 링크·08 onBack 제외(근거 위)
- B(27·29, worker·worktree): 완료 — 커밋 2개 cherry-pick, SettingPicker 부제 제외
- C(30·33·34·36·37/38, worker·worktree): 완료 — 커밋 5개 cherry-pick, 33 라벨은 i18n 요청
- 메인: N 2건·22·26 직접, 통합·게이트

## 확인 필요 (Jarvis)
- **08 SignupHeader onBack — BRIEF 명시 지시를 따르지 않음(제외).** Step1식 goBack은 로그인 후 스택에서 항상 no-op이고 기존 테스트 불변식과 충돌(근거 위). 결정 필요
- **36 `keyboardShouldPersistTaps="handled"` — 탭 동작 변화(COMMON 1 경계).** 키보드 열린 채 FAQ·문의 행 탭 시 이전엔 키보드만 닫혔고 이제 바로 실행. 원치 않으면 prop 삭제(대가: 지우기 버튼 2회 탭)
- E2E·문자열 셀렉터 점검: `rg`로 src 밖(node_modules·qa 입력 제외)에서 「동의하고 계속하기」「버전 1.0.0」「좋았/아쉬웠」「버전·기기·로그」 검색 → `dev/archive/page-by-page-design/page-by-page-design-tasks.md:231` 문서 1건(옛 작업 메모)뿐, e2e·wdio 스펙 히트 0
- LegalDocumentScreen 사용처: PrivacyPolicy·TermsOfService 모두 SettingsNavigator(:143·:148)에만 등록 — Settings 스택 밖 렌더 없음(`rg -n "PrivacyPolicy|TermsOfService|LegalDocumentScreen" src`)
- 29 「일반」 blue[100] 다크 대비: 이 밴드 위엔 글자가 없음(라벨은 bandSolid에만, `NotificationTimeline.tsx:165-185`), 범례 글자는 bgBase 카드 위 labelAlt → 텍스트 대비 영향 없음. 밴드 자체는 비텍스트 요소
- 서브에이전트 워크트리·브랜치 3개 잔존(삭제 안 함): `worktree-agent-a7665c89eb567f34a`(A)·`worktree-agent-a48ab67462beb6b2a`(B)·`worktree-agent-a7c9877838e97feeb`(C), 경로 `.claude/worktrees/agent-*`
- 37/38 → Help 반복 진입 시 Help가 스택에 쌓임(RN7 navigate=push). 원하면 `navigate('Help', undefined, { pop: true })`/`popTo`로 — BRIEF가 `navigate('Help')`로 지정해 유지
- 26 chevron — 앱 정보 화면이 없어 미추가
- 22 별점 라벨(디자인 1~5 「아쉬워요/그저 그래요/괜찮아요/좋아요/최고예요」)은 현재 매핑과 점수별 의미가 달라 미변경. 분류 부제 구분자 「・」는 `src/models/feedback.ts`(쓰기 경로 밖)라 미변경
- 08 CTA 「동의하고 계속하기」→「가입하고 시작하기」: 약관 동의 박스는 그대로이며 제출 조건 불변이지만, 문구에서 '동의' 함의가 빠짐 — Security 리뷰 시 함께 확인 권장

검증: 위 게이트 5종(tsc·eslint·typography·jest 대상 디렉터리·findRelatedTests) fresh EXIT=0, red→green 3건, 문자열 셀렉터·Legal 사용처·다크 대비 점검. **미검증:** iOS 시뮬레이터·실기기·Android 렌더(금지 범위 — 병합 후 Jarvis 네이티브 QA), HeaderSaveLabel 최종 20pt는 계산 예상치, Codex 교차 검증은 BRIEF 미요청으로 미실행
위험·영향 범위: 공유 컴포넌트 SettingToggle(모든 설정 토글 부제 줄바꿈)·TimePickerCard(온보딩 CommuteTime 포함)·SettingPicker·HeaderSaveLabel(헤더 저장 버튼 쓰는 설정 화면 전부)·CommuteRouteScreen(온보딩+설정 경로 편집)·NotificationTimeline. 인증은 SignupStep2 문구·캡션만. 틀리면 해당 화면 레이아웃·색 한정, 데이터·저장 경로 영향 없음
되돌리는 법: 아트보드별 커밋이라 `git revert <sha>` 단위로 롤백 — 소스 전체는 `git revert --no-edit 27b91e32..1e216e75`(REPORT·PROGRESS 문서 커밋 제외). 소스 커밋: 1c957468(29N) 17c4de6b(22) 55299b48(26) c75715bb(27) d88f191c(29) f082f2e0(08) 236c0c17·3adbd30f(12) fc28ae1f(13) d191ab69(30) 0db2fb85(33) d93956b8(34) d89bd644(36) 1e216e75(37/38)

사용 스킬:
- superpowers:verification-before-completion → 서브에이전트 보고를 그대로 믿지 않고 통합 브랜치에서 게이트 fresh 재실행, findRelatedTests로 공유 컴포넌트 바깥 사용처까지 확장, 인증 diff 직접 확인
- test-driven-development: 미호출(Skill 도구) — 절차는 규칙대로 직접 적용(실패 테스트 먼저, red→green 3건)
- react-native-development(프로젝트 라우팅): 미호출 — 디자인 토큰·접근성 규칙은 .claude/rules 항상-로드 규칙으로 적용
테스트: 위 「테스트」 절
기존 실패: 없음(대상 47 suites 전부 통과)
