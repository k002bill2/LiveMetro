/**
 * Daily job that e-mails members about upcoming changes to the terms.
 *
 * Logs carry notice ids, counts and error codes only. Raw errors are never logged:
 * they can contain an e-mail address or a document path with a uid.
 */
import type { DeliveryClaim, DeliveryStore, DeliveryTarget } from './deliveryStore';
import { NoticeMail, SAMPLE_NOTICE, buildNoticeMail } from './message';
import { LegalNotice, activeNotices, kstDateOf, recentlyExpiredNotices } from './notices';
import type { LegalMailer, SendOutcome } from './smtpMailer';

const MAX_MAILS_PER_RUN = 300;
const TEST_SUBJECT_PREFIX = '[테스트]';

export interface AuthMember {
  readonly uid: string;
  readonly email: string | undefined;
  readonly disabled: boolean;
  /** Epoch milliseconds. */
  readonly createdAt: number;
}

export interface LegalNoticeJobDeps {
  /** Raw LEGAL_NOTICE_MODE. */
  readonly mode: string;
  readonly testRecipient: string;
  readonly notices: readonly LegalNotice[];
  readonly now: () => Date;
  readonly listMembers: () => Promise<readonly AuthMember[]>;
  readonly getMember: (uid: string) => Promise<AuthMember | null>;
  readonly memberDeliveries: DeliveryStore;
  readonly testDeliveries: DeliveryStore;
  /** null when the SMTP settings are incomplete (already logged). */
  readonly openMailer: () => LegalMailer | null | Promise<LegalMailer | null>;
  readonly logger: Record<'info' | 'warn' | 'error', (message: string, data?: object) => void>;
}

function errorCodeOf(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return /^[\w/-]{1,40}$/.test(String(code)) ? String(code) : 'unknown';
}

/**
 * Everyone who may have joined before the notice was published. Only the date of
 * publication is known, so members who joined on that day are told as well.
 */
function shouldReceive(notice: LegalNotice, member: AuthMember): boolean {
  if (!member.email || member.disabled) return false;
  return Number.isNaN(member.createdAt) || kstDateOf(new Date(member.createdAt)) <= notice.publishedAt;
}

type Delivery = 'sent' | 'failed' | 'skipped' | 'busy' | 'exhausted' | 'stopped';

/** Claims, sends and records one mail. `stopped` means the run must not go on. */
async function deliver(
  deps: LegalNoticeJobDeps,
  store: DeliveryStore,
  target: DeliveryTarget,
  /** Looked up after the claim; null when the recipient no longer qualifies. */
  resolveAddress: () => Promise<string | null>,
  mail: NoticeMail,
  mailer: LegalMailer,
): Promise<Delivery> {
  const result = await store.claim(target, deps.now());
  if (result.kind !== 'claimed') return result.kind === 'sent' ? 'skipped' : result.kind;
  const { claim } = result;

  let to: string | null;
  try {
    to = await resolveAddress();
  } catch (error) {
    await store.release(claim, deps.now());
    throw error;
  }
  if (to === null) {
    await store.discard(claim);
    return 'skipped';
  }

  const outcome = await mailer.send({
    ...mail,
    to,
    idempotencyKey: `${target.noticeId}:${target.uid ?? 'test'}`,
  });
  return recordOutcome(deps, store, claim, outcome);
}

async function recordOutcome(
  { logger, now }: LegalNoticeJobDeps,
  store: DeliveryStore,
  claim: DeliveryClaim,
  outcome: SendOutcome,
): Promise<Delivery> {
  if (outcome.kind === 'sent') {
    await store.markSent(claim, now());
    return 'sent';
  }
  const details = { noticeId: claim.target.noticeId, code: outcome.code };
  if (outcome.kind === 'unavailable') {
    await store.release(claim, now());
    logger.error('sendLegalNotices: mail server unavailable, run stopped', details);
    return 'stopped';
  }
  await store.markFailed(claim, now());
  if (outcome.kind === 'refused') {
    logger.error('sendLegalNotices: message refused, run stopped', details);
    return 'stopped';
  }
  logger.warn('sendLegalNotices: address rejected', details);
  return 'failed';
}

