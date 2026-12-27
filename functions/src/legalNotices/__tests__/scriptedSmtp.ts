import { Duplex } from 'stream';
import nodemailer from 'nodemailer';
import { MailTransport } from '../smtpMailer';

type Step = 'EHLO' | 'AUTH' | 'MAIL' | 'RCPT' | 'DATA' | 'BODY';

const ACCEPTING: Record<Step, string> = {
  EHLO: '250-test\r\n250 AUTH PLAIN',
  AUTH: '235 ok',
  MAIL: '250 ok',
  RCPT: '250 ok',
  DATA: '354 go on',
  BODY: '250 queued',
};

/** SMTP server on an in-memory stream: real nodemailer replies and errors, no network. */
class ScriptedSocket extends Duplex {
  private received = '';
  private inBody = false;
  private hasRefused = false;

  constructor(private readonly replies: Record<Step, string>, private readonly seen: string[]) {
    super();
    setImmediate(() => this.push('220 test ESMTP\r\n'));
  }

  setTimeout(): this { return this; }

  _read(): void { /* replies are pushed as commands arrive */ }

  _write(chunk: Buffer, _encoding: string, done: () => void): void {
    this.received += chunk.toString('utf8');
    const end = () => this.received.indexOf(this.inBody ? '\r\n.\r\n' : '\r\n');
    for (let at = end(); at >= 0; at = end()) {
      const line = this.received.slice(0, at);
      this.received = this.received.slice(at + (this.inBody ? 5 : 2));
      const step = this.inBody ? 'BODY' : (line.slice(0, 4).toUpperCase() as Step);
      if (!this.inBody) this.seen.push(line);
      const reply =
        step === 'DATA' && this.hasRefused ? '503 no valid recipients' : (this.replies[step] ?? '250 ok');
      this.hasRefused = this.hasRefused || /^[45]/.test(reply);
      this.inBody = step === 'DATA' && reply.startsWith('3');
      this.push(`${reply}\r\n`);
    }
    done();
  }
}

export function scriptedSmtp(replies: Partial<Record<Step, string>> = {}): {
  transport: MailTransport;
  /** Command lines the server received. */
  commands: string[];
} {
  const commands: string[] = [];
  const options = {
    host: 'smtp.test',
    ignoreTLS: true,
    auth: { user: 'operator', pass: 'unused' },
    getSocket: (_options: unknown, callback: (error: null, socket: object) => void) =>
      callback(null, { connection: new ScriptedSocket({ ...ACCEPTING, ...replies }, commands) }),
  };
  return { transport: nodemailer.createTransport(options as object), commands };
}
