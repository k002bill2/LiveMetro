/**
 * Realtime data source switch (contract v1.4, docs/realtime-arrival-contract.md).
 *
 * Default is `server`: read the server-collected Firestore caches
 * (`realtimeArrivals/{bucket}`, `realtimePositions/all`) first and fall back to
 * the direct Seoul API when they are missing, stale or unreadable.
 * `EXPO_PUBLIC_ARRIVAL_SOURCE=direct` is the kill switch back to the
 * per-device direct calls. The value is normalized with trim().toLowerCase()
 * (#470), so `Direct` / ` direct ` also switch; anything else — unset, empty,
 * `server`, unknown — stays server. Kept in its own module so hooks can read it
 * without importing the whole ArrivalService.
 */

export type ArrivalSource = 'direct' | 'server';

/** Read per call so the env flag stays the only switch (Expo inlines it at bundle time). */
export function getArrivalSource(): ArrivalSource {
  const raw = process.env.EXPO_PUBLIC_ARRIVAL_SOURCE;
  return raw?.trim().toLowerCase() === 'direct' ? 'direct' : 'server';
}
