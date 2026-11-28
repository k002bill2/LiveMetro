# REPORT — dr-onboarding

상태: 5개 아트보드 모두 **부분 완료**(코드 반영·게이트 통과, 렌더 대조 미실시). 기준 커밋 3a248c40, 작업 커밋 378fbe73..4e34f6be(+이 REPORT 커밋).

## 아트보드별 상태
| # | 아트보드 | 상태 | 커밋 | 변경 파일 |
|---|---|---|---|---|
| 공용 | 진행 헤더 | 완료 | 378fbe73 | src/components/onboarding/OnbHeader.tsx (점 게이지 → 균등 4px 세그먼트 바, 44pt 버튼, 건너뛰기 13/700) |
| 10 | 환영 | 부분(렌더 미대조) | 0c1cab86, 88b021ec | WelcomeOnboardingScreen.tsx, WelcomeHero.tsx |
| 11 | 출퇴근 경로 | 부분(시간 카드는 공통 컴포넌트) | 0e597968, 6565e5aa | CommuteRouteScreen.tsx, CommuteTimeScreen.tsx, TransferRouteOption.tsx |
| 12 | 역 선택 | 부분(렌더 미대조) | d17c5144, 64d26460, 4e34f6be | OnboardingStationPickerScreen.tsx |
| 13 | 알림 권한 | 부분(렌더 미대조) | 5b139743, 88b021ec | NotificationPermissionScreen.tsx |
| 14 | 즐겨찾기 | 부분(렌더 미대조) | 73c73480, f964ae19 | FavoritesOnboardingScreen.tsx |

"부분"의 뜻: 디자인 HTML·PNG 기준으로 레이아웃·간격·타이포·색 위계를 토큰으로 맞췄지만, 시뮬레이터/웹 렌더를 기준 PNG와 나란히 대조하지는 못했다.

### 주요 변경
- 10 환영: 히어로 노선 라인 4개(2·1·3·5호선 색, 두께 6)·핀 64pt+bgBase 링(WelcomeHero에 선택 prop `ringColor` 추가), 가치 카드 3개 → 구분선 있는 그룹 카드 1개(아이콘 36pt), 개인정보 안내(bgSubtle)·CTA(48h) 하단 고정.
- 11 출퇴근 경로: 페이지 bgSubtlePage, 역 카드 bgBase r16 + 행 구분선, 아이콘 타일 → 12pt 점(출발 labelStrong / 도착 primaryNormal), 환승 게이트를 일반 카드 행으로, CTA 48h 그림자 제거. CommuteTimeScreen 동일 시각 언어(배경·eyebrow·제목·CTA).
- 12 역 선택: 활성 슬롯 카드(primaryBg+primaryNormal 테두리), 모드 칩·노선 탭(chip.dk: 선택 시 labelStrong 바탕, 노선색 점) hitSlop으로 44pt, 검색 48h, 목록 라벨 카드 밖, 선택 행 체크 아이콘, 하드코딩 rgba 구분선 → lineSubtle.
- 13 알림 권한: 미리보기 LinearGradient 제거 → bgSubtle 컨테이너 + bgBase 카드, 토글 3개 → 그룹 카드 1개(구분선, 36pt 아이콘), CTA·"다음에" 하단 고정(44pt).
- 14 즐겨찾기: 행을 bgBase 카드(r8·lineSubtle, 선택 시 2px primaryNormal), CTA를 ScrollView 밖 하단 footer로 이동(같은 핸들러·disabled·testID), 타이포 전부 typeStyle().

## 게이트 (통합 브랜치 4e34f6be, 메인이 직접 실행 — 로그: dev/active/dr-onboarding/logs/)
| 명령 | 결과 |
|---|---|
| `npx tsc --noEmit -p .` | EXIT=0 |
| `npx eslint --no-eslintrc -c .eslintrc.js <변경 9파일>` | EXIT=0 |
| `npx jest -c dev/active/dr-onboarding/logs/jest.worktree.config.js src/screens/onboarding/__tests__ src/components/onboarding/__tests__ --watchman=false --maxWorkers=2` | EXIT=0, 7 suites / 87 tests 통과 |
| `node scripts/lint-typography.cjs <변경 9파일>` | EXIT=0 (npm run lint:typography는 staged 파일만 보므로 파일 직접 지정) |
| `git diff --stat 3a248c40 -- src/services src/hooks src/models src/navigation src/styles src/components/common src/components/design App.tsx` | 비어 있음 |

