# REPORT — train-overlay-p3

## 결과
- A: 화살표 translate 부호 회귀 테스트 추가 (`59cf0759`). 변이(`-shape*travelSign`→`shape*travelSign`) 시 2건 FAIL, 원복 후 PASS — `logs/mutation.log`.
- B: between 카드 스택 방향을 travelSign 방향(= 목록 안쪽)으로 변경 (`269f1631`). `computeMarkerTop`: between 은 `travelSign * stackIndex`, 정차 카드는 기존대로 아래. paddingBottom 확장 대신 스택 방향 선택 — 근거: 스택 최대 높이를 알 수 없어(동적) 패딩은 상한 추정이 필요, 방향 전환은 한 줄·열차 수 무관. 변이(stackDirection=1) 시 신규 테스트 3건 FAIL(`logs/red-B.log`). 첫 역(+1)·마지막 역(-1) 각 2장, fontScale 1/1.3/2에서 모든 카드 top≥0·bottom≤콘텐츠 높이, 두 카드 간격 ≥ 카드 높이. 기존 겹침 ≤21pt 테스트 유지(통과).
- C: 코드 변경 없음(리포트만).

## C. 행선지 표기 ↔ 역 이름 정적 대조
경로(읽기만): 
- 직접: `seoulSubwayApi.convertToTrainPosition` — `terminalName = formatStationName(row.statnTnm)` (`역`$ 제거).
- 서버(Firestore): `functions/.../positions.ts:86` `statnTnm: str(r.bstatnNm)` (도착 API 의 bstatnNm 을 원문 그대로) → `serverPositionSource` → 같은 변환기.
- 화면: `TrainPositionScreen` 이 `resolveStationIdForPosition(terminalName, nameToId, POSITION_KEY_RULES)`(trim·역 제거 → 괄호 제거 → 역방향 alias)로 branch 인덱스 변환 → `resolveTravelSign`. 미해결(-1)이면 방향표로 폴백.
- `trainLineNm`('성수행 - 역삼방면')은 terminalName 경로에 쓰이지 않음.

저장소 내 수집값(fixture·mock·docs·e2e·functions 테스트; `stations.json` 이름과 대조, 양쪽 `역` 접미 제거 후 비교). 노선 열은 해당 역이 속한 노선:

| 표기 | 판정 | 필드 | 건수 | 노선 |
|---|---|---|---|---|
| 202 | 불일치:미상 | toStation | 1 | - |
| 203 | 불일치:미상 | toStation | 1 | - |
| 204 | 불일치:미상 | toStation | 1 | - |
| 205 | 불일치:미상 | toStation | 1 | - |
| 206 | 불일치:미상 | toStation | 1 | - |
| 223 | 불일치:미상 | toStation | 1 | - |
| 224 | 불일치:미상 | toStation | 1 | - |
| 225 | 불일치:미상 | toStation | 1 | - |
| 없는역 | 불일치:미상 | terminalName | 2 | - |
| 종착역 | 불일치:미상 | destination | 1 | - |
| 잠실 방면 | 불일치:미상 | destination | 1 | - |
| st2 | 불일치:미상 | toStation | 1 | - |
| st3 | 불일치:미상 | toStation | 1 | - |
| 마천행 | 불일치:행 접미 | bstatnNm/statnTnm | 2 | - |
| 신도림 | 일치 | destination/bstatnNm | 17 | 1 2 |
| 잠실 | 일치 | destination/bstatnNm/destinationStation | 16 | 2 8 |
| 강남 | 일치 | destination/bstatnNm/toStation | 9 | 2 sinbundang |
| 장암 | 일치 | statnTnm/bstatnNm/terminalName | 11 | 7 |
| 마천 | 일치 | destination | 5 | 5 |
| 하남검단산 | 일치 | destination | 2 | 5 |
| 성수 | 일치 | bstatnNm/destination/terminalName/statnTnm | 26 | 2 |
| 석남 | 일치 | bstatnNm/statnTnm/destination | 3 | 7 incheon2 |
| 홍대입구 | 일치 | destination | 1 | 2 gyeongui airport |
| 서울역 | 일치 | toStation | 2 | 1 4 gyeongui airport gtx_a |
| 오금 | 일치 | destination | 1 | 3 5 |
| 중앙보훈병원 | 일치 | bstatnNm/destinationStation | 2 | 9 |
| 방화 | 일치 | bstatnNm/destinationStation | 3 | 5 |
| 인천공항2터미널 | 일치 | bstatnNm/destinationStation | 2 | airport |
| 대화 | 일치 | destination | 1 | 3 |
| 왕십리 | 일치 | terminalName/bstatnNm | 2 | 2 5 gyeongui bundang |
| 시청 | 일치 | bstatnNm | 9 | 1 2 |
| 성수역 | 일치 | statnTnm | 1 | 2 |
| 시청역 | 일치 | bstatnNm | 1 | 1 2 |
| 김포공항 | 일치 | bstatnNm | 1 | 5 9 airport gimpo seohaeline |

