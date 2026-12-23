/**
 * F-01: delayReports create must not let a client forge a "verified" report
 * (which used to fire a mass push), and the push marker collection must be
 * server-only. The legit client shape (delayReportService.submitReport) must
 * keep working.
 */
import { after, beforeEach, describe, it } from 'node:test';
import {
  addDoc, collection, deleteField, doc, getDoc, setDoc, updateDoc, Timestamp, arrayUnion, increment,
} from 'firebase/firestore';
import { assertDenied, assertSucceeds, cleanup, clearData, dbAs, seed } from './helpers.mjs';

/** Mirrors src/services/delay/delayReportService.ts submitReport() payload. */
const legitReport = (userId, overrides = {}) => {
  const now = Timestamp.fromDate(new Date());
  return {
    userId,
    userDisplayName: '익명',
    lineId: '2',
    stationId: '0222',
    stationName: '강남',
    reportType: 'delay',
    severity: 'medium',
    description: '',
    estimatedDelayMinutes: null,
    direction: null,
    timestamp: now,
    upvotes: 0,
    upvotedBy: [],
    verified: false,
    active: true,
    updatedAt: now,
    ...overrides,
  };
};

describe('delayReports create (F-01)', () => {
  beforeEach(clearData);
  after(cleanup);

  it('allows the legit submitReport shape (null optionals)', async () => {
    const db = dbAs('alice');
    await assertSucceeds(addDoc(collection(db, 'delayReports'), legitReport('alice')));
  });

  it('allows the legit shape with optional values set', async () => {
    const db = dbAs('alice');
    await assertSucceeds(addDoc(collection(db, 'delayReports'),
      legitReport('alice', { estimatedDelayMinutes: 10, direction: 'up', description: '정차 중' })));
  });

  it('denies a forged status:"verified" report', async () => {
    const db = dbAs('mallory');
    await assertDenied(addDoc(collection(db, 'delayReports'),
      legitReport('mallory', { status: 'verified', delayMinutes: 30 })));
  });

  it('denies verified:true on create', async () => {
    const db = dbAs('mallory');
    await assertDenied(addDoc(collection(db, 'delayReports'), legitReport('mallory', { verified: true })));
  });

  it('denies pre-inflated upvotes on create', async () => {
    const db = dbAs('mallory');
    await assertDenied(addDoc(collection(db, 'delayReports'), legitReport('mallory', { upvotes: 999 })));
  });

  it('denies unknown fields (lineName/reason push copy) on create', async () => {
    const db = dbAs('mallory');
    await assertDenied(addDoc(collection(db, 'delayReports'),
      legitReport('mallory', { lineName: '피싱', reason: 'http://evil' })));
  });

  it('denies creating a report for another user', async () => {
    const db = dbAs('mallory');
    await assertDenied(addDoc(collection(db, 'delayReports'), legitReport('alice')));
  });

  it('still allows an upvote by another user and denies a status update', async () => {
    const alice = dbAs('alice');
    const ref = doc(alice, 'delayReports', 'r1');
    await assertSucceeds(setDoc(ref, legitReport('alice')));
    const bob = dbAs('bob');
    const bobRef = doc(bob, 'delayReports', 'r1');
    await assertSucceeds(updateDoc(bobRef, {
      upvotes: increment(1), upvotedBy: arrayUnion('bob'), updatedAt: Timestamp.fromDate(new Date()),
    }));
    await assertDenied(updateDoc(bobRef, { status: 'verified' }));
    await assertDenied(updateDoc(ref, { status: 'verified' }));
  });
});

/** Milliseconds from now, as a Timestamp. The rules tolerate 15 min of clock skew. */
const fromNow = (ms) => Timestamp.fromDate(new Date(Date.now() + ms));
const MINUTE = 60 * 1000;
// Lists and maps also have size(), so a huge element inside a short one is what
// gets through when only the length is checked.
const hugeList = ['x'.repeat(100000)];
const hugeMap = { a: 'x'.repeat(100000) };

