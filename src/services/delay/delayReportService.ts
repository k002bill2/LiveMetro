/**
 * Delay Report Service
 * Firebase-based real-time delay reporting system
 */

import {
  collection,
  doc,
  getDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  getDocs,
  Timestamp,
  DocumentReference,
  arrayUnion,
  arrayRemove,
  increment,
  deleteField,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { firestore as db } from '@/services/firebase/config';
import {
  DelayReport,
  CreateReportInput,
  ReportSummary,
  ReportType,
  ReportSeverity,
  ReactionKind,
  ReactionCounts,
  REACTION_KINDS,
  ReportLimitError,
} from '@/models/delayReport';

const COLLECTION_NAME = 'delayReports';
const MAX_REPORT_AGE_HOURS = 4; // Reports older than this are considered inactive

/** reportLimits/{uid}: how many reports the account made in its current hour. */
const LIMITS_COLLECTION_NAME = 'reportLimits';
/** firestore.rules rejects a higher count. */
const MAX_REPORTS_PER_WINDOW = 5;

/** firestore.rules rejects a longer userDisplayName on create. */
const MAX_DISPLAY_NAME_LENGTH = 256;

/** Cut to the limit without leaving half an emoji (a lone surrogate). */
const truncateDisplayName = (name: string): string =>
  name.slice(0, MAX_DISPLAY_NAME_LENGTH).replace(/\p{Surrogate}$/u, '');

interface TimestampLike {
  toDate: () => Date;
}

const isMissing = (v: unknown): v is null | undefined => v === undefined || v === null;
const isString = (v: unknown): v is string => typeof v === 'string';
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(isString);
const isTimestamp = (v: unknown): v is TimestampLike => isRecord(v) && typeof v.toDate === 'function';
const isReportType = (v: unknown): v is ReportType => Object.values<unknown>(ReportType).includes(v);
const isReportSeverity = (v: unknown): v is ReportSeverity =>
  Object.values<unknown>(ReportSeverity).includes(v);
/** Kinds nobody picked yet are absent from the stored map. */
const isReactionCounts = (v: unknown): v is ReactionCounts =>
  isRecord(v) && REACTION_KINDS.every(kind => isMissing(v[kind]) || isNumber(v[kind]));
const isPermissionDenied = (error: unknown): boolean =>
  isRecord(error) && error.code === 'permission-denied';
const isReactedBy = (v: unknown): v is Record<string, ReactionKind> => isRecord(v);

/** A stored field has a type the screens cannot render. Names the field only. */
class InvalidReportFieldError extends Error {
  constructor(field: string) {
    super(`Invalid delay report field: ${field}`);
    this.name = 'InvalidReportFieldError';
  }
}

const required = <T>(
  data: Record<string, unknown>,
  field: string,
  isValid: (v: unknown) => v is T
): T => {
  const value = data[field];
  if (!isValid(value)) throw new InvalidReportFieldError(field);
  return value;
};

/** Older documents lack fields added later, so a missing value is not an error. */
const optional = <T>(
  data: Record<string, unknown>,
  field: string,
  isValid: (v: unknown) => v is T
): T | undefined => (isMissing(data[field]) ? undefined : required(data, field, isValid));

/** The parts of a Firestore document snapshot the conversion reads. */
interface ReportSnapshot {
  readonly id: string;
  data: () => Record<string, unknown> | undefined;
}

/**
 * Delay Report Service
 */
class DelayReportService {
  /**
   * Submit a new delay report. Throws ReportLimitError when the account has
   * used up its reports for the hour.
   */
  async submitReport(input: CreateReportInput): Promise<DelayReport> {
    const now = new Date();

    const reportData = {
      userId: input.userId,
      userDisplayName: truncateDisplayName(input.userDisplayName || '익명'),
      lineId: input.lineId,
      stationId: input.stationId,
      stationName: input.stationName,
      reportType: input.reportType,
      severity: input.severity || ReportSeverity.MEDIUM,
      description: input.description || '',
      estimatedDelayMinutes: input.estimatedDelayMinutes || null,
      direction: input.direction || null,
      timestamp: Timestamp.fromDate(now),
      upvotes: 0,
      upvotedBy: [],
      verified: false,
      active: true,
      updatedAt: Timestamp.fromDate(now),
    };

    const reportRef = doc(collection(db, COLLECTION_NAME));
    await this.saveCountedReport(reportRef, reportData);

    return {
      id: reportRef.id,
      ...reportData,
      timestamp: now,
      updatedAt: now,
    } as DelayReport;
  }

  /**
   * Save the report and count it in reportLimits/{uid}, or save neither.
   *
   * Only the server knows whether the hour is over, so the device clock is
   * never consulted: below the limit the count goes up, at the limit a new
   * window is requested and the rules deny it if the hour is not over.
   */
  private async saveCountedReport(
    reportRef: DocumentReference,
    reportData: { readonly userId: string } & Record<string, unknown>
  ): Promise<void> {
    const limitRef = doc(db, LIMITS_COLLECTION_NAME, reportData.userId);
    let limitReached = false;

    try {
      await runTransaction(db, async transaction => {
        const limitData = (await transaction.get(limitRef)).data();
        // An earlier attempt was saved but its response was lost.
        if (limitData?.lastReportId === reportRef.id) return;

        const count: unknown = limitData?.count;
        limitReached = isNumber(count) && count >= MAX_REPORTS_PER_WINDOW;

        transaction.set(reportRef, reportData);
        if (isNumber(count) && !limitReached) {
          transaction.update(limitRef, { count: count + 1, lastReportId: reportRef.id });
        } else {
          transaction.set(limitRef, {
            windowStart: serverTimestamp(),
            count: 1,
            lastReportId: reportRef.id,
          });
        }
      });
    } catch (error) {
      if (limitReached && isPermissionDenied(error)) throw new ReportLimitError();
      throw error;
    }
  }

  /**
   * Get recent reports for a specific line
   */
  async getLineReports(lineId: string, maxResults = 20): Promise<DelayReport[]> {
    const cutoffTime = new Date();
    cutoffTime.setHours(cutoffTime.getHours() - MAX_REPORT_AGE_HOURS);

    const q = query(
      collection(db, COLLECTION_NAME),
      where('lineId', '==', lineId),
      where('active', '==', true),
      where('timestamp', '>=', Timestamp.fromDate(cutoffTime)),
      orderBy('timestamp', 'desc'),
      limit(maxResults)
    );

    const snapshot = await getDocs(q);
    return this.docsToReports(snapshot.docs);
  }

  /**
   * Get all recent active reports
   */
  async getActiveReports(maxResults = 50): Promise<DelayReport[]> {
    const cutoffTime = new Date();
    cutoffTime.setHours(cutoffTime.getHours() - MAX_REPORT_AGE_HOURS);

    const q = query(
      collection(db, COLLECTION_NAME),
      where('active', '==', true),
      where('timestamp', '>=', Timestamp.fromDate(cutoffTime)),
      orderBy('timestamp', 'desc'),
      limit(maxResults)
    );

    const snapshot = await getDocs(q);
    return this.docsToReports(snapshot.docs);
  }

  /**
   * Subscribe to real-time updates for a line
   */
  subscribeToLineReports(
    lineId: string,
    callback: (reports: DelayReport[]) => void
  ): () => void {
    const cutoffTime = new Date();
    cutoffTime.setHours(cutoffTime.getHours() - MAX_REPORT_AGE_HOURS);

    const q = query(
      collection(db, COLLECTION_NAME),
      where('lineId', '==', lineId),
      where('active', '==', true),
      where('timestamp', '>=', Timestamp.fromDate(cutoffTime)),
      orderBy('timestamp', 'desc'),
      limit(20)
    );

    return onSnapshot(
      q,
      snapshot => {
        const reports = this.docsToReports(snapshot.docs);
        callback(reports);
      },
      error => {
        if (__DEV__) {
          // eslint-disable-next-line no-console
          console.error('subscribeToLineReports failed:', error);
        }
        callback([]);
      }
    );
  }

  /**
   * Subscribe to all active reports
   */
  subscribeToActiveReports(
    callback: (reports: DelayReport[]) => void
  ): () => void {
    const cutoffTime = new Date();
    cutoffTime.setHours(cutoffTime.getHours() - MAX_REPORT_AGE_HOURS);

    const q = query(
      collection(db, COLLECTION_NAME),
      where('active', '==', true),
      where('timestamp', '>=', Timestamp.fromDate(cutoffTime)),
      orderBy('timestamp', 'desc'),
      limit(50)
    );

    return onSnapshot(
      q,
      snapshot => {
        const reports = this.docsToReports(snapshot.docs);
        callback(reports);
      },
      error => {
        if (__DEV__) {
          // eslint-disable-next-line no-console
          console.error('subscribeToActiveReports failed:', error);
        }
        callback([]);
      }
    );
  }

  /**
   * Read a single report. Returns null when it does not exist or the read
   * fails — callers use this to re-sync local state, never to gate a write.
   */
  async getReport(reportId: string): Promise<DelayReport | null> {
    try {
      const snapshot = await getDoc(doc(db, COLLECTION_NAME, reportId));
      return snapshot.exists() ? this.docToReport(snapshot) : null;
    } catch (error) {
      if (__DEV__) {
        // eslint-disable-next-line no-console
        console.error('getReport failed:', error);
      }
      return null;
    }
  }

  /**
   * Upvote a report
   */
  async upvoteReport(reportId: string, userId: string): Promise<void> {
    const reportRef = doc(db, COLLECTION_NAME, reportId);

    await updateDoc(reportRef, {
      upvotes: increment(1),
      upvotedBy: arrayUnion(userId),
      updatedAt: Timestamp.fromDate(new Date()),
    });
  }

  /**
   * Remove upvote from a report
   */
  async removeUpvote(reportId: string, userId: string): Promise<void> {
    const reportRef = doc(db, COLLECTION_NAME, reportId);

    await updateDoc(reportRef, {
      upvotes: increment(-1),
      upvotedBy: arrayRemove(userId),
      updatedAt: Timestamp.fromDate(new Date()),
    });
  }

  /**
   * Set or change a user's reaction on a report. Atomically decrements the
   * previous kind (if any) and increments the new one — implemented as two
   * updateDoc calls. Pass `previousKind = null` for first reaction.
   */
  async setReaction(reportId: string, userId: string, previousKind: ReactionKind | null, nextKind: ReactionKind): Promise<void> {
    const reportRef = doc(db, COLLECTION_NAME, reportId);
    const updates: Record<string, unknown> = {
      [`reactions.${nextKind}`]: increment(1),
      [`reactedBy.${userId}`]: nextKind,
      updatedAt: Timestamp.fromDate(new Date()),
    };
    if (previousKind && previousKind !== nextKind) {
      updates[`reactions.${previousKind}`] = increment(-1);
    } else if (previousKind === nextKind) {
      // No-op toggle: previously this kind, now this kind → caller should
      // have used clearReaction instead. Treat as idempotent set.
      return;
    }
    await updateDoc(reportRef, updates);
  }

  /**
   * Remove a user's existing reaction. The uid key is deleted rather than set
   * to null — a null value would leave the uid behind in someone else's
   * report (#318).
   */
  async clearReaction(reportId: string, userId: string, previousKind: ReactionKind): Promise<void> {
    const reportRef = doc(db, COLLECTION_NAME, reportId);
    await updateDoc(reportRef, {
      [`reactions.${previousKind}`]: increment(-1),
      [`reactedBy.${userId}`]: deleteField(),
      updatedAt: Timestamp.fromDate(new Date()),
    });
  }

  /**
   * Mark a report as resolved
   */
  async resolveReport(reportId: string): Promise<void> {
    const reportRef = doc(db, COLLECTION_NAME, reportId);

    await updateDoc(reportRef, {
      active: false,
      resolvedAt: Timestamp.fromDate(new Date()),
      updatedAt: Timestamp.fromDate(new Date()),
    });
  }

  /**
   * Delete a report (only by owner)
   */
  async deleteReport(reportId: string): Promise<void> {
    await deleteDoc(doc(db, COLLECTION_NAME, reportId));
  }

  /**
   * Get report summary by line
   */
  async getLineSummaries(): Promise<ReportSummary[]> {
    const reports = await this.getActiveReports(100);

    // Group by line
    const lineReports = new Map<string, DelayReport[]>();

    for (const report of reports) {
      const existing = lineReports.get(report.lineId) || [];
      existing.push(report);
      lineReports.set(report.lineId, existing);
    }

    // Create summaries
    const summaries: ReportSummary[] = [];

    for (const [lineId, lineReportList] of lineReports) {
      const totalUpvotes = lineReportList.reduce((sum, r) => sum + r.upvotes, 0);

      // Find dominant type
      const typeCounts = new Map<ReportType, number>();
      for (const r of lineReportList) {
        typeCounts.set(r.reportType, (typeCounts.get(r.reportType) || 0) + 1);
      }

      let dominantType: ReportType | null = null;
      let maxCount = 0;
      for (const [type, count] of typeCounts) {
        if (count > maxCount) {
          maxCount = count;
          dominantType = type;
        }
      }

      // Calculate average severity
      const severityOrder = [
        ReportSeverity.LOW,
        ReportSeverity.MEDIUM,
        ReportSeverity.HIGH,
        ReportSeverity.CRITICAL,
      ];
      const avgSeverityIndex = Math.round(
        lineReportList.reduce(
          (sum, r) => sum + severityOrder.indexOf(r.severity),
          0
        ) / lineReportList.length
      );

      summaries.push({
        lineId,
        reportCount: lineReportList.length,
        totalUpvotes,
        mostRecentReport: lineReportList[0] || null,
        dominantType,
        averageSeverity: severityOrder[avgSeverityIndex] || ReportSeverity.MEDIUM,
      });
    }

    return summaries.sort((a, b) => b.reportCount - a.reportCount);
  }

  /**
   * Check if user has already reported for this line recently
   */
  async hasRecentReport(userId: string, lineId: string): Promise<boolean> {
    const cutoffTime = new Date();
    cutoffTime.setMinutes(cutoffTime.getMinutes() - 5); // 5 minute cooldown

    const q = query(
      collection(db, COLLECTION_NAME),
      where('userId', '==', userId),
      where('lineId', '==', lineId),
      where('timestamp', '>=', Timestamp.fromDate(cutoffTime)),
      limit(1)
    );

    const snapshot = await getDocs(q);
    return !snapshot.empty;
  }

  /**
   * Convert a list, leaving out documents that cannot be converted so that one
   * malformed report does not hide the others.
   */
  private docsToReports(docs: readonly ReportSnapshot[]): DelayReport[] {
    return docs.flatMap(doc => {
      try {
        return [this.docToReport(doc)];
      } catch (error) {
        if (error instanceof InvalidReportFieldError) return [];
        throw error;
      }
    });
  }

  /**
   * Convert Firestore document to DelayReport.
   * Throws InvalidReportFieldError when a field has an unusable type.
   */
  private docToReport(doc: ReportSnapshot): DelayReport {
    const data = doc.data() ?? {};
    return {
      id: doc.id,
      userId: required(data, 'userId', isString),
      userDisplayName: optional(data, 'userDisplayName', isString),
      lineId: required(data, 'lineId', isString),
      stationId: required(data, 'stationId', isString),
      stationName: required(data, 'stationName', isString),
      reportType: required(data, 'reportType', isReportType),
      severity: required(data, 'severity', isReportSeverity),
      description: optional(data, 'description', isString),
      estimatedDelayMinutes: optional(data, 'estimatedDelayMinutes', isNumber),
      direction: optional(data, 'direction', isString),
      timestamp: optional(data, 'timestamp', isTimestamp)?.toDate() ?? new Date(),
      upvotes: optional(data, 'upvotes', isNumber) ?? 0,
      upvotedBy: optional(data, 'upvotedBy', isStringArray) ?? [],
      verified: optional(data, 'verified', isBoolean) ?? false,
      active: optional(data, 'active', isBoolean) ?? true,
      resolvedAt: optional(data, 'resolvedAt', isTimestamp)?.toDate(),
      updatedAt: optional(data, 'updatedAt', isTimestamp)?.toDate() ?? new Date(),
      reactions: optional(data, 'reactions', isReactionCounts),
      reactedBy: optional(data, 'reactedBy', isReactedBy),
      commentCount: optional(data, 'commentCount', isNumber),
    };
  }
}

export const delayReportService = new DelayReportService();
export default delayReportService;
