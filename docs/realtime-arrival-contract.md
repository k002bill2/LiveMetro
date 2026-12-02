# 실시간 도착 서버 수집 — 데이터 계약 (v1 + v1.1 + v1.2 + v1.3 + v1.4 + v1.5)

> 이 문서는 `dev/active/arrival-collector-fix2/CONTRACT.md`(v1)와 `CONTRACT-v1.1.md`(v1.1) 본문을 내용 변경 없이 합친 저장소 사본이다. 두 판이 겹치는 부분은 v1.1이 우선한다(stations 키 정규화).

---

# 실시간 도착 서버 수집 — 데이터 계약 v1 (레인 A·B 공통, 변경 금지)

배경: 서울 열린데이터광장 실시간 지하철 키는 하루 1,000회 한도다(공식 확인, ERROR-337 원문 "데이터요청은 일일 호출건수 최대 1000건을 넘을 수 없습니다").
`realtimeStationArrival/ALL`(인덱스 없이 호출)은 정식 키로 1회 호출 시 전체 2,959행·559개 역·19개 노선을 반환했다(2026-11-30 실측). `ALL/0/999`처럼 인덱스를 붙이면 실패하므로 인덱스 없이 호출한다.
응답 형태(실측): `{"errorMessage":{"status":200,"code":"INFO-000","message":"정상 처리되었습니다.","total":2959},"realtimeArrivalList":[{"beginRow":null,"endRow":null,"curPage":null,"pageRow":null,"totalCount":2959,"rowNum":1,"selectedCount":2959,"subwayId":"1009",...}]}`
한도 초과 응답(실측): `{"status":500,"code":"ERROR-337","message":"데이터요청은 일일 호출건수 최대 1000건을 넘을 수 없습니다. ","total":0}` (최상위에 code, errorMessage 없음)
행 필드는 기존 `realtimeStationArrival/{역명}` 응답 행과 같다.

## Firestore 문서
1. `realtimeArrivals/{bucketId}` — bucketId = `b` + 2자리(00~63), 예: `b08`
   ```
   {
     schemaVersion: 1,
     fetchedAt: Timestamp,      // 수집기가 API 응답을 받은 시각
     stations: { [statnNm: string]: Row[] }
   }
   ```
   Row = API 행에서 페이징 메타 키(beginRow, endRow, curPage, pageRow, totalCount, rowNum, selectedCount)만 제거한 객체. 나머지 필드는 API 값 그대로(문자열 유지).
   statnNm 키는 API가 준 값을 trim만 한 문자열이다.
2. `realtimeArrivalsMeta/status` — `{ fetchedAt, rowCount, stationCount, lastErrorCode: string|null, lastErrorAt: Timestamp|null }`
3. `realtimeArrivalsMeta/budget-YYYYMMDD` (KST 날짜) — `{ calls: number }` (서버 전용, 클라이언트 읽기 불가)

## 버킷 함수 (양쪽 동일 구현 필수)
```ts
export function bucketOf(stationName: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < stationName.length; i++) {
    h ^= stationName.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 'b' + String(h % 64).padStart(2, '0');
}
```
테스트 벡터(양쪽 테스트에 그대로 넣을 것): 강남→b08, 서울→b25, 잠실→b01, 홍대입구→b01, 시청→b02, 신도림→b39, 김포공항→b27

## 보안 규칙
- `realtimeArrivals/{bucketId}`: read 누구나(true), write 금지(false) — Admin SDK만 씀
- `realtimeArrivalsMeta/status`: read true, write false
- `realtimeArrivalsMeta/{other}`: read·write 금지

## 신선도 규칙 (클라이언트)
- fetchedAt이 지금보다 180초 넘게 과거면 stale로 보고 기존 직접 호출로 폴백한다(평시 수집 간격 2분 + 지연 여유).

---

# 실시간 도착 서버 수집 — 데이터 계약 v1.1 (v1 + 역 키 정규화)

v1과 같다(문서 경로·필드·버킷 함수·규칙·신선도 180초). 변경점은 **stations의 키**뿐이다.

