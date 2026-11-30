/**
 * Derive per-line train positions from realtimeStationArrival/ALL rows
 * (positions contract v1, dev/active/positions-collector/CONTRACT.md).
 * Each train shows up on several station rows; one representative row per
 * (subwayId, btrainNo) becomes a PositionRow shaped like the app's
 * SeoulRealtimePosition. No extra Seoul API call — rows come from the bucket fetch.
 */

/** Same keys/string meanings as SeoulRealtimePosition (src/services/api/seoulSubwayApi.ts). */
export interface PositionRow {
  readonly subwayId: string;
  readonly subwayNm: string;
  readonly trainNo: string;
  readonly statnNm: string;
  readonly statnTnm: string;
  readonly updnLine: '0' | '1';
  readonly trainSttus: '0' | '1' | '2' | '3';
  readonly directAt: '0' | '1';
  readonly lstcarAt: '0' | '1';
  readonly recptnDt: string;
}

export type PositionLines = Record<string, PositionRow[]>;

/** Firestore doc limit is 1 MiB; keep headroom (contract rule 5). */
export const MAX_POSITIONS_DOC_BYTES = 900 * 1024;

type Rec = Record<string, unknown>;

const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

const UP: ReadonlySet<string> = new Set(['상행', '내선']);
const DOWN: ReadonlySet<string> = new Set(['하행', '외선']);
type Sttus = PositionRow['trainSttus'];
/** arvlCd at the row's own station (rank a): 0 진입, 1 도착, 2 출발 — same codes. */
const AT_STATION_STATUS: ReadonlyMap<string, Sttus> = new Map([['0', '0'], ['1', '1'], ['2', '2']]);
/** arvlCd about the previous station: 3 전역출발 → 2, 4 전역진입 → 0, 5 전역도착 → 1. */
const PREV_STATION_STATUS: ReadonlyMap<string, Sttus> = new Map([['3', '2'], ['4', '0'], ['5', '1']]);
const EXPRESS = /급행|특급|ITX/i;
const SUBWAY_ID = /^\d{4}$/;

/** 0 = (a) at its own station, 1 = (b) previous-station state, 2 = (c) other. */
function rankOf(r: Rec): number {
  const msg3 = str(r.arvlMsg3).trim();
  if (msg3 && msg3 === str(r.statnNm).trim()) return 0;
  return PREV_STATION_STATUS.has(str(r.arvlCd)) ? 1 : 2;
}

const barvl = (r: Rec): number => {
  const n = Number(str(r.barvlDt));
  return str(r.barvlDt) !== '' && Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
};

/** Negative when a is the better representative. */
function compareRows(a: Rec, b: Rec): number {
  const byRank = rankOf(a) - rankOf(b);
  if (byRank !== 0) return byRank;
  const ra = str(a.recptnDt);
  const rb = str(b.recptnDt);
  if (ra !== rb) return ra > rb ? -1 : 1;
  return barvl(a) - barvl(b);
}

function trainSttusOf(r: Rec): Sttus {
  const cd = str(r.arvlCd);
  const atStation = rankOf(r) === 0 ? AT_STATION_STATUS.get(cd) : undefined;
  return atStation ?? PREV_STATION_STATUS.get(cd) ?? '3';
}

function updnOf(v: string): PositionRow['updnLine'] | null {
  if (UP.has(v)) return '0';
  if (DOWN.has(v)) return '1';
  return null;
}

function toPositionRow(r: Rec): PositionRow | null {
  const statnNm = str(r.arvlMsg3);
  const updnLine = updnOf(str(r.updnLine).trim());
  if (!statnNm.trim() || updnLine === null) return null;
  return {
    subwayId: str(r.subwayId).trim(),
    subwayNm: str(r.subwayNm),
    trainNo: str(r.btrainNo).trim(),
    statnNm,
    statnTnm: str(r.bstatnNm),
    updnLine,
    trainSttus: trainSttusOf(r),
    directAt: EXPRESS.test(str(r.btrainSttus)) ? '1' : '0',
    lstcarAt: str(r.lstcarAt) === '1' ? '1' : '0',
    recptnDt: str(r.recptnDt),
  };
}

/** Best row per (valid subwayId, btrainNo); external keys are accumulated in a Map. */
function representatives(rows: readonly unknown[], onInvalidSubwayIds?: (count: number) => void): Rec[] {
  const best = new Map<string, Rec>();
  let invalidSubwayIds = 0;
  for (const r of rows) {
    if (!isRecord(r)) continue;
    const subwayId = str(r.subwayId).trim();
    const trainNo = str(r.btrainNo).trim();
    if (!SUBWAY_ID.test(subwayId)) {
      invalidSubwayIds += 1;
      continue;
    }
    if (!trainNo) continue;
    const key = subwayId + '|' + trainNo;
    const cur = best.get(key);
    if (!cur || compareRows(r, cur) < 0) best.set(key, r);
  }
  if (invalidSubwayIds > 0) onInvalidSubwayIds?.(invalidSubwayIds);
  return [...best.values()];
}

/** subwayId → trains sorted by trainNo (code-unit order). Lines with no train are absent. */
export function derivePositions(
  rows: readonly unknown[], onInvalidSubwayIds?: (count: number) => void,
): PositionLines {
  const lines = new Map<string, PositionRow[]>();
  for (const rep of representatives(rows, onInvalidSubwayIds)) {
    const pos = toPositionRow(rep);
    if (pos) lines.set(pos.subwayId, [...(lines.get(pos.subwayId) ?? []), pos]);
  }
  return Object.fromEntries(
    [...lines].map(([id, list]) => [
      id,
      [...list].sort((a, b) => (a.trainNo < b.trainNo ? -1 : a.trainNo > b.trainNo ? 1 : 0)),
    ]),
  );
}

/** UTF-8 byte size of the JSON form — an upper-bound proxy for the Firestore doc size. */
export function estimateDocBytes(data: unknown): number {
  return Buffer.byteLength(JSON.stringify(data), 'utf8');
}
