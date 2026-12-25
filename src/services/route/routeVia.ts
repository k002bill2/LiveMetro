/**
 * routeVia — compute the fastest commute route CONSTRAINED to pass through a
 * user-chosen transfer station V (Approach A: sub-route concatenation).
 *
 * Choosing V means "change trains at V": the sub-line ridden into V differs from
 * the one ridden out of it (trunk↔branch counts, as in the route graph), and no
 * station is visited twice. `getDiverseRoutes`
 * optimizes from→to globally and has no such constraint, so:
 *
 *   1. Stitch the two unconstrained fastest legs (`getFastestRoute`, cheap —
 *      the commute edit screen calls this once per transfer candidate during
 *      render). Keep the result when it already meets the rule.
 *   2. Otherwise the legs overshoot V and double back, or ride straight through
 *      it → use the fastest pair that changes lines at V (`getLegsChangingLineAt`).
 *   3. No such pair (V is not a transfer station, …) → keep the stitched legs.
 *   4. When the automatic route (`getFastestRoute(from, to)`) already transfers at
 *      V without visiting a station twice, it meets the choice as is → return it if
 *      it is faster. Legs searched one by one can miss it: each leg prefers ≤2
 *      transfers on its own, and a change between lines is a flat average here.
 *
 * Totals are re-derived via `createRoute` so totalMinutes / transferCount /
 * lineIds stay consistent. The V transfer marker is inserted ONLY when the
 * sub-line boarded into V differs from the one departing V — otherwise it is a
 * continuous ride and a marker would inflate transferCount (phantom transfer).
 *
 * Returns null (project error policy — callers degrade gracefully) when:
 *   - any id missing, or V collides with an endpoint (no meaningful via)
 *   - either leg has no path
 */
import { getFastestRoute, getLegsChangingLineAt } from './kShortestPath';
import { firstRideSubLine, getViaTransferMinutes, lastRideSubLine } from './subLine';
import {
  createRoute,
  getLineName,
  type Route,
  type RouteSegment,
} from '@models/route';

const firstRideLine = (leg: Route): string | undefined =>
  leg.segments.find((s) => !s.isTransfer)?.lineId;

/** Stitched at V, the legs change trains there (trunk↔branch counts). */
const changesSubLine = (legA: Route, legB: Route): boolean =>
  lastRideSubLine(legA) !== firstRideSubLine(legB);

/** The ride visits some station twice. */
const revisitsStation = (segments: readonly RouteSegment[]): boolean => {
  const arrivals = segments.filter((s) => !s.isTransfer).map((s) => s.toStationId);
  const visited = [segments[0]!.fromStationId, ...arrivals];
  return new Set(visited).size !== visited.length;
};

/** The automatic route already changes trains at V, so it honours the choice. */
const meetsChoice = (automatic: Route, viaSlug: string): boolean =>
  automatic.segments.some((s) => s.isTransfer && s.fromStationId === viaSlug) &&
  !revisitsStation(automatic.segments);

export function routeVia(
  fromSlug: string,
  viaSlug: string,
  toSlug: string,
): Route | null {
  if (!fromSlug || !viaSlug || !toSlug) return null;
  // A via that collides with an endpoint is not a meaningful transfer.
  if (viaSlug === fromSlug || viaSlug === toSlug || fromSlug === toSlug) {
    return null;
  }

  const chosen = joinLegsAtVia(fromSlug, viaSlug, toSlug);
  if (!chosen) return null;

  const automatic = getFastestRoute(fromSlug, toSlug);
  return automatic &&
    automatic.totalMinutes < chosen.totalMinutes &&
    meetsChoice(automatic, viaSlug)
    ? // Same shape as a joined route: no card label or fare.
      createRoute(automatic.segments)
    : chosen;
}

/** The two legs around V joined into one route; null when either leg has no path. */
function joinLegsAtVia(fromSlug: string, viaSlug: string, toSlug: string): Route | null {
  const fastestA = getFastestRoute(fromSlug, viaSlug);
  const fastestB = getFastestRoute(viaSlug, toSlug);
  if (!fastestA || !fastestB) return null;
  if (fastestA.segments.length === 0 || fastestB.segments.length === 0) return null;

  const changes = changesSubLine(fastestA, fastestB);
  const revisits = revisitsStation([...fastestA.segments, ...fastestB.segments]);
  // A clean ride straight through a junction (뚝섬→성수→건대입구) is not traded
  // for a detour over that line's own branch.
  const allowBranchChange = changes || revisits;
  const [legA, legB] =
    changes && !revisits
      ? [fastestA, fastestB]
      : getLegsChangingLineAt(fromSlug, viaSlug, toSlug, allowBranchChange) ?? [
          fastestA,
          fastestB,
        ];

  // Sub-line boarded INTO V (legA's last ride) vs departing V (legB's first
  // ride). A transfer marker is inserted only when these differ — otherwise the
  // legs form one continuous ride and a marker would be a phantom transfer.
  const subLineIntoV = lastRideSubLine(legA);
  const subLineOutOfV = firstRideSubLine(legB);
  const lineOutOfV = firstRideLine(legB);
  const viaName = legA.segments[legA.segments.length - 1]!.toStationName;

  const transferSeg: RouteSegment[] =
    subLineIntoV && subLineOutOfV && lineOutOfV && subLineIntoV !== subLineOutOfV
      ? [
          {
            fromStationId: viaSlug,
            fromStationName: viaName,
            toStationId: viaSlug,
            toStationName: viaName,
            lineId: lineOutOfV,
            lineName: getLineName(lineOutOfV),
            estimatedMinutes: getViaTransferMinutes(viaSlug, subLineIntoV, subLineOutOfV),
            isTransfer: true,
          },
        ]
      : [];

  return createRoute([...legA.segments, ...transferSeg, ...legB.segments]);
}

export type { Route, RouteSegment };