/** Bad values for the fields that both create and the owner update accept. */
const badSharedValues = [
  ['201-character description', { description: '가'.repeat(201) }],
  ['list description', { description: hugeList }],
  ['map description', { description: hugeMap }],
  ['null description', { description: null }],
  ['unknown severity', { severity: 'apocalyptic' }],
  ['list severity', { severity: hugeList }],
  ['0-minute delay', { estimatedDelayMinutes: 0 }],
  ['1000-minute delay', { estimatedDelayMinutes: 1000 }],
  ['fractional delay', { estimatedDelayMinutes: 1.5 }],
  ['string delay', { estimatedDelayMinutes: 'x'.repeat(100000) }],
  ['string active', { active: 'x'.repeat(100000) }],
  ['string updatedAt', { updatedAt: 'x'.repeat(100000) }],
  ['future updatedAt', { updatedAt: fromNow(60 * MINUTE) }],
];

describe('delayReports create value limits (S1)', () => {
  beforeEach(clearData);
  after(cleanup);

  const create = (uid, overrides) =>
    addDoc(collection(dbAs(uid), 'delayReports'), legitReport(uid, overrides));

  // Shapes real app versions send. Hangul is 3 bytes per character: the limits
  // count characters, not bytes.
  for (const [name, overrides] of [
    ['200-character description', { description: '가'.repeat(200) }],
    ['1-minute delay', { estimatedDelayMinutes: 1 }],
    ['999-minute delay (first app version: 3-digit input)', { estimatedDelayMinutes: 999 }],
    ['256-character userDisplayName', { userDisplayName: '가'.repeat(256) }],
    ['longest line and unknown-station id', {
      lineId: '우이신설경전철', stationId: 'station_우이신설경전철_unknown', stationName: '알 수 없음',
    }],
    ['64-character station id, station name and direction', {
      stationId: '가'.repeat(64), stationName: '가'.repeat(64), direction: '가'.repeat(64),
    }],
    ['direction label', { direction: '동대문역사문화공원 방면' }],
    ['clock 10 minutes ahead', { timestamp: fromNow(10 * MINUTE), updatedAt: fromNow(10 * MINUTE) }],
  ]) {
    it(`allows a report with a ${name}`, async () => {
      await assertSucceeds(create('alice', overrides));
    });
  }

  it('allows the first app version shape (no direction field)', async () => {
    const { direction: _direction, ...payload } = legitReport('alice', { estimatedDelayMinutes: 15 });
    await assertSucceeds(addDoc(collection(dbAs('alice'), 'delayReports'), payload));
  });

  for (const lineId of [
    '1', '2', '3', '4', '5', '6', '7', '8', '9', 'GTX-A', '경강선', '경의선', '경춘선', '공항철도',
    '김포도시철도', '서해선', '수인분당선', '신림선', '신분당선', '용인경전철', '우이신설경전철',
    '의정부경전철', '인천2', '인천선',
  ]) {
    it(`allows lineId ${lineId}`, async () => {
      await assertSucceeds(create('alice', { lineId }));
    });
  }

  for (const reportType of ['delay', 'accident', 'crowded', 'door_issue', 'signal_issue', 'stopped', 'other']) {
    it(`allows reportType ${reportType}`, async () => {
      await assertSucceeds(create('alice', { reportType }));
    });
  }
  for (const severity of ['low', 'medium', 'high', 'critical']) {
    it(`allows severity ${severity}`, async () => {
      await assertSucceeds(create('alice', { severity }));
    });
  }

  for (const [name, overrides] of [
    ...badSharedValues,
    ['string timestamp', { timestamp: 'x'.repeat(100000) }],
    ['future timestamp', { timestamp: fromNow(60 * MINUTE) }],
    ['clock 20 minutes ahead', { timestamp: fromNow(20 * MINUTE), updatedAt: fromNow(20 * MINUTE) }],
    ['resolvedAt', { resolvedAt: fromNow(0) }],
    ['unknown reportType', { reportType: 'alien' }],
    ['list reportType', { reportType: hugeList }],
    ['257-character userDisplayName', { userDisplayName: '가'.repeat(257) }],
    ['list userDisplayName', { userDisplayName: hugeList }],
    // Installed app versions look the badge up in a plain object and crash on these.
    ['constructor lineId', { lineId: 'constructor' }],
    ['__proto__ lineId', { lineId: '__proto__' }],
    ['toString lineId', { lineId: 'toString' }],
    ['unknown lineId', { lineId: 'zzz' }],
    ['65-character lineId', { lineId: '가'.repeat(65) }],
    ['list lineId', { lineId: hugeList }],
    ['65-character stationId', { stationId: '가'.repeat(65) }],
    ['list stationId', { stationId: hugeList }],
    ['empty stationName', { stationName: '' }],
    ['65-character stationName', { stationName: '가'.repeat(65) }],
    ['list stationName', { stationName: hugeList }],
    ['65-character direction', { direction: '가'.repeat(65) }],
    ['list direction', { direction: hugeList }],
  ]) {
    it(`denies a report with a ${name}`, async () => {
      await assertDenied(create('mallory', overrides));
    });
  }
});

