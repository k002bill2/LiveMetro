# REPORT — min-font-15-p3

## 커밋
- `ba31fc62` test(ui): RED — 타임라인 라벨 배치 테스트 6건 + 가드 camelCase fixture
- `6bb115f0` fix(ui): 구현(5개 항목)
- (이 REPORT 커밋)

## RED → GREEN
- RED (`ba31fc62`, logs/red.log): `npx jest minFontSize.test.ts NotificationTimeline.test.tsx` → **Tests: 7 failed, 16 passed** (timelineLabelPlacement/outsideLabelLeft/TIMELINE_LABEL_MIN_WIDTH 미정의 6건 + `hasSubMinFontConstant('const bodyFontSize = 13;')` false 1건)
- GREEN (`6bb115f0`): 같은 명령 → **Tests: 23 passed**
- 가드 RED는 변이 커밋 없이 테스트 내부 fixture 문자열로 검증(브리프 지시).

## 변경 표
| 파일:행 | 이전 → 이후 | 이유 |
|---|---|---|
| src/components/settings/NotificationTimeline.tsx:84-104 | (없음) → `TIMELINE_LABEL_MIN_WIDTH = 2·15+2·4 = 38`, 순수 함수 `timelineLabelPlacement(bandPx, trackPx)`·`outsideLabelLeft(centerPx, trackPx)` | 폭 판정을 순수 함수로 분리(단위 테스트) |
| NotificationTimeline.tsx 출근/퇴근 띠 | 라벨 항상 띠 안 → 띠 폭 ≥ 38dp일 때만 띠 안 | 짧은 구간에서 라벨 잘림/꽉 참 해소. 글자 15px 유지 |
| NotificationTimeline.tsx 트랙 아래 | (없음) → `outsideLabelRow`(minHeight 20, marginTop s1)에 띠 중앙 정렬·트랙 내 clamp된 라벨(testID `timeline-label-<morning|evening>-outside`) | 좁은 띠의 라벨을 띠 아래 바깥에 표시. 바깥 라벨 색은 카드 배경 위라 흰색(labelOnColor) 대신 띠 색과 같은 `primaryNormal`(새 스타일, 기존 색 변경 아님) |
| src/components/station/ExitInfoSection.tsx:234 | categoryIcon `width: 20` → `width: 24, textAlign: 'center'` | 15px 아이콘 글리프 잘림 방지 |
| src/screens/auth/SignupStep3Screen.tsx:509 verifyPill | `height: 24` → `minHeight: 24` | 시스템 글자 확대 시 잘림 방지 |
| src/components/route/AlternativeRouteCard.tsx:346 recommendedBadge | `height: 24` → `minHeight: 24` | 동일 |
| src/components/route/RouteCard.tsx:322 tag | `height: 24` → `minHeight: 24` | 동일 |
| (확장) src/components/design/MLHeroCard.tsx:480 editLinkInline | `height: 24` → `minHeight: 24` | 15px 링크 텍스트 담음. 기본 배율에선 동일 레이아웃 |
| (확장) src/components/settings/LegalDocumentScreen.tsx:251 tocBadge | `height: 24` → `minHeight: 24` (width 24 유지) | tocBadgeText 15px |
| (확장) src/screens/onboarding/OnboardingStationPickerScreen.tsx:783 recommendBadge | `height: 22` → `minHeight: 22` (width 22 유지) | recommendBadgeText 15px |
| (확장) src/screens/station/StationNavigatorScreen.tsx:608 directionIndicator | `height: 24` → `minHeight: 24` (width 24 유지) | directionText(↑/↓) Text 담음 |
| src/styles/__tests__/minFontSize.test.ts:38-50 | 상수 규칙이 SCREAMING_CASE `FONT`만 → + 이름에 font·size 동시 포함(대소문자 무관) | `const bodyFontSize = 13` 류 우회 차단. fixture: bodyFontSize 13·labelFontSize: number 14·fontsizeSmall 12 = FAIL / bodyFontSize 15·iconSize 12·fontWeight 7 = 통과 |
| src/navigation/RootNavigator.tsx:173 | 주석 `caption2 label line (16pt) = 44pt` → `(20pt) = 48pt` | caption2 lh 20 (modernTheme.ts:409) |
| src/components/design/__tests__/RouteSummary.test.tsx:136·190·206·222 | 주석 계산 128/104/70/57(및 중간값 36·46·60·33·47) → 133/111/77/62(41·53·67·38·52) | 단언값과 일치하도록. 단언은 변경 없음 |

### 3번 확장 조사 (고정 height ≤ 24, src, 테스트 제외)
`grep -rnE "^\s+height:\s*(1[0-9]|2[0-4]),?$" src` 결과 중 18~24 후보 22건 검토. Text를 담은 4건만 위 표처럼 변경. 나머지는 Text 없음(라디오·체크박스 원형, 노드 점, 진동 막대, 스켈레톤, 아이콘 래퍼 pinWrap·searchClear·FaceID glyphFrame, 세로 구분선 stationLine) → 미변경.

## EXIT 표 (logs/는 dev/active/min-font-15-p3/logs/)
| 명령 | EXIT | 결과 |
|---|---|---|
| `npx tsc --noEmit` | 0 | 출력 없음 (logs/tsc.log) |
| `npx eslint --no-eslintrc -c .eslintrc.js <변경 13파일> --max-warnings 0` | 0 | 출력 없음 (logs/eslint.log) |
| `CI=1 npx jest --watchman=false --silent --maxWorkers=2` (전체) | 0 | Suites 428 passed/1 skipped, Tests 7936 passed/25 skipped (logs/jest.log) |
| `npm run lint:typography:audit` | 0 | 위반 없음 (logs/typography.log) |

검증: 위 4종 fresh 실행 EXIT=0, RED(7 failed)→GREEN(23 passed). 실렌더(시뮬레이터·기기)·시스템 글자 확대 실측은 미검증 — 브리프상 Jarvis 담당. Codex 리뷰 미실행(브리프 미요구·시간 예산).
위험·영향 범위: 알림 설정 타임라인 — 일반 폰 폭(트랙 ~335dp)에선 2시간 출근 띠(~28dp)가 38dp 미만이라 **출근 라벨이 항상 트랙 아래로 이동**하고 그 행(약 20dp+4dp)만큼 카드가 길어짐. 3시간 퇴근 띠(~42dp)는 띠 안 유지. 바깥 라벨 색 primaryNormal 대비(라이트·다크) 실렌더 확인 필요. minHeight 전환 7곳은 기본 배율에서 레이아웃 동일, 확대 시 세로로 늘어남(정사각 배지 3곳은 세로로 긴 모양이 될 수 있음). 가드 강화는 font+size 이름의 15 미만 상수를 신규로 FAIL 처리(현재 src 위반 0).
되돌리는 법: `git revert 6bb115f0 ba31fc62` (REPORT 커밋은 문서만).

사용 스킬: 없음 — 25분 예산·브리프에 RED→GREEN 절차가 명시돼 직접 수행(test-driven-development 절차는 RED 커밋→GREEN으로 준수).
테스트: NotificationTimeline.test.tsx에 배치 테스트 6건 추가, minFontSize.test.ts fixture 6줄 추가. RED 7 failed → GREEN 23 passed.
기존 실패: 없음.
확인 필요: 바깥 라벨 위치(아래)·색(primaryNormal) 시안 적합성, 일반 폰에서 출근 라벨이 상시 바깥으로 가는 것이 의도에 맞는지(최소 폭 38 대신 36이면 2h 띠 28dp라 결과 동일).
