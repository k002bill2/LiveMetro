/**
 * K-Shortest Path Algorithm (Yen's Algorithm)
 * Finds k shortest paths between two stations
 */

import { PriorityQueue } from '@/utils/priorityQueue';
import { STATIONS, LINE_STATIONS } from '@utils/subwayMapData';
import {
  Route,
  RouteSegment,
  RouteSortTab,
  createRoute,
  getLineName,
  AVG_STATION_TRAVEL_TIME,
  TRANSFER_PENALTY_MINUTES,
  getEdgeMinutes,
} from '@models/route';
import { getTransferTime } from './transferTime';
import { getViaTransferMinutes } from './subLine';
import { stationHasElevator } from './stationAccessibility';
import { deriveFare } from './routeMeta';
import * as routeCache from './routeCache';

// Branch-line shuttle wait (same-line sub-line transfer, e.g. 신정지선↔본선 at
// 신도림). Shuttle services are physically separate operations even when
// share the same line id, so a `transferCount += 1` semantically represents
// the user changing trains. Wait time is shorter than cross-line transfer
// (`AVG_TRANSFER_TIME=4min`) because the platforms are typically adjacent.
const AVG_BRANCH_SHUTTLE_WAIT = 3;

/**
 * For a station that appears in multiple subarrays of the same line,
 * the graph nodes are kept distinct via the `::${subIdx}` suffix so that
 * `transferCount` can correctly account for the branch-main shuttle change.
 * Use this helper to derive the trunk lineId for UI display where the
 * subIdx distinction is internal and must not leak to LINE_LABELS lookup.
 */
export function trunkLineId(lineIdWithSub: string): string {
  return lineIdWithSub.split('::')[0] ?? lineIdWithSub;
}

// ============================================================================
// Types
// ============================================================================

/**
 * Path result from k-shortest paths
 */
export interface KShortestPathResult {
  readonly paths: readonly Route[];
  readonly k: number;
  readonly fromStationId: string;
  readonly toStationId: string;
  readonly executionTimeMs: number;
}

/**
 * Internal path representation
 */
interface InternalPath {
  nodes: string[];
  cost: number;
}

/**
 * Graph edge
 */
interface Edge {
  to: string;
  weight: number;
  isTransfer: boolean;
  lineId: string;
}

// ============================================================================
// Graph Building
// ============================================================================

/**
 * Build adjacency list graph
 */
