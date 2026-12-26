# API Reference

## Seoul Metro API Integration

### Real-Time Arrival API

**Base URL:** `http://swopenapi.seoul.go.kr/api/subway/{API_KEY}/json/realtimeStationArrival/{START}/{END}/{STATION_NAME}`

> **평문 HTTP 전용 (HTTPS 미지원).** 그래서 두 호스트(`swopenapi.seoul.go.kr`, `openapi.seoul.go.kr`)만 예외로 허용한다 — iOS는 `app.json`의 ATS `NSExceptionDomains`, Android는 config plugin `plugins/withSeoulApiCleartext.js`(`res/xml/network_security_config.xml`). 예외가 없으면 Android 9+ 에서 모든 실시간 호출이 즉시 차단된다. 전역 cleartext 허용은 금지.

**Key Fields in Response:**
| Field | Description |
|-------|-------------|
| `arvlMsg2`, `arvlMsg3` | Arrival messages ("2분후[1번째전]", "곧 도착") |
| `barvlDt` | Remaining seconds until arrival (numeric, **prefer this over `arvlMsg2` text parsing**) |
| `arvlCd` | Arrival status code: `'0'` 진입, `'1'` 도착, `'2'` 출발(당역 출발), `'3'` 전역 출발, `'4'` 전역 진입, `'5'` 전역 도착, `'99'` 운행 중 |
| `btrainNo` | Train number |
| `ordkey` | Sequence key (used in `trainId` derivation alongside `btrainNo` + `statnId`) |
| `updnLine` | Direction (`'상행'` / `'하행'` / `'내선'` / `'외선'` — 2호선 순환선은 `'내선'`/`'외선'` 사용) |
| `trainLineNm` | Line name |
| `bstatnNm` | Destination station |
| `statnId` | Station ID (4-digit, e.g., `'0222'`) |

**Filtering rules** (applied in `arrivalService.convertToArrivalInfo`):
- `arvlCd === '2'` (당역 출발): excluded — train just left, no actionable info
- Empty result sets are **not cached** to avoid 60s stale empty state

**trainId derivation**: `${btrainNo}_${ordkey}_${statnId}_${index}` (deterministic, FlatList-key safe).
Avoid `Date.now()` in IDs — it churns every poll and breaks memoization.

