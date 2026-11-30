/**
 * realtimePositions/all (positions contract v1): readable by signed-in users only (FIX1), never
 * client-writable. Adding it must not open neighbouring collector paths.
 */
import { after, beforeEach, describe, it } from 'node:test';
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { assertDenied, assertSucceeds, cleanup, clearData, dbAs, seed } from './helpers.mjs';

const positions = () => ({
  schemaVersion: 1,
  fetchedAt: new Date(),
  lines: {
    1007: [{
      subwayId: '1007', subwayNm: '', trainNo: '7016', statnNm: '노원', statnTnm: '장암', updnLine: '0',
      trainSttus: '1', directAt: '0', lstcarAt: '0', recptnDt: '2026-11-30 23:54:10',
    }],
  },
});

describe('realtimePositions rules', () => {
  beforeEach(async () => {
    await clearData();
    await seed('realtimePositions/all', positions());
    await seed('realtimeArrivalsMeta/budget-20261130', { calls: 12 });
  });
  after(cleanup);

  it('unauthenticated read is denied (FIX1)', async () => {
    await assertDenied(getDoc(doc(dbAs(null), 'realtimePositions/all')));
  });

  it('signed-in read is allowed', async () => {
    await assertSucceeds(getDoc(doc(dbAs('alice'), 'realtimePositions/all')));
  });

  it('client create/overwrite/delete is denied (anonymous and signed-in)', async () => {
    for (const uid of [null, 'alice']) {
      const db = dbAs(uid);
      await assertDenied(setDoc(doc(db, 'realtimePositions/all'), positions()));
      await assertDenied(setDoc(doc(db, 'realtimePositions/other'), positions()));
      await assertDenied(deleteDoc(doc(db, 'realtimePositions/all')));
    }
  });

  it('subcollection under the positions doc is not readable', async () => {
    await seed('realtimePositions/all/x/y', { v: 1 });
    await assertDenied(getDoc(doc(dbAs(null), 'realtimePositions/all/x/y')));
  });

  it('other collector paths are unaffected: budget docs stay unreadable', async () => {
    await assertDenied(getDoc(doc(dbAs(null), 'realtimeArrivalsMeta/budget-20261130')));
    await assertDenied(getDoc(doc(dbAs('alice'), 'realtimeArrivalsMeta/budget-20261130')));
  });

  it('a similarly named collection is not opened (default deny)', async () => {
    await seed('realtimePositionsMeta/x', { v: 1 });
    await assertDenied(getDoc(doc(dbAs(null), 'realtimePositionsMeta/x')));
  });
});
