/**
 * Server-mode direct-fallback policy (client side).
 *
 * In server mode the app falls back to the bundled-key Seoul API call when the
 * server cache is unusable. That shares one daily quota across every user, so
 * two cases where the direct call is pointless are cut here:
 *  - the collector's planned pause window (no collection → nothing to recover);
 *  - a station that a fresh bucket does not carry and whose direct call came
 *    back empty (negative cache).
 * A collector outage in service hours still falls back (resilience).
 */

const MINUTE_MS = 60_000;
const KST_OFFSET_MS = 9 * 60 * MINUTE_MS;
const MINUTES_PER_DAY = 24 * 60;

/**
 * Collector pause window, minutes of the KST day: [01:00, 05:30).
 * Must match functions/src/services/realtimeArrival/schedule.ts (the collector
 * does not run in this window). Not imported — the app does not depend on
 * functions/ code; serverFallbackPolicy.test pins the numbers.
 */
export const COLLECTION_PAUSE_START_MIN_KST = 60;
export const COLLECTION_PAUSE_END_MIN_KST = 330;

/** True while the collector is planned to be paused (KST [01:00, 05:30)). */
export function isCollectionPausedKst(nowMs: number): boolean {
  const minuteOfDay = Math.floor((nowMs + KST_OFFSET_MS) / MINUTE_MS) % MINUTES_PER_DAY;
  return minuteOfDay >= COLLECTION_PAUSE_START_MIN_KST && minuteOfDay < COLLECTION_PAUSE_END_MIN_KST;
}

/** How long a "fresh bucket lacks this station + direct call empty" result suppresses direct calls. */
export const STATION_MISSING_SUPPRESS_MS = 6 * 60 * MINUTE_MS;

export interface StationMissingCache {
  /** Records an empty direct result for a station missing from a fresh bucket. */
  mark(stationName: string, nowMs: number): void;
  /** True while the station's direct call is suppressed. */
  isSuppressed(stationName: string, nowMs: number): boolean;
}

/** In-memory negative cache (reset on app restart, by design). */
export function createStationMissingCache(ttlMs = STATION_MISSING_SUPPRESS_MS): StationMissingCache {
  const markedAt = new Map<string, number>();
  return {
    mark(stationName, nowMs) {
      markedAt.set(stationName, nowMs);
    },
    isSuppressed(stationName, nowMs) {
      const at = markedAt.get(stationName);
      if (at === undefined) return false;
      if (nowMs - at < ttlMs) return true;
      markedAt.delete(stationName);
      return false;
    },
  };
}
