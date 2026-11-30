/**
 * realtimeArrivals buckets and realtimeArrivalsMeta (arrival-collector contract v1):
 * buckets and status are readable by signed-in users only (FIX1) and never client-writable; budget
 * counters are server-only (no read, no write).
 */
import { after, beforeEach, describe, it } from 'node:test';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { assertDenied, assertSucceeds, cleanup, clearData, dbAs, seed } from './helpers.mjs';

const bucket = () => ({
  schemaVersion: 1,
  fetchedAt: new Date(),
  stations: { 강남: [{ statnNm: '강남', subwayId: '1002', barvlDt: '60' }] },
});
const status = () => ({
  fetchedAt: new Date(), rowCount: 1, stationCount: 1, lastErrorCode: null, lastErrorAt: null,
});

describe('realtimeArrivals rules', () => {
  beforeEach(async () => {
    await clearData();
    await seed('realtimeArrivals/b08', bucket());
    await seed('realtimeArrivalsMeta/status', status());
    await seed('realtimeArrivalsMeta/budget-20261130', { calls: 12 });
  });
  after(cleanup);

  it('unauthenticated read of a bucket is denied (FIX1)', async () => {
    await assertDenied(getDoc(doc(dbAs(null), 'realtimeArrivals/b08')));
  });

  it('signed-in read of a bucket is allowed', async () => {
    await assertSucceeds(getDoc(doc(dbAs('alice'), 'realtimeArrivals/b08')));
  });

  it('signed-in write/delete of a bucket is denied', async () => {
    const db = dbAs('alice');
    await assertDenied(setDoc(doc(db, 'realtimeArrivals/b08'), bucket()));
    await assertDenied(setDoc(doc(db, 'realtimeArrivals/b99'), bucket()));
    await assertDenied(deleteDoc(doc(db, 'realtimeArrivals/b08')));
  });

  it('unauthenticated write of a bucket is denied', async () => {
    await assertDenied(setDoc(doc(dbAs(null), 'realtimeArrivals/b08'), bucket()));
  });

  it('unauthenticated read of status is denied (FIX1)', async () => {
    await assertDenied(getDoc(doc(dbAs(null), 'realtimeArrivalsMeta/status')));
  });

  it('signed-in write of status is denied', async () => {
    await assertDenied(setDoc(doc(dbAs('alice'), 'realtimeArrivalsMeta/status'), status()));
  });

  it('budget document read is denied (anonymous and signed-in)', async () => {
    await assertDenied(getDoc(doc(dbAs(null), 'realtimeArrivalsMeta/budget-20261130')));
    await assertDenied(getDoc(doc(dbAs('alice'), 'realtimeArrivalsMeta/budget-20261130')));
  });

  it('listing the realtimeArrivalsMeta collection is denied (budget docs not enumerable)', async () => {
    await assertDenied(getDocs(collection(dbAs(null), 'realtimeArrivalsMeta')));
    await assertDenied(getDocs(collection(dbAs('alice'), 'realtimeArrivalsMeta')));
  });

  it('status delete is denied', async () => {
    await assertDenied(deleteDoc(doc(dbAs(null), 'realtimeArrivalsMeta/status')));
    await assertDenied(deleteDoc(doc(dbAs('alice'), 'realtimeArrivalsMeta/status')));
  });

  it('unauthenticated write of status and budget is denied', async () => {
    const db = dbAs(null);
    await assertDenied(setDoc(doc(db, 'realtimeArrivalsMeta/status'), status()));
    await assertDenied(setDoc(doc(db, 'realtimeArrivalsMeta/budget-20261130'), { calls: 0 }));
  });

  it('read of a subcollection under a bucket is denied', async () => {
    await seed('realtimeArrivals/b08/x/y', { v: 1 });
    await assertDenied(getDoc(doc(dbAs(null), 'realtimeArrivals/b08/x/y')));
    await assertDenied(getDoc(doc(dbAs('alice'), 'realtimeArrivals/b08/x/y')));
  });

  it('budget document write is denied', async () => {
    await assertDenied(setDoc(doc(dbAs('alice'), 'realtimeArrivalsMeta/budget-20261130'), { calls: 0 }));
  });
});
