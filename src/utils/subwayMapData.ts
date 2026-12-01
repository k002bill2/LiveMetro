/**
 * Seoul Subway Map Data - 2024 Design System
 * Based on official Seoul Metro Design Guide 2.0
 *
 * Design Features:
 * - 8선형 (Octolinear) grid system with 45° angles
 * - Color-blind friendly palette (명도/채도 최적화)
 * - Traffic light style transfer stations (신호등 방식 환승역)
 * - Award: Red Dot Design Award 2024
 *
 * Performance Improvements:
 * - Task finding time: -55%
 * - Transfer finding time: -69%
 * - Foreign user improvement: +21.5%
 *
 * Map dimensions: 4900 × 4400 (scaled from SVG viewbox)
 *
 * Data Source: JSON files in src/data/
 * - stations.json: Station coordinates and metadata
 * - lines.json: Line colors and station order
 */

// Import JSON data
import stationsData from '../data/stations.json';
import linesData from '../data/lines.json';

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Station data with coordinates
 */
export interface StationData {
  id: string;
  name: string;
  nameEn?: string;
  x: number;
  y: number;
  lines: string[]; // Lines passing through this station
}

/**
 * Path segment for drawing lines
 */
export interface PathSegment {
  type: 'M' | 'L' | 'Q' | 'C'; // Move, Line, Quadratic, Cubic bezier
  points: number[];
}

/**
 * Line path data
 */
export interface LinePathData {
  lineId: string;
  color: string;
  segments: PathSegment[];
  stations: string[]; // Station IDs in order
}

// ============================================================================
// Data Exports (from JSON)
// ============================================================================

/**
 * All station data with coordinates
 * Source: src/data/stations.json
 */
export const STATIONS: Record<string, StationData> = stationsData as Record<string, StationData>;

/**
 * Line colors - 2024 Official Seoul Metro Design
 * Source: src/data/lines.json
 */
export const LINE_COLORS: Record<string, string> = linesData.colors;

/**
 * Normalize raw lines.json[lineId] into nested-array form.
 *
 * Backwards-compat: legacy single-trunk lines stored as `string[]` are
 * wrapped to `[[...]]`. Branched lines stored as `string[][]` pass through.
 *
 * Convention: a station id appearing in multiple subarrays is an
 * implicit branch point — graph builder dedupes via node key
 * `${stationId}#${lineId}` and adds bidirectional edges to neighbors
 * in each subarray.
 */
const normalizeLine = (raw: unknown): readonly string[][] => {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  if (typeof raw[0] === 'string') return [raw as string[]];
  return raw as string[][];
};

/**
 * Station IDs for each line, normalized to nested-array form.
 * Source: src/data/lines.json (post-normalize)
 *
 * Type: `Record<lineId, readonly string[][]>` — outer key is line, value
 * is one or more monotone subarrays. Single-trunk lines have one
 * subarray; branched lines have multiple.
 */
export const LINE_STATIONS: Record<string, readonly string[][]> =
  Object.fromEntries(
    Object.entries(linesData.stations).map(
      ([lineId, raw]) => [lineId, normalizeLine(raw)]
    )
  );

/**
 * Set of station ids that appear in any line's order. Used to filter
 * search results so the user never picks a non-routable station.
 */
export const ROUTABLE_STATION_IDS: ReadonlySet<string> = new Set(
  Object.values(LINE_STATIONS).flat(2)
);

export const isRoutableStation = (stationId: string): boolean =>
  ROUTABLE_STATION_IDS.has(stationId);

/**
 * Helper: flat station id set for a single line.
 * Use for membership checks; do NOT use for adjacency (subarray order matters).
 */
export const lineStationSet = (lineId: string): ReadonlySet<string> =>
  new Set(LINE_STATIONS[lineId]?.flat() ?? []);

// ============================================================================
// Line branches (실시간 열차 위치 화면용)
// ============================================================================

/**
 * One service branch of a line — a single monotone subarray of
 * {@link LINE_STATIONS}. Line 2 has three (순환 본선, 성수지선, 신정지선);
 * most lines have one.
 */
export interface LineBranch {
  readonly key: string;
  readonly label: string;
  readonly stationIds: readonly string[];
  readonly isLoop: boolean;
}

const stationDisplayName = (stationId: string): string =>
  STATIONS[stationId]?.name ?? stationId;

/**
 * Service branches of a line, derived from lines.json subarray structure.
 *
 * - Line 2 subarray 0 is the circular trunk → fixed label '순환선',
 *   `isLoop: true` (the loop closure 충정로↔시청 lives in routeService, the
 *   array itself is open-ended).
 * - Every other subarray is labeled `첫역–끝역` from station names.
 * - Lines with a single subarray return one branch — UI hides the chip row
 *   when `length <= 1`.
 */
