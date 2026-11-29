# REPORT — dr-fav-route-map-alerts

상태: 5개 아트보드 모두 **부분 완료**(레인 쓰기 범위 안의 크롬·카드·칩·폼은 반영, 공통 아톰/내비게이터가 그리는 부분은 「공통 변경 요청」으로 넘김). 게이트 4종 EXIT=0. push 안 함.

## 아트보드별 상태
| # | 제목 | 상태 | 변경 파일 | 남은 차이 |
|---|---|---|---|---|
| 15 | 즐겨찾기 | 부분 | src/screens/favorites/FavoritesScreen.tsx, src/components/favorites/FavoritesSearchBar.tsx, FavoritesLineChips.tsx, DraggableFavoriteItem.tsx | 카드 본체는 공통 아톰 `FavoriteRow`라 미변경. 일반 모드 드래그 그립은 기능 표시라 유지 |
| 16 | 즐겨찾기 편집 | 부분 | FavoritesScreen.tsx(완료 버튼), src/components/favorites/FavoriteEditForm.tsx, __tests__/FavoriteEditForm.test.tsx(mock만) | 편집 중 카드 primary 테두리 없음, 체크박스·연필이 카드 밖(FavoriteRow 슬롯 필요), 제목 카피 기존 유지 |
| 17 | 경로 비교 | 부분 | src/screens/route/RoutesTabScreen.tsx, src/components/route/RouteCard.tsx, StationSearchBar.tsx, TimeChipRow.tsx, AlternativeRouteCard.tsx | 구간 막대(JourneyStrip)는 공통 컴포넌트, AlternativeRoutesScreen 화면 크롬은 미변경(카드만 같은 언어 적용), 상단 뒤로 바 없음(탭 루트) |
| 24 | 노선도 | 부분 | src/screens/map/SubwayMapScreen.tsx (지도 SVG·제스처·좌표 데이터·.bak 미변경) | 상단 헤더는 네이티브 스택 헤더(navigation 소관), 다크 페이지 배경 토큰 차이 |
| 25 | 알림 목록 | 부분 | src/screens/alerts/AlertsScreen.tsx | 뒤로 버튼 없음(탭 화면), 기존 휴지통·X 삭제·개발용 + 버튼은 기능이라 유지, 아이콘 강조색은 기존 status 색 |

### 바뀐 것 요약
- 15: 헤더 여백 16/8/8/20, 「편집」 텍스트 버튼(primaryNormal, 44pt), 「+」 배경 없는 44pt 아이콘 버튼, 검색창 48pt·radius 12·lineNormal 테두리, 노선 칩 36pt(+hitSlop 4), 리스트 좌우 20. 하드코딩 `#FF3B30`/`#FFFFFF` → `statusNegative`/`labelOnColor`.
- 16: 「완료」 primary 채움 pill, 편집 폼 카드 radius 16·padding 16·lineSubtle, 라벨 13/700·카운터 라벨 행 오른쪽(JSX 재배치, 텍스트 동일), 입력 48pt, 방향 세그먼트(bgSubtle 트랙+활성 흰 배경, 44pt), 스위치 primary/lineNormal, 취소 bgSubtle·저장 primary 1:1.3.
- 17: RouteCard radius 16·gap 12, 태그 24pt(추천=primaryBg/primaryNormal, 나머지 bgSubtle/labelNeutral), 시간 32/800 + 분 16/700 baseline, 장식 아이콘 제거. 출도착 카드 lineSubtle·행 56pt·링/점 마커·스왑 버튼 44×44. 시간 칩 선택=labelStrong 배경/bgBase 글자. 화면 좌우 20, CTA 48pt·r6, `#FFFFFF` → `labelOnColor`.
- 17(메인 직접, 2fa2e3d4): AlternativeRouteCard — padding s4, lineSubtle 테두리(그림자 제거), 추천 배지 24pt primaryBg/primaryNormal(하드코딩 `#FFFFFF`·`blue[500]` 제거), 추천 카드 테두리 primaryNormal 2px.
- 24: 노선 칩 바 배경·그림자 제거, 칩 36pt·lineNormal, 선택=labelStrong 반전, 숫자 노선 LineBadge(20), hitSlop 4. 헤더 배경 제거·title3/caption1. 역 레일 폭 64→28, 노드 링(일반 14/환승 22), 환승 아이콘 제거(배지·라벨 ", 환승역"으로 상태 전달 유지), 구분선 lineSubtle.
- 25: 개별 카드 → 하나의 그룹 카드(radius 16, lineSubtle, 행 구분선 ItemSeparatorComponent), 미읽음=primaryBg 배경+8px statusNegative 점(제목 뒤), 타입 아이콘 원=틴트 배경(`tintOf`: status hex+1F, hex 아니면 bgSubtle 폴백), 칩 36pt·hitSlop 4, 선택 칩 글자 labelOnColor→bgBase(다크 흰-on-흰 해소), 헤더 여백 16/8/8/20, 「모두 읽음」 44pt.

