/**
 * One scheduler tick of the realtime arrival collector (pure logic, injected I/O).
 * Plan offsets for the KST minute → per offset: wait → budget guard → fetch ALL →
 * success: 64 bucket docs + status in one batch, then realtimePositions/all derived from the
 * same rows (separate commit, failure isolated → status.positionsOk); failure: status.lastErrorCode.
 * No retries inside a tick (the next tick tries again). The API key is never logged.
 * A throw while handling one offset (budget tx, fetch, commit) is recorded as
 * { error: 'FIRESTORE' } and the next offset still runs; consumed budget is not refunded.
 */
import { allBucketIds } from './bucket';
import { BudgetStore, DEFAULT_DAILY_LIMIT, blockBudgetForDay, tryConsumeBudget } from './budget';
import { groupRowsByBucket } from './group';
import { TOO_LARGE_CODE, parseAllResponse } from './parse';
import { MAX_POSITIONS_DOC_BYTES, PositionLines, derivePositions, estimateDocBytes } from './positions';
import { kstDateKey, planFetchOffsetsSec } from './schedule';

export const ARRIVALS_COLLECTION = 'realtimeArrivals';
export const META_COLLECTION = 'realtimeArrivalsMeta';
export const POSITIONS_COLLECTION = 'realtimePositions';
export const POSITIONS_DOC_ID = 'all';
export const SCHEMA_VERSION = 1;
export const FETCH_TIMEOUT_MS = 10_000;
export const QUOTA_EXCEEDED_CODE = 'ERROR-337';
export const OFFSET_FAILURE_CODE = 'FIRESTORE';
/**
 * Response body cap in UTF-8 bytes (#467). Observed max: 2,959 rows (contract doc, 2026-11-30)
 * at roughly 0.6–0.7 KB per row (estimate from a full sample row) ≈ 2 MB; 10 MiB is MAX_ROWS
 * (10,000) × ~1 KiB, i.e. ≥3x headroom over the observed size. Checked before JSON parsing.
 */
export const MAX_RESPONSE_BYTES = 10 * 1024 * 1024;

export interface DocWrite {
  readonly collection: typeof ARRIVALS_COLLECTION | typeof META_COLLECTION | typeof POSITIONS_COLLECTION;
  readonly id: string;
  readonly data: Record<string, unknown>;
  readonly merge?: boolean;
}

export interface ArrivalWriter {
  commit(writes: readonly DocWrite[]): Promise<void>;
}

export interface FetchResponseLike {
  readonly ok: boolean;
  readonly status: number;
  readonly headers?: { get(name: string): string | null };
  text(): Promise<string>;
}

export type FetchLike = (url: string, init: { signal: AbortSignal }) => Promise<FetchResponseLike>;

export interface CollectorLogger {
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
}

export interface CollectorDeps {
  readonly apiKey: string;
  readonly scheduleTime: Date;
  now(): Date;
  sleep(ms: number): Promise<void>;
  readonly fetch: FetchLike;
  readonly budget: BudgetStore;
  readonly writer: ArrivalWriter;
  readonly logger: CollectorLogger;
  readonly dailyLimit?: number;
  readonly timeoutMs?: number;
}

export type OffsetOutcome = 'ok' | 'budget-exhausted' | { readonly error: string };

const allUrl = (apiKey: string): string =>
  `http://swopenapi.seoul.go.kr/api/subway/${encodeURIComponent(apiKey)}/json/realtimeStationArrival/ALL`;

type FetchResult = { readonly body: unknown } | { readonly error: string };

async function fetchAll(deps: CollectorDeps): Promise<FetchResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? FETCH_TIMEOUT_MS);
  try {
    const res = await deps.fetch(allUrl(deps.apiKey), { signal: controller.signal });
    if (!res.ok) {
      controller.abort(); // a non-ok body is never read (any size); release the connection
      return { error: `HTTP-${res.status}` };
    }
    const declared = Number(res.headers?.get('content-length') ?? NaN);
    if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
      controller.abort(); // never read the oversized body; release the connection
      return { error: TOO_LARGE_CODE };
    }
    try {
      const text = await res.text();
      if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) return { error: TOO_LARGE_CODE };
      return { body: JSON.parse(text) as unknown };
    } catch {
      return { error: 'MALFORMED' };
    }
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    return { error: name === 'AbortError' ? 'TIMEOUT' : 'NETWORK' };
  } finally {
    clearTimeout(timer);
  }
}

