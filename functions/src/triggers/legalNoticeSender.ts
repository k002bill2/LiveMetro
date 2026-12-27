/**
 * sendLegalNotices — e-mails members about upcoming changes to the terms, daily at
 * 10:00 KST. Operation: docs/claude/legal-notice-email.md.
 */
import { getApps, initializeApp } from 'firebase-admin/app';
import { Auth, UserRecord, getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import * as logger from 'firebase-functions/logger';
import { defineSecret, defineString } from 'firebase-functions/params';
import { ScheduleOptions, onSchedule } from 'firebase-functions/v2/scheduler';
import {
  MEMBER_DELIVERIES,
  TEST_DELIVERIES,
  createDeliveryStore,
} from '../legalNotices/deliveryStore';
import { AuthMember, LegalNoticeJobDeps, runLegalNoticeJob } from '../legalNotices/job';
import { LEGAL_NOTICES } from '../legalNotices/notices';
import {
  LegalMailer,
  buildTransportOptions,
  createSmtpMailer,
  readSmtpConfig,
} from '../legalNotices/smtpMailer';

const legalNoticeMode = defineString('LEGAL_NOTICE_MODE', { default: 'off' });
const testRecipient = defineString('LEGAL_NOTICE_TEST_RECIPIENT', { default: '' });
const smtpHost = defineString('LEGAL_SMTP_HOST', { default: 'smtp.gmail.com' });
const smtpPort = defineString('LEGAL_SMTP_PORT', { default: '465' });
const smtpUser = defineString('LEGAL_SMTP_USER', { default: '' });
const smtpFrom = defineString('LEGAL_SMTP_FROM', { default: '' });
const smtpPassword = defineSecret('LEGAL_SMTP_PASSWORD');

const AUTH_PAGE_SIZE = 1000;

const toMember = ({ uid, email, disabled, metadata }: UserRecord): AuthMember => ({
  uid,
  email,
  disabled,
  createdAt: Date.parse(metadata.creationTime),
});

export function createMemberDirectory(
  auth: Auth,
): Pick<LegalNoticeJobDeps, 'listMembers' | 'getMember'> {
  return {
    async listMembers() {
      const members: AuthMember[] = [];
      let pageToken: string | undefined;
      do {
        const page = await auth.listUsers(AUTH_PAGE_SIZE, pageToken);
        members.push(...page.users.map(toMember));
        pageToken = page.pageToken;
      } while (pageToken);
      return members;
    },
    async getMember(uid) {
      try {
        return toMember(await auth.getUser(uid));
      } catch (error) {
        if ((error as { code?: unknown }).code === 'auth/user-not-found') return null;
        throw error;
      }
    },
  };
}

/** nodemailer is loaded here so that other functions do not pay for it at cold start. */
async function createMailer(): Promise<LegalMailer | null> {
  const settings = readSmtpConfig({
    host: smtpHost.value(),
    port: smtpPort.value(),
    user: smtpUser.value(),
    from: smtpFrom.value(),
    password: smtpPassword.value(),
  });
  if (!settings.ok) {
    logger.error('sendLegalNotices: SMTP settings are incomplete', { invalid: settings.invalid });
    return null;
  }
  const { createTransport } = await import('nodemailer');
  return createSmtpMailer(settings.config, createTransport(buildTransportOptions(settings.config)));
}

/** The timeout must stay below the one-hour claim expiry in deliveryStore. */
export const LEGAL_NOTICE_SCHEDULE_OPTIONS = {
  schedule: '0 10 * * *',
  timeZone: 'Asia/Seoul',
  region: 'asia-northeast3',
  secrets: [smtpPassword],
  timeoutSeconds: 1800,
  retryCount: 0,
  maxInstances: 1,
  concurrency: 1,
  cpu: 'gcf_gen1',
} as const satisfies ScheduleOptions;

export const sendLegalNotices = onSchedule(LEGAL_NOTICE_SCHEDULE_OPTIONS, async () => {
  if (getApps().length === 0) initializeApp();
  const db = getFirestore();
  await runLegalNoticeJob({
    mode: legalNoticeMode.value(),
    testRecipient: testRecipient.value(),
    notices: LEGAL_NOTICES,
    now: () => new Date(),
    ...createMemberDirectory(getAuth()),
    memberDeliveries: createDeliveryStore(db, MEMBER_DELIVERIES),
    testDeliveries: createDeliveryStore(db, TEST_DELIVERIES),
    openMailer: createMailer,
    logger,
  });
});