## 디자인에만 있는 요소(미구현)
- 15/16: 카드 「⋯」 더보기 + 펼침 「알림 끄기 / 삭제」, 카드 혼잡도 표시(혼잡/보통/여유), 편집 모드 빼기(-) 버튼과 안내 노트, 16 부제 「잡고 끌어 순서 변경 · 연필을 눌러 세부 편집」.
- 17: 카드 혼잡도 표시, `편안함`·`저혼잡` 태그(경로 카테고리 없음), 구간 막대 양 끝 도보 분(데이터 없음), 환승 경로 구간별 행, 상단 뒤로 버튼.
- 24: 헤더 역 검색 버튼, 디자인식 상단바, 「총 N개 역 중 25개 표시」 문구(카피 불변으로 기존 유지), 비숫자 노선 칩 배지(이름과 중복이라 생략), 하단 탭바(스택 화면).
- 25: 상단 뒤로 버튼, 행 탭 시 관련 화면 이동(현재는 읽음 처리만), 지연증명서·주간 리포트·제보 확인 요청 유형별 아이콘/색(유형 분류 없음).

## 공통 변경 요청
1. `src/components/design/FavoriteRow.tsx` — 15·16 카드 스펙(bgBase, lineSubtle, radius 16, padding 14/16, 역명 16/700, 별칭 badge-blue sm, 분 22/800·편집 18), 편집 선택 테두리 prop(primaryNormal), 편집 모드 그립·연필 카드 내부 슬롯. 이유: 카드 본체가 공통 아톰.
2. `src/components/design/JourneyStrip.tsx` — 구간 28px 노선색 둥근 막대, 막대 안 「2 ・ 18분」 라벨, 양 끝 도보 아이콘·분, 구간 사이 화살표. 이유: 17 구간 막대.
3. `src/navigation/RootNavigator.tsx` `SubwayMap` options — 헤더 타이포·그림자·배경·검색 아이콘 자리. 이유: 24 상단바.
4. `src/styles/modernTheme.ts` — `bgSubtlePage` 다크값 `#14191E` → 디자인 `#0F1115` 검토(다크에서 미선택 칩 bgBase와 페이지 배경이 같아 테두리로만 구분됨).
5. `src/styles/modernTheme.ts` — 틴트/강조 토큰(`--neg-bg/-text`, `--warn-bg/-text`, `--vio-bg/-text`, `--accent-text`) 라이트·다크 추가. 생기면 AlertsScreen `tintOf()`를 토큰으로 교체.

## 커밋 (main..HEAD, REPORT 최종 커밋 제외)
```
2fa2e3d4 style(route): 17 경로 비교 — 대안 경로 카드 같은 카드 언어 적용
890b03f8 docs(dr-fav-route-map-alerts): REPORT 최종화
a0d77cdf style(alerts): 25 알림 목록 디자인 리프레시
2f051039 style(map): 24 노선도 디자인 리프레시
0ef5e5fc style(route): 17 경로 비교 토큰 정리
c234fcc2 style(route): 17 경로 비교 디자인 리프레시
edd1ced0 style(favorites): 16 즐겨찾기 편집 디자인 리프레시
7bf6db67 style(favorites): 15 즐겨찾기 디자인 리프레시
b4ff9cf5 docs(dr-fav-route-map-alerts): REPORT·PROGRESS 초안
```