export const getLineBranches = (lineId: string): LineBranch[] => {
  const subarrays = LINE_STATIONS[lineId] ?? [];
  return subarrays.map((stationIds, index) => {
    const isLoop = lineId === '2' && index === 0;
    const first = stationIds[0];
    const last = stationIds[stationIds.length - 1];
    const label =
      isLoop || !first || !last
        ? '순환선'
        : `${stationDisplayName(first)}–${stationDisplayName(last)}`;
    return {
      key: `${lineId}-${index}`,
      label,
      stationIds,
      isLoop,
    };
  });
};

/**
 * Seoul API Korean line names → lines.json keys.
 *
 * Station.lineId from stationsDataService is the raw Seoul API line name for
 * non-numeric lines (convertLineNumToLineId only strips 호선) — e.g.
 * '수인분당선', '인천선'. lines.json keys are graph slugs ('bundang',
 * 'incheon1'). Same two-universe split LineBadge absorbs with its alias
 * table; this one bridges into LINE_STATIONS / LINE_COLORS lookups.
 */
const KOREAN_LINE_NAME_TO_KEY: Record<string, string> = {
  '수인분당선': 'bundang',
  '분당선': 'bundang',
  '신분당선': 'sinbundang',
  '경의선': 'gyeongui',
  '경의중앙선': 'gyeongui',
  '공항철도': 'airport',
  '경춘선': 'gyeongchun',
  '경강선': 'gyeonggang',
  '서해선': 'seohaeline',
  '김포도시철도': 'gimpo',
  '신림선': 'sillim',
  '용인경전철': 'yongin',
  '에버라인': 'yongin',
  '우이신설경전철': 'wooyisinseol',
  '우이신설선': 'wooyisinseol',
  '의정부경전철': 'uijeongbu',
  '인천선': 'incheon1',
  '인천1호선': 'incheon1',
  '인천2': 'incheon2',
  '인천2호선': 'incheon2',
  'GTX-A': 'gtx_a',
};

/**
 * Resolve any line identifier (lines.json key, digit, or Seoul API Korean
 * name) to the lines.json key used by LINE_STATIONS / LINE_COLORS.
 * Unknown ids pass through unchanged so callers keep their `?? []` fallback.
 */
export const resolveLineKey = (lineId: string): string => {
  if (LINE_STATIONS[lineId]) return lineId;
  return KOREAN_LINE_NAME_TO_KEY[lineId] ?? lineId;
};

/** Normalize a station name for cross-source joins (역 suffix + whitespace). */
const normalizeStationKey = (name: string): string =>
  name.trim().replace(/역$/, '');

/**
 * Build a normalized station-name → stationId map for one branch, used to
 * join Seoul API rows (`statnNm`) onto lines.json station ids. Both sides
 * go through {@link normalizeStationKey}, so '강남' and '강남역' meet.
 */
export const buildStationNameToIdMap = (
  stationIds: readonly string[]
): ReadonlyMap<string, string> => {
  const map = new Map<string, string>();
  for (const id of stationIds) {
    const name = STATIONS[id]?.name;
    if (name) {
      map.set(normalizeStationKey(name), id);
    }
  }
  return map;
};

/**
 * Server-key rules for {@link resolveStationIdForPosition}. Injected by the
 * caller (serverArrivalSource's normalizeStationKey + SERVER_KEY_ALIASES) so
 * this data module stays free of Firebase/react-native imports — Node scripts
 * under scripts/ import it directly.
 */
export interface PositionStationKeyRules {
  /** Contract v1.1 key: drops a trailing parenthesized sub-name. */
  readonly normalizeServerKey: (name: string) => string;
  /** Contract v1.2 aliases: app station name → server key. */
  readonly aliases: Readonly<Record<string, string>>;
}

/** Reverse alias maps (server key → app name), built once per rules object. */
const reverseAliasCache = new WeakMap<object, ReadonlyMap<string, string>>();

const getAppNameByServerKey = (
  aliases: Readonly<Record<string, string>>
): ReadonlyMap<string, string> => {
  const cached = reverseAliasCache.get(aliases);
  if (cached) return cached;
  const built: ReadonlyMap<string, string> = new Map(
    Object.entries(aliases).map(([appName, serverKey]) => [serverKey, appName])
  );
  reverseAliasCache.set(aliases, built);
  return built;
};

/**
 * Resolve a realtime position row's station name (`statnNm`) onto a branch
 * station id built by {@link buildStationNameToIdMap}. Lookup order, first
 * hit wins so a direct match always beats an alias:
 *   (a) trim + trailing 역 removed (the original join key);
 *   (b) contract v1.1 key — trailing parenthesized sub-name dropped
 *       ('공릉(서울산업대입구)' → '공릉');
 *   (c) reverse v1.2 alias, only when the app name is in this branch map
 *       ('뚝섬유원지' → '자양', '총신대입구(이수)' → '이수').
 * Returns undefined when the station is not on the branch timeline.
 */