/** Sends one notice; returns how many mails may still go out in this run. */
async function sendToMembers(
  deps: LegalNoticeJobDeps,
  notice: LegalNotice,
  members: readonly AuthMember[],
  mailer: LegalMailer,
  limit: number,
): Promise<number> {
  const sentUids = await deps.memberDeliveries.sentUids(notice.id);
  const waiting = members.filter(
    (member) => shouldReceive(notice, member) && !sentUids.has(member.uid),
  );
  const mail = buildNoticeMail(notice);
  const counts = { sent: 0, failed: 0, exhausted: 0, busy: 0, skipped: 0 };
  let left = limit;
  let handled = 0;

  for (const { uid } of waiting) {
    if (left === 0) break;
    const resolveAddress = async (): Promise<string | null> => {
      const current = await deps.getMember(uid);
      return current && shouldReceive(notice, current) ? (current.email ?? null) : null;
    };
    const delivery = await deliver(
      deps, deps.memberDeliveries, { noticeId: notice.id, uid }, resolveAddress, mail, mailer,
    );
    if (delivery === 'stopped') {
      left = 0;
      break;
    }
    handled += 1;
    counts[delivery] += 1;
    if (delivery === 'sent' || delivery === 'failed') left -= 1;
  }

  const summary = { noticeId: notice.id, ...counts, remaining: waiting.length - handled };
  if (counts.exhausted > 0) {
    deps.logger.error('sendLegalNotices: some members could not be reached', summary);
  } else {
    deps.logger.info('sendLegalNotices: notice processed', summary);
  }
  return left;
}

async function reportMissed(
  { memberDeliveries, logger }: LegalNoticeJobDeps,
  notice: LegalNotice,
  members: readonly AuthMember[],
): Promise<void> {
  const sentUids = await memberDeliveries.sentUids(notice.id);
  const unsent = members.filter(
    (member) => shouldReceive(notice, member) && !sentUids.has(member.uid),
  ).length;
  if (unsent > 0) {
    logger.error('sendLegalNotices: already in effect with members not told', {
      noticeId: notice.id,
      unsent,
    });
  }
}

async function runLive(
  deps: LegalNoticeJobDeps,
  active: readonly LegalNotice[],
  expired: readonly LegalNotice[],
): Promise<void> {
  if (active.length === 0 && expired.length === 0) return;
  const members = await deps.listMembers();
  for (const notice of expired) await reportMissed(deps, notice, members);

  const mailer = active.length > 0 ? await deps.openMailer() : null;
  if (!mailer) return;
  let left = MAX_MAILS_PER_RUN;
  for (const notice of active) {
    if (left === 0) return;
    left = await sendToMembers(deps, notice, members, mailer, left);
  }
}

async function runTest(deps: LegalNoticeJobDeps, active: readonly LegalNotice[]): Promise<void> {
  const useSample = deps.notices.length === 0;
  const notices = useSample ? [SAMPLE_NOTICE] : active;
  if (notices.length === 0) return;
  if (deps.testRecipient.trim() === '') {
    deps.logger.error('sendLegalNotices: LEGAL_NOTICE_TEST_RECIPIENT is not set');
    return;
  }
  const mailer = await deps.openMailer();
  if (!mailer) return;

  for (const notice of notices) {
    const delivery = await deliver(
      deps,
      deps.testDeliveries,
      { noticeId: notice.id },
      async () => deps.testRecipient.trim(),
      buildNoticeMail(notice, useSample ? TEST_SUBJECT_PREFIX : ''),
      mailer,
    );
    deps.logger.info('sendLegalNotices: test processed', { noticeId: notice.id, delivery });
    if (delivery === 'stopped') return;
  }
}

export async function runLegalNoticeJob(deps: LegalNoticeJobDeps): Promise<void> {
  const { logger, notices } = deps;
  try {
    const today = kstDateOf(deps.now());
    const active = activeNotices(notices, today);
    const mode = deps.mode.trim();

    if (mode === 'live') return await runLive(deps, active, recentlyExpiredNotices(notices, today));
    if (mode === 'test') return await runTest(deps, active);

    if (mode !== 'off') logger.error('sendLegalNotices: unknown LEGAL_NOTICE_MODE, treated as off');
    if (active.length > 0) {
      logger.warn('sendLegalNotices: mode is off, notices are waiting', {
        noticeIds: active.map(({ id }) => id),
      });
    }
  } catch (error) {
    logger.error('sendLegalNotices: run aborted', { code: errorCodeOf(error) });
  }
}
