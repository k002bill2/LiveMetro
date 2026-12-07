/**
 * trainReach — does a train bound for a given terminus pass the rider's alighting
 * station? Used by guidance waiting (departure detection, next-train chip, alerts)
 * so a short-turn or branch-trunk train (e.g. 수인분당 왕십리행 while the leg's
 * endpoint name is 청량리) counts as "the awaited train".
 *
 * Pure. Unknown terminus names resolve to "does not reach" (fail-closed).
 */
import { LINE_STATIONS, STATIONS } from '@/utils/subwayMapData';

export interface RideLeg {
  /** Route/graph line id (LINE_STATIONS key), e.g. '7', 'bundang'. */
  readonly lineId: string;
  readonly boardStationId: string;
  readonly alightStationId: string;
}

/**
 * True when a train terminating at `terminusName` travels from the boarding
 * station through the alighting station: on some subarray containing both
 * stations, the terminus lies at or beyond the alighting station in the travel
 * direction. Opposite-direction trains, trains ending before the alighting
 * station, other-branch termini and unknown names are false.
 */
export const trainReachesAlight = (leg: RideLeg, terminusName: string): boolean => {
  const segments = LINE_STATIONS[leg.lineId];
  if (!segments) return false;
  // Train.finalDestination can arrive empty/absent from partial API rows.
  const name = typeof terminusName === 'string' ? terminusName.trim() : '';
  if (name === '') return false;
  return segments.some(stations => {
    const fromIdx = stations.indexOf(leg.boardStationId);
    const toIdx = stations.indexOf(leg.alightStationId);
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return false;
    const termIdx = stations.findIndex(id => STATIONS[id]?.name === name);
    if (termIdx === -1) return false;
    return toIdx > fromIdx ? termIdx >= toIdx : termIdx <= toIdx;
  });
};
