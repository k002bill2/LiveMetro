import { randomUUID } from 'crypto';
import nodemailer from 'nodemailer';
import { createDeliveryStore, deliveryDocId } from '../deliveryStore';
import { AuthMember, LegalNoticeJobDeps, runLegalNoticeJob } from '../job';
import { LegalNotice } from '../notices';
import { OutgoingMail, SendOutcome, createSmtpMailer } from '../smtpMailer';
import { FakeFirestore } from './fakeFirestore';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** 10:00 KST on the publication date. */
const START = Date.parse('2027-03-01T01:00:00Z');
const MEMBERS = 'legalNoticeDeliveries';
const TESTS = 'legalNoticeTestDeliveries';

const notice: LegalNotice = {
  id: 'terms-3-0',
  documentName: '이용약관',
  version: '3.0',
  publishedAt: '2027-03-01',
  effectiveDate: '2027-04-05',
  changes: ['환불 기한이 7일로 줄어듭니다.'],
  url: 'https://example.com/terms',
};

const member = (uid: string, over: Partial<AuthMember> = {}): AuthMember => ({
  uid,
  email: `${uid.replace(':', '-')}@example.com`,
  disabled: false,
  createdAt: Date.parse('2027-01-01T00:00:00Z'),
  ...over,
});

const membersNamed = (names: string): AuthMember[] => names.split('').map((name) => member(name));

const makeWorld = (members: AuthMember[], notices: readonly LegalNotice[] = [notice]) => {
  const db = new FakeFirestore();
  const mails: OutgoingMail[] = [];
  const logs: { level: string; args: unknown[] }[] = [];
  const log = (level: string) => (...args: unknown[]) => { logs.push({ level, args }); };
  const world = {
    db,
    mails,
    logs,
    members,
    now: START,
    listCalls: 0,
    mailerOpened: 0,
    /** Decides what the SMTP server answers. */
    respond: async (_mail: OutgoingMail): Promise<SendOutcome> => ({ kind: 'sent' }),
    record: (uid: string) => db.docs.get(`${MEMBERS}/${deliveryDocId('terms-3-0', uid)}`),
    recipients: () => mails.map(({ to }) => to),
    levels: (level: string) => logs.filter((entry) => entry.level === level),
    run: (over: Partial<LegalNoticeJobDeps> = {}) =>
      runLegalNoticeJob({
        mode: 'live',
        testRecipient: '',
        notices,
        now: () => new Date(world.now),
        listMembers: async () => { world.listCalls += 1; return world.members; },
        getMember: async (uid) => world.members.find((m) => m.uid === uid) ?? null,
        memberDeliveries: createDeliveryStore(db.asFirestore(), MEMBERS),
        testDeliveries: createDeliveryStore(db.asFirestore(), TESTS),
        openMailer: () => {
          world.mailerOpened += 1;
          return { send: async (mail) => { mails.push(mail); return world.respond(mail); } };
        },
        logger: { info: log('info'), warn: log('warn'), error: log('error') },
        ...over,
      }),
  };
  return world;
};

