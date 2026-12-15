import type { Firestore } from 'firebase-admin/firestore';
import {
  COLLECTOR_SCHEDULE_OPTIONS,
  createFirestoreArrivalWriter,
  createFirestoreBudgetStore,
} from '../realtimeArrivalCollector';
import { tryConsumeBudget, blockBudgetForDay } from '../../services/realtimeArrival/budget';

interface SetCall { path: string; data: unknown; opts?: unknown }

/** Minimal fake of the Admin Firestore surface the adapters use. */
function fakeDb(docs: Record<string, Record<string, unknown>> = {}) {
  const txSets: SetCall[] = [];
  const batchSets: SetCall[] = [];
  const reads: string[] = [];
  let commits = 0;
  const ref = (c: string, id: string) => ({ path: `${c}/${id}` });
  const db = {
    collection: (c: string) => ({ doc: (id: string) => ref(c, id) }),
    runTransaction: async <T>(fn: (t: unknown) => Promise<T>): Promise<T> =>
      fn({
        get: async (r: { path: string }) => {
          reads.push(r.path);
          const data = docs[r.path];
          return { get: (field: string) => data?.[field] };
        },
        set: (r: { path: string }, data: unknown, opts?: unknown) => {
          txSets.push({ path: r.path, data, opts });
        },
      }),
    batch: () => ({
      set: (r: { path: string }, data: unknown, opts?: unknown) => {
        batchSets.push(opts === undefined ? { path: r.path, data } : { path: r.path, data, opts });
      },
      commit: async () => { commits += 1; },
    }),
  };
  return { db: db as unknown as Firestore, txSets, batchSets, reads, commits: () => commits };
}

describe('createFirestoreBudgetStore', () => {
  it('missing budget doc reads as 0 and writes {calls: 1} with merge on the KST-day path', async () => {
    const f = fakeDb();
    expect(await tryConsumeBudget(createFirestoreBudgetStore(f.db), '20261130')).toBe(true);
    expect(f.reads).toEqual(['realtimeArrivalsMeta/budget-20261130']);
    expect(f.txSets).toEqual([
      { path: 'realtimeArrivalsMeta/budget-20261130', data: { calls: 1 }, opts: { merge: true } },
    ]);
  });

  it('refuses without writing when calls already reached the limit', async () => {
    const f = fakeDb({ 'realtimeArrivalsMeta/budget-20261130': { calls: 950 } });
    expect(await tryConsumeBudget(createFirestoreBudgetStore(f.db), '20261130')).toBe(false);
    expect(f.txSets).toEqual([]);
  });

  it('non-numeric calls field is treated as 0', async () => {
    const f = fakeDb({ 'realtimeArrivalsMeta/budget-20261130': { calls: 'x' } });
    expect(await tryConsumeBudget(createFirestoreBudgetStore(f.db), '20261130')).toBe(true);
    expect(f.txSets[0].data).toEqual({ calls: 1 });
  });

  it('blockBudgetForDay writes calls 1000', async () => {
    const f = fakeDb({ 'realtimeArrivalsMeta/budget-20261130': { calls: 7 } });
    await blockBudgetForDay(createFirestoreBudgetStore(f.db), '20261130');
    expect(f.txSets).toEqual([
      { path: 'realtimeArrivalsMeta/budget-20261130', data: { calls: 1000 }, opts: { merge: true } },
    ]);
  });
});

describe('createFirestoreArrivalWriter', () => {
  it('bucket docs are plain set (full overwrite), error status uses merge, one commit', async () => {
    const f = fakeDb();
    await createFirestoreArrivalWriter(f.db).commit([
      { collection: 'realtimeArrivals', id: 'b08', data: { schemaVersion: 1, stations: {} } },
      { collection: 'realtimeArrivalsMeta', id: 'status', merge: true, data: { lastErrorCode: 'NETWORK' } },
    ]);
    expect(f.batchSets).toEqual([
      { path: 'realtimeArrivals/b08', data: { schemaVersion: 1, stations: {} } },
      { path: 'realtimeArrivalsMeta/status', data: { lastErrorCode: 'NETWORK' }, opts: { merge: true } },
    ]);
    expect(f.commits()).toBe(1);
  });
});

describe('collectRealtimeArrivals schedule options', () => {
  it('runs one request at a time on a single instance (no overlapping ticks)', () => {
    expect(COLLECTOR_SCHEDULE_OPTIONS.concurrency).toBe(1);
    expect(COLLECTOR_SCHEDULE_OPTIONS.maxInstances).toBe(1);
  });

  it('uses gen1 CPU sizing for the I/O-bound 256MiB collector', () => {
    expect(COLLECTOR_SCHEDULE_OPTIONS.cpu).toBe('gcf_gen1');
  });
});