**Response shapes — success vs failure** (PR #153, 2026-05-21):

Seoul Open API delivers both success and failure over **HTTP 200** in two different JSON shapes. The 8088 timetable portal adds a third. Any caller that only checks one shape silently swallows the others as empty data:

| Shape | Where | Trigger |
|-------|-------|---------|
| Wrapped: `{ errorMessage: {code, message}, realtimeArrivalList: [...] }` | Realtime API success + known/documented errors | Success has `errorMessage.code === 'INFO-000'` |
| Top-level: `{ status, code, message }` (no `errorMessage` wrapper, no payload list) | Realtime/`SearchInfoBySubwayNameService` gateway failures | Auth `INFO-100`, unmatched query `INFO-200`, quota/dispatcher `ERROR-3xx` |
| Top-level RESULT: `{ RESULT: { CODE, MESSAGE } }` (no service wrapper) | 8088 timetable portal gateway failures | Same categories as above, different envelope |

`getRealtimeArrival` / `getStationsByLine` / `getStationTimetable` all use `extractSeoulApiErrorCode(data)` to normalize across shapes — any non-`INFO-000` code is thrown as `SeoulApiError` with category + diagnostic `console.warn`. Without this normalization, an expired API key surfaces as a persistent "no trains" empty state instead of an actionable auth error.

When debugging an empty arrival list, the **diagnostic log line** identifies the root cause precisely:
```
[SeoulSubwayApi] Realtime arrival error for "<stationName>": code=<code> category=<auth|quota|transient|client|unknown> message=<…>
```
- `code=INFO-100` → API key invalid/expired. Rotate `EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY`. Metro inlines `EXPO_PUBLIC_*` at build time — run `expo start --clear` after.
- `code=INFO-200` → station name doesn't match a dataset row. Trace navigation params (NFC vs NFD, accidental `역` suffix, etc.).
- `code=ERROR-3xx` → quota / dispatcher. `timetableKeyManager` will rotate to a backup key (`_KEY_2`) if registered; otherwise back off.

See [postmortem: 신설동 빈 화면](../postmortems/2026-05-shinseoldong-empty-screen.md) for the full incident chain that led to this layer.

### Timetable API

**Base URL:** `http://openAPI.seoul.go.kr:8088/{API_KEY}/json/SearchSTNTimeTableByIDService/{START}/{END}/{STATION_CODE}/{WEEK_TAG}/{INOUT_TAG}/`

**Parameters:**
| Parameter | Values |
|-----------|--------|
| `WEEK_TAG` | '1' (Weekday), '2' (Saturday), '3' (Sunday/Holiday) |
| `INOUT_TAG` | '1' (Up/Inner), '2' (Down/Outer) |

**Authentication key**: separate from real-time API.
- Real-time arrivals: `EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY` (실시간 인증키)
- Timetable: `EXPO_PUBLIC_DATA_PORTAL_API_KEY` (일반 인증키, "데이터 포털")
- Cross-using keys returns 401. Both keys are issued from the same data.seoul.go.kr account but require separate application.

**Key fallback**: `timetableKeyManager` rotates between primary/secondary keys (`EXPO_PUBLIC_DATA_PORTAL_API_KEY` + `_KEY_2`) on quota exhaustion or auth failure. On parse failure (XML/HTML response when key invalid), `timetableKeyManager.reportError()` is called automatically.

**`WEEK_TAG` derivation**:
- Weekday → `'1'`, Saturday → `'2'`, Sunday → `'3'`
- **Korean public holidays falling on weekdays also use `'3'`** — handled by `isKoreanHoliday()` (`src/utils/koreanHolidays.ts`). Without this, ~12-15 days/year show wrong schedule (e.g., 어린이날 화요일).

**Web platform**: Timetable endpoint is HTTP-only (mixed-content blocked in browsers). Calls from `Platform.OS === 'web'` throw `TimetableUnsupportedOnWebError`. UI surfaces this as "시간표는 모바일 앱에서 확인할 수 있습니다" instead of empty state.

**Time comparison**: Use `toSecondsOfDay()` (`src/utils/timeUtils.ts`) — accepts non-zero-padded `"9:35:00"` and hours ≥ 24 (next-day rows like `"25:30:00"`). String lexicographic compare ranks `"9:35:00" > "14:30:00"` (broken).

**Late-night carry-over**: At 22:00+, include schedule rows < 03:00 as upcoming. Seoul subway runs until ~01:00 next-day; otherwise users at 23:55 see zero upcoming trains.

**Observability on parse failure**: When `SearchSTNTimeTableByIDService` returns XML/HTML (typical for invalid key or quota exhaustion), the response is cloned, content-type and first 300 bytes are logged with the **API key masked**, and the error is rethrown with diagnostic context.

### Realtime Congestion API (서울교통공사, lines 2·4·5·7)

`EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY` — 공공데이터포털(data.go.kr) **일반 인증키(Decoding)**. 서울교통공사 실시간 혼잡도(`B553766/congestion`) 전용이며 시간표용 `EXPO_PUBLIC_DATA_PORTAL_API_KEY`(data.seoul.go.kr)와 별개 키다. 키가 없으면 기능이 꺼진다: `isRealtimeCongestionAvailable()`가 false → StationDetail 첫 도착 카드·TrainSelection 선택 카드의 칸별 막대·빈 행·출처 캡션이 모두 숨겨지고 구독도 하지 않는다. 지원 노선은 2·4·5·7호선뿐이며, 그 밖의 노선도 같은 방식으로 숨긴다. 폴링은 31초(`REALTIME_CONGESTION_POLL_MS`), 관측 시각이 5분(`REALTIME_CONGESTION_MAX_AGE_MS`)을 넘은 데이터는 버린다. 혼잡률 0% 칸은 미측정으로 보고 "정보 없음"으로 표시하며 추천 후보에서 뺀다.

### Official Notice API (서울교통공사 공지, `B553766/ntce/getNtceList`)

키는 `EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY` 다. 시간표용 `EXPO_PUBLIC_DATA_PORTAL_API_KEY` 로 부르면 HTTP 403 이 온다. 운행 중단·지연·종료 판정과 만료(지연 2시간, 중단 12시간)는 `src/services/api/serviceNotice.ts` 한 곳에 있다. `noftSeCd`·`nonstopYn` 은 중단 여부와 맞지 않아 쓰지 않는다. 목록과 제목에 노선이 없으면 과천선·안산선은 4호선, 일산선은 3호선으로 본다. 경부선·경인선·경원선·장항선은 1호선이 아닌 열차도 다녀 연결하지 않는다. `noftOcrnDt` 는 시간대 표기가 없는 한국 시각이고 `xcseSitn*Dt` 는 UTC 다.

### Service Disruption Detection

The `dataManager.detectServiceDisruptions()` method scans arrival messages for keywords:
- **Suspension:** "운행중단", "전면중단", "운행불가"
- **Incidents:** "장애", "고장", "사고", "탈선", "화재"

### Delay Detection (currently disabled)

`dataManager.detectDelays()` returns `[]` as of 2026-04-25. The previous implementation treated "time until arrival" as schedule deviation, flagging every train >5 min out as "delayed" — false alerts on every normal trip.

Real delay detection requires comparing realtime arrivals against the timetable (`seoulSubwayApi.getStationTimetable`). Tracked as follow-up work; do not re-enable without timetable cross-reference.

### arrivalService Contract (`src/services/arrival/arrivalService.ts`)

Wraps `seoulSubwayApi` with rate limiting (30s min polling), retry (exponential backoff), AsyncStorage caching, and subscription multiplexing. Singleton `arrivalService` exported alongside the `ArrivalService` class for custom instances.

**Public API**:

```typescript
arrivalService.getArrivals(
  stationName: string,
  options?: GetArrivalsOptions
): Promise<ArrivalInfo>

arrivalService.subscribe(
  stationName: string,
  callback: (arrival: ArrivalInfo | null, error?: Error) => void,
  intervalMs?: number,
  options?: GetArrivalsOptions
): () => void  // unsubscribe

arrivalService.clearCache(stationName?: string): Promise<void>
arrivalService.destroy(): void
```

**`GetArrivalsOptions.throwOnError`** (PR #140, added 2026-05-17):

By default, `getArrivals` swallows errors from its single fetch (`fetchShared` → `seoulSubwayApi`, whose `withRetry` is the only retry layer) and falls back to cached data, or returns an empty `ArrivalInfo` (`source: 'cache'`) when no cache exists. This is the *legacy behavior* — `throwOnError: false`.

When `throwOnError: true`, the retry chain still runs in full, but the cache fallback layer is bypassed: the original error (often `SeoulApiError` with a category — `quota` / `auth` / `transient` / `rateLimit` / `network`) is re-thrown. Subscribers receive the error via the second callback argument.

| Caller | `throwOnError` | Reason |
|--------|----------------|--------|
| `dataManager.subscribeToRealtimeUpdates` | `true` | Routes errors to `ErrorFallback` (`src/components/common/ErrorFallback.tsx`) which branches on `SeoulApiError.category` for user-friendly copy. Direct cache fallback would mask the category and reduce diagnostic value. |
| Direct callers of `arrivalService.getArrivals` (legacy) | `undefined` / `false` | Cache fallback preserves stale data on transient outages — acceptable for code paths that don't surface errors to a category-aware UI. |

**Caching policy summary**:

- Successful arrivals (`arrivals.length > 0`): cached with TTL `cacheTTL` (default 60s).
- Empty arrivals: **not** cached — next call re-fetches immediately (avoids 60s of stale empty state on transient API hiccup).
- Within `minPollingInterval` (30s default): cached data returned without API hit. This is the legal Seoul API rate-limit floor.
- On failure with `throwOnError: false`: cache (if present, regardless of expiry-vs-polling-interval), then empty-info, then never throws.
- On failure with `throwOnError: true`: original error re-thrown after retries exhaust. Cache is not consulted.

**Subscription multiplexing**: Multiple subscribers for the same `stationName` share a single polling interval. The interval starts on first subscriber and stops on last unsubscribe. Each subscriber receives every poll's result independently. `options` from the first subscriber wins for the interval-level behavior (throwOnError applies to all subsequent polls).

**Cleanup**: `arrivalService.destroy()` clears all intervals + subscriptions + fetch timestamps. Tests must call it in `afterEach`.

## Firebase Integration

### Firestore Collections

```
subwayLines/          # Line metadata (color, name, sequence)

stations/             # Station info with coordinates
  ├─ lineId          # References subwayLines
  ├─ coordinates     # {latitude, longitude}
  └─ transfers[]     # Transfer station IDs

trains/               # Real-time train positions
  ├─ currentStationId
  ├─ arrivalTime     # Timestamp
  └─ status          # NORMAL | DELAYED | SUSPENDED | EMERGENCY

trainDelays/          # Delay/disruption alerts
  ├─ severity        # MINOR | MODERATE | MAJOR | SEVERE
  └─ affectedStations[]

congestionData/       # Train car congestion levels

congestionReports/    # Crowdsourced per-car congestion reports
  ├─ trainId, lineId, stationId, direction
  ├─ carNumber        # 1-N car index
  ├─ congestionLevel  # LOW | MODERATE | HIGH | CROWDED
  ├─ reporterId       # Author uid (firestore.rules: create requires == request.auth.uid)
  └─ timestamp, expiresAt

congestionSummary/    # Aggregated per-train congestion (doc id: {lineId}_{direction}_{trainId})
  ├─ cars[]           # Per-car congestion level + reportCount
  ├─ overallLevel
  └─ reportCount, lastUpdated

delayReports/         # User-submitted delay reports (Phase 3)
  ├─ userId           # Report author's user ID
  ├─ userDisplayName  # Author's name; masked ("김**") before write unless the user turned anonymous off
  ├─ lineId           # Affected line (1-9)
  ├─ stationId        # Station where delay observed
  ├─ stationName      # Station name (display)
  ├─ reportType       # DELAY | ACCIDENT | CROWDED | SIGNAL_ISSUE | DOOR_ISSUE | STOPPED | OTHER
  ├─ severity         # LOW | MEDIUM | HIGH | CRITICAL
  ├─ description      # Optional detailed description
  ├─ estimatedDelayMinutes  # Optional delay estimate
  ├─ timestamp        # Report submission time
  ├─ expiresAt        # Auto-expire time (default: timestamp + 2 hours)
  ├─ upvotes          # Upvote count
  ├─ upvotedBy[]      # User IDs who upvoted
  ├─ verified         # Official verification status
  └─ status           # ACTIVE | RESOLVED | EXPIRED
```

### Firebase Subscription Pattern

```typescript
// Train updates subscription
const unsubscribe = trainService.subscribeToTrainUpdates(
  stationId,
  (trains) => {
    // Handle real-time updates
  }
);

// Clean up on unmount
return () => unsubscribe();
```

### Delay Reports Subscription

```typescript
import { delayReportService } from '@/services/delay/delayReportService';
import { anonymizeDisplayName } from '@/models/reportComment';

// Subscribe to real-time delay reports
const unsubscribe = delayReportService.subscribeToActiveReports(
  (reports) => {
    // Handle new reports
  }
);

// Submit a new report
await delayReportService.submitReport({
  userId: user.id,
  userDisplayName: anonymizeDisplayName(user.displayName), // mask before writing; full name only if the user turned anonymous off
  lineId: '2',
  stationId: 'gangnam',
  stationName: '강남',
  reportType: ReportType.DELAY,
  severity: ReportSeverity.MEDIUM,
  description: '열차가 10분째 멈춰있습니다',
  estimatedDelayMinutes: 10,
});

// Upvote a report
await delayReportService.upvoteReport(reportId, userId);
```

**Important:** Always clean up Firebase subscriptions in useEffect return functions to prevent memory leaks.

## Environment Variables

Copy `.env.example` to `.env` and fill in actual values. **`.env` is git-ignored** (`.gitignore:24`); never commit secrets.

```bash
# Firebase Configuration (all prefixed with EXPO_PUBLIC_ for client access)
EXPO_PUBLIC_FIREBASE_API_KEY=
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=
EXPO_PUBLIC_FIREBASE_PROJECT_ID=
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
EXPO_PUBLIC_FIREBASE_APP_ID=

# Seoul Open Data API — Real-Time Arrival (실시간 인증키)
# Up to 3 keys for fallback rotation via timetableKeyManager
EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY=
EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY_2=
EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY_3=
SEOUL_SUBWAY_API_BASE_URL=http://swopenapi.seoul.go.kr/api/subway

# Seoul Open Data API — Data Portal (일반 인증키, separate application required)
# Used for timetable, station info, and other static data endpoints
EXPO_PUBLIC_DATA_PORTAL_API_KEY=
EXPO_PUBLIC_DATA_PORTAL_API_KEY_2=
```

**Notes**:
- Expo requires `EXPO_PUBLIC_` prefix for variables accessible in client code.
- Real-time and data portal keys are **separately issued** from data.seoul.go.kr — using one for the other returns 401.
- `.editorconfig` enforces `[.env*] trim_trailing_whitespace = true` + `indent_style = unset` to prevent silent dotenv parsing failures from leading indent or trailing whitespace.

**Migration note (2026-05-03)**: Variable `EXPO_PUBLIC_DATA_GO_KR_API_KEY` was renamed to `EXPO_PUBLIC_DATA_PORTAL_API_KEY`. Update local `.env` and CI/CD secret stores accordingly.
