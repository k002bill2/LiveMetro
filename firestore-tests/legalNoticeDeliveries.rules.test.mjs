/**
 * legalNoticeDeliveries / legalNoticeTestDeliveries: written only by the sendLegalNotices
 * Cloud Function (Admin SDK). No client may read or write them, not even its own record.
 */
import { after, beforeEach, describe, it } from 'node:test';
import {
  collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { assertDenied, cleanup, clearData, dbAs, seed } from './helpers.mjs';

const OWN = 'legalNoticeDeliveries/terms-3-0_alice';
const TEST = 'legalNoticeTestDeliveries/terms-3-0';
const record = () => ({ uid: 'alice', noticeId: 'terms-3-0', status: 'sent', attempts: 1 });

describe('legal notice delivery rules', () => {
  beforeEach(async () => {
    await clearData();
    await seed(OWN, record());
    await seed(TEST, { noticeId: 'terms-3-0', status: 'sent', attempts: 1 });
  });
  after(cleanup);

  for (const uid of [null, 'alice', 'bob']) {
    it(`denies reads to ${uid ?? 'signed-out'}`, async () => {
      const db = dbAs(uid);
      await assertDenied(getDoc(doc(db, OWN)));
      await assertDenied(getDoc(doc(db, TEST)));
      await assertDenied(
        getDocs(query(collection(db, 'legalNoticeDeliveries'), where('uid', '==', 'alice'))),
      );
    });

    it(`denies writes to ${uid ?? 'signed-out'}`, async () => {
      const db = dbAs(uid);
      for (const path of [OWN, TEST]) {
        await assertDenied(updateDoc(doc(db, path), { status: 'failed' }));
        await assertDenied(deleteDoc(doc(db, path)));
      }
      await assertDenied(setDoc(doc(db, 'legalNoticeDeliveries/terms-4-0_alice'), record()));
      await assertDenied(setDoc(doc(db, 'legalNoticeTestDeliveries/terms-4-0'), record()));
    });
  }
});
