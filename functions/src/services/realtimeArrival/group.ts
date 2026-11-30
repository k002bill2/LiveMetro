import { bucketOf } from './bucket';
import { normalizeStationKey } from './stationKey';
import { ArrivalRow, StationRows } from './types';

/** Paging metadata the API repeats on every row; not part of the contract Row. */
const PAGING_KEYS: ReadonlySet<string> = new Set([
  'beginRow', 'endRow', 'curPage', 'pageRow', 'totalCount', 'rowNum', 'selectedCount',
]);

/** Firestore reserves field names matching __.*__ (e.g. __name__). */
const RESERVED_KEY = /^__.*__$/;

function stripPaging(row: Record<string, unknown>): ArrivalRow {
  return Object.fromEntries(Object.entries(row).filter(([k]) => !PAGING_KEYS.has(k)));
}

/**
 * Group API rows into bucketId → { [normalizeStationKey(statnNm)]: Row[] } (contract v1.1).
 * Rows whose names normalize to the same key are merged in input order.
 * Rows without a non-empty normalized statnNm are dropped. Only non-empty buckets appear.
 * External names are accumulated in Maps (never as keys of {} literals) so names like
 * 'constructor' / '__proto__' cannot hit inherited Object properties; Firestore-reserved
 * __name__-style keys are skipped.
 */
export function groupRowsByBucket(rows: readonly unknown[]): Map<string, StationRows> {
  const acc = new Map<string, Map<string, ArrivalRow[]>>();
  for (const row of rows) {
    if (typeof row !== 'object' || row === null || Array.isArray(row)) continue;
    const rec = row as Record<string, unknown>;
    const name = typeof rec.statnNm === 'string' ? normalizeStationKey(rec.statnNm) : '';
    if (!name || RESERVED_KEY.test(name)) continue;
    const bucketId = bucketOf(name);
    const stations = acc.get(bucketId) ?? new Map<string, ArrivalRow[]>();
    stations.set(name, [...(stations.get(name) ?? []), stripPaging(rec)]);
    acc.set(bucketId, stations);
  }
  const out = new Map<string, StationRows>();
  acc.forEach((stations, bucketId) => out.set(bucketId, Object.fromEntries(stations)));
  return out;
}