describe('delayReports owner update value limits (S1)', () => {
  beforeEach(clearData);
  after(cleanup);

  const ownRef = () => doc(dbAs('alice'), 'delayReports', 'r1');
  const seedOwn = (overrides = {}) => seed('delayReports/r1', {
    userId: 'alice', userDisplayName: '익명', lineId: '2', stationId: '0222', stationName: '강남',
    reportType: 'delay', severity: 'medium', description: '', estimatedDelayMinutes: null,
    timestamp: new Date(), upvotes: 0, upvotedBy: [], verified: false, active: true,
    updatedAt: new Date(), ...overrides,
  });
  /** Mirrors delayReportService.resolveReport(). */
  const resolve = () => ({ active: false, resolvedAt: fromNow(0), updatedAt: fromNow(0) });

  it('allows the owner to resolve their report', async () => {
    await seedOwn();
    await assertSucceeds(updateDoc(ownRef(), resolve()));
  });

  it('allows the owner to resolve a report stored before the limits existed', async () => {
    await seedOwn({
      description: '가'.repeat(5000), severity: 'legacy', estimatedDelayMinutes: 5000,
      timestamp: 'yesterday', updatedAt: 'yesterday',
    });
    await assertSucceeds(updateDoc(ownRef(), resolve()));
  });

  it('allows an owner edit that leaves a legacy string updatedAt unchanged', async () => {
    await seedOwn({ updatedAt: 'yesterday', resolvedAt: 'yesterday', active: 'yes' });
    await assertSucceeds(updateDoc(ownRef(), { description: '정차 중' }));
  });

  it('allows the owner to set every editable field to its limit', async () => {
    await seedOwn();
    await assertSucceeds(updateDoc(ownRef(), {
      description: '가'.repeat(200), severity: 'critical', estimatedDelayMinutes: 999, updatedAt: fromNow(0),
    }));
    await assertSucceeds(updateDoc(ownRef(), { estimatedDelayMinutes: null }));
  });

  for (const [name, overrides] of [
    ...badSharedValues,
    ['string resolvedAt', { resolvedAt: 'x'.repeat(100000) }],
    ['future resolvedAt', { resolvedAt: fromNow(60 * MINUTE) }],
  ]) {
    it(`denies an owner update with a ${name}`, async () => {
      await seedOwn({ estimatedDelayMinutes: 5, description: '정차' });
      await assertDenied(updateDoc(ownRef(), overrides));
    });
  }

  for (const field of ['severity', 'active', 'description']) {
    it(`denies the owner removing ${field}`, async () => {
      await seedOwn();
      await assertDenied(updateDoc(ownRef(), { [field]: deleteField() }));
    });
  }

  it('denies the owner update to anyone else', async () => {
    await seedOwn();
    await assertDenied(updateDoc(doc(dbAs('mallory'), 'delayReports', 'r1'), resolve()));
  });
});

describe('verifiedDelays server marker (F-01)', () => {
  beforeEach(clearData);
  after(cleanup);

  it('denies client writes and reads', async () => {
    const db = dbAs('mallory');
    const ref = doc(db, 'verifiedDelays', 'r1');
    await assertDenied(setDoc(ref, { lineId: '2', delayMinutes: 30 }));
    await assertDenied(getDoc(ref));
  });
});