function successWrites(rows: readonly unknown[], fetchedAt: Date): DocWrite[] {
  const grouped = groupRowsByBucket(rows);
  const buckets: DocWrite[] = allBucketIds().map((id) => ({
    collection: ARRIVALS_COLLECTION,
    id,
    data: { schemaVersion: SCHEMA_VERSION, fetchedAt, stations: grouped.get(id) ?? {} },
  }));
  let rowCount = 0;
  let stationCount = 0;
  grouped.forEach((stations) => {
    Object.values(stations).forEach((list) => { rowCount += list.length; stationCount += 1; });
  });
  const status: DocWrite = {
    collection: META_COLLECTION,
    id: 'status',
    merge: true,
    data: { fetchedAt, rowCount, stationCount, lastErrorCode: null, lastErrorAt: null },
  };
  return [...buckets, status];
}

/** Codes allowed on the public status doc: Seoul API shape or internal codes; else UNKNOWN. */
const PUBLIC_ERROR_CODE = /^(?:(?:INFO|ERROR)-\d{3}|TIMEOUT|NETWORK|MALFORMED|FIRESTORE|TOO_LARGE|HTTP-\d{3})$/;
export const UNKNOWN_ERROR_CODE = 'UNKNOWN';

export const toPublicErrorCode = (code: string): string =>
  PUBLIC_ERROR_CODE.test(code) ? code : UNKNOWN_ERROR_CODE;

/** Status fields for the positions doc; both writers merge to preserve each other's fields. */
const positionsStatusWrite = (ok: boolean, code: string | null): DocWrite => ({
  collection: META_COLLECTION,
  id: 'status',
  merge: true,
  data: { positionsOk: ok, positionsErrorCode: code },
});

export const POSITIONS_TOO_LARGE_CODE = TOO_LARGE_CODE;
export const POSITIONS_DERIVE_CODE = 'DERIVE';

/**
 * Positions contract v1 rule 6: after the bucket commit succeeded, write
 * realtimePositions/all (same fetchedAt). Never throws and never changes the
 * offset outcome; failures land in status.positionsOk / positionsErrorCode.
 */
async function writePositions(deps: CollectorDeps, rows: readonly unknown[], fetchedAt: Date): Promise<void> {
  try {
    let data: { schemaVersion: number; fetchedAt: Date; lines: PositionLines };
    let bytes: number;
    try {
      data = {
        schemaVersion: SCHEMA_VERSION, fetchedAt,
        lines: derivePositions(rows, (count) => {
          deps.logger.warn('collectRealtimeArrivals: invalid positions subwayIds skipped', { count });
        }),
      };
      bytes = estimateDocBytes(data);
    } catch {
      deps.logger.warn('collectRealtimeArrivals: positions derivation failed', { code: POSITIONS_DERIVE_CODE });
      await deps.writer.commit([positionsStatusWrite(false, POSITIONS_DERIVE_CODE)]);
      return;
    }
    if (bytes > MAX_POSITIONS_DOC_BYTES) {
      deps.logger.warn('collectRealtimeArrivals: positions doc too large, skipped', {
        code: POSITIONS_TOO_LARGE_CODE, bytes,
      });
      await deps.writer.commit([positionsStatusWrite(false, POSITIONS_TOO_LARGE_CODE)]);
      return;
    }
    try {
      await deps.writer.commit([
        { collection: POSITIONS_COLLECTION, id: POSITIONS_DOC_ID, data },
        positionsStatusWrite(true, null),
      ]);
    } catch {
      deps.logger.warn('collectRealtimeArrivals: positions write failed', { code: OFFSET_FAILURE_CODE });
      await deps.writer.commit([positionsStatusWrite(false, OFFSET_FAILURE_CODE)]);
    }
  } catch {
    // Status write failed too; the bucket result already stands. Code only (no message: may carry data).
    deps.logger.warn('collectRealtimeArrivals: positions status write failed', { code: OFFSET_FAILURE_CODE });
  }
}

