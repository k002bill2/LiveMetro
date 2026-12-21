# PLAN: 실시간 데이터 대규모 사용자 대응 (2만 명 이상)

> 상태: 조사·설계 문서. 아직 구현하지 않았습니다. 작성일 2026-12-21. 기준 커밋 `9432b5ce`(main, #550 쿼터 가드 반영 이후).
> 근거 표기: **확인됨** = 코드·포털 화면·실측으로 확인 / **추정** = 코드에서 계산 / **확인 필요** = 외부 사실을 아직 검증하지 않음.

## 1. 결론

- **현재 구조(앱이 직접 호출)로는 2만 명을 지원하지 못합니다.** 실시간 혼잡도는 표준 사용 기준으로 동시 사용자 약 250명에서 2호선 일일 한도를 넘습니다(추정, §3).
- **서버 수집기로 바꾸면 외부 API 호출 수는 사용자 수와 무관하게 고정됩니다.** 그래서 2만 명, 10만 명, 그 이상에서도 공급 API 한도는 병목이 아닙니다.
- **규모가 커지면 병목이 Firestore 팬아웃(읽기 횟수와 전송량)으로 옮겨 갑니다.**
  - 2만~10만 명: Firestore 노선 문서 구독으로 충분합니다.
  - 10만 명 이상: 문서 크기 압축이 필수입니다.
  - 수십만~100만 명 이상: CDN 정적 JSON으로 넘어가는 것이 맞습니다(§5).

## 2. 대상 데이터 소스와 현재 상태

| 소스 | 제공처·한도 | 현재 구조 | 사용자 수에 비례? |
|---|---|---|---|
| 실시간 도착 | 서울 열린데이터 `realtimeStationArrival/ALL`, 키당 1,000회/일 (확인됨, `docs/realtime-arrival-contract.md`) | ✅ 서버 수집기 `functions/src/triggers/realtimeArrivalCollector.ts` (1분, 945회/일, 950 가드). 앱 기본값 `server` (`src/services/arrival/arrivalSource.ts:17-19`) | 기본 경로는 아님. **직접 호출 폴백은 비례** (§6) |
| 실시간 열차 위치 | 같은 서울 키 | 서버 `realtimePositions/all` 우선. 직접 호출 `src/hooks/useTrainPositions.ts:191` 존재 | 폴백 경로는 비례 |
| **실시간 혼잡도** | 공공데이터포털 B553766, `/getLine2·4·5·7` **각 10,000건/일**, 개발계정, 2026-12-19~2028-12-19 (확인됨, 2026-12-21 포털 화면) | ❌ 앱 직접 호출 `src/services/api/seoulMetroCongestionApi.ts`. 기기별 30초 캐시, 31초 폴링, #550부터 포그라운드·포커스일 때만 호출 | **비례** |
| 시간표(KRIC·DATA_PORTAL) | 각 포털 한도 (확인 필요) | 앱 직접 호출 `kricTimetableApi.ts`, `publicDataApi.ts`, `trainService.ts:342` | 비례. 다만 데이터가 거의 바뀌지 않아 캐시로 해결 가능 |

공통 위험(확인됨): 공공데이터포털 **일반 인증키 1개를 계정의 API 10개가 함께 씁니다.** 키가 번들에 들어가 있으므로, 추출되면 LiveMetro 외 9개 API의 한도와 정지 상태까지 같이 영향을 받습니다. 사용자가 늘수록 추출 가능성도 커집니다.

## 3. 현재 구조의 수용 한계 (혼잡도, 추정)

공식: `1인 일일 호출 = 화면 체류 분 × 60 / 31 (+ 복귀 시 1회)`. 기기 캐시는 공유되지 않으므로 `총 호출 = 사용자 수 × 1인 호출`입니다.

| 패턴 | 1인/일 | 한 노선 10,000건으로 버티는 인원 | 2만 명일 때 총 호출 |
|---|---|---|---|
| 가벼움 (출퇴근 각 5분) | ~20 | ~500명 | ~40만 |
| **표준 (각 10분)** | **~39** | **~250명** | **~78만** |
| 많음 (하루 30분) | ~58 | ~170명 | ~116만 |

- 4개 노선 합계 한도는 40,000건/일이지만, 2호선에 사용자가 몰리므로 실제 한계는 2호선 1개 노선이 정합니다.
- 출근 피크에 한도를 다 쓰면 퇴근 시간대에는 혼잡도가 아예 나오지 않습니다(한도는 KST 자정에 초기화됨, 확인 필요).
- 클라이언트 최적화(#550 포커스 게이트, 주기를 60초로 늘림)는 최대 약 2배 개선에 그치고, 여전히 사용자 수에 비례합니다.
- 운영계정 전환과 트래픽 증설은 한도를 키울 뿐 구조는 그대로입니다. 증설 조건과 최대치는 확인 필요입니다.

## 4. 목표 아키텍처 ★ — 혼잡도 서버 수집기

도착정보 수집기와 같은 패턴입니다(예산 가드, kill switch, 계약 문서).

```
Cloud Scheduler (1분, 운행 시간대만)
  └─ collectRealtimeCongestion (Functions v2, asia-northeast3, secret = DATA_GO_KR_SERVICE_KEY)
       ├─ getLine2/4/5/7 각 1회 (numOfRows=1000 → 노선 전체 열차)
       ├─ budget-YYYYMMDD 가드 (오퍼레이션별 상한, 예: 9,000)
       └─ Firestore: realtimeCongestion/line{2,4,5,7}   (+ realtimeCongestionMeta/status)
앱: realtimeCongestionService.getRealtimeLineSnapshot
       ├─ source=server: onSnapshot(realtimeCongestion/line{n}), occrDt·fetchedAt 5분 신선도 검사
       └─ source=direct: 기존 seoulMetroCongestionApi (kill switch, 기본값 아님)
```

### 4.1 호출 수 (확인됨: 노선 1회 호출 = 노선 전체 열차)

| 수집 주기 | 오퍼레이션당 일일 호출 (운행 20시간) | 한도 대비 |
|---|---|---|
| 60초 | 1,200 | 12% |
| 30초 | 2,400 | 24% |
| 10초 | 7,200 | 72% |

사용자가 몇 명이든 이 숫자는 같습니다. API 쪽에는 2만, 100만 명의 차이가 없습니다.
- 혼잡도 데이터 자체의 갱신 주기(`occrDt` 간격)를 실측해 수집 주기를 정합니다. 데이터보다 빠르게 수집하는 것은 낭비입니다(확인 필요).

### 4.2 문서 계약 초안 (v0, 구현 전 확정)

```ts
// realtimeCongestion/line{n}
{
  schemaVersion: 1,
  lineId: '2' | '4' | '5' | '7',
  fetchedAt: Timestamp,          // 수집기가 응답을 받은 시각
  trains: Array<{
    k: string,                   // congestionMatchKey(line, trainNo) — 앱 매칭 키 (seoulMetroCongestionApi.ts:67)
    no: string,                  // normalizeTrainNo(trainNo)
    d: 0 | 1 | null,             // 방향: 2호선 inOutSe, 그 외 upbdnbCd (mapDirection 규칙)
    st: string,                  // nowStnCd
    t: number,                   // occrDt epoch ms (KST 파싱 결과)
    r: Array<number | null>,     // congRateScar1..N (%), 끝의 null은 잘라냄
  }>
}
```

- 문서에는 원시값(혼잡률 %)만 넣습니다. 4단계 분류(`levelFromRate`)는 앱에서 합니다. 분류 기준(#547, #549)이 바뀌어도 서버를 다시 배포할 필요가 없게 하기 위해서입니다.
- 정규화·매칭 키 함수는 앱과 서버가 **같은 구현과 테스트 벡터**를 공유해야 합니다(도착 계약의 `bucketOf`와 같은 방식). 근거: #548의 2호선 끝 3자리 규칙, 4호선 6→4 치환.
- 크기(추정): 2호선 약 70편성 × 약 100B ≈ **7KB**. 원본 필드를 그대로 저장하면 약 50KB 이상입니다. 압축은 §5의 전송량 계산에 큰 영향을 줍니다.

### 4.3 월 비용 (2026-12-21 검토)

단가는 Cloud Billing Catalog(KRW, 2026-12-21 조회)에서 가져왔습니다. 사용량은 도착 수집기의 실측값(12-07~12-14, Cloud Monitoring)과 Firestore 문서 크기 실측값을 썼습니다.
- 계산 스크립트: `dev/active/realtime-scaling-cost/cost_model.py`
- 단가 원본: `dev/active/realtime-scaling-cost/prices.txt`
- 두 파일은 gitignore 대상이라 로컬에만 있습니다.

**단가 (Standard edition, Seoul)**

| 항목 | 단가 | 무료 구간 |
|---|---|---|
| 읽기 | ₩0.000511/건 (10만 건당 ₩51) | 5만 건/일 |
| 쓰기 | ₩0.00155/건 | 2만 건/일 |
| Firestore 인터넷 전송 (APAC→APAC) | ₩161/GiB (1TiB 초과 ₩148, 10TiB 초과 ₩107) | 10GiB/월 |
| Firebase Hosting 전송 | ₩202/GiB | 약 0.35GiB/일 |
| Cloud Run CPU / 메모리 | ₩0.0451/vCPU·s, ₩0.0047/GiB·s | 카탈로그에는 무료 구간 표시 없음 → 0으로 가정 |
| Cloud Scheduler | 작업 3개까지 무료, 이후 작업당 약 ₩134/월 | — |

**모델 가정**
- 일간 활성 사용자(DAU) 1명이 역 화면에 하루 20분 머뭅니다. 수집기는 1분마다 갱신하므로, 갱신 1회당 리스너마다 읽기 1건과 문서 1개 전송이 발생합니다.
- 도착 버킷 문서 크기: REST JSON 기준 평균 117,586B(최소 25,827B, 최대 207,750B, 실측)입니다.
  - 실제 전송 크기는 그 1/3로 하한을 잡았습니다(미검증). 범위는 하한~상한으로 표시합니다.
- 혼잡도 문서: 압축 스키마 7KB, 원본 그대로 저장 시 약 50KB(추정).

**고정비 (사용자 수와 무관, 월)**

| 항목 | 월 비용 | 근거 |
|---|---|---|
| 도착 수집기 CPU | ₩4,000 (gen1 CPU) ~ ₩21,500 (1 vCPU) | 실측 과금 인스턴스 시간 약 15,500초/일. #539의 gcf_gen1이 실제 배포에 반영됐는지는 수집기가 일시정지 상태라 미검증 |
| 도착 수집기 쓰기 | ₩2,050 | 실측 64,255건/일, 무료 2만 건 초과분 |
| 혼잡도 수집기 CPU | ₩900 ~ ₩1,900 | 하루 1,200틱, 틱당 3~6초(추정), gen1 |
| 혼잡도 쓰기 | ₩330 | 틱당 6건(문서 4개 + 상태 1 + 예산 1) |
| 스케줄러 | ₩0 | 작업 3개 이내 |
| **소계** | **약 ₩7,000 ~ ₩26,000** | |

**사용자 비례 비용 (월, DAU 기준)**

| DAU | 혼잡도 (압축 7KB) | 혼잡도 (원본 50KB) | 도착 버킷 (현재 구조) | **합계 (고정비 + 혼잡도 압축 + 도착)** |
|---|---|---|---|---|
| 2만 | ₩16,700 | ₩96,000 | ₩74,000 ~ ₩212,000 | **약 ₩10만 ~ ₩25만** |
| 10만 | ₩93,000 | ₩465,000 | ₩366,000 ~ ₩1,013,000 | **약 ₩47만 ~ ₩113만** |
| 100만 | ₩910,000 | ₩3,806,000 | ₩3,085,000 ~ ₩7,793,000 | **약 ₩400만 ~ ₩870만** |

**해석**
- **혼잡도 수집기를 추가하는 비용 자체는 작습니다.** 2만 DAU에서 월 약 ₩1.9만(고정비 + 사용자 비례)입니다. 조건은 압축 스키마 채택입니다. 원본 그대로 저장하면 같은 규모에서 약 6배가 됩니다.
- **비용 대부분은 이미 만들어 둔 도착 버킷 팬아웃에서 나옵니다.** 버킷 평균 약 115KB를 1분마다 리스너 전원에게 보내기 때문입니다. 도착 버킷은 전송비가 읽기비의 약 13~38배입니다.
- 열차 위치 화면은 `realtimePositions/all` 586KB(REST)를 갱신마다 보냅니다. 2만 DAU가 하루 5분씩 보면 월 약 ₩9만~₩26만이 더 듭니다(추정).
- 변경이 없는 갱신을 건너뛰는 최적화는 혼잡도에는 효과가 작습니다. 열차가 계속 움직여서 매분 값이 바뀌기 때문입니다.

**절감 수단 (효과 큰 순서, 추정)**
1. 도착 버킷 축소: 64개 → 256개로 늘리거나 역별 문서로 바꾸고, 앱이 쓰지 않는 필드를 제거합니다. 전송량이 1/4~1/10로 줄 수 있습니다. 앱과 서버 계약 변경이라 두 쪽을 함께 바꿔야 합니다.
2. 혼잡도는 처음부터 압축 스키마로 만듭니다(§4.2).
3. 화면이 안 보일 때 구독을 해제합니다. #550의 포커스·포그라운드 게이트를 Firestore 리스너에도 적용합니다.
4. 10만 DAU 이상이면 CDN 경로를 검토합니다. 혼잡도를 Hosting에서 gzip(약 3KB, 미검증)으로 60초마다 폴링하면 100만 DAU에서 월 약 ₩34만으로, Firestore 경로(약 ₩91만)보다 쌉니다. Hosting은 GiB당 단가가 더 비싸지만 읽기 요금이 없고 압축이 됩니다.

**확인 필요**
- 실제 전송 크기 압축 비율: 리스너 전송 프로토콜에서의 실제 크기
- 부가세(10%) 포함 여부, Cloud Run 무료 구간이 이 리전에 적용되는지
- 실제 DAU 비율과 평균 체류 시간: 앱 분석 데이터로 보정해야 합니다
- 위 금액은 모두 추정입니다. 배포 후에는 결제 콘솔의 SKU별 금액으로 대조합니다(`api-quota-capacity-planning` → `references/cloud-cost-and-function-error-triage.md` §3b).

## 5. 규모별 단계

| 규모 | 구성 | 병목·주의 |
|---|---|---|
| ~수백 명 | 현재(직접 호출 + #550 가드) | 2호선 한도 |
| 2만~10만 | ★ §4 서버 수집기 + Firestore 노선 문서 4개 | 직접 호출 폴백이 몰리는 것(§6), 문서 크기 |
| 10만~수십만 | §4 + 압축 스키마 필수 + 화면 비활성 시 구독 해제(#550 게이트 재사용) + 문서를 방향별로 분할 검토 | 전송량 비용. Firestore 동시 연결·리스너 한도는 확인 필요 |
| 수십만~100만+ | 수집기가 Cloud Storage/Firebase Hosting에 `congestion/line{n}.json`을 쓰고, `Cache-Control: max-age=30`으로 CDN이 서빙. 앱은 30~60초 폴링(포커스일 때만). Firestore는 메타 정보만 | 원본 비용은 고정이고 전송은 CDN 단가로 처리. 지연 시간은 캐시 TTL 이내 |

- 도착정보(`realtimeArrivals/bNN`, 64개 버킷)도 같은 규모 단계를 따릅니다. 수십만 명 이상이면 같은 CDN 전환을 검토합니다.
- 공급 API 한도는 모든 단계에서 고정입니다. 서버가 키 1개로 수집하므로, 운영계정 증설이나 키 여러 개를 합산하는 방식은 필요 없습니다.

## 6. 규모 확장 시 반드시 막아야 할 경로 (현재 코드 기준)

서버 모드여도 아래 호출부는 사용자 수에 비례할 수 있습니다. 확장 전에 각 호출부를 서버 경유로 바꾸거나 막아야 합니다.

1. **수집기 장애 시 직접 호출 폴백 쏠림:** 서버 문서가 오래되면 모든 기기가 동시에 직접 호출로 넘어갑니다. 서울 키 1,000회 한도는 수 분 안에 소진됩니다. 큰 규모에서는 폴백을 끄고 "일시적으로 확인 불가" 상태를 보여 주는 것이 맞습니다. 상태별 표시 규칙(에러와 빈 데이터 구분)을 유지합니다.
2. `src/hooks/useTrainPositions.ts:191` `getRealtimePosition` 직접 호출(폴백 경로로 보임. 서버 모드에서 실제 호출 조건은 확인 필요)
3. `src/services/monitoring/healthCheckService.ts:244` `getRealtimeArrival('강남역')`: 활성화되어 있으면 1인당 주기 호출입니다. 앱 진입점에서 초기화되는지 확인 필요입니다.
4. `src/services/data/dataManager.ts:154,378` `getAllStations`, `checkServiceStatus`: 호출 빈도 확인 필요
5. `src/services/train/trainService.ts:342`, `kricTimetableApi.ts`, `publicDataApi.ts` 시간표 계열: 서버 일일 배치 + Firestore/번들 캐시 대상

전수 조사 방법: `api-quota-capacity-planning` 스킬의 "every caller" 절차대로 API 클라이언트 심볼을 grep합니다. 각 호출부를 flag-aware와 direct로 분류하고, direct로 남는 항목을 별도로 계산합니다.

## 7. 보안·운영

- 서버 수집기로 바꾼 뒤에는 번들에서 `EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY`를 제거합니다(kill switch 기간이 끝난 뒤). 키는 Functions secret에만 둡니다.
- 키 폭발 반경: 계정 공용 키입니다(§2). 수집기 전용으로 **별도 계정이나 키를 분리**할 수 있는지 확인이 필요합니다. 분리하지 못하면 재발급할 때 API 10개를 쓰는 모든 곳을 함께 갱신해야 합니다.
- Firestore rules: `realtimeCongestion/*`는 클라이언트 읽기만 허용, `realtimeCongestionMeta/budget-*`는 읽기도 막습니다. 남용 방지를 위해 App Check도 적용합니다(도착 수집기와 같은 설정).
- 이용허락범위: 혼잡도 API 페이지 기준 "제한 없음"(Aside 12-19 기록). 대규모 재배포와 상업적 이용 조건은 확인 필요(Newton)입니다.

## 8. 구현 단계 (TDD, 승인 후)

| Phase | 내용 | 레인 | 게이트 |
|---|---|---|---|
| 0 | 계약 확정: §4.2 스키마, 매칭 키 테스트 벡터, 신선도 규칙. `docs/realtime-congestion-contract.md` | Jarvis | 리뷰 |
| 1a | 서버: `collectRealtimeCongestion`과 budget 가드, 파서 재사용(공유 순수 함수), 테스트 | Developer (`functions/`) | jest·tsc |
| 1b | 앱: `getRealtimeLineSnapshot`의 소스 플래그(기본값 `direct`), Firestore 구독, 신선도 검사, 테스트 | Developer (`src/services/congestion`) | jest·tsc·eslint |
| 2 | 통합 게이트(두 브랜치를 `--no-ff`로 병합) → QA ∥ Security(같은 SHA) → 수정 1회 | QA·Security | PASS |
| 3 | Functions 배포, secret 등록, rules 배포 | 영환님 승인(고위험) | 실제 수집 1회, 문서 키 대조 |
| 4 | 앱 기본값을 `server`로 전환(OTA), 1주 관찰 뒤 번들 키 제거 | Developer | 실기기 확인 |
| 5 | §6 직접 호출 경로 정리(폴백 쏠림 차단 포함) | Developer | 호출부 전수 표 |

1a와 1b는 쓰기 경로가 겹치지 않으므로 병렬로 진행합니다. 상세 절차는 `api-quota-capacity-planning` → `references/server-bulk-collector.md`의 "Rollout sequence"를 따릅니다.

### 성공 기준

- 외부 API 호출 수가 사용자 수와 무관함을 수치로 보입니다: budget 문서의 `calls`가 하루 1,200±(60초 주기 기준).
- 서버 모드에서 앱의 직접 호출 0건: 일일 카운터 `@livemetro/congestionApiDailyCalls`(#550)가 0으로 유지되어야 합니다.
- 매칭 회귀 0건: #548 fixture 재생 결과가 서버 경로에서도 같아야 합니다.

### 롤백

- 앱: `source=direct` kill switch(OTA) 또는 플래그 되돌리기.
- 서버: 스케줄 비활성화. 문서가 오래되면 앱은 신선도 검사에서 이를 감지해 표시를 숨깁니다.

## 9. 확인 필요 목록

1. Firestore 읽기·전송 단가(asia-northeast3), 동시 연결과 리스너 한도
2. 혼잡도 API의 실제 데이터 갱신 주기(`occrDt` 간격 실측)
3. 공공데이터포털 운영계정 전환 조건, 대규모 재배포·상업적 이용 조건
4. 수집기 전용으로 키나 계정을 분리할 수 있는지
5. §6 각 호출부가 서버 모드에서 실제로 실행되는 조건

## 근거

- 포털 확인: 2026-12-21 Aside 읽기 전용 점검(활용신청 10건 승인, 혼잡도 오퍼레이션별 10,000건, 일반 인증키 공용). 마스킹한 로그는 `.tmp/aside/datagokr-quota-2.masked.log`(gitignore, 로컬 전용).
- Security 리뷰 `congestion-key-sec`(조건부), 쿼터 가드 #550(QA PASS, 병합 `a2d5196c`, Preview OTA Android `01a298aa-43a0-7793-a81b-b2aebe3bb0ff`).
- 도착 수집기 계약: `docs/realtime-arrival-contract.md`, 구현: `functions/src/triggers/realtimeArrivalCollector.ts`.
