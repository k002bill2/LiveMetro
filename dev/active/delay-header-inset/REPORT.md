# REPORT — delay-header-inset

## 원인
`DelayReportForm` 루트가 react-native 코어의 `SafeAreaView`였다. 이것은 iOS 전용이라 Android에서는 inset을 적용하지 않는 no-op이다. 그래서 pageSheet Modal(Android에서는 전체화면)로 뜬 폼 헤더가 상태바 아래로 내려오지 못했다. 저장소의 다른 화면은 `react-native-safe-area-context`의 `SafeAreaView`를 쓴다.

## 변경
- `src/components/delays/DelayReportForm.tsx`: SafeAreaView를 `react-native-safe-area-context`로 교체
- 같은 원인(코어 SafeAreaView를 Modal 전체화면 루트로 사용) 동일 수정: `src/components/commute/StationSearchModal.tsx`, `src/components/auth/recaptcha/RecaptchaVerifierModal.tsx`
- 테스트: `DelayReportForm.test.tsx`에 safe-area-context mock + 루트가 해당 SafeAreaView인지 검증 추가 (RED logs/red.log → GREEN logs/green.log)

## 확인 필요
- 같은 패턴이지만 3곳 한도로 미수정(하단 시트 성격이라 top inset 영향 작음): `src/components/settings/VibrationPicker.tsx`, `src/components/settings/SettingPicker.tsx`
- 테스트가 inset 수치가 아니라 SafeAreaView 출처를 검증함(수치 적용은 네이티브). 실기기 확인은 금지 범위라 미수행.

사용 스킬: 없음 — 소규모 수정, 저장소 패턴 직접 확인
테스트: DelayReportForm.test.tsx 1건 추가, RED(1 failed/36 passed) → GREEN
기존 실패: 없음

검증: `npx jest src/components/delays src/screens/delays src/components/commute src/components/auth --watchman=false` 22 suites/262 tests 통과; type-check·eslint 결과: 아래
> livemetro-app@1.0.0 type-check
> tsc --noEmit
exit=0
위험·영향 범위: 세 컴포넌트의 최상단 inset 적용(Android 상단 여백 추가, iOS 동일). 상위에 이미 inset을 주는 곳에 중복 여백이 생길 수 있음(실기기 미확인).
되돌리는 법: 커밋 revert (또는 import를 react-native SafeAreaView로 복원).
