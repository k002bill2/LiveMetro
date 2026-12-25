/**
 * subLine — which physical service (`line::subIdx`) a ride segment runs on.
 *
 * The route graph keeps trunk and branch apart (`2::0` 본선, `2::2` 신정지선) and
 * charges a transfer between them, but a public `RouteSegment.lineId` carries the
 * trunk id only. No hop belongs to two subarrays of the same line, so the hop
 * itself identifies the sub-line.
 */
import { LINE_STATIONS } from '@utils/subwayMapData';
import { AVG_TRANSFER_TIME, type Route, type RouteSegment } from '@models/route';
import { getTransferTime } from './transferTime';

const hopKey = (lineId: string, a: string, b: string): string =>
  a < b ? `${lineId}|${a}|${b}` : `${lineId}|${b}|${a}`;

const SUB_LINE_BY_HOP: ReadonlyMap<string, string> = new Map(
  Object.entries(LINE_STATIONS).flatMap(([lineId, segments]) =>
    segments.flatMap((stationIds, subIdx) => {
      const last = stationIds[stationIds.length - 1];
      // Line 2 trunk is a ring: its closing hop is not adjacent in the array.
      const previousOfFirst = lineId === '2' && subIdx === 0 ? last : undefined;
      return stationIds.flatMap((id, i): [string, string][] => {
        const previous = i === 0 ? previousOfFirst : stationIds[i - 1];
        return previous ? [[hopKey(lineId, previous, id), `${lineId}::${subIdx}`]] : [];
      });
    }),
  ),
);

const subLineOf = (ride: RouteSegment | undefined): string | undefined =>
  ride &&
  (SUB_LINE_BY_HOP.get(hopKey(ride.lineId, ride.fromStationId, ride.toStationId)) ?? ride.lineId);

/** Sub-line boarded first on `leg`. */
export const firstRideSubLine = (leg: Route): string | undefined =>
  subLineOf(leg.segments.find((s) => !s.isTransfer));

/** Sub-line ridden last on `leg`. */
export const lastRideSubLine = (leg: Route): string | undefined =>
  subLineOf([...leg.segments].reverse().find((s) => !s.isTransfer));

/**
 * Minutes to change between two different sub-lines at a user-chosen via.
 * Trunk↔branch uses the station's transfer time, like the automatic route;
 * a change between lines keeps routeVia's flat average.
 */
export const getViaTransferMinutes = (
  viaStationId: string,
  subLineIn: string,
  subLineOut: string,
): number =>
  subLineIn.split('::')[0] === subLineOut.split('::')[0]
    ? getTransferTime(viaStationId)
    : AVG_TRANSFER_TIME;
