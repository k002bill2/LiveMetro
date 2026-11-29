# REPORT — dr3-delays (QA r2 회귀·잔여 보정)

기준: design/dr2-integration @ 842c68b1. 작업 원본: qa/REPORT-r2.md 수정 지시 5·9·11·12.

## 항목별 상태
| ID | 상태 | 변경 |
|----|------|------|
| R5·9 | 완료 | DelayCertificateScreen infoRowSub·dataSourceNote에 lineBreakStrategyIOS="hangul-word"; 구분점 「·」 앞을 NBSP(\xA0)로 묶어 줄 첫머리 방지. 테스트 문자열만 NBSP로 갱신(표시 문구 단언) |
| 11 | 완료 | DelayFeedScreen Modal 안에 expo-status-bar `<StatusBar style="light" />`. 근거: 19-light.png — pageSheet 뒤 배경이 항상 검정인데 App.tsx:78이 라이트 모드에서 dark 글자라 시계가 안 보임. BRIEF 문구(「dark-content in light」)는 증거와 반대 방향이라 증거(밝은 글자)를 따름. Modal 닫히면 언마운트되어 기존 스타일 복원 |
| 12 | 완료 | 「제보하기」 버튼 accessibilityLabel을 「제보 작성」→「제보하기」(Label-in-Name). 이를 단언하는 테스트 없음(getByText 사용) |

## 변경 파일
src/screens/delays/DelayCertificateScreen.tsx, src/screens/delays/DelayFeedScreen.tsx, src/screens/delays/__tests__/DelayCertificateScreen.test.tsx

## 게이트 (파이프 없이 실행)
- npx tsc --noEmit -p . → EXIT=0
- npx eslint --no-eslintrc -c .eslintrc.js --max-warnings 0 <변경 3파일> → EXIT=0
- npx jest src/screens/delays --watchman=false → 4 suites / 100 tests passed, EXIT=0 (로그 logs/jest.log)
- node scripts/lint-typography.cjs <변경 2파일> → EXIT=0

## i18n 변경 요청 / 공통 변경 요청 / 새 연결 버튼
없음.

검증: 위 게이트 4종. 미검증: iOS 시뮬레이터 재캡처(금지) — 11의 시계 가시성·R5 줄바꿈은 Jarvis 별도 QA 필요. 새 테스트는 추가 안 함(시각 변경, 단언 대상 아님).
위험·영향 범위: DelayFeedScreen 제보 모달이 열린 동안 상태바 글자색만 변함(Android는 expo-status-bar 동일 적용되므로 모달 시 밝은 글자 — Android 모달 배경이 밝으면 가독성 저하 가능, 미검증). 증명서 안내 문구 줄바꿈 위치. 접근성 라벨 「제보 작성」→「제보하기」.
되돌리는 법: 이 레인의 커밋 3개를 git revert (SHA는 git log --oneline -4).
사용 스킬: 없음 — 소규모 시각 보정이라 별도 스킬 미로드.
테스트: 해당 없음 — 시각 변경, 기존 테스트 문자열만 갱신(NBSP).
기존 실패: 없음.