- jest 환경: 중첩 worktree에 node_modules가 없어 `jest.config.js`의 `<rootDir>/node_modules/lucide-react-native` 매핑이 깨진다(코드 무관, 기존 상태). `logs/jest.worktree.config.js`는 기존 설정을 그대로 불러와 rootDir·lucide 경로만 상위 체크아웃으로 돌리는 shim이다. 서브에이전트는 임시 node_modules 심링크로 돌린 뒤 지웠다.
- 테스트 파일 수정: 없음.

## 통합 점검 (메인, 서브에이전트 결과 교차 확인)
- CTA: 10·11·13·14 모두 높이 48, radius r6(12px) — 일관.
- 페이지 배경: 디자인 10만 `lm white`(bgBase), 11~14는 page(회색). 12가 bgBase였던 것을 bgSubtlePage로 수정(4e34f6be).
- 하단 고정 CTA(10·13·14): react-native-safe-area-context SafeAreaView(기본 edges 전체)라 홈 인디케이터 inset 적용. 10·13 contentContainer flexGrow:1 확인.
- raw 수치: 새 스타일에 fontSize 11/12/13/15, gap 4/6, radius 2/5/11 등 raw 숫자가 남아 있다(디자인 13/15px 단계가 타입 토큰에 없음). 기존 src/screens에도 raw fontSize 239곳이 있는 관행이라 일괄 치환은 하지 않음 — 15/24·13/18 타입 토큰 추가 후 교체 후보(공통 변경 요청 2).

## 디자인에만 있는 요소(미구현)
- 공통: 디자인은 4단계(STEP n / 4), 코드는 5단계(Welcome→Route→Time→Notification→Favorites). 단계 수·STEP 문구·OnbHeader currentStep/totalSteps는 단계 진행 로직·카피라 유지.
- 10: 카피 차이(STEP 1 / 5, 리드 줄바꿈) 유지.
- 11: 리드 문단 "매일 같은 시간에…", 경로 화면 안 "출근 시간" 카드·"출근하는 요일" 원형 칩 7개(요일 데이터 없음, 시간은 CommuteTimeScreen 별도 단계), 시간 칩 5개(코드는 07:00~10:00 7개 — 데이터).
- 12: OnbHeader 진행바·건너뛰기(자체 헤더 사용), "STEP 2 / 4"·h1·섹션 h2(새 문구), 3슬롯 경로 카드·슬롯별 노선 배지, 최근 검색 칩(데이터 없음), 노선 탭 안 번호 배지(노선색 점으로 대체)·"노선 순" 힌트, 추천 행 라디오·"직행(환승 없음)" 옵션·거리/소요 보조 줄, 하단 고정 경로 요약+"다음 단계" 바.
- 13: "STEP 3 / 4" 라벨(새 문자열), 미리보기 수치 카피 차이 유지. 디자인에 없는 "다음에" 링크는 기존 동작이라 유지.
- 14: 화면 안 검색 입력(코드는 탭→모달), 선택 개수 aria-live, 문구 차이(전체 역 검색 등) 유지.