## 역 키 정규화 (양쪽 동일 구현 필수)
```ts
export function normalizeStationKey(name: string): string {
  let t = name.trim().replace(/\s*\(.*\)\s*$/, '').trim();
  if (t.length >= 3 && t.endsWith('역')) t = t.slice(0, -1);
  return t;
}
```
- 수집기: `stations` 키 = `normalizeStationKey(row.statnNm)`. 같은 키로 모이는 행은 한 배열에 합친다(순서 유지). 버킷 = `bucketOf(normalizeStationKey(statnNm))`.
- 앱: 조회 키 = `normalizeStationKey(앱 역명)`. 기존 별칭 해석(`resolveRealtimeStationQueryName`)을 거치지 않고 앱 역명 원문에 바로 적용한다.
- 테스트 벡터(양쪽 테스트에 그대로):
  | 입력 | 키 | 버킷 |
  |---|---|---|
  | `천호(풍납토성)` | `천호` | b25 |
  | `군자(능동)` | `군자` | b45 |
  | `서울역` | `서울` | b25 |
  | `서울` | `서울` | b25 |
  | ` 시청 ` | `시청` | b02 |
  | `강남역` | `강남` | b08 |
  | `역삼` | `역삼` | b12 |
  | `총신대입구(이수)` | `총신대입구` | b33 |
  | `오목교(목동운동장앞)` | `오목교` | b26 |
- v1 버킷 테스트 벡터 7개(강남 b08, 서울 b25, 잠실 b01, 홍대입구 b01, 시청 b02, 신도림 b39, 김포공항 b27)는 그대로 유지.
- schemaVersion은 1 그대로 둔다(아직 배포 전이라 호환 이슈 없음).
- 드롭 규칙: `__.*__` 예약명과 UTF-8 1,500바이트 초과 키는 수집기가 드롭한다(잘라 쓰지 않음, QA Q-1 해소).

## v1.2 — 앱 측 별칭(서버 키 조회 전용)

v1.1과 같다. **수집기(functions)와 `normalizeStationKey` 본문은 바꾸지 않는다**(양쪽 동일성 유지). 앱의 서버 조회 키만 `toServerStationKey(앱 역명) = SERVER_KEY_ALIASES[normalizeStationKey(앱 역명)] ?? normalizeStationKey(앱 역명)`로 바뀐다. direct 경로·`resolveRealtimeStationQueryName`은 변경 없음.

| 앱 정규화 키 | 서버 키(수집기 저장 키) |
|---|---|
| `4·19민주묘지` | `4.19 민주묘지` |
| `응암` | `응암순환` |
| `이수` | `총신대입구` |
| `자양` | `뚝섬유원지` |
| `평택지제` | `지제` |
| `세종대왕릉` | `세종왕릉` |

- 근거: 2026-11-30 17:48 KST 첫 수집 실측 — 64개 버킷의 역 키 557개(`src/services/arrival/__tests__/fixtures/serverKeys.20261130.txt`). 앱 역명 656개 중 정규화만으로 일치하지 않는 103개 가운데 서울 실시간 API가 실제로 데이터를 주는 역이 위 6개.
- 나머지 97개(인천·김포·용인·의정부 경전철 등 서울시 API 미제공 구간)는 별칭 대상이 아니다. 서버 키가 없으면 앱은 기존처럼 direct 호출로 폴백한다.
- 버킷은 별칭 적용 후 키로 계산한다(`bucketOf(toServerStationKey(앱 역명))`).
- 회귀 테스트: `src/services/arrival/__tests__/serverArrivalSource.alias.test.ts` — 별칭 6개, 그리고 "미제공 97개(명시 배열·개수 고정)를 뺀 모든 앱 역명이 실측 서버 키로 해석된다".

## v1.3 — 서버 모드 ETA 기준 시각 = fetchedAt (앱 전용)

