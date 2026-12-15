/**
 * collectRealtimeArrivals — server-side Seoul realtime arrival collector.
 * Calls realtimeStationArrival/ALL on a KST schedule (945 calls/day max, guarded at
 * 950 by realtimeArrivalsMeta/budget-YYYYMMDD) and fans rows out to 64 bucket docs
 * (realtimeArrivals/bNN) per docs/realtime-arrival-contract.md.
 */
import { getApps, initializeApp } from 'firebase-admin/app';
import { Firestore, getFirestore } from 'firebase-admin/firestore';
import * as logger from 'firebase-functions/logger';
import { defineSecret } from 'firebase-functions/params';
import { ScheduleOptions, onSchedule } from 'firebase-functions/v2/scheduler';
import { BudgetStore, BudgetTx, budgetDocId } from '../services/realtimeArrival/budget';
import {
  ArrivalWriter,
  META_COLLECTION,
  runCollectorTick,
} from '../services/realtimeArrival/collector';

const seoulSubwayApiKey = defineSecret('SEOUL_SUBWAY_API_KEY');

/** Budget transaction: all reads first, buffered writes applied at the end (Firestore rule). */
export function createFirestoreBudgetStore(db: Firestore): BudgetStore {
  const ref = (dateKey: string) => db.collection(META_COLLECTION).doc(budgetDocId(dateKey));
  return {
    runTransaction: <T>(fn: (tx: BudgetTx) => Promise<T>): Promise<T> =>
      db.runTransaction(async (t) => {
        const pending = new Map<string, number>();
        const result = await fn({
          getCalls: async (dateKey) => {
            const calls = (await t.get(ref(dateKey))).get('calls');
            return typeof calls === 'number' ? calls : 0;
          },
          setCalls: (dateKey, calls) => { pending.set(dateKey, calls); },
        });
        pending.forEach((calls, dateKey) => { t.set(ref(dateKey), { calls }, { merge: true }); });
        return result;
      }),
  };
}

export function createFirestoreArrivalWriter(db: Firestore): ArrivalWriter {
  return {
    async commit(writes) {
      const batch = db.batch();
      writes.forEach((w) => {
        const docRef = db.collection(w.collection).doc(w.id);
        if (w.merge) batch.set(docRef, w.data, { merge: true });
        else batch.set(docRef, w.data);
      });
      await batch.commit();
    },
  };
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * maxInstances 1 alone does not serialize 2nd-gen runs (one instance may serve
 * concurrent requests); concurrency 1 keeps a late tick from overlapping the next.
 */
export const COLLECTOR_SCHEDULE_OPTIONS = {
  schedule: 'every 1 minutes',
  timeZone: 'Asia/Seoul',
  region: 'asia-northeast3',
  secrets: [seoulSubwayApiKey],
  timeoutSeconds: 90,
  retryCount: 0,
  maxInstances: 1,
  concurrency: 1,
  cpu: 'gcf_gen1',
} as const satisfies ScheduleOptions;

export const collectRealtimeArrivals = onSchedule(
  COLLECTOR_SCHEDULE_OPTIONS,
  async (event) => {
    const apiKey = seoulSubwayApiKey.value();
    if (!apiKey) {
      logger.error('collectRealtimeArrivals: SEOUL_SUBWAY_API_KEY is not set');
      return;
    }
    if (getApps().length === 0) initializeApp();
    const db = getFirestore();
    const parsed = new Date(event.scheduleTime);
    const scheduleTime = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

    const outcomes = await runCollectorTick({
      apiKey,
      scheduleTime,
      now: () => new Date(),
      sleep,
      fetch: (url, init) => fetch(url, init),
      budget: createFirestoreBudgetStore(db),
      writer: createFirestoreArrivalWriter(db),
      logger,
    });
    logger.info('collectRealtimeArrivals: tick done', { outcomes });
  },
);
