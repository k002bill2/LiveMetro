/**
 * reportLimits/{uid}: per-account report quota (5 per 1-hour window). The app
 * writes it in the same commit as the report; only server time counts.
 */
import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import {
  addDoc, collection, deleteDoc, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc,
  Timestamp, updateDoc, writeBatch,
} from 'firebase/firestore';
import {
  assertDenied, assertSucceeds, cleanup, clearData, dbAs, PROJECT_ID, seed,
} from './helpers.mjs';

const MINUTE = 60 * 1000;
const minutesAgo = (minutes) => new Date(Date.now() - minutes * MINUTE);

/** Mirrors delayReportService.submitReport() payload. */
const legitReport = (userId) => {
  const now = Timestamp.fromDate(new Date());
  return {
    userId, userDisplayName: '익명', lineId: '2', stationId: '0222', stationName: '강남',
    reportType: 'delay', severity: 'medium', description: '', estimatedDelayMinutes: null,
    direction: null, timestamp: now, upvotes: 0, upvotedBy: [], verified: false, active: true,
    updatedAt: now,
  };
};

const limitRef = (db, uid = 'alice') => doc(db, 'reportLimits', uid);
const reportRef = (db, id) => doc(db, 'delayReports', id);
const newWindow = (reportId) => ({ windowStart: serverTimestamp(), count: 1, lastReportId: reportId });
const nextCount = (count, reportId) => ({ count, lastReportId: reportId });
const seedLimit = (overrides = {}) => seed('reportLimits/alice', {
  windowStart: minutesAgo(10), count: 2, lastReportId: 'old', ...overrides,
});

/** The app's commit: the first report opens the window, later ones count up. */
const submit = (db, reportId, count) => {
  const batch = writeBatch(db);
  batch.set(reportRef(db, reportId), legitReport('alice'));
  if (count === 1) batch.set(limitRef(db), newWindow(reportId));
  else batch.update(limitRef(db), nextCount(count, reportId));
  return batch.commit();
};

describe('reportLimits transitions', () => {
  beforeEach(clearData);
  after(cleanup);

  it('allows five reports in one window and denies the sixth', async () => {
    const db = dbAs('alice');
    for (const count of [1, 2, 3, 4, 5]) {
      await assertSucceeds(submit(db, `r${count}`, count));
    }
    await assertDenied(submit(db, 'r6', 6));
    await assertDenied(submit(db, 'r6', 1));
  });

  it('allows a new window once an hour has passed', async () => {
    await seedLimit({ windowStart: minutesAgo(61), count: 5 });
    await assertSucceeds(submit(dbAs('alice'), 'r1', 1));
  });

  it('denies a new window before an hour has passed', async () => {
    await seedLimit({ windowStart: minutesAgo(59), count: 5 });
    await assertDenied(submit(dbAs('alice'), 'r1', 1));
  });

  it('allows counting on in a window older than an hour', async () => {
    await seedLimit({ windowStart: minutesAgo(300), count: 4 });
    await assertSucceeds(submit(dbAs('alice'), 'r1', 5));
  });

  it('denies a sixth count in a window older than an hour', async () => {
    await seedLimit({ windowStart: minutesAgo(300), count: 5 });
    await assertDenied(submit(dbAs('alice'), 'r1', 6));
  });

  const past = Timestamp.fromDate(minutesAgo(120));
  for (const [name, data] of [
    ['windowStart from the client clock', { windowStart: past, count: 1, lastReportId: 'r1' }],
    ['string windowStart', { windowStart: 'now', count: 1, lastReportId: 'r1' }],
    ['count 0', { ...newWindow('r1'), count: 0 }],
    ['count 2', { ...newWindow('r1'), count: 2 }],
    ['negative count', { ...newWindow('r1'), count: -1 }],
    ['string count', { ...newWindow('r1'), count: '1' }],
    ['extra field', { ...newWindow('r1'), note: 'x' }],
    ['missing lastReportId', { windowStart: serverTimestamp(), count: 1 }],
    ['number lastReportId', newWindow(1)],
    ['empty lastReportId', newWindow('')],
    ['65-character lastReportId', newWindow('x'.repeat(65))],
  ]) {
    it(`denies creating a limit with ${name}`, async () => {
      await assertDenied(setDoc(limitRef(dbAs('alice')), data));
    });
  }

  for (const [name, data] of [
    ['a skipped count', nextCount(4, 'r1')],
    ['a decreased count', nextCount(1, 'r1')],
    ['an unchanged count', nextCount(2, 'r1')],
    ['a negative count', nextCount(-1, 'r1')],
    ['a string count', nextCount('3', 'r1')],
    ['a fractional count', nextCount(2.5, 'r1')],
    ['a moved windowStart', { ...nextCount(3, 'r1'), windowStart: serverTimestamp() }],
    ['a windowStart pushed into the past', { ...nextCount(3, 'r1'), windowStart: past }],
    ['an early reset', newWindow('r1')],
    ['an extra field', { ...nextCount(3, 'r1'), note: 'x' }],
    ['a removed windowStart', { ...nextCount(3, 'r1'), windowStart: deleteField() }],
    ['a removed lastReportId', { count: 3, lastReportId: deleteField() }],
  ]) {
    it(`denies updating a limit with ${name}`, async () => {
      await seedLimit();
      await assertDenied(updateDoc(limitRef(dbAs('alice')), data));
    });
  }

  // The client SDK sends whole numbers as integers, so this needs a raw write.
  it('denies a floating-point count', async () => {
    await seedLimit();
    const encode = (part) => Buffer.from(JSON.stringify(part)).toString('base64url');
    const token = `${encode({ alg: 'none' })}.${encode({ sub: 'alice', user_id: 'alice' })}.`;
    const patch = (count) => fetch(
      `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${PROJECT_ID}/databases/(default)/documents/`
        + 'reportLimits/alice?updateMask.fieldPaths=count&updateMask.fieldPaths=lastReportId',
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { count, lastReportId: { stringValue: 'r1' } } }),
      },
    );
    assert.equal((await patch({ doubleValue: 3 })).status, 403);
    assert.equal((await patch({ integerValue: '3' })).status, 200);
  });

  it('denies a new window dated by the client after an hour', async () => {
    await seedLimit({ windowStart: minutesAgo(180), count: 5 });
    await assertDenied(setDoc(limitRef(dbAs('alice')), { windowStart: past, count: 1, lastReportId: 'r1' }));
  });

  it('lets only the owner read, before and after the document exists', async () => {
    await assertSucceeds(getDoc(limitRef(dbAs('alice'))));
    await seedLimit();
    await assertSucceeds(getDoc(limitRef(dbAs('alice'))));
    await assertDenied(getDoc(limitRef(dbAs('mallory'))));
    await assertDenied(getDoc(limitRef(dbAs(null))));
    await assertDenied(getDocs(collection(dbAs('mallory'), 'reportLimits')));
  });

  it('denies writes to another user\'s limit', async () => {
    await assertDenied(setDoc(limitRef(dbAs('mallory')), newWindow('r1')));
    await assertDenied(setDoc(limitRef(dbAs(null)), newWindow('r1')));
    await seedLimit();
    await assertDenied(updateDoc(limitRef(dbAs('mallory')), nextCount(3, 'r1')));
    await assertDenied(updateDoc(limitRef(dbAs(null)), nextCount(3, 'r1')));
  });

  it('denies deleting a limit, even an expired one', async () => {
    await seedLimit({ windowStart: minutesAgo(120) });
    await assertDenied(deleteDoc(limitRef(dbAs('alice'))));
    await assertDenied(deleteDoc(limitRef(dbAs('mallory'))));
  });

  it('saves neither document when the limit is denied', async () => {
    await seedLimit({ count: 5 });
    const db = dbAs('alice');
    await assertDenied(submit(db, 'r1', 6));
    const report = await getDoc(reportRef(dbAs('bob'), 'r1'));
    assert.equal(report.exists(), false);
  });
});

