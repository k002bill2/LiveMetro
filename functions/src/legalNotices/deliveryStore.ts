/**
 * Delivery records of legal notices: who was told, never what or at which address.
 *
 * sending → sent | failed; failed or an hour-old sending → sending again, up to
 * MAX_ATTEMPTS. SMTP and Firestore cannot commit together: when a run dies after the
 * server accepted the mail but before `sent` is saved, the mail goes out again. For a
 * legal notice a duplicate is better than an omission.
 */
import { Firestore, Timestamp, Transaction } from 'firebase-admin/firestore';

export const MEMBER_DELIVERIES = 'legalNoticeDeliveries';
export const TEST_DELIVERIES = 'legalNoticeTestDeliveries';

export const MAX_ATTEMPTS = 3;
/** Longer than the function's timeout, so a live run is never taken over. */
const CLAIM_EXPIRY_MS = 60 * 60 * 1000;

export type DeliveryStatus = 'sending' | 'sent' | 'failed';

/** `uid` is absent for the operator's test mail. */
export interface DeliveryTarget {
  readonly noticeId: string;
  readonly uid?: string;
}

export interface DeliveryClaim {
  readonly target: DeliveryTarget;
  readonly attempts: number;
  readonly claimedAt: Date;
}

export type ClaimResult =
  | { readonly kind: 'claimed'; readonly claim: DeliveryClaim }
  | { readonly kind: 'sent' | 'busy' | 'exhausted' };

export interface DeliveryProgress {
  readonly isSent: boolean;
  /** Epoch milliseconds of the last attempt, whatever came of it. */
  readonly triedAt: number;
}

export interface DeliveryStore {
  /** Progress by uid; members who were never tried are absent. */
  progress(noticeId: string): Promise<ReadonlyMap<string, DeliveryProgress>>;
  claim(target: DeliveryTarget, now: Date): Promise<ClaimResult>;
  markSent(claim: DeliveryClaim, now: Date): Promise<void>;
  markFailed(claim: DeliveryClaim, now: Date): Promise<void>;
  /** Gives the attempt back: the failure had nothing to do with this recipient. */
  release(claim: DeliveryClaim, now: Date): Promise<void>;
  /** Removes the record of a member who no longer qualifies. */
  discard(claim: DeliveryClaim): Promise<void>;
}

/**
 * Notice ids have no underscore, so the first one separates the two parts. Only `/` is
 * not allowed in a document id; `%` is escaped too so that two uids never share an id.
 */
export function deliveryDocId(noticeId: string, uid?: string): string {
  return uid === undefined ? noticeId : `${noticeId}_${uid.replace(/[%/]/g, encodeURIComponent)}`;
}

const millisOf = (value: unknown): number => (value instanceof Timestamp ? value.toMillis() : 0);

export function createDeliveryStore(db: Firestore, collection: string): DeliveryStore {
  const refOf = ({ noticeId, uid }: DeliveryTarget) =>
    db.collection(collection).doc(deliveryDocId(noticeId, uid));

  /** Runs `write` only while the record exists: account deletion may have removed it. */
  const updateExisting = (
    claim: DeliveryClaim,
    { onlyOwnClaim }: { onlyOwnClaim: boolean },
    write: (tx: Transaction) => void,
  ): Promise<void> =>
    db.runTransaction(async (tx) => {
      const current = await tx.get(refOf(claim.target));
      if (!current.exists) return;
      const isOwnClaim =
        current.get('status') === 'sending' &&
        millisOf(current.get('claimedAt')) === claim.claimedAt.getTime();
      if (!onlyOwnClaim || isOwnClaim) write(tx);
    });

  return {
    async progress(noticeId) {
      const { docs } = await db.collection(collection).where('noticeId', '==', noticeId).get();
      return new Map(
        docs.map((doc) => [
          String(doc.get('uid')),
          { isSent: doc.get('status') === 'sent', triedAt: millisOf(doc.get('claimedAt')) },
        ]),
      );
    },

    claim: (target, now) =>
      db.runTransaction(async (tx): Promise<ClaimResult> => {
        const ref = refOf(target);
        const current = await tx.get(ref);
        const status = current.get('status') as DeliveryStatus | undefined;
        const previous = Number(current.get('attempts') ?? 0);

        if (status === 'sent') return { kind: 'sent' };
        const age = now.getTime() - millisOf(current.get('claimedAt'));
        if (status === 'sending' && age < CLAIM_EXPIRY_MS) return { kind: 'busy' };
        if (previous >= MAX_ATTEMPTS) {
          if (status === 'sending') tx.update(ref, { status: 'failed', updatedAt: now });
          return { kind: 'exhausted' };
        }

        const attempts = previous + 1;
        tx.set(ref, { ...target, status: 'sending', attempts, claimedAt: now, updatedAt: now });
        return { kind: 'claimed', claim: { target, attempts, claimedAt: now } };
      }),

    markSent: (claim, now) =>
      updateExisting(claim, { onlyOwnClaim: false }, (tx) => {
        tx.update(refOf(claim.target), { status: 'sent', sentAt: now, updatedAt: now });
      }),

    markFailed: (claim, now) =>
      updateExisting(claim, { onlyOwnClaim: true }, (tx) => {
        tx.update(refOf(claim.target), { status: 'failed', updatedAt: now });
      }),

    release: (claim, now) =>
      updateExisting(claim, { onlyOwnClaim: true }, (tx) => {
        tx.update(refOf(claim.target), {
          status: 'failed',
          attempts: claim.attempts - 1,
          updatedAt: now,
        });
      }),

    discard: (claim) =>
      updateExisting(claim, { onlyOwnClaim: true }, (tx) => {
        tx.delete(refOf(claim.target));
      }),
  };
}
