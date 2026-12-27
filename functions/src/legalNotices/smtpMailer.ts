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
  /** Not a usable address: refused before any mail was attempted. */
  | { readonly kind: 'invalid'; readonly code: string }
  /** The server refused this address for good. */
  | { readonly kind: 'rejected'; readonly code: string }
  /** The server refused this address or message for now. */
  | { readonly kind: 'deferred'; readonly code: string }
  /** The server refused the message for good (content, quota); the next one may fail too. */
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

/**
 * One plain address: no list, display name, quoting or control character. nodemailer
 * drops an address with a leading dot, which would also empty the sender, and passes
 * empty domain labels on to the server.
 */
const SINGLE_ADDRESS =
  /^(?!\.)[^\s\p{Cc}@<>()[\],;:"\\]+@[^\s\p{Cc}@<>()[\],;:"\\.]+(?:\.[^\s\p{Cc}@<>()[\],;:"\\.]+)*$/u;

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

/**
 * nodemailer reports a bad sender and a bad recipient with the same code and command.
 * Only the second one lists `rejected` addresses or, once it has dropped the only
 * recipient, says that none is left.
 */
function isRecipientProblem({ rejected, message }: Record<string, unknown>): boolean {
  return (
    (Array.isArray(rejected) && rejected.length > 0) ||
    /^(No recipients defined|Invalid recipient)/.test(String(message))
  );
}

function classifyError(error: unknown): SendOutcome {
  const details = (error ?? {}) as Record<string, unknown>;
  const { code, command, responseCode } = details;
  if (typeof code !== 'string' || !/^E[A-Z0-9]+$/.test(code)) {
    return { kind: 'deferred', code: 'unknown' };
  }
  const label = typeof responseCode === 'number' ? `${code}_${responseCode}` : code;
  if (UNAVAILABLE_CODES.has(code)) return { kind: 'unavailable', code: label };
  if (code === 'EENVELOPE' && command === 'MAIL FROM') return { kind: 'unavailable', code: label };
  if (code === 'EENVELOPE' && command === 'API') {
    return { kind: isRecipientProblem(details) ? 'invalid' : 'unavailable', code: label };
  }
  const isPermanent = typeof responseCode === 'number' && responseCode >= 500;
  if (!isPermanent) return { kind: 'deferred', code: label };
  return { kind: command === 'RCPT TO' ? 'rejected' : 'refused', code: label };
}

function messageIdFor(idempotencyKey: string, from: string): string {
  const hash = createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 32);
  return `<legal-notice.${hash}@${from.slice(from.indexOf('@') + 1)}>`;
}

export function createSmtpMailer(config: SmtpConfig, transport: MailTransport): LegalMailer {
  return {
    async send({ to, subject, text, html, idempotencyKey }) {
      if (!SINGLE_ADDRESS.test(to)) return { kind: 'invalid', code: 'INVALID_ADDRESS' };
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
