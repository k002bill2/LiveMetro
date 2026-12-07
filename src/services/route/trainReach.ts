/**
 * trainReach — does a train bound for a given terminus pass the rider's alighting
 * station? Used by guidance waiting (departure detection, next-train chip, alerts)
 * so a short-turn or branch-trunk train (e.g. 수인분당 왕십리행 while the leg's
 * endpoint name is 청량리) counts as "the awaited train".
 *
 * Pure. Unknown terminus names resolve to "does not reach" (fail-closed).
 */
import { LINE_STATIONS, STATIONS } from '@/utils/subwayMapData';
import { deriveLoopDirection, getLoopTrunk } from '@/utils/loopDirection';
import type { Train } from '@/models/train';

export interface RideLeg {
  /** Route/graph line id (LINE_STATIONS key), e.g. '7', 'bundang'. */
  readonly lineId: string;
  readonly boardStationId: string;
  readonly alightStationId: string;
}

/**
 * Circular trunk (2호선 본선): walk the ring in the leg's travel direction from the
 * boarding station. The train must run that way round (`trainDirection`: up=내선=
 * array order) and terminate at the alighting station or beyond it, within one lap.
 */
const reachesOnLoop = (
  leg: RideLeg,
  trunk: readonly string[],
  terminusName: string,
  trainDirection: Train['direction'] | undefined
): boolean => {
  const travel = deriveLoopDirection(leg.lineId, leg.boardStationId, leg.alightStationId);
  if (travel === undefined || trainDirection !== travel) return false;
  const n = trunk.length;
  const fromIdx = trunk.indexOf(leg.boardStationId);
  const termIdx = trunk.findIndex(id => STATIONS[id]?.name === terminusName);
  if (termIdx === -1) return false;
  const offsetOf = (idx: number): number =>
    travel === 'up' ? (idx - fromIdx + n) % n : (fromIdx - idx + n) % n;
  return offsetOf(termIdx) >= offsetOf(trunk.indexOf(leg.alightStationId));
};

/**
 * True when a train terminating at `terminusName` travels from the boarding
 * station through the alighting station: on some subarray containing both
 * stations, the terminus lies at or beyond the alighting station in the travel
 * direction. Opposite-direction trains, trains ending before the alighting
 * station, other-branch termini and unknown names are false. On the Line 2 loop
 * trunk every terminus lies "beyond" one way round, so the train's own
 * `trainDirection` decides the way; without it the loop is fail-closed.
 */
export const trainReachesAlight = (
  leg: RideLeg,
  terminusName: string,
  trainDirection?: Train['direction']
): boolean => {
  const segments = LINE_STATIONS[leg.lineId];
  if (!segments) return false;
  // Train.finalDestination can arrive empty/absent from partial API rows.
  const name = typeof terminusName === 'string' ? terminusName.trim() : '';
  if (name === '') return false;
  const loopTrunk = getLoopTrunk(leg.lineId);
  return segments.some(stations => {
    const fromIdx = stations.indexOf(leg.boardStationId);
    const toIdx = stations.indexOf(leg.alightStationId);
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return false;
    if (stations === loopTrunk) return reachesOnLoop(leg, stations, name, trainDirection);
    const termIdx = stations.findIndex(id => STATIONS[id]?.name === name);
    if (termIdx === -1) return false;
    return toIdx > fromIdx ? termIdx >= toIdx : termIdx <= toIdx;
  });
};

/** Both ride stations lie on the Line 2 circular trunk. */
const isLoopRide = (leg: RideLeg): boolean => {
  const trunk = getLoopTrunk(leg.lineId);
  return (
    trunk !== undefined &&
    trunk.includes(leg.boardStationId) &&
    trunk.includes(leg.alightStationId)
  );
};

/**
 * The single awaited-train predicate for a ride, shared by the waiting chip pool,
 * departure detection and its diagnostics. Off the loop, a terminus equal to the
 * leg's direction name is accepted as-is; on the Line 2 loop trunk that name is
 * just an array end (시청/충정로) that trains reach both ways round, so only
 * `trainReachesAlight` with the train's direction decides.
 */
export const trainMatchesRide = (
  leg: RideLeg,
  directionName: string | null,
  train: Pick<Train, 'finalDestination' | 'direction'>
): boolean =>
  (!isLoopRide(leg) && directionName !== null && train.finalDestination === directionName) ||
  trainReachesAlight(leg, train.finalDestination, train.direction);
