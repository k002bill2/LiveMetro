/**
 * Notification Triggers
 * Firebase triggers for automatic push notifications
 */

import '../firebaseAdmin';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { expoPushService } from '../services/expoPushService';
import { processDelayReport } from './delayPushLogic';

const db = getFirestore();

// ============================================================================
// Delay Report Triggers
// ============================================================================

/**
 * Trigger when a server-only `verifiedDelays/{reportId}` marker is created →
 * push to users subscribed to the line (pushTokens.lines array-contains).
 *
 * Deliberately NOT on client-writable `delayReports` (security finding F-01:
 * a client could create a report with `status:'verified'` and push its own
 * text to every line subscriber). The marker is written only by the Admin
 * SDK; only its `lineId` / `delayMinutes` are read and push copy comes from
 * the server line table. v2 (onDocumentWritten) + reportId idempotency
 * (pushDedup). Logic lives in `processDelayReport` (delayPushLogic); this
 * wrapper only injects the Firestore/Expo implementations.
 */
export const onDelayReportVerified = onDocumentWritten(
  { document: 'verifiedDelays/{reportId}', region: 'asia-northeast3' },
  async (event) => {
    const reportId = event.params.reportId;
    const before = event.data?.before.data();
    const after = event.data?.after.data();

    await processDelayReport(reportId, before, after, {
      queryTokensByLine: async (lineId) => {
        const snap = await db
          .collection('pushTokens')
          .where('lines', 'array-contains', lineId)
          .get();
        return snap.docs.map((d) => d.data().token as string).filter(Boolean);
      },
      alreadySent: async (rid) => (await db.collection('pushDedup').doc(rid).get()).exists,
      markSent: async (rid) => {
        await db
          .collection('pushDedup')
          .doc(rid)
          .set({ sentAt: FieldValue.serverTimestamp() });
      },
      send: (tokens, message) => expoPushService.sendToTokens(tokens, message),
      invalidate: async (token) => {
        const snap = await db.collection('pushTokens').where('token', '==', token).get();
        await Promise.all(snap.docs.map((d) => d.ref.delete()));
      },
    });
  },
);
