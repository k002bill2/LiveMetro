# REPORT — settings-inset-statusbar

## 변경
1. `SettingPicker.tsx`, `VibrationPicker.tsx`: RN core `SafeAreaView` → `react-native-safe-area-context` `SafeAreaView edges={['bottom']}`. 테스트 2건 추가(edges 단언).
   - 선택 근거: 네이티브 SafeAreaView는 자체 뷰 위치로 inset을 계산하므로 Modal(별도 네이티브 루트)에서도 Provider 없이 동작. `useSafeAreaInsets`는 Modal 안에서 Provider 컨텍스트가 없으면 throw 위험. 시트는 하단 정렬·maxHeight 80%라 top inset 불필요 → bottom만.
2. `DelayFeedScreen.tsx:226` StatusBar `light`: **결함 아님**. pageSheet 모달 뒤 배경이 테마와 무관하게 항상 검정(코드 주석에 근거 명시)이라 light 아이콘이 맞음. 다른 StatusBar 사용처가 없어 따를 관례도 없음. 수정 없음.

## 검증
- jest(브리프 명령): 43 suites / 709 tests 통과
- `npm run type-check`: 에러 0
- eslint --no-ignore(변경 4파일): 에러 0
- 미검증: 실기기(갤럭시) 하단 내비게이션 바 겹침 해소

## 위험·영향 범위
CommuteSettingsScreen·SoundSettingsScreen 피커 시트 하단 패딩. 잘못되면 시트 하단 여백 과다/부족.

## 되돌리는 법
`git revert <fix 커밋 SHA>` (로컬 커밋, push 안 함)

사용 스킬: 없음 — 소규모 수정(프로젝트 스킬 라우팅은 RN 화면이나 변경 범위가 작아 생략)
테스트: SettingPicker/VibrationPicker edges 단언 각 1건(구현 후 추가; red→green 미수행)
기존 실패: 없음

## 확인 필요(실기기 항목)
- 갤럭시 3버튼/제스처 내비 모두에서 피커 시트 하단 가림 여부
- 선택: ★네이티브 SafeAreaView edges=bottom(Provider 불필요·Modal 안전)

---
# FIX1 (QA1 FAIL 대응)

## 변경
1. [P2-1] `DelayFeedScreen.tsx:227` StatusBar: `Platform.OS === 'ios' || isDark ? 'light' : 'dark'` (iOS pageSheet=light 유지, Android=테마 따름; `useTheme().isDark` 재사용). 위 "결함 아님" 판정은 Android 전체화면 모달에 대해 정정.
2. [P3-2] SettingPicker/VibrationPicker 테스트 mock 앞 연속 빈 줄 → 1줄.
- 테스트: DelayFeedScreen.test.tsx에 ios/android × 라이트/다크 4조합 StatusBar style 단언(expo-status-bar mock 캡처).
- 변이(`light` 고정): android 라이트 케이스 1건 FAIL 확인 → `logs/mutation.log`.

## 검증
- `npx jest src/components/settings src/screens/settings src/screens/delays src/components/delays src/styles/__tests__ --watchman=false`: 43 suites / 713 tests 통과
- `npm run type-check`: 에러 0
- eslint --no-ignore(변경 4파일): 출력 없음(에러 0)
- 미검증: 실기기 Android 상태바 아이콘 색

## 위험·영향 범위
지연 제보 모달의 상태바 아이콘 색만. 잘못되면 Android 모달에서 아이콘 대비 저하.

## 되돌리는 법
`git revert <FIX1 커밋 SHA>` (로컬, push 안 함)

사용 스킬: 없음 — 소규모 수정
테스트: 4조합 추가, red(변이)→green 확인
기존 실패: 없음

## 확인 필요
- (실기기) Android 라이트/다크에서 제보 모달 상태바 아이콘 가독성
- [P3-1] Picker 시트 배경 다크 테마 단언 공백(범위 밖, 기존)
- 선택: ★Android만 테마 추종·iOS light 유지(pageSheet 배경 검정)