describe('runLegalNoticeJob live', () => {
  it('sends once per member even when it runs twice', async () => {
    const w = makeWorld([member('a'), member('kakao:123')]);
    await w.run();
    await w.run();
    w.now += DAY;
    await w.run();
    expect(w.recipients()).toEqual(['a@example.com', 'kakao-123@example.com']);
  });

  it('sends once when two runs overlap', async () => {
    const w = makeWorld([member('a'), member('b'), member('c')]);
    await Promise.all([w.run(), w.run()]);
    expect(w.recipients().sort()).toEqual(['a@example.com', 'b@example.com', 'c@example.com']);
  });

  it('stores only uid, notice, status, attempts and times', async () => {
    const w = makeWorld([member('kakao:123')]);
    await w.run();
    const record = w.record('kakao:123');
    expect(Object.keys(record ?? {}).sort()).toEqual([
      'attempts', 'claimedAt', 'noticeId', 'sentAt', 'status', 'uid', 'updatedAt',
    ]);
    expect(record).toMatchObject({ uid: 'kakao:123', noticeId: 'terms-3-0', status: 'sent', attempts: 1 });
    expect(JSON.stringify([...w.db.docs])).not.toContain('@');
  });

  it('writes the claim before the mail leaves', async () => {
    const w = makeWorld([member('a')]);
    let during: unknown;
    w.respond = async () => { during = w.record('a')?.status; return { kind: 'sent' }; };
    await w.run();
    expect(during).toBe('sending');
  });

  it('retries an interrupted claim only after an hour', async () => {
    const w = makeWorld([member('a')]);
    const store = createDeliveryStore(w.db.asFirestore(), MEMBERS);
    await store.claim({ noticeId: 'terms-3-0', uid: 'a' }, new Date(w.now));
    w.now += HOUR - 1;
    await w.run();
    expect(w.mails).toHaveLength(0);
    w.now += 1;
    await w.run();
    expect(w.mails).toHaveLength(1);
    expect(w.record('a')).toMatchObject({ status: 'sent', attempts: 2 });
  });

  it('gives up on an address after three rejections and reports it', async () => {
    const w = makeWorld([member('a'), member('b')]);
    w.respond = async ({ to }) =>
      to === 'a@example.com' ? { kind: 'rejected', code: 'EENVELOPE_550' } : { kind: 'sent' };
    for (let day = 0; day < 5; day += 1) {
      await w.run();
      w.now += DAY;
    }
    expect(w.recipients().filter((to) => to === 'a@example.com')).toHaveLength(3);
    expect(w.recipients().filter((to) => to === 'b@example.com')).toHaveLength(1);
    expect(w.record('a')).toMatchObject({ status: 'failed', attempts: 3 });
    expect(JSON.stringify(w.levels('error').pop())).toContain('"exhausted":1');
  });

  it('stops retrying a claim that was interrupted three times', async () => {
    const w = makeWorld([member('a')]);
    const store = createDeliveryStore(w.db.asFirestore(), MEMBERS);
    for (let i = 0; i < 3; i += 1) {
      await store.claim({ noticeId: 'terms-3-0', uid: 'a' }, new Date(w.now));
      w.now += HOUR;
    }
    await w.run();
    expect(w.mails).toHaveLength(0);
    expect(w.record('a')).toMatchObject({ status: 'failed', attempts: 3 });
  });

  it('stops at once when the server is unavailable and does not use up an attempt', async () => {
    const w = makeWorld([member('a'), member('b')]);
    w.respond = async () => ({ kind: 'unavailable', code: 'EAUTH' });
    for (let day = 0; day < 4; day += 1) {
      await w.run();
      w.now += DAY;
    }
    expect(w.recipients()).toEqual(['a', 'b', 'a', 'b'].map((uid) => `${uid}@example.com`));
    expect(w.record('a')).toMatchObject({ status: 'failed', attempts: 0 });
    expect(w.record('b')).toMatchObject({ status: 'failed', attempts: 0 });
    expect(JSON.stringify(w.levels('error'))).toContain('EAUTH');

    w.respond = async () => ({ kind: 'sent' });
    await w.run();
    expect(w.record('a')?.status).toBe('sent');
    expect(w.record('b')?.status).toBe('sent');
  });

  it('tells everyone else the same day when one message is refused, counting an attempt', async () => {
    const w = makeWorld(membersNamed('abcdef'));
    w.respond = async ({ to }) =>
      to === 'a@example.com' ? { kind: 'refused', code: 'EMESSAGE_550' } : { kind: 'sent' };
    await w.run();
    expect(w.mails).toHaveLength(6);
    expect(w.record('a')).toMatchObject({ status: 'failed', attempts: 1 });
    expect('bcdef'.split('').map((uid) => w.record(uid)?.status)).toEqual(Array(5).fill('sent'));
  });

  it('keeps the attempts of members who were only put off and tells them once the server recovers', async () => {
    const w = makeWorld(membersNamed('abcdef'));
    w.respond = async () => ({ kind: 'deferred', code: 'EENVELOPE_452' });
    for (let day = 0; day < 3; day += 1) {
      await w.run();
      w.now += DAY;
    }
    expect(w.record('a')).toMatchObject({ status: 'failed', attempts: 0 });
    w.respond = async () => ({ kind: 'sent' });
    await w.run();
    expect('abcdef'.split('').map((uid) => w.record(uid)?.status)).toEqual(Array(6).fill('sent'));
  });

  it.each(['deferred', 'refused'] as const)(
    'stops after three %s mails in a row and starts with other members the next day',
    async (kind) => {
      const w = makeWorld(membersNamed('abcdefgh'));
      w.respond = async () => ({ kind, code: 'EMESSAGE' });
      const days: string[] = [];
      for (let day = 0; day < 3; day += 1) {
        w.mails.length = 0;
        await w.run();
        days.push(w.recipients().map((to) => to[0]).join(''));
        w.now += DAY;
      }
      expect(days).toEqual(['abc', 'def', 'gha']);
      expect(JSON.stringify(w.levels('error'))).toContain('run stopped');
    },
  );

  it('starts counting again after a success but not after a refused address', async () => {
    const w = makeWorld(membersNamed('abcdefghij'));
    const answers: Record<string, SendOutcome['kind']> = {
      a: 'deferred', b: 'refused', c: 'sent', d: 'deferred', e: 'rejected', f: 'invalid', g: 'refused', h: 'deferred',
    };
    w.respond = async ({ to }) => ({ kind: answers[to[0]] ?? 'sent', code: 'X' });
    await w.run();
    expect(w.recipients().map((to) => to[0]).join('')).toBe('abcdefgh');
  });

  it('does not let members who are always put off block a later notice', async () => {
    const later = { ...notice, id: 'privacy-5-0', documentName: '개인정보처리방침', publishedAt: '2027-03-02' };
    const w = makeWorld(membersNamed('abcd'), [notice, later]);
    w.respond = async ({ to }) => (to === 'd@example.com' ? { kind: 'sent' } : { kind: 'deferred', code: 'X' });
    for (let day = 0; day < 4; day += 1) {
      await w.run();
      w.now += DAY;
    }
    const told = [...w.db.docs.values()].filter(({ status }) => status === 'sent');
    expect(told.map(({ noticeId, uid }) => `${noticeId}/${uid}`).sort()).toEqual([
      'privacy-5-0/d', 'terms-3-0/d',
    ]);
  });

  it('tells members behind malformed addresses on the first day', async () => {
    const malformed = Array.from({ length: 10 }, (_, i) =>
      member(`x${i}`, { email: i % 2 === 0 ? `.x${i}@example.com` : `x${i}@exa..mple.com` }));
    const w = makeWorld([...malformed, ...membersNamed('abcdef')]);
    const stream = nodemailer.createTransport({ streamTransport: true, buffer: true });
    const from = 'operator@example.com';
    const mailer = createSmtpMailer(
      { host: 'smtp.test', port: 465, user: from, from, password: randomUUID() },
      { sendMail: async (message) => ({ accepted: (await stream.sendMail(message)).envelope.to }) },
    );
    await w.run({ openMailer: () => mailer });
    expect('abcdef'.split('').map((uid) => w.record(uid)?.status)).toEqual(Array(6).fill('sent'));
    expect(w.record('x0')).toMatchObject({ status: 'failed', attempts: 1 });
    expect(w.record('x1')).toMatchObject({ status: 'failed', attempts: 1 });
  });

  it('does not count malformed addresses towards the daily limit', async () => {
    const w = makeWorld([...membersNamed('xyz'), ...Array.from({ length: 305 }, (_, i) => member(`m${i}`))]);
    w.respond = async ({ to }) =>
      to.startsWith('m') ? { kind: 'sent' } : { kind: 'invalid', code: 'INVALID_ADDRESS' };
    await w.run();
    expect(w.recipients().filter((to) => to.startsWith('m'))).toHaveLength(300);
  });

  it('sends at most 300 a day and continues the next day', async () => {
    const w = makeWorld(Array.from({ length: 310 }, (_, i) => member(`m${i}`)));
    await w.run();
    expect(w.mails).toHaveLength(300);
    expect(JSON.stringify(w.logs)).toContain('"remaining":10');
    w.now += DAY;
    await w.run();
    expect(new Set(w.recipients()).size).toBe(310);
    expect(w.mails).toHaveLength(310);
  });

  it('shares the daily limit between notices', async () => {
    const w = makeWorld(
      Array.from({ length: 200 }, (_, i) => member(`m${i}`)),
      [notice, { ...notice, id: 'privacy-5-0', documentName: '개인정보처리방침' }],
    );
    await w.run();
    expect(w.mails).toHaveLength(300);
  });

  it('sends nothing on the effective date and reports who was missed', async () => {
    const w = makeWorld([member('a'), member('b'), member('no-mail', { email: undefined })]);
    w.respond = async ({ to }) =>
      to === 'a@example.com' ? { kind: 'sent' } : { kind: 'rejected', code: 'EENVELOPE_550' };
    await w.run();
    w.now = Date.parse('2027-04-05T01:00:00Z');
    w.logs.length = 0;
    await w.run();
    expect(w.mails).toHaveLength(2);
    expect(w.levels('error')).toHaveLength(1);
    expect(JSON.stringify(w.levels('error'))).toContain('"unsent":1');
  });

  it('is quiet after the effective date when everybody was told', async () => {
    const w = makeWorld([member('a')]);
    await w.run();
    w.now = Date.parse('2027-04-05T01:00:00Z');
    await w.run();
    expect(w.levels('error')).toEqual([]);
  });

  it('selects members by e-mail, status and join date only', async () => {
    const w = makeWorld([
      member('before', { createdAt: Date.parse('2027-02-28T14:59:59Z') }),
      member('same-day', { createdAt: Date.parse('2027-03-01T14:59:59Z') }),
      member('after', { createdAt: Date.parse('2027-03-01T15:00:00Z') }),
      member('no-mail', { email: undefined }),
      member('empty-mail', { email: '' }),
      member('disabled', { disabled: true }),
    ]);
    w.now += 2 * DAY;
    await w.run();
    expect(w.recipients()).toEqual(['before@example.com', 'same-day@example.com']);
  });

  it('does not read the member list without a notice in its period', async () => {
    const w = makeWorld([member('a')], [{ ...notice, publishedAt: '2027-03-02' }]);
    await w.run();
    await w.run({ notices: [] });
    expect([w.listCalls, w.db.operations, w.mailerOpened]).toEqual([0, 0, 0]);
  });

  it('never puts another member into a mail', async () => {
    const w = makeWorld([member('a'), member('b'), member('c')]);
    await w.run();
    for (const mail of w.mails) {
      const others = w.recipients().filter((to) => to !== mail.to);
      others.forEach((other) => expect(JSON.stringify(mail)).not.toContain(other));
    }
    expect(new Set(w.mails.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(3);
  });

  it('leaves no trace of a member who deleted the account during the run', async () => {
    const w = makeWorld([member('a'), member('b')]);
    w.respond = async () => {
      w.members = w.members.filter(({ uid }) => uid !== 'b');
      return { kind: 'sent' };
    };
    await w.run();
    expect(w.recipients()).toEqual(['a@example.com']);
    expect(w.record('b')).toBeUndefined();
  });

  it('does not recreate a record that account deletion removed while sending', async () => {
    const w = makeWorld([member('a')]);
    w.respond = async () => {
      w.db.remove(`${MEMBERS}/${deliveryDocId('terms-3-0', 'a')}`);
      return { kind: 'sent' };
    };
    await w.run();
    expect(w.record('a')).toBeUndefined();
  });

  it('keeps the claim when the result cannot be saved, so a later run may repeat the mail', async () => {
    const w = makeWorld([member('a'), member('b')]);
    w.respond = async () => {
      w.db.commitError = Object.assign(new Error('documents/x_a'), { code: 14 });
      return { kind: 'sent' };
    };
    await w.run();
    expect(w.mails).toHaveLength(1);
    expect(w.record('a')?.status).toBe('sending');
    expect(JSON.stringify(w.levels('error'))).toContain('"code":"14"');
  });

  it('logs neither address nor uid, whatever fails', async () => {
    const w = makeWorld([member('uid-secret-1'), member('uid-secret-2')]);
    w.respond = async () => ({ kind: 'rejected', code: 'EENVELOPE_550' });
    await w.run();
    w.respond = async () => { throw new Error('uid-secret-1 a@example.com'); };
    await w.run();
    await w.run({ listMembers: async () => { throw new Error('uid-secret-1 a@example.com'); } });
    await w.run({ mode: 'uid-secret-1@example.com' });
    const text = JSON.stringify(w.logs);
    expect(w.levels('error').length).toBeGreaterThanOrEqual(3);
    expect(text).not.toContain('uid-secret');
    expect(text).not.toContain('@');
  });

  it('does not claim anything when the SMTP settings are incomplete', async () => {
    const w = makeWorld([member('a')]);
    await w.run({ openMailer: () => null });
    expect(w.db.docs.size).toBe(0);
  });
});

describe('runLegalNoticeJob off', () => {
  it.each(['off', 'LIVE!', ''])('touches nothing and warns about waiting notices (%j)', async (mode) => {
    const w = makeWorld([member('a')]);
    await w.run({ mode });
    expect([w.listCalls, w.db.operations, w.mailerOpened, w.mails.length]).toEqual([0, 0, 0, 0]);
    expect(w.levels('warn')).toHaveLength(1);
    expect(JSON.stringify(w.levels('warn'))).toContain('terms-3-0');
    expect(w.levels('error')).toHaveLength(mode === 'off' ? 0 : 1);
  });

  it('is silent without a notice', async () => {
    const w = makeWorld([member('a')], []);
    await w.run({ mode: 'off' });
    expect(w.logs).toEqual([]);
  });
});

describe('runLegalNoticeJob test', () => {
  const test = { mode: 'test', testRecipient: 'operator@example.com' };

  it('sends each notice once to the test address without reading members', async () => {
    const w = makeWorld([member('a')]);
    await w.run(test);
    await w.run(test);
    expect(w.recipients()).toEqual(['operator@example.com']);
    expect(w.listCalls).toBe(0);
    expect([...w.db.docs.keys()]).toEqual([`${TESTS}/terms-3-0`]);
  });

  it('does not count as a delivery to members', async () => {
    const w = makeWorld([member('a')]);
    await w.run(test);
    await w.run();
    expect(w.recipients()).toEqual(['operator@example.com', 'a@example.com']);
  });

  it('sends the marked sample once when there is no notice', async () => {
    const w = makeWorld([member('a')], []);
    await w.run(test);
    await w.run(test);
    expect(w.mails).toHaveLength(1);
    expect(w.mails[0].subject).toMatch(/^\[테스트\]/);
  });

  it('reports a missing test address and sends nothing', async () => {
    const w = makeWorld([member('a')]);
    await w.run({ mode: 'test' });
    expect(w.mails).toHaveLength(0);
    expect(w.levels('error')).toHaveLength(1);
  });
});

describe('deliveryDocId', () => {
  it('keeps kakao uids readable and never yields a path separator', () => {
    expect(deliveryDocId('terms-3-0', 'kakao:123')).toBe('terms-3-0_kakao:123');
    expect(deliveryDocId('terms-3-0', 'a/b')).toBe('terms-3-0_a%2Fb');
    expect(deliveryDocId('terms-3-0', 'a%2Fb')).toBe('terms-3-0_a%252Fb');
  });
});
