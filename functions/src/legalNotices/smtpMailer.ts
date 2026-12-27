/**
 * SMTP sender for legal notices. One recipient per message.
 *
 * Error messages from the server can contain the recipient address, so outcomes
 * carry only an error code.
 */
import { createHash } from 'crypto';
import type { NoticeMail } from './message';

export interface OutgoingMail extends NoticeMail {
  readonly to: string;
  /** Same key, same Message-ID: lets mail clients recognise a repeated notice. */
  readonly idempotencyKey: string;
}

export type SendOutcome =
  | { readonly kind: 'sent' }
  /** This address was refused; others can still be tried. */
  | { readonly kind: 'rejected'; readonly code: string }
  /** The message was refused (content, quota); the next one would be too. */
  | { readonly kind: 'refused'; readonly code: string }
  /** Sign-in, connection or sender problem; nothing can be sent now. */
  | { readonly kind: 'unavailable'; readonly code: string };

export interface LegalMailer {
  send(mail: OutgoingMail): Promise<SendOutcome>;
}

interface SmtpSettings {
  readonly host: string;
  readonly port: string;
  readonly user: string;
  readonly from: string;
  readonly password: string;
}

export interface SmtpConfig extends Omit<SmtpSettings, 'port'> {
  readonly port: number;
}

/** The part of a nodemailer transport this module uses. */
export interface MailTransport {
  sendMail(message: {
    from: { name: string; address: string };
    to: { name: string; address: string };
    envelope: { from: string; to: string[] };
    messageId: string;
    subject: string;
    text: string;
    html: string;
    disableFileAccess: boolean;
    disableUrlAccess: boolean;
  }): Promise<{ accepted: unknown[] }>;
}

/** One plain address: no list, display name, quoting or line break. */
const SINGLE_ADDRESS = /^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+$/;

const SENDER_NAME = 'LiveMetro';

export function readSmtpConfig(
  settings: SmtpSettings,
): { ok: true; config: SmtpConfig } | { ok: false; invalid: string[] } {
  const port = /^\d{1,5}$/.test(settings.port) ? Number(settings.port) : 0;
  const checks: [boolean, string][] = [
    [/^[^\s/:@]+$/.test(settings.host), 'LEGAL_SMTP_HOST'],
    [port >= 1 && port <= 65535, 'LEGAL_SMTP_PORT'],
    [settings.user.trim() !== '', 'LEGAL_SMTP_USER'],
    [SINGLE_ADDRESS.test(settings.from), 'LEGAL_SMTP_FROM'],
    [settings.password.trim() !== '', 'LEGAL_SMTP_PASSWORD'],
  ];
  const invalid = checks.filter(([ok]) => !ok).map(([, name]) => name);
  return invalid.length > 0
    ? { ok: false, invalid }
    : { ok: true, config: { ...settings, port } };
}

/** Port 465 speaks TLS from the start; any other port must upgrade with STARTTLS. */
export function buildTransportOptions(config: SmtpConfig) {
  return {
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    requireTLS: true,
    tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' as const },
    auth: { user: config.user, pass: config.password },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    dnsTimeout: 10_000,
    logger: false,
    debug: false,
  };
}

const RECIPIENT_REFUSED = 'RCPT TO';
/** nodemailer codes that say nothing about this message or address. */
const UNAVAILABLE_CODES: ReadonlySet<string> = new Set([
  'EAUTH',
  'ENOAUTH',
  'ECONFIG',
  'ECONNECTION',
  'EDNS',
  'EPROTOCOL',
  'EPROXY',
  'EREQUIRETLS',
  'ESOCKET',
  'ETIMEDOUT',
  'ETLS',
]);

function classifyError(error: unknown): SendOutcome {
  const { code, command, responseCode } = (error ?? {}) as Record<string, unknown>;
  if (typeof code !== 'string' || !/^E[A-Z0-9]+$/.test(code)) {
    return { kind: 'refused', code: 'unknown' };
  }
  const label = typeof responseCode === 'number' ? `${code}_${responseCode}` : code;
  if (code === 'EENVELOPE' && command === RECIPIENT_REFUSED) return { kind: 'rejected', code: label };
  if (code === 'EENVELOPE' && command === 'MAIL FROM') return { kind: 'unavailable', code: label };
  return { kind: UNAVAILABLE_CODES.has(code) ? 'unavailable' : 'refused', code: label };
}

function messageIdFor(idempotencyKey: string, from: string): string {
  const hash = createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 32);
  return `<legal-notice.${hash}@${from.slice(from.indexOf('@') + 1)}>`;
}

export function createSmtpMailer(config: SmtpConfig, transport: MailTransport): LegalMailer {
  return {
    async send({ to, subject, text, html, idempotencyKey }) {
      if (!SINGLE_ADDRESS.test(to)) return { kind: 'rejected', code: 'INVALID_ADDRESS' };
      try {
        const { accepted } = await transport.sendMail({
          from: { name: SENDER_NAME, address: config.from },
          to: { name: '', address: to },
          envelope: { from: config.from, to: [to] },
          messageId: messageIdFor(idempotencyKey, config.from),
          subject,
          text,
          html,
          disableFileAccess: true,
          disableUrlAccess: true,
        });
        return accepted.length > 0 ? { kind: 'sent' } : { kind: 'rejected', code: 'NOT_ACCEPTED' };
      } catch (error) {
        return classifyError(error);
      }
    },
  };
}
