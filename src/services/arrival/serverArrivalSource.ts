/**
 * Server Arrival Source
 *
 * Reads the server-collected realtime arrival cache (Firestore
 * `realtimeArrivals/{bucketId}`) so the app does not spend the shared Seoul
 * API daily quota per user. Data contract: dev/active/arrival-client/CONTRACT.md (v1).
 *
 * Error contract (error-handling rule): never throws — any missing doc,
 * missing station key or read/listen error surfaces as `null`, which callers
 * treat as "fall back to the direct Seoul API call".
 */

import { doc, getDoc, onSnapshot, type DocumentSnapshot } from 'firebase/firestore';
import { firestore } from '@/services/firebase/config';
import { resolveRealtimeStationQueryName } from '@/services/api/seoulSubwayApi';

/** A stored row: the API row minus paging meta keys, values kept as strings. */
export type ServerArrivalRow = Readonly<Record<string, unknown>>;

export interface ServerStationSnapshot {
  readonly rows: readonly ServerArrivalRow[];
  readonly fetchedAt: Date;
}

export type ServerStationCallback = (snapshot: ServerStationSnapshot | null) => void;

/** Collector runs every 2 min; 180s leaves room for one late run. */
export const SERVER_FRESHNESS_MS = 180_000;

const COLLECTION = 'realtimeArrivals';

/** FNV-1a 32-bit → 64 buckets. Must stay identical to the collector (contract). */
export function bucketOf(stationName: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < stationName.length; i++) {
    h ^= stationName.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 'b' + String(h % 64).padStart(2, '0');
}

export function isFresh(fetchedAt: Date, now: number, maxAgeMs = SERVER_FRESHNESS_MS): boolean {
  return now - fetchedAt.getTime() <= maxAgeMs;
}

/**
 * Station key as the API's `statnNm` (what the collector keys by). Reuses the
 * realtime URL name resolution (aliases such as 오목교 → 오목교(목동운동장앞)),
 * after dropping the "역" suffix the URL path tolerates but statnNm never has.
 */
export function toServerStationKey(stationName: string): string {
  return resolveRealtimeStationQueryName(stationName.trim().replace(/역$/, '')).trim();
}

const hasToDate = (value: unknown): value is { toDate: () => Date } =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { toDate?: unknown }).toDate === 'function';

const toDate = (value: unknown): Date | null => {
  if (value instanceof Date) return value;
  if (hasToDate(value)) return value.toDate();
  return null;
};

function extractStation(snap: DocumentSnapshot, key: string): ServerStationSnapshot | null {
  if (!snap.exists()) return null;
  const data = snap.data() as { fetchedAt?: unknown; stations?: Record<string, unknown> } | undefined;
  const fetchedAt = toDate(data?.fetchedAt);
  const rows = data?.stations?.[key];
  if (!fetchedAt || !Array.isArray(rows) || rows.length === 0) return null;
  return { rows: rows as ServerArrivalRow[], fetchedAt };
}

const bucketRef = (key: string): ReturnType<typeof doc> => doc(firestore, COLLECTION, bucketOf(key));

/**
 * Listen to the station's bucket doc. Returns the unsubscribe function —
 * callers must call it on cleanup (subscription-cleanup rule).
 */
export function subscribeServerStation(stationName: string, cb: ServerStationCallback): () => void {
  const key = toServerStationKey(stationName);
  return onSnapshot(
    bucketRef(key),
    (snap) => cb(extractStation(snap, key)),
    (error) => {
      console.warn(`[serverArrivalSource] listen failed for "${key}":`, error);
      cb(null);
    },
  );
}

/** One-shot read for callers without an active listener. */
export async function fetchServerStation(stationName: string): Promise<ServerStationSnapshot | null> {
  const key = toServerStationKey(stationName);
  try {
    return extractStation(await getDoc(bucketRef(key)), key);
  } catch (error) {
    console.warn(`[serverArrivalSource] read failed for "${key}":`, error);
    return null;
  }
}
