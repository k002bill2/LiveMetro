# fav-refresh-stuck REPORT

상태: 완료 (로컬 커밋 2개 + REPORT 커밋). push·PR 없음.

## 체크리스트
- [x] RED 테스트 (커밋 f28a8d56)
- [x] FavoritesScreen 스피너를 `loading`과 분리 (19dccc73)
- [x] FavoritesContext: userId 의존 + favoriteStations 지문 재조회 (19dccc73)
- [x] blast-radius 표
- [x] 검증 3종 (jest·type-check·eslint)

## 변경 요약
1. `src/screens/favorites/FavoritesScreen.tsx`
   - 로컬 상태 `isPullRefreshing`와 `handlePullRefresh`(useCallback)를 추가했다. 흐름은 true → `await refresh()` → finally에서 false다. HomeScreen `onRefresh` 패턴과 같다.
   - `isMountedRef`를 둬서 언마운트 뒤에는 setState하지 않는다.
   - RefreshControl 3곳(빈 상태·검색 결과 없음·목록)을 모두 `refreshing={isPullRefreshing}` / `onRefresh={handlePullRefresh}`로 바꿨다.
   - 전체 화면 로더(`loading && favoritesWithDetails.length === 0`)와 오류 화면의 `onPress={refresh}`는 그대로 뒀다.
2. `src/contexts/FavoritesContext.tsx`
   - `loadFavorites`·`runExclusive`·`runMutation`이 `user` 대신 `userId`에 의존한다. `if (!user)` 검사는 `if (!userId)`로 바꿨다. 로직은 같다.
   - `favoritesFingerprint`(useMemo)를 추가했다. 값은 `user.preferences.favoriteStations`의 id|stationId|lineId|alias|direction|isCommuteStation|notificationEnabled를 순서대로 이은 문자열이다. addedAt은 넣지 않았다.
   - 로드 effect는 하나다: `[loadFavorites, favoritesFingerprint]`. 마운트 시 한 번만 호출된다(테스트로 고정).
   - `toggleFavorite`(`[user]` 의존 유지)·mutationChainRef·authGenerationRef는 건드리지 않았다.

### 데이터 계약 확인 (지문이 실제로 바뀌는 경로인가)
- `src/services/auth/AuthContext.tsx:262-272`: users 문서 onSnapshot이 `data.preferences`를 `user.preferences`에 복사한다.
- `src/services/favorites/favoritesService.ts:54`: `getFavorites`는 `userData.preferences?.favoriteStations`를 읽는다. 모든 쓰기(88·114·167·229·274·350·391)는 `'preferences.favoriteStations'` 필드에 쓴다.
- favoritesService 밖에서 favoriteStations를 쓰는 곳은 없다. AuthContext의 설정 저장은 타입으로 `favoriteStations`를 제외한다(`AuthContext.tsx:64,419`).
- 결론: 다른 기기에서 즐겨찾기를 바꾸면 snapshot → 지문 변경 → 재조회 1회가 일어난다. 동기화는 유지된다.

## blast-radius (`useFavorites()` 소비처)
| 소비처 | 사용 값 | 동작 변화 |
|---|---|---|
| FavoritesScreen | loading, refresh, 목록·뮤테이션 | 스피너가 당김 때만 켜진다(의도한 변경). 최초 로더·오류 재시도는 같다 |
| HomeScreen:65 | favoritesWithDetails, refresh | 없음. 자체 `refreshing` 상태(281-294)로 스피너를 구동하고 `await refresh()` 계약도 같다 |
| StationDetailScreen:187 | isFavorite, toggleFavorite | 없음 |
| SubwayMapScreen:112 | toggle/isFavorite/add/removeByStationId | 없음 |
| DelayFeedScreen:35 | favorites | 없음(재조회 빈도만 줄어듦) |
| OnboardingStationPickerScreen:120 | favoritesWithDetails | 없음 |
| FavoritesOnboardingScreen:114 | addFavorites | 없음. runMutation 후 reload 경로는 같다 |
| StationSearchModal:91 | favoritesWithDetails | 없음 |
| useWatchedLineIds:13 · usePushRegistration:16 · useAutoCommuteLog:43 | favorites / favoritesWithDetails | 없음(재조회 빈도만 줄어듦) |

