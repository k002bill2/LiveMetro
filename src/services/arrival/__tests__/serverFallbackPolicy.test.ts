/**
 * serverFallbackPolicy — collection pause window + station-missing negative cache.
 */
import {
  COLLECTION_PAUSE_START_MIN_KST,
  COLLECTION_PAUSE_END_MIN_KST,
  STATION_MISSING_SUPPRESS_MS,
  isCollectionPausedKst,
  createStationMissingCache,
} from '@/services/arrival/serverFallbackPolicy';

/** Epoch ms of a KST wall-clock time on 2026-12-02 (KST = UTC+9). */
const kst = (h: number, m: number): number => Date.UTC(2026, 11, 2, h - 9, m);

describe('collection pause window (mirrors functions/.../realtimeArrival/schedule.ts)', () => {
  it('pins the window to KST [01:00, 05:30) as plain numbers', () => {
    expect(COLLECTION_PAUSE_START_MIN_KST).toBe(60);
    expect(COLLECTION_PAUSE_END_MIN_KST).toBe(330);
  });

  it.each([
    [0, 59, false],
    [1, 0, true],
    [2, 0, true],
    [5, 29, true],
    [5, 30, false],
    [12, 0, false],
    [23, 59, false],
  ])('KST %i:%i → paused=%s', (h, m, paused) => {
    expect(isCollectionPausedKst(kst(h, m))).toBe(paused);
  });
});

describe('station-missing negative cache', () => {
  it('suppresses for 6h after mark, then expires', () => {
    expect(STATION_MISSING_SUPPRESS_MS).toBe(6 * 60 * 60 * 1000);
    const cache = createStationMissingCache();
    const t0 = kst(12, 0);
    expect(cache.isSuppressed('강남', t0)).toBe(false);
    cache.mark('강남', t0);
    expect(cache.isSuppressed('강남', t0 + STATION_MISSING_SUPPRESS_MS - 1)).toBe(true);
    expect(cache.isSuppressed('역삼', t0)).toBe(false);
    expect(cache.isSuppressed('강남', t0 + STATION_MISSING_SUPPRESS_MS)).toBe(false);
  });
});
