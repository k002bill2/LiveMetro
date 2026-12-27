import fs from 'fs';
import path from 'path';
import type { Auth } from 'firebase-admin/auth';
import { LEGAL_NOTICE_SCHEDULE_OPTIONS, createMemberDirectory } from '../legalNoticeSender';

const record = (uid: string, over: Record<string, unknown> = {}) => ({
  uid,
  email: `${uid}@example.com`,
  disabled: false,
  metadata: { creationTime: 'Fri, 01 Jan 2027 00:00:00 GMT' },
  ...over,
});

describe('sendLegalNotices schedule', () => {
  it('runs daily at 10:00 KST, one run at a time, with the password as a secret', () => {
    expect(LEGAL_NOTICE_SCHEDULE_OPTIONS).toMatchObject({
      schedule: '0 10 * * *',
      timeZone: 'Asia/Seoul',
      region: 'asia-northeast3',
      retryCount: 0,
      maxInstances: 1,
      concurrency: 1,
    });
    expect(LEGAL_NOTICE_SCHEDULE_OPTIONS.secrets.map(({ name }) => name)).toEqual(['LEGAL_SMTP_PASSWORD']);
  });
});

describe('createMemberDirectory', () => {
  it('follows every page of listUsers', async () => {
    const listUsers = jest.fn(async (_max?: number, token?: string) =>
      token === undefined
        ? { users: [record('a')], pageToken: 'next' }
        : { users: [record('b', { email: undefined, disabled: true })] },
    );
    const directory = createMemberDirectory({ listUsers } as unknown as Auth);
    expect(await directory.listMembers()).toEqual([
      { uid: 'a', email: 'a@example.com', disabled: false, createdAt: Date.UTC(2027, 0, 1) },
      { uid: 'b', email: undefined, disabled: true, createdAt: Date.UTC(2027, 0, 1) },
    ]);
    expect(listUsers.mock.calls).toEqual([[1000, undefined], [1000, 'next']]);
  });

  it('returns null for a deleted account and passes other errors on', async () => {
    const failWith = (code: string) =>
      createMemberDirectory({
        getUser: async () => { throw Object.assign(new Error('x'), { code }); },
      } as unknown as Auth);
    await expect(failWith('auth/user-not-found').getMember('a')).resolves.toBeNull();
    await expect(failWith('auth/internal-error').getMember('a')).rejects.toThrow();
  });
});

/** firebase-tools refuses a non-interactive deploy when .env lacks a declared parameter. */
describe('deploy parameters', () => {
  const root = path.resolve(__dirname, '../../../..');
  const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
  const names = [...read('functions/src/triggers/legalNoticeSender.ts').matchAll(/defineString\('(\w+)'/g)]
    .map((match) => match[1]);

  it.each(['functions/.env.example', '.github/workflows/firebase-deploy.yml'])('are all in %s', (file) => {
    expect(names).toHaveLength(6);
    const text = read(file);
    names.forEach((name) => expect(text).toMatch(new RegExp(`(^|')${name}=`, 'm')));
    expect(text).toMatch(/LEGAL_NOTICE_MODE=(off|test|live)\b/);
    expect(text).not.toMatch(/LEGAL_SMTP_PASSWORD=/);
  });

  it('are off by default in the example', () => {
    expect(read('functions/.env.example')).toMatch(/^LEGAL_NOTICE_MODE=off$/m);
  });
});