function buildGraph(
  excludeNodeKeys?: Set<string>,
  excludeEdges?: Set<string>,
  congestionMultipliers?: ReadonlyMap<string, number>,
): Map<string, Edge[]> {
  const graph = new Map<string, Edge[]>();

  // Phase A: inline congestion-multiplier helper. Applied at edge-creation
  // time so the hot inner loop of Yen's algorithm doesn't pay an extra
  // O(V+E) post-pass + per-edge object allocation on every spur call.
  const adjustWeight = (baseWeight: number, lineId: string): number =>
    baseWeight * (congestionMultipliers?.get(lineId) ?? 1.0);

  // Transfer edges carry an extra ranking penalty on top of their congestion-
  // adjusted wait time so the search avoids transfer-heavy paths (Naver/Kakao
  // behavior). Penalty is a fixed ranking cost added AFTER the multiplier — it
  // does not scale with congestion. `convertToRoute` rebuilds segment minutes
  // from getTransferTime, so this never leaks into displayed totalMinutes.
  const transferWeight = (baseWeight: number, lineId: string): number =>
    adjustWeight(baseWeight, lineId) + TRANSFER_PENALTY_MINUTES;

  // Add edges for each line. Branched lines (`string[][]` schema) have N
  // subarrays — each subarray gets its own node-key namespace via the
  // `::${subIdx}` suffix so that branch and trunk subarrays do NOT share a
  // node. This is critical for sub-line transfer semantics: shuttle services
  // (e.g. 2호선 신정지선 까치산↔신도림) are operationally separate from the
  // trunk loop, and the graph must reflect that a user changes trains at
  // the branch junction. See `addBranchJunctionTransferEdges` below.
  //
  // Adjacent edges within a single subarray use `isTransfer=false` and the
  // raw lineId. Edge.lineId carrying the `::subIdx` suffix is required for
  // `isTransfer` detection in segment build (`routeService.ts:415`) where
  // `currentLineId !== nextLineId` flags transfers. UI consumers strip the
  // suffix via `trunkLineId()` for LINE_LABELS lookup.
  Object.entries(LINE_STATIONS).forEach(([lineId, segments]) => {
    segments.forEach((stationIds, subIdx) => {
      const subLineId = `${lineId}::${subIdx}`;
      for (let i = 0; i < stationIds.length; i++) {
        const stationId = stationIds[i];
        if (!stationId) continue;

        const nodeKey = `${stationId}#${subLineId}`;
        if (excludeNodeKeys?.has(nodeKey)) continue;

        if (!graph.has(nodeKey)) {
          graph.set(nodeKey, []);
        }

        // Add edge to next station
        if (i < stationIds.length - 1) {
          const nextStationId = stationIds[i + 1];
          if (nextStationId) {
            const nextKey = `${nextStationId}#${subLineId}`;
            if (!excludeNodeKeys?.has(nextKey)) {
              const edgeKey = `${nodeKey}->${nextKey}`;
              if (!excludeEdges?.has(edgeKey)) {
                graph.get(nodeKey)?.push({
                  to: nextKey,
                  weight: adjustWeight(getEdgeMinutes(stationId, nextStationId, lineId), lineId),
                  isTransfer: false,
                  lineId: subLineId,
                });
              }
            }
          }
        }

        // Add edge to previous station
        if (i > 0) {
          const prevStationId = stationIds[i - 1];
          if (prevStationId) {
            const prevKey = `${prevStationId}#${subLineId}`;
            if (!excludeNodeKeys?.has(prevKey)) {
              const edgeKey = `${nodeKey}->${prevKey}`;
              if (!excludeEdges?.has(edgeKey)) {
                graph.get(nodeKey)?.push({
                  to: prevKey,
                  weight: adjustWeight(getEdgeMinutes(stationId, prevStationId, lineId), lineId),
                  isTransfer: false,
                  lineId: subLineId,
                });
              }
            }
          }
        }
      }
    });
  });

  // Branch junction transfer edges: when the same station appears in
  // multiple subarrays of the same line (e.g. 신도림 in line 2's 본선[0]
  // and 신정지선[2]), add a transfer edge between the sub-line nodes with
  // `AVG_BRANCH_SHUTTLE_WAIT` weight. This is the algorithm-layer fix that
  // RED tests in `branchTransferSemantics.integration.test.ts` exercise.
  Object.entries(LINE_STATIONS).forEach(([lineId, segments]) => {
    const stationToSubs = new Map<string, number[]>();
    segments.forEach((stationIds, subIdx) => {
      stationIds.forEach(stationId => {
        if (!stationId) return;
        const list = stationToSubs.get(stationId) ?? [];
        if (!list.includes(subIdx)) list.push(subIdx);
        stationToSubs.set(stationId, list);
      });
    });

    stationToSubs.forEach((subs, stationId) => {
      if (subs.length < 2) return;
      for (let i = 0; i < subs.length; i++) {
        for (let j = i + 1; j < subs.length; j++) {
          const subLineA = `${lineId}::${subs[i]}`;
          const subLineB = `${lineId}::${subs[j]}`;
          const keyA = `${stationId}#${subLineA}`;
          const keyB = `${stationId}#${subLineB}`;
          if (excludeNodeKeys?.has(keyA) || excludeNodeKeys?.has(keyB)) continue;

          if (graph.has(keyA) && !excludeEdges?.has(`${keyA}->${keyB}`)) {
            graph.get(keyA)?.push({
              to: keyB,
              weight: transferWeight(AVG_BRANCH_SHUTTLE_WAIT, lineId),
              isTransfer: true,
              lineId: subLineB,
            });
          }
          if (graph.has(keyB) && !excludeEdges?.has(`${keyB}->${keyA}`)) {
            graph.get(keyB)?.push({
              to: keyA,
              weight: transferWeight(AVG_BRANCH_SHUTTLE_WAIT, lineId),
              isTransfer: true,
              lineId: subLineA,
            });
          }
        }
      }
    });
  });

  // Handle circular line 2 — only on trunk subarray (segments[0]).
  // Branch subarrays (성수지선, 신정지선) are linear, not circular.
  //
  // Key format unified to `${stationId}#${lineId}::${subIdx}` (trunk=`::0`).
  // Previous format `${first}_2` (underscore) was a doc-rot artifact from
  // before the `_`→`#` rename and made this block a silent no-op. Fixed
  // here as Sub-PR #2 follow-up: the ring closing edge (시청↔충정로) is
  // now actually added so 2호선 순환선이 그래프상 닫힘.
  const line2Trunk = LINE_STATIONS['2']?.[0];
  if (line2Trunk && line2Trunk.length > 1) {
    const first = line2Trunk[0];
    const last = line2Trunk[line2Trunk.length - 1];
    if (first && last) {
      const trunkSubLineId = '2::0';
      const firstKey = `${first}#${trunkSubLineId}`;
      const lastKey = `${last}#${trunkSubLineId}`;

      if (!excludeNodeKeys?.has(firstKey) && !excludeNodeKeys?.has(lastKey)) {
        if (!excludeEdges?.has(`${lastKey}->${firstKey}`)) {
          graph.get(lastKey)?.push({
            to: firstKey,
            weight: adjustWeight(getEdgeMinutes(last, first, '2'), '2'),
            isTransfer: false,
            lineId: trunkSubLineId,
          });
        }
        if (!excludeEdges?.has(`${firstKey}->${lastKey}`)) {
          graph.get(firstKey)?.push({
            to: lastKey,
            weight: adjustWeight(getEdgeMinutes(first, last, '2'), '2'),
            isTransfer: false,
            lineId: trunkSubLineId,
          });
        }
      }
    }
  }

  // Cross-line transfer edges. When a station appears in multiple lines
  // (e.g. 신도림 in line 1 and line 2), add transfer edges. After sub-line
  // encoding, the same station may have multiple sub-line nodes per line
  // (line 2 has 신도림#2::0 trunk and 신도림#2::2 sinjeong branch). The
  // transfer edge is added between every sub-line pair across lines so
  // that a passenger can change between any combination — domain model
  // is that the cross-line transfer corridor is shared (Option B).
  //
  // Pre-calculate a station-to-subIdxs index per line for O(1) lookup
  // (otherwise this would be O(Stations * Lines²) with redundant array
  // scanning per cross-line pair).
  const stationSubIdxIndex = new Map<string, Map<string, number[]>>();
  Object.entries(LINE_STATIONS).forEach(([lineId, segments]) => {
    const inner = new Map<string, number[]>();
    segments.forEach((stationIds, subIdx) => {
      stationIds.forEach(sid => {
        if (!sid) return;
        const list = inner.get(sid);
        if (list) {
          if (!list.includes(subIdx)) list.push(subIdx);
        } else {
          inner.set(sid, [subIdx]);
        }
      });
    });
    stationSubIdxIndex.set(lineId, inner);
  });
  const subIdxsOfStationInLine = (stationId: string, lineId: string): number[] =>
    stationSubIdxIndex.get(lineId)?.get(stationId) ?? [];

  Object.values(STATIONS).forEach(station => {
    const stationLines = station.lines.filter(
      lineId => (LINE_STATIONS[lineId]?.length ?? 0) > 0
    );

    for (let i = 0; i < stationLines.length; i++) {
      for (let j = i + 1; j < stationLines.length; j++) {
        const line1 = stationLines[i];
        const line2 = stationLines[j];
        if (!line1 || !line2) continue;

        const subs1 = subIdxsOfStationInLine(station.id, line1);
        const subs2 = subIdxsOfStationInLine(station.id, line2);

        subs1.forEach(sub1 => {
          subs2.forEach(sub2 => {
            const subLine1 = `${line1}::${sub1}`;
            const subLine2 = `${line2}::${sub2}`;
            const key1 = `${station.id}#${subLine1}`;
            const key2 = `${station.id}#${subLine2}`;
            if (excludeNodeKeys?.has(key1) || excludeNodeKeys?.has(key2)) return;

            if (graph.has(key1) && !excludeEdges?.has(`${key1}->${key2}`)) {
              graph.get(key1)?.push({
                to: key2,
                weight: transferWeight(getTransferTime(station.id), line2),
                isTransfer: true,
                lineId: subLine2,
              });
            }

            if (graph.has(key2) && !excludeEdges?.has(`${key2}->${key1}`)) {
              graph.get(key2)?.push({
                to: key1,
                weight: transferWeight(getTransferTime(station.id), line1),
                isTransfer: true,
                lineId: subLine1,
              });
            }
          });
        });
      }
    }
  });


  return graph;
}