describe('delayReports create requires a counted report', () => {
  beforeEach(clearData);
  after(cleanup);

  it('denies a report without a limit document', async () => {
    await assertDenied(addDoc(collection(dbAs('alice'), 'delayReports'), legitReport('alice')));
  });

  it('denies a report that leaves the existing limit untouched', async () => {
    await seedLimit();
    await assertDenied(setDoc(reportRef(dbAs('alice'), 'r1'), legitReport('alice')));
  });

  it('denies a report when the limit counts a different id', async () => {
    const db = dbAs('alice');
    const batch = writeBatch(db);
    batch.set(reportRef(db, 'r1'), legitReport('alice'));
    batch.set(limitRef(db), newWindow('other'));
    await assertDenied(batch.commit());
  });

  it('denies two reports for one count', async () => {
    const db = dbAs('alice');
    const batch = writeBatch(db);
    batch.set(reportRef(db, 'r1'), legitReport('alice'));
    batch.set(reportRef(db, 'r2'), legitReport('alice'));
    batch.set(limitRef(db), newWindow('r2'));
    await assertDenied(batch.commit());
  });

  it('denies two reports in one batch even when both are counted', async () => {
    const db = dbAs('alice');
    const batch = writeBatch(db);
    batch.set(reportRef(db, 'r1'), legitReport('alice'));
    batch.set(limitRef(db), newWindow('r1'));
    batch.set(reportRef(db, 'r2'), legitReport('alice'));
    batch.update(limitRef(db), nextCount(2, 'r2'));
    await assertDenied(batch.commit());
  });

  it('denies creating a deleted report again under the counted id', async () => {
    const db = dbAs('alice');
    await assertSucceeds(submit(db, 'r1', 1));
    await assertSucceeds(deleteDoc(reportRef(db, 'r1')));
    await assertDenied(setDoc(reportRef(db, 'r1'), legitReport('alice')));
    await assertDenied(submit(db, 'r1', 2));
    await assertSucceeds(submit(db, 'r2', 2));
  });

  it('denies a report for an id counted in an earlier commit', async () => {
    const db = dbAs('alice');
    await assertSucceeds(setDoc(limitRef(db), newWindow('r1')));
    await assertDenied(setDoc(reportRef(db, 'r1'), legitReport('alice')));
  });

  it('denies a report counted on another user\'s limit', async () => {
    await seed('reportLimits/mallory', { windowStart: minutesAgo(10), count: 5, lastReportId: 'old' });
    const db = dbAs('mallory');
    const batch = writeBatch(db);
    batch.set(reportRef(db, 'r1'), legitReport('mallory'));
    batch.set(limitRef(db), newWindow('r1'));
    await assertDenied(batch.commit());
  });

  it('still lets the owner delete a report', async () => {
    const db = dbAs('alice');
    await assertSucceeds(submit(db, 'r1', 1));
    await assertSucceeds(deleteDoc(reportRef(db, 'r1')));
  });
});
