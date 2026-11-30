import { bucketOf } from './bucket';
import { normalizeStationKey } from './stationKey';
import { ArrivalRow, StationRows } from './types';

/** Paging metadata the API repeats on every row; not part of the contract Row. */
const PAGING_KEYS: ReadonlySet<string> = new Set([
  'beginRow', 'endRow', 'curPage', 'pageRow', 'totalCount', 'rowNum', 'selectedCount',
]);

function stripPaging(row: Record<string, unknown>): ArrivalRow {
  return Object.fromEntries(Object.entries(row).filter(([k]) => !PAGING_KEYS.has(k)));
}

/**
 * Group API rows into bucketId → { [normalizeStationKey(statnNm)]: Row[] } (contract v1.1).
 * Rows whose names normalize to the same key are merged in input order.
 * Rows without a non-empty normalized statnNm are dropped. Only non-empty buckets appear.
 */
export function groupRowsByBucket(rows: readonly unknown[]): Map<string, StationRows> {
  const out = new Map<string, StationRows>();
  for (const row of rows) {
    if (typeof row !== 'object' || row === null || Array.isArray(row)) continue;
    const rec = row as Record<string, unknown>;
    const name = typeof rec.statnNm === 'string' ? normalizeStationKey(rec.statnNm) : '';
    if (!name) continue;
    const bucketId = bucketOf(name);
    const stations = out.get(bucketId) ?? {};
    stations[name] = [...(stations[name] ?? []), stripPaging(rec)];
    out.set(bucketId, stations);
  }
  return out;
}
