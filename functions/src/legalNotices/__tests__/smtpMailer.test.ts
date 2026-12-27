import { randomUUID } from 'crypto';
import nodemailer from 'nodemailer';
import { MailTransport, buildTransportOptions, createSmtpMailer, readSmtpConfig } from '../smtpMailer';
import { scriptedSmtp } from './scriptedSmtp';

const settings = {
  host: 'smtp.gmail.com',
  port: '465',
  user: 'operator@example.com',
  from: 'operator@example.com',
  password: randomUUID(),
};
const mail = {
  to: 'member@example.com',
  subject: '제목',
  text: '본문',
  html: '<p>본문</p>',
  idempotencyKey: 'terms-3-0:kakao:1',
};

const configOf = (over: Partial<typeof settings> = {}) => {
  const result = readSmtpConfig({ ...settings, ...over });
  if (!result.ok) throw new Error(`invalid: ${result.invalid.join()}`);
  return result.config;
};

const failing = (error: unknown): MailTransport => ({
  sendMail: async () => { throw error; },
});

describe('readSmtpConfig', () => {
  it.each([
    [{ user: '' }, 'LEGAL_SMTP_USER'],
    [{ from: '' }, 'LEGAL_SMTP_FROM'],
    [{ from: 'a@example.com, b@example.com' }, 'LEGAL_SMTP_FROM'],
    [{ from: '.operator@example.com' }, 'LEGAL_SMTP_FROM'],
    [{ from: 'operator@exa..mple.com' }, 'LEGAL_SMTP_FROM'],
    [{ password: '' }, 'LEGAL_SMTP_PASSWORD'],
    [{ host: '' }, 'LEGAL_SMTP_HOST'],
    [{ port: '465x' }, 'LEGAL_SMTP_PORT'],
    [{ port: '0' }, 'LEGAL_SMTP_PORT'],
  ])('names the invalid setting without its value: %j', (over, name) => {
    expect(readSmtpConfig({ ...settings, ...over })).toEqual({ ok: false, invalid: [name] });
  });
});

describe('buildTransportOptions', () => {
  it('uses implicit TLS on 465 and verifies certificates', () => {
    expect(buildTransportOptions(configOf())).toMatchObject({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      requireTLS: true,
      tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
      logger: false,
      debug: false,
    });
  });

  it('forces STARTTLS on any other port', () => {
    expect(buildTransportOptions(configOf({ port: '587' }))).toMatchObject({
      port: 587,
      secure: false,
      requireTLS: true,
    });
  });

  it('limits every wait to 30 seconds or less', () => {
    const options = buildTransportOptions(configOf());
    for (const key of ['connectionTimeout', 'greetingTimeout', 'socketTimeout', 'dnsTimeout'] as const) {
      expect(options[key]).toBeGreaterThan(0);
      expect(options[key]).toBeLessThanOrEqual(30_000);
    }
  });
});

