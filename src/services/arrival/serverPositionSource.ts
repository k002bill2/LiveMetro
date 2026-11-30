/**
 * Server Position Source
 *
 * Reads the server-derived train positions doc (Firestore
 * `realtimePositions/all`), which the arrival collector derives from the
 * `realtimeStationArrival/ALL` rows it already fetches — zero extra Seoul API
 * calls. Contract: dev/active/positions-client/CONTRACT.md (positions v1),
 * docs/realtime-arrival-contract.md (v1.4).
 *
 * Error contract (error-handling rule): never throws — a missing/malformed doc
 * or a read/listen error surfaces as `null` ("fall back to the direct call").
 */

import { doc, getDoc, onSnapshot, type DocumentSnapshot } from 'firebase/firestore';
import { firestore } from '@/services/firebase/config';
import { toSeoulSubwayIds } from '@/utils/formatUtils';

/** A stored PositionRow (contract): every field a string, same keys as SeoulRealtimePosition. */
export interface ServerPositionRow {
  readonly subwayId: string;
  readonly subwayNm: string;
  readonly trainNo: string;
  readonly statnNm: string;
  readonly statnTnm: string;
  readonly updnLine: string;
  readonly trainSttus: string;
  readonly directAt: string;
  readonly lstcarAt: string;
  readonly recptnDt: string;
}

export interface ServerPositionsSnapshot {
  readonly fetchedAt: Date;
  /** subwayId → rows. A line key is absent when the ALL feed had no row for it. */
  readonly lines: Readonly<Record<string, readonly ServerPositionRow[]>>;
}

export type ServerPositionsCallback = (snapshot: ServerPositionsSnapshot | null) => void;

const COLLECTION = 'realtimePositions';
const DOC_ID = 'all';

/** App lineId → Seoul subwayIds whose rows belong to that line. */
export const subwayIdsForLine = (lineId: string): readonly string[] => toSeoulSubwayIds(lineId);

const POSITION_STRING_FIELDS = [
  'subwayId', 'subwayNm', 'trainNo', 'statnNm', 'statnTnm',
  'updnLine', 'trainSttus', 'directAt', 'lstcarAt', 'recptnDt',
] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Every contract field must be a string — a malformed row would throw in the converter. */
const isValidRow = (row: unknown): row is ServerPositionRow =>
  isRecord(row) && POSITION_STRING_FIELDS.every((f) => typeof row[f] === 'string');

const hasToDate = (value: unknown): value is { toDate: () => Date } =>
  isRecord(value) && typeof value.toDate === 'function';

const toDate = (value: unknown): Date | null => {
  if (value instanceof Date) return value;
  if (hasToDate(value)) return value.toDate();
  return null;
};

function extractPositions(snap: DocumentSnapshot): ServerPositionsSnapshot | null {
  if (!snap.exists()) return null;
  const data: unknown = snap.data();
  if (!isRecord(data)) return null;
  const fetchedAt = toDate(data.fetchedAt);
  if (!fetchedAt || !isRecord(data.lines)) return null;
  const lines: Record<string, readonly ServerPositionRow[]> = {};
  for (const [subwayId, raw] of Object.entries(data.lines)) {
    if (Array.isArray(raw)) lines[subwayId] = raw.filter(isValidRow);
  }
  return { fetchedAt, lines };
}

const positionsRef = (): ReturnType<typeof doc> => doc(firestore, COLLECTION, DOC_ID);

/** Calls cb, keeping a throwing consumer from breaking the Firestore listener. */
const safeEmit = (cb: ServerPositionsCallback, value: ServerPositionsSnapshot | null): void => {
  try {
    cb(value);
  } catch (error) {
    console.warn('[serverPositionSource] listener callback failed:', error);
  }
};

/**
 * Listen to `realtimePositions/all`. Returns the unsubscribe function — callers
 * must call it on cleanup (subscription-cleanup rule). A listen error ends the
 * Firestore listener: cb(null) fires, then the optional onError.
 */
export function subscribeServerPositions(
  cb: ServerPositionsCallback,
  onError?: () => void,
): () => void {
  return onSnapshot(
    positionsRef(),
    (snap) => safeEmit(cb, extractPositions(snap)),
    (error) => {
      console.warn('[serverPositionSource] listen failed:', error);
      safeEmit(cb, null);
      onError?.();
    },
  );
}

/** One-shot read for callers without an active listener. */
export async function fetchServerPositions(): Promise<ServerPositionsSnapshot | null> {
  try {
    return extractPositions(await getDoc(positionsRef()));
  } catch (error) {
    console.warn('[serverPositionSource] read failed:', error);
    return null;
  }
}