참고: `toggleFavorite`가 여전히 `[user]`에 의존한다(브리프상 변경 금지). 그래서 user churn 때 context value 참조가 바뀌고 소비처가 다시 렌더된다. 재조회와 스피너는 일어나지 않는다.
참고: 뮤테이션 뒤에는 runMutation reload 1회와 snapshot 지문 변경 reload 1회가 일어날 수 있다. 변경 전에는 snapshot마다 재조회했으므로 이보다 늘지 않는다.

## 검증
- `npx jest src/screens/favorites src/hooks/__tests__/useFavorites.test.ts src/contexts src/screens/home --watchman=false --maxWorkers=2` → Test Suites 7 passed, Tests 225 passed / 23 skipped / 248 total. 메모리 규칙대로 `--maxWorkers=2`를 추가했다.
- `npm run type-check` → exit 0
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 4파일> --max-warnings 0` → exit 0
- 로그: `dev/active/fav-refresh-stuck/logs/{red,green,green-final}.log` (커밋하지 않음)
- 주의: RED 커밋 f28a8d56 단독으로는 tsc가 실패한다(useFavorites.test.ts의 인덱스 접근이 undefined 가능). GREEN 커밋 19dccc73에서 고쳤다. 히스토리는 다시 쓰지 않았다.
- 검증하지 않은 것: 실기기(iOS Fabric) 동작, 전체 jest 스위트, Codex 리뷰(이 레인 범위 밖).

## 테스트
- FavoritesScreen 4개 추가
  - red→green: 「loading=true+목록 → refreshing=false」, 「당김 중 true→완료 false」, 「실패해도 false」
  - 회귀 가드(이전 코드에서도 통과): 「빈 상태 refreshing=false」
- useFavorites(Context) 5개 추가
  - red→green: 「같은 id·favoriteStations로 user 객체만 바뀌면 추가 조회 0회」
  - 회귀 가드(이전 코드에서도 통과): 마운트 1회, 지문 변경 시 1회 재조회, userId 변경 재조회, 로그아웃 비움
- RED: 4 failed / 103 passed (red.log). GREEN: 225 passed.
- 기존 테스트의 기대값은 바꾸지 않았다.

## 기존 실패
없음. 23 skipped는 HomeScreen.test.tsx에 원래 있던 skip이다(`git diff e600b849 --stat -- src/screens/home` 결과 비어 있음).

## 사용 스킬
없음 — 시간 예산(25분) 때문에 스킬을 불러오지 않았다. TDD 순서(RED 커밋 → GREEN 커밋)와 blast-radius 표는 브리프에 따라 직접 지켰다.

## 위험·영향 범위
- 지문에 넣지 않은 필드(addedAt 등)만 다른 기기에서 바뀌면 재조회하지 않는다. 현재 UI가 쓰는 필드는 모두 지문에 들어 있다.
- favoriteStations를 favoritesService 밖에서 쓰는 새 경로가 생겨도 지문으로 잡힌다(같은 필드라면).
- 스피너는 이제 당김 때만 켜진다. 백그라운드 재조회 중에는 시각적 표시가 없다(의도).

## 되돌리는 법
`git revert <REPORT 커밋> 19dccc73 f28a8d56`

## 실기기 확인 필요
1. iOS: 즐겨찾기 탭 → 홈 탭에서 잠시 머문다(lastActiveAt·설정 저장으로 snapshot 발생) → 즐겨찾기로 돌아온다. 스피너가 없고 첫 카드가 정상 위치인지 확인한다.
2. 편집 모드에서 같은 시나리오를 반복한다.
3. 당겨서 새로고침: 스피너가 나타났다가 사라지고 위치가 복원되는지 확인한다.
4. 다른 기기에서 즐겨찾기 별칭을 바꾼 뒤 이 기기 목록에 반영되는지 확인한다.