describe('createSmtpMailer', () => {
  it('builds a real message for one recipient with a stable Message-ID', async () => {
    const stream = nodemailer.createTransport({ streamTransport: true, buffer: true });
    const messages: string[] = [];
    const envelopes: unknown[] = [];
    const transport: MailTransport = {
      sendMail: async (message) => {
        const info = await stream.sendMail(message);
        messages.push(String(info.message));
        envelopes.push(info.envelope);
        return { accepted: ['member@example.com'] };
      },
    };
    const mailer = createSmtpMailer(configOf(), transport);

    expect(await mailer.send(mail)).toEqual({ kind: 'sent' });
    await mailer.send(mail);
    await mailer.send({ ...mail, idempotencyKey: 'terms-3-0:other' });

    const ids = messages.map((raw) => /^Message-ID:\s+(.+)$/im.exec(raw)?.[1]);
    expect(ids[0]).toMatch(/^<legal-notice\.[0-9a-f]{32}@example\.com>/);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
    expect(messages[0]).toMatch(/^To: member@example\.com\r?$/m);
    expect(messages[0]).not.toMatch(/^(Cc|Bcc):/im);
    expect(messages[0]).not.toContain('kakao');
    expect(messages[0]).toContain('multipart/alternative');
    expect(envelopes[0]).toEqual({ from: 'operator@example.com', to: ['member@example.com'] });
  });

  it.each([
    'a@example.com, b@example.com',
    'a@example.com\r\nBcc: b@example.com',
    'a@example.com b@example.com',
    'not-an-address',
    '.a@example.com',
    'a@exa..mple.com',
    'a@.example.com',
    'a@example.com.',
    'a\0b@example.com',
  ])('refuses %j without contacting the server', async (to) => {
    const transport = { sendMail: jest.fn() };
    const mailer = createSmtpMailer(configOf(), transport);
    expect(await mailer.send({ ...mail, to })).toEqual({ kind: 'invalid', code: 'INVALID_ADDRESS' });
    expect(transport.sendMail).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: 'EAUTH' }, { kind: 'unavailable', code: 'EAUTH' }],
    [{ code: 'ECONNECTION' }, { kind: 'unavailable', code: 'ECONNECTION' }],
    [{ code: 'ETIMEDOUT' }, { kind: 'unavailable', code: 'ETIMEDOUT' }],
    [{ code: 'ETLS' }, { kind: 'unavailable', code: 'ETLS' }],
    [{ code: 'EENVELOPE', command: 'MAIL FROM', responseCode: 550 }, { kind: 'unavailable', code: 'EENVELOPE_550' }],
    [{ code: 'EENVELOPE', command: 'RCPT TO', responseCode: 550 }, { kind: 'rejected', code: 'EENVELOPE_550' }],
    [{ code: 'EMESSAGE', command: 'DATA', responseCode: 554 }, { kind: 'refused', code: 'EMESSAGE_554' }],
    [{ code: 'EENVELOPE', command: 'API' }, { kind: 'unavailable', code: 'EENVELOPE' }],
    [{ code: 'EENVELOPE', command: 'API', rejected: ['x'] }, { kind: 'invalid', code: 'EENVELOPE' }],
    [{ code: 'member@example.com said no' }, { kind: 'deferred', code: 'unknown' }],
  ])('classifies %j', async (props, expected) => {
    const error = Object.assign(new Error('550 member@example.com unknown'), props);
    expect(await createSmtpMailer(configOf(), failing(error)).send(mail)).toEqual(expected);
  });

  it('treats a reply that accepted nobody as a rejection', async () => {
    const transport: MailTransport = { sendMail: async () => ({ accepted: [] }) };
    expect(await createSmtpMailer(configOf(), transport).send(mail)).toMatchObject({ kind: 'rejected' });
  });

  it.each(['.a@example.com', 'a@exa..mple.com'])(
    'refuses %j as a recipient with the installed nodemailer',
    async (to) => {
      const stream = nodemailer.createTransport({ streamTransport: true, buffer: true });
      const transport: MailTransport = {
        sendMail: async (message) => ({ accepted: (await stream.sendMail(message)).envelope.to }),
      };
      const mailer = createSmtpMailer(configOf(), transport);
      expect(await mailer.send({ ...mail, to })).toMatchObject({ kind: 'invalid' });
      expect(await mailer.send(mail)).toEqual({ kind: 'sent' });
    },
  );

  it('recognises a recipient that nodemailer itself drops', async () => {
    const { transport, commands } = scriptedSmtp();
    const dropped = await transport
      .sendMail({
        from: { name: '', address: 'operator@example.com' },
        to: { name: '', address: '.a@example.com' },
        envelope: { from: 'operator@example.com', to: ['.a@example.com'] },
        messageId: '<1@example.com>',
        subject: '',
        text: 'x',
        html: 'x',
        disableFileAccess: true,
        disableUrlAccess: true,
      })
      .catch((error: unknown) => error);
    expect(dropped).toMatchObject({ code: 'EENVELOPE', command: 'API' });
    expect(commands.join()).not.toContain('MAIL FROM');
    expect(await createSmtpMailer(configOf(), failing(dropped)).send(mail)).toMatchObject({ kind: 'invalid' });
  });

  describe.each(['', '250-PIPELINING\r\n'])('against a scripted server (%j)', (extension) => {
    it.each([
      [{}, { kind: 'sent' }],
      [{ RCPT: '550 no such user' }, { kind: 'rejected', code: 'EENVELOPE_550' }],
      [{ RCPT: '452 mailbox full' }, { kind: 'deferred', code: 'EENVELOPE_452' }],
      [{ RCPT: '421 try later' }, { kind: 'deferred', code: 'EENVELOPE_421' }],
      [{ DATA: '550 5.4.5 daily limit' }, { kind: 'refused', code: 'EENVELOPE_550' }],
      [{ DATA: '451 try later' }, { kind: 'deferred', code: 'EENVELOPE_451' }],
      [{ BODY: '554 content refused' }, { kind: 'refused', code: 'EMESSAGE_554' }],
      [{ BODY: '451 try later' }, { kind: 'deferred', code: 'EMESSAGE_451' }],
      [{ MAIL: '550 sender refused' }, { kind: 'unavailable', code: 'EENVELOPE_550' }],
      [{ AUTH: '535 bad login' }, { kind: 'unavailable', code: 'EAUTH_535' }],
    ])('classifies %j', async (replies, expected) => {
      const EHLO = `250-test\r\n${extension}250 AUTH PLAIN`;
      const { transport } = scriptedSmtp({ EHLO, ...replies });
      expect(await createSmtpMailer(configOf(), transport).send(mail)).toEqual(expected);
    });
  });
});