/**
 * Get all node keys for a station — enumerates every subarray (sub-line)
 * the station belongs to. A station appearing in trunk + branch (e.g. 신도림
 * in line 2's 본선[0] and 신정지선[2]) yields multiple keys, so multi-source
 * Dijkstra explores from all entry points.
 */
function getStationNodeKeys(stationId: string): string[] {
  const station = STATIONS[stationId];
  if (!station) return [];

  const keys: string[] = [];
  station.lines.forEach(lineId => {
    const segs = LINE_STATIONS[lineId];
    if (!segs || segs.length === 0) return;
    segs.forEach((sub, subIdx) => {
      if (sub.includes(stationId)) {
        keys.push(`${stationId}#${lineId}::${subIdx}`);
      }
    });
  });
  return keys;
}

// ============================================================================
// Dijkstra's Algorithm
// ============================================================================

/**
 * Find shortest path using Dijkstra.
 *
 * Optional `excludeNodes`/`excludeEdges` are traversal predicates used by
 * Yen's spur step (Issue #162). Equivalent to running on a graph rebuilt
 * with those exclusions, but avoids the O(V+E) buildGraph cost per spur
 * — measurable hot path at K=15 (baseline ~165ms/call).
 */
function dijkstra(
  graph: Map<string, Edge[]>,
  startKeys: string[],
  endKeys: string[],
  excludeNodes?: ReadonlySet<string>,
  excludeEdges?: ReadonlySet<string>,
): InternalPath | null {
  const distances = new Map<string, number>();
  const previous = new Map<string, string>();
  const queue = new PriorityQueue<string>();

  // Initialize
  graph.forEach((_, key) => {
    distances.set(key, Infinity);
  });

  for (const startKey of startKeys) {
    if (graph.has(startKey) && !excludeNodes?.has(startKey)) {
      distances.set(startKey, 0);
      queue.enqueue(startKey, 0);
    }
  }

  const visited = new Set<string>();

  while (!queue.isEmpty()) {
    const current = queue.dequeue();
    if (!current) break;

    if (visited.has(current)) continue;
    visited.add(current);

    // Check if we reached destination
    if (endKeys.includes(current)) {
      const path: string[] = [];
      let node: string | undefined = current;
      while (node) {
        path.unshift(node);
        node = previous.get(node);
      }
      return {
        nodes: path,
        cost: distances.get(current) ?? Infinity,
      };
    }

    const edges = graph.get(current) ?? [];
    for (const edge of edges) {
      if (visited.has(edge.to)) continue;
      if (excludeNodes?.has(edge.to)) continue;
      if (excludeEdges?.has(`${current}->${edge.to}`)) continue;

      const currentDist = distances.get(current) ?? Infinity;
      const newDist = currentDist + edge.weight;
      const existingDist = distances.get(edge.to) ?? Infinity;

      if (newDist < existingDist) {
        distances.set(edge.to, newDist);
        previous.set(edge.to, current);
        queue.enqueue(edge.to, newDist);
      }
    }
  }

  return null;
}

// ============================================================================
// Yen's K-Shortest Paths Algorithm
// ============================================================================

/**
 * Find k shortest paths using Yen's algorithm
 */
export function findKShortestPaths(
  fromStationId: string,
  toStationId: string,
  k: number = 3,
  congestionMultipliers?: ReadonlyMap<string, number>,
): KShortestPathResult {
  const startTime = Date.now();

  const startKeys = getStationNodeKeys(fromStationId);
  const endKeys = getStationNodeKeys(toStationId);

  if (startKeys.length === 0 || endKeys.length === 0) {
    return {
      paths: [],
      k,
      fromStationId,
      toStationId,
      executionTimeMs: Date.now() - startTime,
    };
  }

  const graph = buildGraph(undefined, undefined, congestionMultipliers);
  // Convert internal paths to Route objects
  const routes = [...yenPaths(graph, startKeys, endKeys, k)].map(convertToRoute);

  return {
    paths: routes,
    k,
    fromStationId,
    toStationId,
    executionTimeMs: Date.now() - startTime,
  };
}

/**
 * Yen's K-shortest paths as a lazy generator: yields A[0], A[1], … in the
 * order findKShortestPaths returns them (at most `k`). Lazy so getFastestRoute
 * can stop as soon as the remaining paths provably cannot change its answer;
 * a full drain is exactly the old eager loop.
 */