/**
 * Same measure as positions' estimateDocBytes, kept separate on purpose: a failure in the
 * positions size estimate must stay isolated from the bucket path (positions contract v1).
 *
 * Why JSON bytes bound the Firestore doc size (#467 R1): pickRowFields stores string values only,
 * so a bucket doc is stations map → row arrays → row maps of strings. Firestore counts a string
 * value as UTF-8 bytes + 1 and a field name (map key) as UTF-8 bytes + 1; JSON spends ≥ 2 more
 * (quotes, plus ':' / ',' / escapes) on each, and arrays/maps cost Firestore only the sum of their
 * parts. The top-level schemaVersion (integer, 8 B) and fetchedAt (timestamp, 8 B) are within a few
 * bytes of their JSON form (fetchedAt's ISO string is longer). The rest — document name
 * ("realtimeArrivals/bNN" ≈ 40 B) + 32 B per doc — fits in the 900 KiB vs 1 MiB margin
 * (1,048,576 − 921,600 = 126,976 B ≈ 124 KiB). Non-string values (an integer is 8 B in Firestore
 * but 1–2 B in JSON) would break this bound, which is why they are dropped before grouping.
 */
const bucketDocBytes = (data: unknown): number => Buffer.byteLength(JSON.stringify(data), 'utf8');

/** Bucket docs over the 900KB doc cap, as { id, bytes } only (never doc values). */
function oversizedBuckets(writes: readonly DocWrite[]): { id: string; bytes: number }[] {
  return writes
    .filter((w) => w.collection === ARRIVALS_COLLECTION)
    .map((w) => ({ id: w.id, bytes: bucketDocBytes(w.data) }))
    .filter((b) => b.bytes > MAX_POSITIONS_DOC_BYTES);
}

const errorWrite = (code: string, at: Date): DocWrite => ({
  collection: META_COLLECTION,
  id: 'status',
  merge: true,
  data: { lastErrorCode: code, lastErrorAt: at },
});

async function collectOnce(deps: CollectorDeps): Promise<OffsetOutcome> {
  const dateKey = kstDateKey(deps.now());
  const allowed = await tryConsumeBudget(deps.budget, dateKey, deps.dailyLimit ?? DEFAULT_DAILY_LIMIT);
  if (!allowed) {
    deps.logger.info('collectRealtimeArrivals: daily budget exhausted, skipping', { dateKey });
    return 'budget-exhausted';
  }

  const fetched = await fetchAll(deps);
  const parsed = 'body' in fetched ? parseAllResponse(fetched.body) : null;
  if (parsed?.ok) {
    const fetchedAt = deps.now();
    const writes = successWrites(parsed.rows, fetchedAt);
    const oversized = oversizedBuckets(writes);
    if (oversized.length > 0) {
      // Fail closed: no bucket/positions writes this offset, so the batch never half-fails.
      deps.logger.warn('collectRealtimeArrivals: bucket doc too large, offset skipped', {
        code: TOO_LARGE_CODE, buckets: oversized,
      });
      await deps.writer.commit([errorWrite(TOO_LARGE_CODE, deps.now())]);
      return { error: TOO_LARGE_CODE };
    }
    await deps.writer.commit(writes);
    await writePositions(deps, parsed.rows, fetchedAt);
    return 'ok';
  }

  const code = toPublicErrorCode(parsed ? parsed.code : 'error' in fetched ? fetched.error : UNKNOWN_ERROR_CODE);
  if (code === QUOTA_EXCEEDED_CODE) await blockBudgetForDay(deps.budget, dateKey);
  await deps.writer.commit([errorWrite(code, deps.now())]);
  deps.logger.warn('collectRealtimeArrivals: realtime ALL fetch failed', { code, dateKey });
  return { error: code };
}

async function collectOnceSafely(deps: CollectorDeps): Promise<OffsetOutcome> {
  try {
    return await collectOnce(deps);
  } catch {
    // Log the code only: the exception message may carry the URL (API key) or doc data.
    deps.logger.warn('collectRealtimeArrivals: offset failed', { code: OFFSET_FAILURE_CODE });
    try {
      // Record the failure so status does not keep a stale success across repeated write failures.
      await deps.writer.commit([errorWrite(toPublicErrorCode(OFFSET_FAILURE_CODE), deps.now())]);
    } catch {
      deps.logger.warn('collectRealtimeArrivals: offset failure status write failed', { code: OFFSET_FAILURE_CODE });
    }
    return { error: OFFSET_FAILURE_CODE };
  }
}

export async function runCollectorTick(deps: CollectorDeps): Promise<OffsetOutcome[]> {
  const base = deps.scheduleTime.getTime();
  const outcomes: OffsetOutcome[] = [];
  for (const offsetSec of planFetchOffsetsSec(deps.scheduleTime)) {
    const waitMs = base + offsetSec * 1000 - deps.now().getTime();
    if (waitMs > 0) await deps.sleep(waitMs);
    outcomes.push(await collectOnceSafely(deps));
  }
  return outcomes;
}
