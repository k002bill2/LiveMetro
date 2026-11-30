import { ParseResult } from './types';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const str = (v: unknown, fallback: string): string => (typeof v === 'string' ? v : fallback);

/** Seoul API "해당하는 데이터가 없습니다" — empty result, not an error (seoul-api-limits.md). */
const NO_DATA_CODE = 'INFO-200';

const malformed = (message: string): ParseResult => ({ ok: false, code: 'MALFORMED', message });

/**
 * Classify a realtimeStationArrival/ALL response body.
 * Success: errorMessage.code === 'INFO-000' with a realtimeArrivalList array.
 * No data (e.g. end of service): 'INFO-200', top-level or in errorMessage → ok with no rows.
 * Quota exhausted: top-level code 'ERROR-337' (no errorMessage). Anything else → ok:false.
 */
export function parseAllResponse(json: unknown): ParseResult {
  if (!isRecord(json)) return malformed('response is not an object');

  const em = json.errorMessage;
  if (json.code === NO_DATA_CODE || (isRecord(em) && em.code === NO_DATA_CODE)) {
    return { ok: true, rows: [] };
  }

  if (isRecord(em)) {
    const code = str(em.code, '');
    if (code !== 'INFO-000') {
      return code
        ? { ok: false, code, message: str(em.message, '') }
        : malformed('errorMessage without code');
    }
    const list = json.realtimeArrivalList;
    return Array.isArray(list) ? { ok: true, rows: list } : malformed('realtimeArrivalList missing');
  }

  if (typeof json.code === 'string' && json.code) {
    return { ok: false, code: json.code, message: str(json.message, '') };
  }
  return malformed('unrecognized response shape');
}
