# 실시간 도착 서버 수집 — 데이터 계약 (v1 + v1.1)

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

## 이 계약의 저장소 사본
`docs/realtime-arrival-contract.md` (레인 A-FIX2가 커밋). 코드 주석은 이 경로를 가리킨다.