function* yenPaths(
  graph: Map<string, Edge[]>,
  startKeys: string[],
  endKeys: string[],
  k: number,
): Generator<InternalPath, void, undefined> {
  const A: InternalPath[] = []; // k shortest paths
  const B = new PriorityQueue<InternalPath>(); // Candidate paths

  // Find the first shortest path
  const firstPath = dijkstra(graph, startKeys, endKeys);
  if (!firstPath) return;

  A.push(firstPath);
  yield firstPath;

  // Track transfer signatures of accepted paths. Each K slot in A must
  // correspond to a topologically distinct transfer set — otherwise
  // signature-duplicate variants (same transfer stations, slightly different
  // segment timing) consume K slots and squeeze out distinct routes.
  //
  // Background (memory [pr79-pending-followups] Priority 1):
  //   PR #79 gyeongui 4-subarray reshape shifted Yen's exploration order
  //   such that 산곡→선릉 via 강남구청 (a topologically distinct path)
  //   landed past K=30. Empirical K=40/50/60 all RED — signature-duplicate
  //   variants of nearer routes (e.g. `석남,검암,공덕,용산,청량리` repeated
  //   with minor variations) filled K slots before distinct paths could
  //   enter. Fix: signature-dedupe IN Yen's main loop (this block), not
  //   post-hoc in getDiverseRoutes groupMap.
  const acceptedSignatures = new Set<string>();
  acceptedSignatures.add(buildNodePathSignature(firstPath.nodes));

  // Find k-1 more paths
  for (let i = 1; i < k; i++) {
    const prevPath = A[i - 1];
    if (!prevPath) break;

    // Spur node iteration
    for (let j = 0; j < prevPath.nodes.length - 1; j++) {
      const spurNode = prevPath.nodes[j];
      if (!spurNode) continue;

      const rootPath = prevPath.nodes.slice(0, j + 1);

      // Remove edges that are part of previous paths with same root
      const excludeEdges = new Set<string>();
      for (const path of A) {
        if (path.nodes.length > j) {
          const pathRoot = path.nodes.slice(0, j + 1);
          if (pathRoot.join(',') === rootPath.join(',')) {
            const fromNode = path.nodes[j];
            const toNode = path.nodes[j + 1];
            if (fromNode && toNode) {
              excludeEdges.add(`${fromNode}->${toNode}`);
            }
          }
        }
      }

      // Exclude root path nodes (except spur node)
      const excludeNodes = new Set<string>(rootPath.slice(0, -1));

      // Issue #162: reuse base graph + pass exclusions as Dijkstra predicates.
      // Equivalent to rebuilding the graph with exclusions but avoids the
      // O(V+E) buildGraph call per spur (was the dominant cost at K=15).
      const spurPath = dijkstra(graph, [spurNode], endKeys, excludeNodes, excludeEdges);

      if (spurPath && spurPath.nodes.length > 1) {
        // Combine root path and spur path
        const totalPath: InternalPath = {
          nodes: [...rootPath.slice(0, -1), ...spurPath.nodes],
          cost: calculatePathCost(rootPath.slice(0, -1)) + spurPath.cost,
        };

        // Add to candidates if not already in A or B
        const pathKey = totalPath.nodes.join(',');
        const existsInA = A.some(p => p.nodes.join(',') === pathKey);

        if (!existsInA) {
          B.enqueue(totalPath, totalPath.cost);
        }
      }
    }

    // Pick the lowest-cost candidate whose transfer signature is NEW (not
    // already represented in A). Skip signature-duplicates. This is the
    // in-loop dedupe described above.
    let nextPath: InternalPath | undefined;
    while (!B.isEmpty()) {
      const candidate = B.dequeue();
      if (!candidate) break;
      const sig = buildNodePathSignature(candidate.nodes);
      if (acceptedSignatures.has(sig)) {
        continue; // signature-duplicate variant — skip
      }
      acceptedSignatures.add(sig);
      nextPath = candidate;
      break;
    }

    if (!nextPath) break; // B exhausted (or all remaining are signature-duplicates)

    // Remove exact-path duplicates from B (existing optimization, still valid).
    const pathKey = nextPath.nodes.join(',');
    while (!B.isEmpty()) {
      const candidate = B.peek();
      if (candidate && candidate.nodes.join(',') === pathKey) {
        B.dequeue();
      } else {
        break;
      }
    }

    A.push(nextPath);
    yield nextPath;
  }
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Calculate path cost
 */
function calculatePathCost(nodes: string[]): number {
  let cost = 0;

  for (let i = 0; i < nodes.length - 1; i++) {
    const current = nodes[i];
    const next = nodes[i + 1];
    if (!current || !next) continue;

    const [currentStationId, currentLineId] = current.split('#');
    const [nextStationId, nextLineId] = next.split('#');

    if (currentStationId === nextStationId && currentLineId !== nextLineId && currentStationId) {
      cost += getTransferTime(currentStationId);
    } else if (currentStationId && nextStationId && nextLineId) {
      cost += getEdgeMinutes(currentStationId, nextStationId, nextLineId);
    } else {
      cost += AVG_STATION_TRAVEL_TIME;
    }
  }

  return cost;
}

/**
 * Convert internal path to Route
 */
function convertToRoute(internalPath: InternalPath): Route {
  const segments: RouteSegment[] = [];

  for (let i = 0; i < internalPath.nodes.length - 1; i++) {
    const currentKey = internalPath.nodes[i];
    const nextKey = internalPath.nodes[i + 1];
    if (!currentKey || !nextKey) continue;

    const [currentStationId, currentLineId] = currentKey.split('#');
    const [nextStationId, nextLineId] = nextKey.split('#');
    if (!currentStationId || !currentLineId || !nextStationId || !nextLineId) continue;

    const currentStation = STATIONS[currentStationId];
    const nextStation = STATIONS[nextStationId];
    if (!currentStation || !nextStation) continue;

    // isTransfer detection needs the `::subIdx` suffix intact — a branch
    // shuttle (e.g. `gyeongchun::1` → `gyeongchun::0` at 상봉) differs only
    // in subIdx. But the segment's public `lineId`/`lineName` must carry the
    // trunk id only; the suffix is an internal graph-encoding detail and
    // leaks into Route.lineIds / LINE_LABELS lookup if not stripped here.
    const isTransfer = currentStationId === nextStationId && currentLineId !== nextLineId;
    const segmentLineId = trunkLineId(isTransfer ? nextLineId : currentLineId);

    segments.push({
      fromStationId: currentStationId,
      fromStationName: currentStation.name,
      toStationId: nextStationId,
      toStationName: nextStation.name,
      lineId: segmentLineId,
      lineName: getLineName(segmentLineId),
      estimatedMinutes: isTransfer
        ? getTransferTime(currentStationId)
        : getEdgeMinutes(currentStationId, nextStationId, segmentLineId),
      isTransfer,
    });
  }

  return createRoute(segments);
}

/**
 * Compute transfer signature from a raw node path (faster than building a
 * full Route first). Used by Yen's K-shortest in-loop dedupe — each K slot
 * in A must correspond to a topologically distinct transfer signature.
 *
 * Node format: `${stationId}#${lineId}`. A transfer occurs when consecutive
 * nodes share `stationId` but differ in `lineId`.
 *
 * Returns the same format as `buildTransferSignature`: '|'-joined sorted
 * station NAMEs (not IDs). Names are used so the signature aligns 1:1 with
 * `buildTransferSignature(route)` later — a route's node-path signature
 * and its converted Route signature must be identical strings.
 */
function buildNodePathSignature(nodes: string[]): string {
  const transfers = new Set<string>();
  for (let i = 0; i < nodes.length - 1; i++) {
    const cur = nodes[i];
    const next = nodes[i + 1];
    if (!cur || !next) continue;
    const [stationA, lineA] = cur.split('#');
    const [stationB, lineB] = next.split('#');
    if (
      stationA &&
      stationB &&
      lineA &&
      lineB &&
      stationA === stationB &&
      lineA !== lineB
    ) {
      const name = STATIONS[stationA]?.name;
      if (name) transfers.add(name);
    }
  }
  return [...transfers].sort().join('|');
}

/**
 * Build a stable signature representing the *set of transfer stations* a
 * route visits. Used by `getDiverseRoutes` to cluster K-shortest candidates
 * by transfer-station identity — routes sharing the same transfer set are
 * variants of the same idea and collapse into one card.
 *
 * Signature rules:
 *  - Direct routes (no transfer) → '' (empty string)
 *  - Single transfer at 강남구청 → '강남구청'
 *  - Two transfers in any order → '강남구청|부평구청' (alphabetical sort)
 *
 * Station NAME is used (not ID) because the resulting signature also drives
 * the user-facing 'via-station' label. ID-based signature would require a
 * second lookup at label time.
 */
export function buildTransferSignature(route: Route): string {
  const names = route.segments
    .filter((s) => s.isTransfer)
    .map((s) => s.fromStationName)
    .filter((n): n is string => typeof n === 'string' && n.length > 0)
    .sort();
  return names.join('|');
}

/**
 * True when a route leaves a line and later returns to it after a detour on
 * another line — a "U-turn" (e.g. 4→1→4 at 서울역 when 4호선 runs straight
 * through). Yen's K-shortest produces these for diversity, but they are never
 * a sensible suggestion when a single-line path exists, so they must be culled
 * from the card candidate pool.
 *
 * Detection uses the train (non-transfer) lineId SEQUENCE, NOT `route.lineIds`
 * — the latter is `Set`-deduped (`getRouteLineIds`) and loses the [4,1,4]
 * ordering entirely. Consecutive duplicates are collapsed first so a same-trunk
 * branch-shuttle revisit (본선↔지선, both trunk '2') is preserved as legitimate.
 */
export function hasRedundantLineRevisit(route: Route): boolean {
  const trainLines = route.segments.filter((s) => !s.isTransfer).map((s) => s.lineId);
  const compressed = trainLines.filter((l, i) => i === 0 || l !== trainLines[i - 1]);
  return new Set(compressed).size !== compressed.length;
}

/**
 * Hard cap on transfers for any suggested route. Empirically routes in
 * 수도권 cover all reasonable origin-destination pairs with ≤2 transfers;
 * 3+ transfers almost always indicate a detour the user would not pick.
 */
const MAX_ROUTE_TRANSFERS = 2;

/**
 * Default and max number of cards exposed by `getDiverseRoutes`. Adaptive —
 * fewer than this is fine when diversity is limited (e.g. only 1 signature
 * group exists, or short OD pairs).
 */
const DEFAULT_MAX_ROUTES = 5;

/**
 * Routes whose totalMinutes exceed `fastest.totalMinutes * UNREALISTIC_TIME_FACTOR`
 * are filtered out — they're typically valid graph paths but not realistic
 * commute options.
 */
const UNREALISTIC_TIME_FACTOR = 1.5;

/**
 * Number of K-shortest candidates explored before signature grouping. Higher
 * values surface topologically distinct transfer paths that Yen's algorithm
 * does not reach with small K. Each increment roughly doubles the per-query
 * cost. Increase only if user reports a specific missing alternative (and
 * document the OD pair).
 *
 * History:
 *   - PR #58: 10 → 15 (initial transfer-grouping diversity)
 *   - PR #68: 15 → 30 (산곡→선릉 강남구청 경유 — pre-signature-dedupe;
 *     duplicate-signature variants consumed K slots, so K=30 was needed
 *     to surface the ~#25-ranked 강남구청 alternative)
 *   - PR #91: in-loop signature-dedupe added in `findKShortestPaths` (each
 *     K slot now corresponds to a distinct transfer signature, not just a
 *     distinct node path). With dedupe, K-slots are far more diverse — the
 *     same 강남구청 alternative now appears within the top-11 unique
 *     signatures (verified empirically: K=10 fails, K=11 passes).
 *   - PR ?? (this): 30 → 15. Empirical experiment: 산곡→선릉 integration
 *     test passes from K=11 onward post-dedupe (vs K=25+ pre-dedupe).
 *     15 chosen for 4-slot safety margin above the empirical floor; halves
 *     per-query cost relative to K=30 (~57% test-suite speedup measured:
 *     17.3s → 7.5s median on kShortestPath.integration.test). Raise back
 *     toward 30 only if a missing-alternative regression appears.
 */
const K_SHORTEST_CANDIDATES = 15;

/**
 * Pick a diverse set of 1–5 routes from the K-shortest candidates by
 * grouping on transfer-station signature. Returns up to `maxRoutes` cards
 * with the following category invariants:
 *
 *  - First card: `category: 'fastest'` (minimum totalMinutes overall)
 *  - Optional second card: `category: 'min-transfer'` ONLY when
 *    `minTransfer.transferCount < fastest.transferCount` (PR #55 invariant).
 *  - Remaining cards: `category: 'via-station'` with `viaTags: ['{역} 경유']`
 *    sorted by totalMinutes ascending.
 *
 * `via-station` label uses the *last* transfer station along the route
 * (closest to destination) because that's the more memorable hop for users
 * planning the trip.
 *
 * Routes with > MAX_ROUTE_TRANSFERS transfers are filtered out unless no
 * candidate qualifies (in which case we fall back to the K-shortest #1 so
 * the UI shows something).
 */
export function getDiverseRoutes(
  fromStationId: string,
  toStationId: string,
  maxRoutes: number = DEFAULT_MAX_ROUTES,
  congestionMultipliers?: ReadonlyMap<string, number>,
): Route[] {
  const cacheKey = routeCache.buildCacheKey(
    fromStationId,
    toStationId,
    maxRoutes,
    congestionMultipliers,
  );
  const cached = routeCache.get(cacheKey);
  if (cached) return [...cached];

  const result = computeDiverseRoutes(
    fromStationId,
    toStationId,
    maxRoutes,
    congestionMultipliers,
  );
  routeCache.set(cacheKey, result);
  return result;
}

/**
 * Same route as `getDiverseRoutes(from, to)[0]` (default options), usually
 * without running Yen's K=15 search (~50–110ms on V8 → ~2ms).
 *
 * `getDiverseRoutes[0]` is the minimum-`totalMinutes` route among Yen's
 * candidates with ≤ MAX_ROUTE_TRANSFERS transfers (else Yen's first path).
 * Yen's first path A0 is one plain Dijkstra on the transfer-penalised graph.
 * A0 is provably that minimum when no ≤ MAX_ROUTE_TRANSFERS-transfer path is
 * strictly faster in display minutes — checked by a bounded transfer-capped
 * Dijkstra on the same graph. A0 is also the first candidate inserted and
 * the sort is stable, so ties still resolve to A0. When the check fails
 * (the penalty or the transfer cap made Yen pick a slower path), this falls
 * back to the full `getDiverseRoutes` — results never differ, only the cost.
 *
 * Used by routeVia: the commute edit screen runs it per transfer candidate in
 * a synchronous render, and its minutes must equal what selectCommuteRoute
 * shows once that via is saved.
 */
export function getFastestRoute(fromStationId: string, toStationId: string): Route | null {
  const key = `${fromStationId}|${toStationId}`;
  if (fastestMemo.has(key)) return fastestMemo.get(key) ?? null;
  const route = computeFastestRoute(fromStationId, toStationId);
  // FIFO-bounded. Inputs are static map data (no congestion/realtime), so a
  // memoized route never goes stale within a JS session.
  if (fastestMemo.size >= FASTEST_MEMO_MAX) {
    const oldest = fastestMemo.keys().next().value;
    if (oldest !== undefined) fastestMemo.delete(oldest);
  }
  fastestMemo.set(key, route);
  return route;
}

const FASTEST_MEMO_MAX = 256;
const fastestMemo = new Map<string, Route | null>();
// Congestion-free base graph, shared by every getFastestRoute call. Read-only:
// dijkstra / hasFasterCappedPath never mutate it.
let fastestBaseGraph: Map<string, Edge[]> | null = null;

function computeFastestRoute(fromStationId: string, toStationId: string): Route | null {
  const cached = routeCache.get(
    routeCache.buildCacheKey(fromStationId, toStationId, DEFAULT_MAX_ROUTES),
  );
  if (cached) return cached[0] ?? null;

  const startKeys = getStationNodeKeys(fromStationId);
  const endKeys = getStationNodeKeys(toStationId);
  if (startKeys.length === 0 || endKeys.length === 0) return null;

  fastestBaseGraph ??= buildGraph();
  const graph = fastestBaseGraph;
  const first = dijkstra(graph, startKeys, endKeys);
  if (!first) return null;

  const route = convertToRoute(first);
  const bound =
    route.transferCount <= MAX_ROUTE_TRANSFERS ? route.totalMinutes : Number.POSITIVE_INFINITY;
  if (!hasFasterCappedPath(graph, startKeys, endKeys, MAX_ROUTE_TRANSFERS, bound)) {
    fastestStats.proven++;
    return { ...labelFastest(route), fare: deriveFare(route) };
  }

  // Early-stopping Yen. getDiverseRoutes[0] = first minimum-totalMinutes path
  // among Yen's K=15 (≤2-transfer filtered). Yen paths are graph walks, so once
  // hasFasterCappedPath finds no ≤2-transfer path strictly faster than the
  // running best, no later Yen path can displace it (ties keep the earlier
  // one) — stop. Same graph and same generator as getDiverseRoutes, so the
  // emitted prefix is identical; rankRepresentatives is its own ranking code.
  const prefix: Route[] = [];
  let best = Number.POSITIVE_INFINITY;
  let fasterExistsBelow = bound; // already checked: some path beats `bound`
  for (const path of yenPaths(graph, startKeys, endKeys, K_SHORTEST_CANDIDATES)) {
    const r = convertToRoute(path);
    prefix.push(r);
    if (r.transferCount > MAX_ROUTE_TRANSFERS || r.totalMinutes >= best) continue;
    best = r.totalMinutes;
    if (best >= fasterExistsBelow) continue; // check result for this bound is known
    if (!hasFasterCappedPath(graph, startKeys, endKeys, MAX_ROUTE_TRANSFERS, best)) {
      fastestStats.earlyStop++;
      return finishFastest(prefix);
    }
    fasterExistsBelow = best;
  }
  fastestStats.fullYen++;
  return finishFastest(prefix);
}

/**
 * The two legs of the fastest route that really changes lines at `viaStationId`:
 * the sub-line ridden into it differs from the one ridden out of it (as in the
 * graph, so trunk↔branch counts) and no station is visited twice.
 * Returns null when no such pair is found. With `allowBranchChange` false only a
 * change to another line counts.
 *
 * One plain Dijkstra per sub-line at the via, pinned by its node key. When the two
 * legs of a line pair collide, each side is searched again around the other.
 * Memoized like getFastestRoute (static map data, FIFO-bounded).
 */
export function getLegsChangingLineAt(
  fromStationId: string,
  viaStationId: string,
  toStationId: string,
  allowBranchChange: boolean,
): LegPair | null {
  const key = `${fromStationId}|${viaStationId}|${toStationId}|${allowBranchChange}`;
  if (changingLegsMemo.has(key)) return changingLegsMemo.get(key) ?? null;
  const legs = computeLegsChangingLineAt(
    fromStationId,
    viaStationId,
    toStationId,
    allowBranchChange,
  );
  if (changingLegsMemo.size >= FASTEST_MEMO_MAX) {
    const oldest = changingLegsMemo.keys().next().value;
    if (oldest !== undefined) changingLegsMemo.delete(oldest);
  }
  changingLegsMemo.set(key, legs);
  return legs;
}

type LegPair = readonly [intoVia: Route, outOfVia: Route];
const changingLegsMemo = new Map<string, LegPair | null>();

function computeLegsChangingLineAt(
  fromStationId: string,
  viaStationId: string,
  toStationId: string,
  allowBranchChange: boolean,
): LegPair | null {
  fastestBaseGraph ??= buildGraph();
  const graph = fastestBaseGraph;
  const viaKeys = getStationNodeKeys(viaStationId);
  const fromKeys = getStationNodeKeys(fromStationId);
  const toKeys = getStationNodeKeys(toStationId);

  const search = (
    startKeys: string[],
    endKeys: string[],
    viaKey: string,
    avoidStationIds: readonly string[],
  ): Route | null => {
    const excluded = new Set([
      ...viaKeys.filter((key) => key !== viaKey),
      ...avoidStationIds.flatMap(getStationNodeKeys),
    ]);
    const path = dijkstra(graph, startKeys, endKeys, excluded);
    return path ? convertToRoute(path) : null;
  };
  const legInto = (viaKey: string, avoid: readonly string[] = []): Route | null =>
    search(fromKeys, [viaKey], viaKey, [toStationId, ...avoid]);
  const legOutOf = (viaKey: string, avoid: readonly string[] = []): Route | null =>
    search([viaKey], toKeys, viaKey, [fromStationId, ...avoid]);
  const stationsBesidesVia = (leg: Route): string[] =>
    leg.segments
      .flatMap((s) => [s.fromStationId, s.toStationId])
      .filter((id) => id !== viaStationId);

  const outLegs = viaKeys.map((key) => ({ key, leg: legOutOf(key) }));
  let best: LegPair | null = null;
  let bestMinutes = Number.POSITIVE_INFINITY;
  const consider = (into: Route | null, out: Route | null, transferMinutes: number): void => {
    if (!into || !out) return;
    const minutes = into.totalMinutes + transferMinutes + out.totalMinutes;
    if (minutes >= bestMinutes) return;
    best = [into, out];
    bestMinutes = minutes;
  };

  for (const inKey of viaKeys) {
    const into = legInto(inKey);
    if (!into) continue;
    const intoStations = stationsBesidesVia(into);
    for (const { key: outKey, leg: out } of outLegs) {
      if (!out || inKey === outKey) continue;
      if (!allowBranchChange && nodeTrunkLine(inKey) === nodeTrunkLine(outKey)) continue;
      const transferMinutes = getViaTransferMinutes(
        viaStationId,
        nodeSubLine(inKey),
        nodeSubLine(outKey),
      );
      if (into.totalMinutes + transferMinutes + out.totalMinutes >= bestMinutes) continue;
      const outStations = stationsBesidesVia(out);
      if (!outStations.some((id) => intoStations.includes(id))) {
        consider(into, out, transferMinutes);
        continue;
      }
      consider(into, legOutOf(outKey, intoStations), transferMinutes);
      consider(legInto(inKey, outStations), out, transferMinutes);
    }
  }
  return best;
}

const nodeSubLine = (nodeKey: string): string => nodeKey.split('#')[1] ?? '';
const nodeTrunkLine = (nodeKey: string): string => trunkLineId(nodeSubLine(nodeKey));

function finishFastest(paths: readonly Route[]): Route | null {
  const fastest = rankRepresentatives(paths)[0];
  return fastest ? { ...labelFastest(fastest), fare: deriveFare(fastest) } : null;
}

/** How getFastestRoute computations ended (memo hits not counted). */
interface FastestRouteStats {
  /** A0 proven fastest by the capped check — no Yen. */
  proven: number;
  /** Yen stopped early by the capped check. */
  earlyStop: number;
  /** Yen ran to K (or exhausted) — same work as getDiverseRoutes. */
  fullYen: number;
}
const fastestStats: FastestRouteStats = { proven: 0, earlyStop: 0, fullYen: 0 };

/** Instrumentation for tests/probes: counts per getFastestRoute exit path. */
export function getFastestRouteStats(): Readonly<FastestRouteStats> {
  return { ...fastestStats };
}

/**
 * True when some path with ≤ `maxTransfers` transfers reaches `endKeys` in
 * strictly fewer display minutes than `bound` (Infinity = any such path).
 * Display minutes = what `convertToRoute` sums: edge minutes for rides,
 * `getTransferTime(station)` for transfers (no ranking penalty). Additions run
 * in path order from 0, exactly like `calculateRouteTotalTime`, so equal paths
 * compare bit-for-bit. Graph must be built without congestion multipliers.
 */
function hasFasterCappedPath(
  graph: Map<string, Edge[]>,
  startKeys: readonly string[],
  endKeys: readonly string[],
  maxTransfers: number,
  bound: number,
): boolean {
  interface State {
    readonly node: string;
    readonly transfers: number;
    readonly minutes: number;
  }
  const best = new Map<string, number>();
  const queue = new PriorityQueue<State>();
  for (const node of startKeys) {
    if (!graph.has(node)) continue;
    best.set(`${node}|0`, 0);
    queue.enqueue({ node, transfers: 0, minutes: 0 }, 0);
  }

  while (!queue.isEmpty()) {
    const cur = queue.dequeue();
    if (!cur) break;
    if (cur.minutes >= bound) return false; // every remaining state is ≥ bound
    if ((best.get(`${cur.node}|${cur.transfers}`) ?? Infinity) < cur.minutes) continue;
    if (endKeys.includes(cur.node)) return true;

    const station = cur.node.split('#')[0] ?? '';
    for (const edge of graph.get(cur.node) ?? []) {
      const transfers = cur.transfers + (edge.isTransfer ? 1 : 0);
      if (transfers > maxTransfers) continue;
      const minutes = cur.minutes + (edge.isTransfer ? getTransferTime(station) : edge.weight);
      if (minutes >= bound) continue;
      const key = `${edge.to}|${transfers}`;
      if (minutes < (best.get(key) ?? Infinity)) {
        best.set(key, minutes);
        queue.enqueue({ node: edge.to, transfers, minutes }, minutes);
      }
    }
  }
  return false;
}

function computeDiverseRoutes(
  fromStationId: string,
  toStationId: string,
  maxRoutes: number,
  congestionMultipliers?: ReadonlyMap<string, number>,
): Route[] {
  const result = findKShortestPaths(
    fromStationId,
    toStationId,
    K_SHORTEST_CANDIDATES,
    congestionMultipliers,
  );
  if (result.paths.length === 0) return [];

  const representatives = rankRepresentatives(result.paths);

  // 2. Identify fastest (already first after sort)
  const fastest = representatives[0]!;

  // 3. Apply 1.5x time-gap cap relative to fastest + drop U-turn routes
  // (same line revisited after a detour, e.g. 4→1→4). fastest is taken from
  // representatives[0] above, so a single-line direct route is unaffected;
  // this only prunes the via-station/min-transfer candidate pool.
  const timeThreshold = fastest.totalMinutes * UNREALISTIC_TIME_FACTOR;
  const reachableReps = representatives.filter(
    (r) => r.totalMinutes <= timeThreshold && !hasRedundantLineRevisit(r),
  );

  // 4. Identify min-transfer ONLY if strictly better than fastest
  // (PR #55 invariant — preserved). Pick from reachable, not fastest itself.
  const minTransfer = reachableReps.reduce<Route | null>((best, r) => {
    if (r === fastest) return best;
    if (r.transferCount >= fastest.transferCount) return best;
    if (!best) return r;
    if (r.transferCount < best.transferCount) return r;
    if (r.transferCount === best.transferCount && r.totalMinutes < best.totalMinutes) {
      return r;
    }
    return best;
  }, null);

  // 5. Adaptive selection up to maxRoutes
  const selected: Route[] = [labelFastest(fastest)];
  if (minTransfer) {
    selected.push(labelMinTransfer(minTransfer));
  }

  // elevator-priority: K-후보를 환승역 무장애 점수로 사후 채점해 1개 추가.
  // raw rep 으로 fastest/min-transfer 와 참조 비교해 중복을 걸러내고, via-station
  // 풀에서도 제외한다. fastest/min-transfer 와 동급의 primary 카드다.
  const elevatorRep = pickElevatorPriorityRoute(reachableReps, fastest);
  const elevatorPriority =
    elevatorRep && elevatorRep !== fastest && elevatorRep !== minTransfer
      ? elevatorRep
      : null;
  if (elevatorPriority) {
    selected.push(labelElevatorPriority(elevatorPriority));
  }

  const remaining = reachableReps.filter(
    (r) => r !== fastest && r !== minTransfer && r !== elevatorPriority,
  );
  for (const r of remaining) {
    if (selected.length >= maxRoutes) break;
    selected.push(labelViaStation(r));
  }

  // Attach fare (regular type) so the 'min-fare' sort tab and the card meta
  // line read from a single domain field rather than recomputing per render.
  return selected.map((r) => ({ ...r, fare: deriveFare(r) }));
}

/**
 * Steps 0–1 of computeDiverseRoutes, shared with getFastestRoute so both rank
 * Yen output with the same code: ≤ MAX_ROUTE_TRANSFERS filter (else paths[0]),
 * one cost-min representative per transfer signature (strict <), stable sort
 * by totalMinutes. Empty input → [].
 */
function rankRepresentatives(paths: readonly Route[]): Route[] {
  if (paths.length === 0) return [];
  const filtered = paths.filter((r) => r.transferCount <= MAX_ROUTE_TRANSFERS);
  const candidates = filtered.length > 0 ? filtered : [paths[0]!];

  // 1. Group by transfer signature, keep cost-min representative per group
  const groupMap = new Map<string, Route>();
  for (const c of candidates) {
    const sig = buildTransferSignature(c);
    const prev = groupMap.get(sig);
    if (!prev || c.totalMinutes < prev.totalMinutes) {
      groupMap.set(sig, c);
    }
  }
  return [...groupMap.values()].sort((a, b) => a.totalMinutes - b.totalMinutes);
}

/**
 * Ranking cost used by the 'optimal' tab: honest travel time plus a per-
 * transfer penalty, mirroring how Naver/Kakao discourage transfer-heavy
 * routes. `totalMinutes` itself stays penalty-free (see TRANSFER_PENALTY_MINUTES).
 */
function optimalScore(route: Route): number {
  return route.totalMinutes + route.transferCount * TRANSFER_PENALTY_MINUTES;
}

function fareOf(route: Route): number {
  return route.fare ?? deriveFare(route);
}

/**
 * Re-order a route candidate pool by the user-selected sort tab. Pure and
 * non-mutating (returns a new array) so the UI can switch tabs with zero
 * re-search. Every comparator uses `totalMinutes` as the final tie-break for
 * deterministic ordering.
 */
export function sortRoutesByTab<T extends Route>(routes: readonly T[], tab: RouteSortTab): T[] {
  const arr = [...routes];
  switch (tab) {
    case 'fastest':
      return arr.sort((a, b) => a.totalMinutes - b.totalMinutes);
    case 'min-transfer':
      return arr.sort(
        (a, b) => a.transferCount - b.transferCount || a.totalMinutes - b.totalMinutes,
      );
    case 'min-fare':
      return arr.sort((a, b) => fareOf(a) - fareOf(b) || a.totalMinutes - b.totalMinutes);
    case 'optimal':
    default:
      return arr.sort((a, b) => optimalScore(a) - optimalScore(b));
  }
}

function labelFastest(route: Route): Route {
  return { ...route, category: 'fastest' };
}

function labelMinTransfer(route: Route): Route {
  return { ...route, category: 'min-transfer' };
}

/**
 * Label a route as 'via-station' using the last transfer station along
 * the route as the user-facing tag. Empty viaTags would be a contract
 * violation — we fall back to '환승 경유' (generic) if the route has no
 * transfers (which shouldn't reach this path, but defensive).
 */
function labelViaStation(route: Route): Route {
  const transfers = route.segments
    .filter((s) => s.isTransfer)
    .map((s) => s.fromStationName);
  const lastTransfer = transfers[transfers.length - 1];
  const tag = lastTransfer ? `${lastTransfer} 경유` : '환승 경유';
  return {
    ...route,
    category: 'via-station',
    viaTags: [tag],
  };
}

/**
 * 경로가 경유하는 환승역 중 엘리베이터가 *없는* 역의 수.
 * `undefined`(데이터 미수록)는 세지 않는다 — 모르는 것을 "없음"으로 단정하면
 * 거짓 신호가 된다 (설계 문서 §4.6). export 사유: 순수 함수 단위 테스트.
 */
export function noElevatorTransferCount(route: Route): number {
  return route.segments
    .filter((s) => s.isTransfer)
    .filter((s) => stationHasElevator(s.fromStationId) === false).length;
}

function labelElevatorPriority(route: Route): Route {
  return { ...route, category: 'elevator-priority' };
}

/**
 * reachableReps 중 무장애 환승이 가장 적은 raw 경로를 반환 (동점 시 최단 시간).
 * fastest 보다 *엄격히* 무장애 환승이 적을 때만 반환 — 아니면 null.
 * 라벨링하지 않은 raw rep 을 반환하므로, 호출자가 fastest/minTransfer 와
 * 참조 비교(`===`)로 중복을 판정할 수 있다 (labelXxx 는 새 객체를 만들어
 * 참조가 달라지므로 라벨링 전에 비교해야 한다).
 */
export function pickElevatorPriorityRoute(
  reachableReps: readonly Route[],
  fastest: Route,
): Route | null {
  const fastestCost = noElevatorTransferCount(fastest);
  if (fastestCost === 0) return null; // fastest 가 이미 무장애 — 별도 카드 불필요
  let best: Route | null = null;
  let bestCost = fastestCost;
  for (const r of reachableReps) {
    const cost = noElevatorTransferCount(r);
    if (cost < bestCost || (cost === bestCost && best !== null && r.totalMinutes < best.totalMinutes)) {
      best = r;
      bestCost = cost;
    }
  }
  return best !== null && bestCost < fastestCost ? best : null;
}

export default { findKShortestPaths, getDiverseRoutes };
