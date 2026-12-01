import { bucketOf } from './bucket';
import { normalizeStationKey } from './stationKey';
import { ArrivalRow, StationRows } from './types';

/**
 * Row fields stored in bucket docs (#467): the realtimeStationArrival row fields of contract v1
 * (API row minus paging keys) as an allow-list, so unexpected upstream keys cannot grow a doc.
 * Must stay ⊇ the fields consumers read (__tests__/consumerRowFields.ts). subwayNm and lstcarAt
 * are read by positions.ts (positions are derived from the original rows, before this allow-list
 * applies) although the arrival row type omits them.
 */
export const ROW_FIELDS: ReadonlySet<string> = new Set([
  'subwayId', 'subwayNm', 'updnLine', 'trainLineNm', 'subwayHeading', 'statnFid', 'statnTid', 'statnId',
  'statnNm', 'trainCo', 'trnsitCo', 'ordkey', 'subwayList', 'statnList', 'btrainSttus', 'barvlDt',
  'btrainNo', 'bstatnId', 'bstatnNm', 'recptnDt', 'arvlMsg2', 'arvlMsg3', 'arvlCd', 'lstcarAt',
]);

/** Firestore reserves field names matching __.*__ (e.g. __name__). */
const RESERVED_KEY = /^__.*__$/;

/** Firestore caps a field name (map key) at 1,500 UTF-8 bytes; longer keys are dropped, never truncated. */
const MAX_FIELD_NAME_BYTES = 1500;

/**
 * Allowed fields whose value is a string (#467 R1). Every realtimeStationArrival row value is a
 * string and the app accepts strings only (serverArrivalSource STRING_FIELDS), so a non-string value
 * (number, boolean, null, array, object) drops that field alone; the row stays. Strings are never
 * truncated. This stops non-string values (e.g. an integer array, 8 B per element in Firestore) from
 * inflating a doc; the bucket size cap itself is Firestore's storage-size measure (docSize.ts).
 */
function pickRowFields(row: Record<string, unknown>): ArrivalRow {
  return Object.fromEntries(Object.entries(row).filter(([k, v]) => ROW_FIELDS.has(k) && typeof v === 'string'));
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
    if (Buffer.byteLength(name, 'utf8') > MAX_FIELD_NAME_BYTES) continue;
    const bucketId = bucketOf(name);
    const stations = acc.get(bucketId) ?? new Map<string, ArrivalRow[]>();
    stations.set(name, [...(stations.get(name) ?? []), pickRowFields(rec)]);
    acc.set(bucketId, stations);
  }
  const out = new Map<string, StationRows>();
  acc.forEach((stations, bucketId) => out.set(bucketId, Object.fromEntries(stations)));
  return out;
}