export const resolveStationIdForPosition = (
  stationName: string,
  nameToId: ReadonlyMap<string, string>,
  rules: PositionStationKeyRules
): string | undefined => {
  const direct = nameToId.get(normalizeStationKey(stationName));
  if (direct) return direct;
  const serverKey = rules.normalizeServerKey(stationName);
  const normalized = nameToId.get(normalizeStationKey(serverKey));
  if (normalized) return normalized;
  const appName = getAppNameByServerKey(rules.aliases).get(serverKey);
  return appName ? nameToId.get(normalizeStationKey(appName)) : undefined;
};

/**
 * Search stations in the routing graph by Korean or English name.
 *
 * Returns StationData whose `id` is the slug used by routeService /
 * kShortestPath (e.g. "seolleung", "gangnam_gu_office"). Filters out
 * stations not wired into any line's order in lines.json — those would
 * always produce "no route found" if selected.
 */
export const searchGraphStations = (query: string, limit: number = 20): StationData[] => {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  const results: StationData[] = [];
  for (const station of Object.values(STATIONS)) {
    if (!ROUTABLE_STATION_IDS.has(station.id)) continue;
    const nameMatch = station.name.toLowerCase().includes(q);
    const nameEnMatch = station.nameEn?.toLowerCase().includes(q) ?? false;
    if (nameMatch || nameEnMatch) {
      results.push(station);
      if (results.length >= limit) break;
    }
  }
  return results;
};

// ============================================================================
// Map Dimensions
// ============================================================================

export const MAP_WIDTH = 4900;
export const MAP_HEIGHT = 4400;

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Generate path data for each line.
 * Branched lines produce multiple `M ... L ... L` runs (one per subarray).
 */
export const generateLinePathData = (): LinePathData[] => {
  const paths: LinePathData[] = [];

  Object.entries(LINE_STATIONS).forEach(([lineId, segments]) => {
    const lineColor = LINE_COLORS[lineId] || '#888888';
    const allSegments: PathSegment[] = [];

    segments.forEach(stationIds => {
      stationIds.forEach((stationId, index) => {
        const station = STATIONS[stationId];
        if (!station) return;
        // Each subarray starts with M, continues with L. This produces
        // multiple disconnected polylines for branched lines, which is
        // the visually correct rendering.
        allSegments.push({
          type: index === 0 ? 'M' : 'L',
          points: [station.x, station.y],
        });
      });
    });

    // Close loop for Line 2 trunk subarray (segments[0]) only.
    // Branch subarrays (성수지선, 신정지선) are not circular.
    if (lineId === '2' && segments[0] && segments[0].length > 1) {
      const trunkFirstId = segments[0][0];
      if (trunkFirstId) {
        const firstStation = STATIONS[trunkFirstId];
        if (firstStation) {
          allSegments.push({ type: 'L', points: [firstStation.x, firstStation.y] });
        }
      }
    }

    paths.push({
      lineId,
      color: lineColor,
      segments: allSegments,
      stations: segments.flat(),
    });
  });

  return paths;
};

/**
 * Get station by Korean or English name
 */
export const getStationByName = (name: string): StationData | undefined => {
  return Object.values(STATIONS).find(s => s.name === name || s.nameEn === name);
};

/**
 * Check if a station is a transfer station
 */
export const isTransferStation = (stationId: string): boolean => {
  const station = STATIONS[stationId];
  return station ? station.lines.length > 1 : false;
};

/**
 * Get all transfer stations
 */
export const getTransferStations = (): StationData[] => {
  return Object.values(STATIONS).filter(s => s.lines.length > 1);
};

/**
 * Get station by ID
 */
export const getStationById = (stationId: string): StationData | undefined => {
  return STATIONS[stationId];
};

/**
 * Get line color by line ID
 */
export const getLineColor = (lineId: string): string => {
  return LINE_COLORS[lineId] || '#888888';
};

/**
 * Get all stations for a specific line (flat, dedupe across subarrays).
 *
 * Branch points appear once even if in multiple subarrays.
 */
export const getStationsForLine = (lineId: string): StationData[] => {
  const segments = LINE_STATIONS[lineId];
  if (!segments) return [];

  const seen = new Set<string>();
  const result: StationData[] = [];
  segments.forEach(stationIds => {
    stationIds.forEach(id => {
      if (seen.has(id)) return;
      seen.add(id);
      const s = STATIONS[id];
      if (s) result.push(s);
    });
  });
  return result;
};