- 서버 모드 ETA 기준 시각 = `fetchedAt`: 행 변환의 recptnDt 지연 보정은 `fetchedAt − recptnDt`만 빼고(`convertToAppTrain(row, fetchedAt)`), `lastUpdated = fetchedAt`이므로 `ETA = fetchedAt + arrivalSeconds = recptnDt + barvlDt`가 재변환 시각과 무관하게 고정된다. direct 모드는 기존대로 변환 시각(now) 기준. 수집기·저장 스키마는 변경 없음.

## v1.4 — 기본값 server · 킬 스위치 · 열차 위치 문서 (앱 전용, 2026-12-01 영환님 승인)

- `getArrivalSource()`(`src/services/arrival/arrivalSource.ts`, `arrivalService`가 재수출) 기본값 = `'server'`. `EXPO_PUBLIC_ARRIVAL_SOURCE`의 `trim().toLowerCase()` 결과가 `'direct'`일 때만 direct(킬 스위치, #470), 절차: [runbook](runbooks/arrival-source-kill-switch.md). 그 외 값·미설정은 모두 server.
- 서버 모드의 폴백 규칙은 v1~v1.3과 같다: 문서 없음·180초(`SERVER_FRESHNESS_MS`) 초과·읽기 실패 → 기존 direct 호출(30초 최소 간격).
- 킬 스위치 사용법: `.github/workflows/preview-ota.yml` publish job env에 `EXPO_PUBLIC_ARRIVAL_SOURCE: direct`를 추가해 재발행(번들 타임 inline이라 재발행 필수). EAS 빌드는 EAS 환경 변수에 같은 값을 넣고 재빌드. 워크플로는 이제 이 값을 지정하지 않는다(채널 무관 기본 server).
- 열차 위치: 서버 파생 문서 `realtimePositions/all`(스키마·파생 규칙 = `dev/active/positions-client/CONTRACT.md` 위치 계약 v1). 앱 `useTrainPositions`는 서버 모드에서 이 문서를 구독(`serverPositionSource.subscribeServerPositions`)해 자기 노선 subwayId 행(`toSeoulSubwayIds`, 경의중앙 1061+1063·수인분당 1071+1075)만 `convertToTrainPosition`에 넣는다. "마지막 갱신" = `fetchedAt`. 신선한 문서에 노선 키가 없으면 빈 상태(폴백 안 함), 문서 없음·낡음·변환 실패면 direct `realtimePosition` 폴백. direct가 원래 지원하지 않던 노선(`toSeoulApiLineName` = null)은 기존대로 구독 없이 `unsupported`.

## v1.5 — 서버 모드 직접 조회 가드 (앱 전용, #461 `eb6f37ba`)

수집기·저장 스키마는 바꾸지 않는다. v1.4의 서버 모드 폴백 규칙(문서 없음·180초 초과·읽기 실패 → direct)에 예외 2개를 더한다. 앱 번들 키의 일일 1,000회 한도를 모든 사용자가 나눠 쓰므로, 호출해도 데이터를 얻을 수 없는 direct 조회는 하지 않는다. 낮 시간(정지창 밖)에 수집기가 멈추면 기존대로 direct로 폴백한다.

### 「역 키 없음」의 의미
- **역 키 없음** = 버킷 문서가 신선한데(`fetchedAt`이 180초 이내) `stations[서버 키]`가 없는 상태. 수집기가 이번 수집에서 그 역의 행을 받지 못했다는 뜻이다. 문서 없음·낡음·읽기 실패(수집기 장애·네트워크)와는 다른 상태다.
- 앱은 이 상태를 `{ stationMissing: true, fetchedAt }` 표식으로 구분한다(`src/services/arrival/serverArrivalSource.ts` `extractStation`·`isServerStationMissing`). 표식이 있어도 `fetchedAt`이 180초를 넘으면 「낡음」으로 처리한다.
- **수집기는 빈 배열 키를 쓰지 않는다.** 역 키는 행에서만 생긴다(`functions/src/services/realtimeArrival/group.ts` `groupRowsByBucket`). 행이 없는 버킷도 `stations: {}`로 기록한다(`collector.ts` `successWrites`). 그래서 신선한 버킷에 키가 없으면 그 역의 행이 없다는 뜻이다.
- 앱은 키가 있는데 값이 배열이 아니거나 유효 행이 0개이면 표식이 아니라 `null`(읽기 불가)로 보고 direct로 폴백한다. 수집기가 빈 배열 키를 쓰게 되면 이 해석이 달라지므로, 그런 변경은 계약 개정 사항이다.

### 예외 (a) 수집 정지창 — KST [01:00, 05:30)
- 서버 모드에서 지금이 정지창 안이고 서버 데이터를 쓸 수 없으면(문서 없음·낡음·역 키 없음·읽기 실패) direct를 호출하지 않는다. 오류가 아닌 빈 결과를 돌려준다.
  - 도착: `arrivalService.fetchArrivals` → `createEmptyArrivalInfo`
  - 열차 위치: `useTrainPositions` `applyCollectionPause` → `positions: []`, `error: null`, `lastUpdated: null`
- 정지창 안이라도 신선한 서버 데이터가 있으면 그 데이터를 쓴다. 정지창 판정 시점은 서버 데이터를 확인한 뒤다.
- 정지창 판정은 KST 고정(UTC+9, DST 없음)이며 기기 시간대와 무관하다(`isCollectionPausedKst`).

### 예외 (b) 역 키 없음 + direct 빈 결과 → 그 역 direct 6시간 억제
- **기록 조건(모두 충족):**
  1. 서버 모드
  2. 신선한 버킷에 역 키가 없음
  3. direct `getRealtimeArrival` 결과가 빈 배열(INFO-200 포함)
- 기록 단위는 앱 역명이며 `STATION_MISSING_SUPPRESS_MS` = 6시간이다.
- direct 호출이 예외(네트워크·한도 등)로 끝나면 기록하지 않는다.
- **억제 조건:** 6시간 안에 같은 역이 다시 「신선한 버킷 + 역 키 없음」이면 direct를 건너뛰고 빈 도착을 돌려준다. 버킷이 낡거나 문서가 없어지면 억제를 적용하지 않고 direct로 폴백한다. 서버에 그 역의 행이 생기면 서버 행을 쓴다.
- 캐시는 메모리에만 있고 앱을 재시작하면 초기화된다(`createStationMissingCache`).
- 이 예외는 도착 조회에만 적용한다. 열차 위치는 v1.4 규칙(신선한 문서에 노선 키가 없으면 폴백 없이 빈 상태)을 그대로 따른다.

### 정지창 상수 동기화 규칙
| 값 | 수집기 (`functions/src/services/realtimeArrival/schedule.ts`) | 앱 사본 (`src/services/arrival/serverFallbackPolicy.ts`) |
|---|---|---|
| 시작 01:00 | `isNight`: `at(1, 0)` | `COLLECTION_PAUSE_START_MIN_KST = 60` |
| 끝 05:30 (미포함) | `isNight`: `at(5, 30)` | `COLLECTION_PAUSE_END_MIN_KST = 330` |

- 앱은 `functions/` 코드를 import하지 않는 사본이다. 정지창을 바꾸려면 한 PR에서 네 가지를 함께 바꾼다.
  1. `schedule.ts`
  2. `serverFallbackPolicy.ts`
  3. 숫자를 고정한 테스트 `src/services/arrival/__tests__/serverFallbackPolicy.test.ts`
  4. 이 절
- 한쪽만 바뀐 경우:
  - 앱 정지창이 더 좁으면: 수집기가 쉬는 시간에도 direct를 호출해 한도를 쓴다.
  - 앱 정지창이 더 넓으면: 수집 시간대에 수집기가 멈췄을 때 direct 폴백을 잃는다.
- 수집기 정지창을 바꾸면 일일 호출 수(`schedule.ts` 주석, 현재 945회/일)도 다시 계산해 1,000회 한도 안인지 확인한다.

## 이 계약의 저장소 사본
`docs/realtime-arrival-contract.md` (레인 A-FIX2가 커밋). 코드 주석은 이 경로를 가리킨다.
