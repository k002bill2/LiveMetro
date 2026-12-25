/**
 * routeVia — compute the fastest commute route CONSTRAINED to pass through a
 * user-chosen transfer station V (Approach A: sub-route concatenation).
 *
 * Choosing V means "change lines at V": the line ridden into V differs from the
 * line ridden out of it, and no station is visited twice. `getDiverseRoutes`
 * optimizes from→to globally and has no such constraint, so:
 *
 *   1. Stitch the two unconstrained fastest legs (`getFastestRoute`, cheap —
 *      the commute edit screen calls this once per transfer candidate during
 *      render). Keep the result when it already meets the rule.
 *   2. Otherwise the legs overshoot V and double back, or ride straight through
 *      it → use the fastest pair that changes lines at V (`getLegsChangingLineAt`).
 *   3. No such pair (V is not a transfer station, …) → keep the stitched legs.
 *
 * Totals are re-derived via `createRoute` so totalMinutes / transferCount /
 * lineIds stay consistent. The V transfer marker is inserted ONLY when the line
 * boarded into V differs from the line departing V — otherwise it is a
 * continuous ride and a marker would inflate transferCount (phantom transfer).
 *
 * Returns null (project error policy — callers degrade gracefully) when:
 *   - any id missing, or V collides with an endpoint (no meaningful via)
 *   - either leg has no path
 */
import { getFastestRoute, getLegsChangingLineAt } from './kShortestPath';
import {
  createRoute,
  getLineName,
  AVG_TRANSFER_TIME,
  type Route,
  type RouteSegment,
} from '@models/route';

const firstRideLine = (leg: Route): string | undefined =>
  leg.segments.find((s) => !s.isTransfer)?.lineId;

const lastRideLine = (leg: Route): string | undefined =>
  [...leg.segments].reverse().find((s) => !s.isTransfer)?.lineId;

/** Stitched at V, the legs change lines there and never visit a station twice. */
const changesLineWithoutRevisit = (legA: Route, legB: Route): boolean => {
  if (lastRideLine(legA) === firstRideLine(legB)) return false;
  const arrivals = [...legA.segments, ...legB.segments]
    .filter((s) => !s.isTransfer)
    .map((s) => s.toStationId);
  const visited = [legA.segments[0]!.fromStationId, ...arrivals];
  return new Set(visited).size === visited.length;
};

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

  const fastestA = getFastestRoute(fromSlug, viaSlug);
  const fastestB = getFastestRoute(viaSlug, toSlug);
  if (!fastestA || !fastestB) return null;
  if (fastestA.segments.length === 0 || fastestB.segments.length === 0) return null;

  const [legA, legB] = changesLineWithoutRevisit(fastestA, fastestB)
    ? [fastestA, fastestB]
    : getLegsChangingLineAt(fromSlug, viaSlug, toSlug) ?? [fastestA, fastestB];

  // Line boarded INTO V (legA's last ride) vs line departing V (legB's first
  // ride). A transfer marker is inserted only when these differ — otherwise the
  // legs form one continuous ride and a marker would be a phantom transfer.
  const lineIntoV = lastRideLine(legA);
  const lineOutOfV = firstRideLine(legB);
  const viaName = legA.segments[legA.segments.length - 1]!.toStationName;

  const transferSeg: RouteSegment[] =
    lineIntoV && lineOutOfV && lineIntoV !== lineOutOfV
      ? [
          {
            fromStationId: viaSlug,
            fromStationName: viaName,
            toStationId: viaSlug,
            toStationName: viaName,
            lineId: lineOutOfV,
            lineName: getLineName(lineOutOfV),
            estimatedMinutes: AVG_TRANSFER_TIME,
            isTransfer: true,
          },
        ]
      : [];

  return createRoute([...legA.segments, ...transferSeg, ...legB.segments]);
}

export type { Route, RouteSegment };
