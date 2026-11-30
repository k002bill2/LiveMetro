/**
 * FIX1 (red-team R1·R3): every formerly public `allow read: if true` path now
 * requires a signed-in user (anonymous sign-in included). delayReports and its
 * comments carry userId/userDisplayName, and the project id is public, so an
 * unauthenticated REST read must be denied. Writes are unchanged here.
 */
import { after, beforeEach, describe, it } from 'node:test';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import {
  assertDenied, assertSucceeds, cleanup, clearData, dbAs, dbAsAnonymous, seed,
} from './helpers.mjs';

/** [document path, collection path for a list query] for each formerly public read. */
const PATHS = [
  ['stations/s1', 'stations'],
  ['subwayLines/l1', 'subwayLines'],
  ['trains/t1', 'trains'],
  ['trainDelays/d1', 'trainDelays'],
  ['congestionData/c1', 'congestionData'],
  ['congestionReports/r1', 'congestionReports'],
  ['congestionSummary/s1', 'congestionSummary'],
  ['delayReports/r1', 'delayReports'],
  ['delayReports/r1/comments/c1', 'delayReports/r1/comments'],
  ['realtimeArrivals/b08', 'realtimeArrivals'],
  ['realtimeArrivalsMeta/status', null], // sibling budget docs are deny-all, so no list
  ['realtimePositions/all', 'realtimePositions'],
];

describe('formerly public reads require sign-in (FIX1)', () => {
  beforeEach(async () => {
    await clearData();
    for (const [path] of PATHS) {
      await seed(path, { userId: 'alice', userDisplayName: '앨리스', v: 1 });
    }
  });
  after(cleanup);

  for (const [path, coll] of PATHS) {
    it(`${path}: unauthenticated get is denied`, async () => {
      await assertDenied(getDoc(doc(dbAs(null), path)));
    });

    it(`${path}: signed-in and anonymous get are allowed`, async () => {
      await assertSucceeds(getDoc(doc(dbAs('bob'), path)));
      await assertSucceeds(getDoc(doc(dbAsAnonymous('guest'), path)));
    });

    if (coll) {
      it(`${coll}: unauthenticated list is denied, signed-in list is allowed`, async () => {
        await assertDenied(getDocs(collection(dbAs(null), coll)));
        await assertSucceeds(getDocs(collection(dbAs('bob'), coll)));
        await assertSucceeds(getDocs(collection(dbAsAnonymous('guest'), coll)));
      });
    }
  }
});