## 토큰 교체 후보 (dr-common2 통합 후 Jarvis 교체)
- accentText: CommuteRouteScreen.tsx:1119(eyebrow)·:1181(transferGateLabel), CommuteTimeScreen.tsx:79(eyebrow), WelcomeOnboardingScreen.tsx:126(stepEyebrow), NotificationPermissionScreen.tsx:291(추천 태그 → accentText/blue badge), OnboardingStationPickerScreen.tsx:284(체크)·:356(Sparkles)·:597(modeChipTextActive), FavoritesOnboardingScreen.tsx:300(eyebrow)·:338(선택 개수) — 현재 primaryNormal.
- vioBg/vioText: WelcomeOnboardingScreen.tsx:94 (기존 하드코딩 rgba 이관).
- warnBg/warnText: WelcomeOnboardingScreen.tsx:96, NotificationPermissionScreen.tsx:104, OnboardingStationPickerScreen.tsx:325·:531(환승 슬롯).
- negBg/negText: NotificationPermissionScreen.tsx:93.
- positiveBg/primaryBg: TransferRouteOption.tsx:80-81·:116-117 (기존 rgba).
- 페이지 배경 토큰(디자인 다크 --page #0F1115, 현재 bgSubtlePage #14191E): NotificationPermissionScreen.tsx:178, FavoritesOnboardingScreen.tsx:284.
- 비활성 채움: CommuteRouteScreen.tsx:1285 primaryDisabled rgba(기존).
- searchClear 바탕: OnboardingStationPickerScreen.tsx:629 rgba(기존).
- 15/13px 본문 타입 토큰 부재 → body2(16)/caption1(14) 근사: FavoritesOnboardingScreen.tsx:480·:493 등.
- shadow-card: NotificationPermissionScreen.tsx:401 (shadow.flat 덮어쓰기).
(줄 번호는 각 서브에이전트 커밋 시점 기준 — 체리픽 후에도 파일별 변경이 독립이라 동일.)

## 공통 변경 요청
1. `src/components/settings/TimePickerCard`(이 레인 쓰기 경로 밖): 디자인은 HH : MM 44px/800, 가운데 ":" 구분자, 균등폭 칩 한 줄, 카드 r16·패딩 16. 이 카드가 바뀌어야 아트보드 11 시간 영역이 맞는다.
2. 토큰 추가: accentText, warnBg/warnText, negBg/negText, vioBg/vioText, page 배경, 15/24·13/18 타입 단계 (dr-common2 진행 중).
3. 4단계 vs 5단계: 디자인은 4단계 진행바, 코드는 5단계. 단계 구조는 기능이라 유지 — 영환님/Jarvis 판단 필요.
4. 역 선택(12)에 OnbHeader 진행바를 쓰려면 이 화면 헤더 구조 변경 필요 — 같은 레인 범위지만 skip 동작이 생기므로 기능 변경이라 보류.

## 서브에이전트 결과
- A(10·13, worker, worktree agent-ac23c916): 커밋 3개 → 체리픽 0c1cab86·5b139743·88b021ec. 자체 게이트 EXIT=0.
- B(11, worker, worktree agent-a79f9169): 커밋 2개 → 0e597968·6565e5aa. 자체 게이트 EXIT=0.
- C(12, worker, worktree agent-af631fc1): 커밋 2개 → d17c5144·64d26460. 자체 게이트 EXIT=0.
- D(14, worker, worktree agent-a8e76df2): 커밋 2개 → 73c73480·f964ae19. 자체 게이트 EXIT=0.
- OnbHeader: 메인 직접(378fbe73). 통합 후 게이트는 메인이 재실행(위 표).

검증: 위 게이트 4종 + 금지 경로 diff 공백 확인을 통합 브랜치에서 fresh 실행. 미검증 — 시뮬레이터/웹 렌더를 기준 PNG(라이트·다크)와 나란히 대조하지 않음, 실기기 미확인.
위험·영향 범위: 온보딩 5화면 + 설정 "경로 편집"(EditCommuteRoute가 CommuteRouteScreen 재사용) 화면의 겉모습. 즐겨찾기·환영·알림 화면은 CTA를 하단 고정으로 옮겨 작은 화면에서 스크롤 영역이 줄어든다. 로직·문구·testID·접근성 라벨은 불변(테스트 87개 통과).
되돌리는 법: `git revert 378fbe73^..4e34f6be` 또는 브랜치를 33b2683a로 되돌림(`git reset --hard 33b2683a`, 미푸시 상태).
사용 스킬: superpowers:verification-before-completion → 최종 보고 전 게이트 4종·금지 경로 diff를 통합 HEAD에서 fresh 재실행(서브에이전트 보고를 그대로 믿지 않음). 그 외 스킬 미호출 — 서브에이전트 브리프에 COMMON 규칙 요약으로 대체.
테스트: 해당 없음 — 순수 시각 변경, 기존 87개 테스트 그대로 통과(red→green 대상 없음).
기존 실패: 중첩 worktree에서 기본 `npx jest`가 lucide-react-native 모듈 매핑 실패(Could not locate module) — 환경 문제, shim config로 우회.

## Jarvis 정리 항목
- 서브에이전트 worktree 4개와 브랜치가 남아 있음(직접 삭제하지 않음): .claude/worktrees/agent-ac23c916af6e8a157, agent-a79f916962791f441, agent-af631fc1a4b64c946, agent-a8e76df2f69942dc6 / 브랜치 worktree-agent-*. 커밋은 모두 이 브랜치에 체리픽 완료.
- 4단계(디자인) vs 5단계(코드) 결정 필요(공통 변경 요청 3).