## 서브에이전트 결과
| 에이전트 | 범위 | 결과 | 원 커밋 → 통합 커밋 |
|---|---|---|---|
| dr-favorites (worker, worktree agent-aab99df05f7f3e218) | 15·16 | 부분, 자체 게이트 EXIT=0(109 tests) | 3f454275→7bf6db67, 3ac4dc85→edd1ced0 |
| dr-route (worker, worktree agent-a020767269aef73fa) | 17 | 부분, 자체 게이트 EXIT=0(71 tests) | d4280f9b→c234fcc2, ded6761a→0ef5e5fc |
| dr-map (worker, worktree agent-a5bdfe3dd6024baaf) | 24 | 부분, 자체 게이트 EXIT=0(55 tests) | afa869f6→2f051039 |
| dr-alerts (worker, worktree agent-ab03a49f0eecba719) | 25 | 부분, 자체 게이트 EXIT=0(45 tests) | 1152792b→a0d77cdf |
파일 겹침 없음 → cherry-pick 충돌 0. 에이전트 worktree 4개는 남아 있음(정리는 Jarvis 판단).

## 게이트 (통합 후 이 레인 worktree에서 fresh 실행, 로그: logs/)
- `npx tsc --noEmit -p .` → EXIT=0
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 13파일>` → EXIT=0
- `npx jest src/screens/{favorites,route,map,alerts} src/components/{favorites,route,map,alerts} --watchman=false --maxWorkers=2` → EXIT=0, Test Suites 23/23, Tests 280/280
- `npm run --silent lint:typography` → EXIT=0
- `git diff main --stat -- src/services src/hooks src/models src/navigation src/styles src/components/common src/components/design App.tsx` + 지도 SVG/좌표/제스처 파일 → 비어 있음
- 추가 diff 스캔: 추가 줄에 hex/rgba 하드코딩 0건, 핸들러(on*)·accessibility*·조건문·i18n 변경 줄 0건.
- 주의: jest의 moduleNameMapper가 `<rootDir>/node_modules`를 참조해, 레인 worktree에 상위 체크아웃 node_modules로의 심링크(`node_modules`, gitignored)를 만들었다. 설치는 하지 않았다.

검증: 위 게이트 4종(AlternativeRouteCard 커밋 후 재실행, 전부 EXIT=0)과 보호 경로 diff 확인. 메인이 기준 PNG 15·16·17·25(라이트·다크)를 Read로 직접 열어 정적 대조: 다크 선택 칩=흰 pill+어두운 글자(labelStrong/bgBase 선택과 일치), 25 다크 미읽음 행 파란 틴트 유지, 17 태그 추천=primaryBg·나머지=bgSubtle, 15 헤더 「편집」 텍스트 버튼·「+」 무배경 확인. 24 PNG(390×2000)는 메인이 열지 않음(서브에이전트만 확인). **렌더 화면과의 픽셀 대조는 하지 않았다**(시뮬레이터/웹 렌더 미실행) — 실화면 시각 QA 필요. SubwayMapScreen은 직접 테스트가 없다. 중간 1회 jest가 EXIT=139(SIGSEGV, 기존 알려진 jest 워커 크래시 패턴)로 끝났고 같은 명령 재실행에서 23/23·280/280 통과. Codex 리뷰 미실행(브리프 요구 없음).
위험·영향 범위: 즐겨찾기·경로 탭·노선도·알림 4개 화면의 레이아웃/색. 잘못되면 해당 화면 시각 회귀(텍스트 잘림, 다크 대비, 터치 영역). 로직·내비게이션·서비스 diff 없음이라 기능 회귀 위험은 낮음. AlertsScreen 선택 칩 글자색 변경(labelOnColor→bgBase)은 의도된 시각 수정.
되돌리는 법: `git revert 2fa2e3d4 a0d77cdf 2f051039 0ef5e5fc c234fcc2 edd1ced0 7bf6db67`(화면별 개별 revert 가능), 또는 브랜치를 `b4ff9cf5`로 되돌림.
사용 스킬: 없음 — 메인은 통합·게이트만 수행(서브에이전트는 worker 에이전트, 스킬 미로드 보고). 시간 상한(45분) 때문에 react-native-development·verification-before-completion 스킬 로드 생략.
테스트: 추가 없음(순수 스타일 변경). `FavoriteEditForm.test.tsx`의 modernTheme mock에 `...jest.requireActual` spread 추가(새로 쓰는 WANTED_TOKENS·weightToFontFamily export 누락 보강, 단언 불변).
기존 실패: 없음(대상 suites 전부 통과).
