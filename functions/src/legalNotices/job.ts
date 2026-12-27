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
/** This many mails refused in a row point to the server, not to the members. */
const MAX_REFUSALS_IN_A_ROW = 3;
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

type Delivery = SendOutcome['kind'] | 'skipped' | 'busy' | 'exhausted';

/** Claims, sends and records one mail. After `unavailable` the run must not go on. */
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
  } else if (outcome.kind === 'deferred') {
    await store.release(claim, now());
    logger.warn('sendLegalNotices: mail put off by the server', details);
  } else {
    await store.markFailed(claim, now());
    const what = outcome.kind === 'refused' ? 'message refused' : 'address rejected';
    logger.warn(`sendLegalNotices: ${what}`, details);
  }
  return outcome.kind;
}

interface PendingDelivery {
  readonly notice: LegalNotice;
  readonly uid: string;
  readonly triedAt: number;
}

async function pendingDeliveries(
  { memberDeliveries }: LegalNoticeJobDeps,
  notice: LegalNotice,
  members: readonly AuthMember[],
): Promise<PendingDelivery[]> {
  const progress = await memberDeliveries.progress(notice.id);
  return members
    .filter((member) => shouldReceive(notice, member) && !progress.get(member.uid)?.isSent)
    .map(({ uid }) => ({ notice, uid, triedAt: progress.get(uid)?.triedAt ?? 0 }));
}

function logSummaries(
  { logger }: LegalNoticeJobDeps,
  notices: readonly LegalNotice[],
  queue: readonly PendingDelivery[],
  results: readonly Delivery[],
): void {
  for (const { id: noticeId } of notices) {
    const counts: Partial<Record<Delivery, number>> = {};
    let remaining = 0;
    queue.forEach(({ notice }, index) => {
      if (notice.id !== noticeId) return;
      const result = results[index];
      if (result === undefined || result === 'unavailable') remaining += 1;
      else counts[result] = (counts[result] ?? 0) + 1;
    });
    const summary = { noticeId, ...counts, remaining };
    if (counts.exhausted) {
      logger.error('sendLegalNotices: some members could not be reached', summary);
    } else {
      logger.info('sendLegalNotices: notice processed', summary);
    }
  }
}

/**
 * Goes through all notices in one queue, least recently tried first, so that members who
 * fail every day hold up neither the others nor a later notice.
 */
async function sendToMembers(
  deps: LegalNoticeJobDeps,
  notices: readonly LegalNotice[],
  members: readonly AuthMember[],
  mailer: LegalMailer,
): Promise<void> {
  const pending = await Promise.all(
    notices.map((notice) => pendingDeliveries(deps, notice, members)),
  );
  const queue = pending
    .reduce((all, one) => all.concat(one), [])
    .sort((a, b) => a.triedAt - b.triedAt);
  const results: Delivery[] = [];
  let attempted = 0;
  let refusalsInARow = 0;

  for (const { notice, uid } of queue) {
    if (attempted === MAX_MAILS_PER_RUN) break;
    const resolveAddress = async (): Promise<string | null> => {
      const current = await deps.getMember(uid);
      return current && shouldReceive(notice, current) ? (current.email ?? null) : null;
    };
    const result = await deliver(
      deps, deps.memberDeliveries, { noticeId: notice.id, uid }, resolveAddress,
      buildNoticeMail(notice), mailer,
    );
    results.push(result);
    if (result === 'unavailable') break;
    if (['sent', 'rejected', 'deferred', 'refused'].includes(result)) attempted += 1;
    if (result === 'sent') refusalsInARow = 0;
    if (result === 'deferred' || result === 'refused') refusalsInARow += 1;
    if (refusalsInARow === MAX_REFUSALS_IN_A_ROW) {
      deps.logger.error('sendLegalNotices: mails refused in a row, run stopped', {
        noticeId: notice.id,
        refusalsInARow,
      });
      break;
    }
  }
  logSummaries(deps, notices, queue, results);
}

async function reportMissed(
  deps: LegalNoticeJobDeps,
  notice: LegalNotice,
  members: readonly AuthMember[],
): Promise<void> {
  const unsent = (await pendingDeliveries(deps, notice, members)).length;
  if (unsent > 0) {
    deps.logger.error('sendLegalNotices: already in effect with members not told', {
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
  if (mailer) await sendToMembers(deps, active, members, mailer);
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
    if (delivery === 'unavailable') return;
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