요약: 실제 역명 후보 22종 중 21종 일치, 1종(`마천행`) 불일치 — `functions/.../positions.test.ts:139` 의 "원문 보존" 단위테스트용 가짜 입력이라 실응답 증거(L1)가 아님. `서울역`↔`서울`, 괄호(`천호(풍납토성)`)는 terminalName 값이 아니라 statnNm 쪽 표기(이미 `resolveStationIdForPosition` 이 처리, #466). `신도림`(2호선 지선 시점)은 지선 branch 에 존재해 일치. 숫자·`st2`·`없는역`·`종착역` 등은 무관 fixture.
결론: 정규화 코드 변경 근거 없음 → `trainTravelSign.ts` 무수정. 실제 `bstatnNm` 이 '○○행'으로 오는지는 서울 API 실호출 금지라 **미확인**. 확인되면 제안: `resolveStationIdForPosition` 의 (b) 단계에 `/행$/` 제거를 추가하고(`src/utils/subwayMapData.ts`, 이번 쓰기 경로 밖) `subwayMapData.test.ts`에 '마천행'→마천 케이스 추가.

## 검증
- `npx jest src/components/station src/screens/station src/styles/__tests__ --watchman=false` → 23 suites / 419 tests passed.
- `npm run type-check` → 에러 0 (tsc exit 0).
- `npx eslint --no-ignore <변경 3파일>`:
(출력 없음 = 이상 없음)
- 미검증: 실기기 렌더, 서울 API 실응답.

## 위험·영향 범위
`computeMarkerTop` 은 export 함수(호출처: TrainMarkerOverlay, 테스트). 변경은 between 상태 + travelSign=-1 + stackIndex≥1 에만 영향(위로 쌓임). 같은 경계에 +1/-1 카드가 섞이면 인덱스는 공유, 방향만 갈림(겹치지 않음). 마지막 역에서 +1 between(경계 N) 은 여전히 패딩 1장분(이론상 가능, 현재 판정상 발생 거의 없음) — 확인 필요.

## 되돌리는 법
`git revert 269f1631 59cf0759` (로컬 커밋, push 안 함).

## 사용 스킬
없음 — 스킬 호출 없이 직접 구현(소규모 변경).
## 테스트
추가: TrainMarkerOverlay.test.tsx 'A: arrow translate…'(2), TrainPositionScreen.test.tsx 'B: two stacked…'(3). B red→green 확인(`logs/red-B.log`), A 변이 확인(`logs/mutation.log`).
## 기존 실패
없음
## 확인 필요
- 실제 서울 API `bstatnNm` 의 '행' 접미 여부(C).
- 마지막 역 +1 between 스택 1장 초과 케이스.
- 선택: ★스택 방향 전환(패딩 확장 대비 단순·열차 수 무관).

## Jarvis 후속 (QA FAIL 대응)
- 독립 QA 판정 FAIL: B(스택 방향 전환)가 회귀 D1(P2, 첫 내부 경계에 방향이 섞인 between 카드 3장 이상이면 −1 카드가 목록 위로 잘림)과 D3(P3)을 새로 만듦.
- 원래 문제(마지막 경계 2장 스택)는 드문 P3라, 새 P2를 감수할 가치가 없다고 판단 → `269f1631` revert. 이번 ship 범위는 A(화살표 애니메이션 부호 테스트)와 C(행선지 대조 리포트)만.
- 남은 백로그: 마지막·첫 경계 between 스택 클램프(QA 후보안, 미검증), 정차 카드 아래쪽 스택 불변식 테스트(D2), 마지막 내부 경계 +1 index 2 이탈(Q8, 기존 결함).
