/**
 * One scheduler tick of the realtime arrival collector (pure logic, injected I/O).
 * Plan offsets for the KST minute → per offset: wait → budget guard → fetch ALL →
 * success: 64 bucket docs + status in one batch; failure: status.lastErrorCode.
 * No retries inside a tick (the next tick tries again). The API key is never logged.
 * A throw while handling one offset (budget tx, fetch, commit) is recorded as
 * { error: 'FIRESTORE' } and the next offset still runs; consumed budget is not refunded.
 */
import { allBucketIds } from './bucket';
import { BudgetStore, DEFAULT_DAILY_LIMIT, blockBudgetForDay, tryConsumeBudget } from './budget';
import { groupRowsByBucket } from './group';
import { parseAllResponse } from './parse';
import { kstDateKey, planFetchOffsetsSec } from './schedule';

export const ARRIVALS_COLLECTION = 'realtimeArrivals';
export const META_COLLECTION = 'realtimeArrivalsMeta';
export const SCHEMA_VERSION = 1;
export const FETCH_TIMEOUT_MS = 10_000;
export const QUOTA_EXCEEDED_CODE = 'ERROR-337';
export const OFFSET_FAILURE_CODE = 'FIRESTORE';

export interface DocWrite {
  readonly collection: typeof ARRIVALS_COLLECTION | typeof META_COLLECTION;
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
  json(): Promise<unknown>;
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
    try {
      return { body: await res.json() };
    } catch {
      return { error: res.ok ? 'MALFORMED' : `HTTP-${res.status}` };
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
    data: { fetchedAt, rowCount, stationCount, lastErrorCode: null, lastErrorAt: null },
  };
  return [...buckets, status];
}

/** Codes allowed on the public status doc: Seoul API shape or internal codes; else UNKNOWN. */
const PUBLIC_ERROR_CODE = /^(?:(?:INFO|ERROR)-\d{3}|TIMEOUT|NETWORK|MALFORMED|FIRESTORE|HTTP-\d{3})$/;
export const UNKNOWN_ERROR_CODE = 'UNKNOWN';

export const toPublicErrorCode = (code: string): string =>
  PUBLIC_ERROR_CODE.test(code) ? code : UNKNOWN_ERROR_CODE;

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
    await deps.writer.commit(successWrites(parsed.rows, deps.now()));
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
