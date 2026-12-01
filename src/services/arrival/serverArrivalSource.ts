/**
 * Server Arrival Source
 *
 * Reads the server-collected realtime arrival cache (Firestore
 * `realtimeArrivals/{bucketId}`) so the app does not spend the shared Seoul
 * API daily quota per user. Data contract: docs/realtime-arrival-contract.md (v1.2).
 *
 * Error contract (error-handling rule): never throws — a missing doc, malformed
 * station rows or a read/listen error surface as `null`, which callers treat
 * as "fall back to the direct Seoul API call". A readable bucket doc without
 * this station's key surfaces as {@link ServerStationMissing} so callers can
 * tell "the collector has no rows for this station" from "no usable data".
 */

import { doc, getDoc, onSnapshot, type DocumentSnapshot } from 'firebase/firestore';
import { firestore } from '@/services/firebase/config';

/** A stored row: the API row minus paging meta keys, values kept as strings. */
export type ServerArrivalRow = Readonly<Record<string, unknown>>;

export interface ServerStationSnapshot {
  readonly rows: readonly ServerArrivalRow[];
  readonly fetchedAt: Date;
}

/** The bucket doc was read (fetchedAt valid) but has no key for this station. */
export interface ServerStationMissing {
  readonly stationMissing: true;
  readonly fetchedAt: Date;
}

export type ServerStationResult = ServerStationSnapshot | ServerStationMissing | null;

export const isServerStationMissing = (value: ServerStationResult): value is ServerStationMissing =>
  value !== null && 'stationMissing' in value;

export type ServerStationCallback = (snapshot: ServerStationResult) => void;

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

/** Tolerated device-clock skew for fetchedAt in the future. */
const FUTURE_SKEW_MS = 60_000;

export function isFresh(fetchedAt: Date, now: number, maxAgeMs = SERVER_FRESHNESS_MS): boolean {
  const age = now - fetchedAt.getTime();
  return age >= -FUTURE_SKEW_MS && age <= maxAgeMs;
}

/**
 * Contract v1.1 station key. Must stay identical to the collector: drops a
 * trailing parenthesized sub-name (군자(능동) → 군자) and a trailing "역" on
 * names of 3+ chars (서울역 → 서울, but 역삼 stays).
 */
export function normalizeStationKey(name: string): string {
  let t = name.trim().replace(/\s*\(.*\)\s*$/, '').trim();
  if (t.length >= 3 && t.endsWith('역')) t = t.slice(0, -1);
  return t;
}

/**
 * Contract v1.2 app-side aliases (server-key lookup only): normalized app
 * station name → the key the collector stores (Seoul API statnNm, normalized).
 * Measured from the first collection on 2026-11-30. The collector and
 * normalizeStationKey are unchanged.
 */
export const SERVER_KEY_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  '4·19민주묘지': '4.19 민주묘지',
  '응암': '응암순환',
  '이수': '총신대입구',
  '자양': '뚝섬유원지',
  '평택지제': '지제',
  '세종대왕릉': '세종왕릉',
});

/**
 * Server lookup key: normalizeStationKey on the raw app station name, then the
 * v1.2 alias table. The direct path's realtime alias resolution is
 * deliberately not used here.
 */
export function toServerStationKey(stationName: string): string {
  const key = normalizeStationKey(stationName);
  return Object.prototype.hasOwnProperty.call(SERVER_KEY_ALIASES, key) ? SERVER_KEY_ALIASES[key] ?? key : key;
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

/** Fields the converter reads as strings; each must be absent or a string. */
const STRING_FIELDS = [
  'arvlMsg2', 'arvlMsg3', 'arvlCd', 'barvlDt', 'btrainSttus', 'recptnDt',
  'updnLine', 'btrainNo', 'statnId', 'subwayId', 'trainLineNm',
] as const;

const isValidRow = (row: unknown): row is ServerArrivalRow =>
  typeof row === 'object' &&
  row !== null &&
  !Array.isArray(row) &&
  STRING_FIELDS.every((f) => {
    const v = (row as Record<string, unknown>)[f];
    return v === undefined || typeof v === 'string';
  });

function extractStation(snap: DocumentSnapshot, key: string): ServerStationResult {
  if (!snap.exists()) return null;
  const data = snap.data() as { fetchedAt?: unknown; stations?: Record<string, unknown> } | undefined;
  const fetchedAt = toDate(data?.fetchedAt);
  const raw = data?.stations?.[key];
  if (!fetchedAt) return null;
  if (raw === undefined) return { stationMissing: true, fetchedAt };
  if (!Array.isArray(raw)) return null;
  // Malformed rows would throw in the converter for every subscriber of the
  // bucket; keep only well-typed rows, and none left → null (direct fallback).
  const rows = raw.filter(isValidRow);
  return rows.length > 0 ? { rows, fetchedAt } : null;
}

const bucketRef = (key: string): ReturnType<typeof doc> => doc(firestore, COLLECTION, bucketOf(key));

/**
 * Listen to the station's bucket doc. Returns the unsubscribe function —
 * callers must call it on cleanup (subscription-cleanup rule). A listen error
 * ends the Firestore listener: cb(null) fires, then the optional onError so
 * the caller can drop its registration and resubscribe later.
 */
export function subscribeServerStation(
  stationName: string,
  cb: ServerStationCallback,
  onError?: () => void,
): () => void {
  const key = toServerStationKey(stationName);
  return onSnapshot(
    bucketRef(key),
    (snap) => cb(extractStation(snap, key)),
    (error) => {
      console.warn(`[serverArrivalSource] listen failed for "${key}":`, error);
      cb(null);
      onError?.();
    },
  );
}

/** One-shot read for callers without an active listener. */
export async function fetchServerStation(stationName: string): Promise<ServerStationResult> {
  const key = toServerStationKey(stationName);
  try {
    return extractStation(await getDoc(bucketRef(key)), key);
  } catch (error) {
    console.warn(`[serverArrivalSource] read failed for "${key}":`, error);
    return null;
  }
}
