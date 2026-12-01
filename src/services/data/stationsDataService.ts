/**
 * Stations Data Service
 * Provides local station data as fallback when Firebase is unavailable
 * Uses Seoul Metro official station data
 */

import seoulStationsData from '../../data/seoulStations.json';
import stationsJsonData from '../../data/stations.json';
import stationCoordinates from '../../data/stationCoordinates.json';
import { Station } from '../../models/train';
import { haversineDistanceKm } from '@/utils/haversine';

// Type for station coordinates data
type CoordinateData = Record<string, { latitude: number; longitude: number }>;

// Type for Seoul Metro station data structure
interface SeoulStationData {
  line_num: string;      // "01호선", "02호선", etc.
  station_nm: string;    // Korean name
  station_nm_eng: string; // English name
  station_nm_chn: string; // Chinese name
  station_nm_jpn: string; // Japanese name
  station_cd: string;    // Station code
  fr_code: string;       // External code
}

interface SeoulStationsJson {
  DESCRIPTION: Record<string, string>;
  DATA: SeoulStationData[];
}

// Cache for faster lookups
let stationsCache: Map<string, Station> | null = null;
let stationsByLineCache: Map<string, Station[]> | null = null;

/**
 * Convert line_num to lineId format
 */
const convertLineNumToLineId = (lineNum: string): string => {
  // "01호선" -> "1", "02호선" -> "2", etc.
  const match = lineNum.match(/^0?(\d+)호선$/);
  if (match?.[1]) {
    return match[1];
  }
  // Handle special lines like "경의중앙선", "분당선", etc.
  return lineNum.replace('호선', '');
};

/**
 * Build `역명 → 이 역을 지나는 모든 lineId` index.
 *
 * seoulStations.json은 한 물리적 역을 노선별 행으로 나눠 담는다
 * (강남 = "02호선" 행 + "신분당선" 행). 역명으로 행을 묶으면 환승 노선을
 * 원격 조회 없이 로컬만으로 도출할 수 있다.
 */
const buildLinesByName = (
  rows: readonly SeoulStationData[],
): ReadonlyMap<string, readonly string[]> => {
  const map = new Map<string, string[]>();
  for (const row of rows) {
    const lineId = convertLineNumToLineId(row.line_num);
    const lines = map.get(row.station_nm);
    if (!lines) {
      map.set(row.station_nm, [lineId]);
    } else if (!lines.includes(lineId)) {
      // 같은 노선이 여러 행으로 중복 등장해도 한 번만 담는다.
      lines.push(lineId);
    }
  }
  return map;
};

// 역명→노선 인덱스는 stationsCache와 별개로 lazy 구축한다.
// searchLocalStations / getAllLocalStations는 캐시를 거치지 않고
// convertSeoulStationToModel을 직접 호출하므로, 인덱스를 인자로 넘기는 대신
// 여기서 공유해야 모든 경로가 같은 transfers를 받는다.
let linesByNameCache: ReadonlyMap<string, readonly string[]> | null = null;

const getLinesByName = (): ReadonlyMap<string, readonly string[]> => {
  if (!linesByNameCache) {
    linesByNameCache = buildLinesByName(
      (seoulStationsData as SeoulStationsJson).DATA,
    );
  }
  return linesByNameCache;
};

/**
 * Convert Seoul Metro station data to Station model
 * Coordinates are looked up from stationCoordinates.json
 *
 * `transfers`는 linesByName에서 자기 노선을 뺀 나머지로 채운다. 예전에는
 * 항상 빈 배열이라 Firestore 조회가 실패하는 오프라인 상황에서 환승 배지가
 * 통째로 사라졌다.
 */
const convertSeoulStationToModel = (data: SeoulStationData): Station => {
  const linesByName = getLinesByName();
  const coords = (stationCoordinates as CoordinateData)[data.station_cd];

  if (!coords) {
    console.warn(`[stationsDataService] No coordinates for station ${data.station_cd} (${data.station_nm})`);
  }

  const lineId = convertLineNumToLineId(data.line_num);

  return {
    id: data.station_cd,
    name: data.station_nm,
    nameEn: data.station_nm_eng,
    lineId,
    coordinates: coords ?? { latitude: 0, longitude: 0 },
    transfers: (linesByName.get(data.station_nm) ?? []).filter(
      (l) => l !== lineId,
    ),
    stationCode: data.fr_code,
  };
};

/**
 * Normalize English name to ID format (lowercase, spaces to underscores)
 */
const normalizeNameToId = (name: string): string => {
  return name.toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '');
};

/**
 * Parse fr_code (외부코드) for sorting
 * Examples: "130" → 130, "P164" → 164, "P157-1" → 157.1, "211-2" → 211.2
 */
const parseFrCode = (frCode: string): number => {
  if (!frCode) return 0;

  // Remove prefix letters (P, etc.)
  const cleaned = frCode.replace(/^[A-Z]+/, '');

  // Split by hyphen for sub-numbers (e.g., "157-1")
  const parts = cleaned.split('-');
  const mainStr = parts[0] ?? '0';
  const subStr = parts[1];
  const main = parseInt(mainStr, 10) || 0;
  const sub = subStr ? parseInt(subStr, 10) / 10 : 0;

  return main + sub;
};

/**
 * Initialize cache from Seoul Metro data
 */
const initializeCache = (): void => {
  if (stationsCache && stationsByLineCache) return;

  const jsonData = seoulStationsData as SeoulStationsJson;
  stationsCache = new Map();
  stationsByLineCache = new Map();

  jsonData.DATA.forEach((stationData) => {
    const station = convertSeoulStationToModel(stationData);

    // Add to stations cache (by multiple keys for backward compatibility)
    stationsCache!.set(station.id, station);                           // station_cd: "0222"
    stationsCache!.set(station.name, station);                         // Korean: "강남"
    stationsCache!.set(station.nameEn.toLowerCase(), station);         // English lowercase: "gangnam"
    stationsCache!.set(normalizeNameToId(station.nameEn), station);    // Normalized: "gangnam_gu_office"

    // Add to line cache
    const lineId = station.lineId;
    if (!stationsByLineCache!.has(lineId)) {
      stationsByLineCache!.set(lineId, []);
    }
    stationsByLineCache!.get(lineId)!.push(station);
  });

  // Sort stations by fr_code for each line
  stationsByLineCache.forEach((stations) => {
    stations.sort((a, b) => {
      const codeA = a.stationCode ?? '';
      const codeB = b.stationCode ?? '';
      return parseFrCode(codeA) - parseFrCode(codeB);
    });
  });

  // Also cache stations.json data for fallback (different ID format)
  // stations.json uses IDs like "s_ec82b0ea", "seoul", "city_hall_1"
  const stationsJson = stationsJsonData as Record<string, {
    id: string;
    name: string;
    lines?: string[];
    x?: number;
    y?: number;
  }>;

  Object.values(stationsJson).forEach((stationData) => {
    // Skip if already cached (seoulStations.json takes priority)
    if (stationsCache!.has(stationData.id)) {
      return;
    }

    // Try to get coordinates from stationCoordinates.json using ID
    const coords = (stationCoordinates as CoordinateData)[stationData.id] ?? { latitude: 0, longitude: 0 };

    // Convert stations.json data to Station model
    const station: Station = {
      id: stationData.id,
      name: stationData.name,
      nameEn: stationData.name, // No English name, use Korean
      lineId: stationData.lines?.[0] || '',
      coordinates: coords,
      transfers: [],
    };

    stationsCache!.set(station.id, station);
  });

};

/**
 * Get station by ID or name from local data
 */
export const getLocalStation = (stationIdOrName: string): Station | null => {
  try {
    initializeCache();

    const station = stationsCache!.get(stationIdOrName);
    if (!station) {
      console.warn(`Station ${stationIdOrName} not found in local data`);
      return null;
    }

    return station;
  } catch (error) {
    console.error('Error loading local station data:', error);
    return null;
  }
};

/**
 * Get station by name from local data (exact match)
 */
export const getLocalStationByName = (stationName: string): Station | null => {
  return getLocalStation(stationName);
};

/**
 * Search stations by name from local data
 */
export const searchLocalStations = (query: string): Station[] => {
  try {
    initializeCache();
    const searchQuery = query.toLowerCase().trim();

    if (!searchQuery) {
      return [];
    }

    const jsonData = seoulStationsData as SeoulStationsJson;
    const matchingStations: Station[] = [];
    const seenIds = new Set<string>();

    jsonData.DATA.forEach((stationData) => {
      const nameMatch = stationData.station_nm.toLowerCase().includes(searchQuery);
      const nameEnMatch = stationData.station_nm_eng.toLowerCase().includes(searchQuery);

      if ((nameMatch || nameEnMatch) && !seenIds.has(stationData.station_cd)) {
        seenIds.add(stationData.station_cd);
        matchingStations.push(convertSeoulStationToModel(stationData));
      }
    });

    return matchingStations;
  } catch (error) {
    console.error('Error searching local stations:', error);
    return [];
  }
};

/**
 * Get all stations from local data
 */
export const getAllLocalStations = (): Station[] => {
  try {
    initializeCache();
    const jsonData = seoulStationsData as SeoulStationsJson;

    return jsonData.DATA.map((stationData) =>
      convertSeoulStationToModel(stationData)
    );
  } catch (error) {
    console.error('Error loading all local stations:', error);
    return [];
  }
};

/**
 * Get stations by line from local data
 */
export const getLocalStationsByLine = (lineId: string): Station[] => {
  try {
    initializeCache();

    const stations = stationsByLineCache!.get(lineId);
    if (!stations || stations.length === 0) {
      console.warn(`No stations found for line ${lineId} in local data`);
      return [];
    }

    return stations;
  } catch (error) {
    console.error('Error loading stations by line:', error);
    return [];
  }
};

/**
 * Line names for display
 */
const LINE_NAMES: Record<string, string> = {
  '1': '1호선',
  '2': '2호선',
  '3': '3호선',
  '4': '4호선',
  '5': '5호선',
  '6': '6호선',
  '7': '7호선',
  '8': '8호선',
  '9': '9호선',
};

const compareLineIds = (a: string, b: string): number => {
  const aNumeric = /^\d+$/.test(a);
  const bNumeric = /^\d+$/.test(b);

  if (aNumeric && bNumeric) {
    return Number(a) - Number(b);
  }

  if (aNumeric) {
    return -1;
  }

  if (bNumeric) {
    return 1;
  }

  return a.localeCompare(b, 'ko-KR', { numeric: true });
};

/**
 * Get all line ids that have station data in the local cache.
 *
 * Numeric Seoul lines stay first for the familiar 1-9 ordering; all other
 * metro/rail lines follow from the same station dataset instead of a form-local
 * hardcoded allowlist.
 */
export const getAvailableLocalLineIds = (): string[] => {
  try {
    initializeCache();

    return Array.from(stationsByLineCache!.entries())
      .filter(([, stations]) => stations.length > 0)
      .map(([lineId]) => lineId)
      .sort(compareLineIds);
  } catch {
    return [];
  }
};

/**
 * Station with line info for search modal
 */
export interface StationWithLineInfo {
  readonly id: string;       // station_cd (seoulStations.json)
  readonly name: string;     // Korean name
  readonly nameEn: string;   // English name
  readonly lineId: string;   // Line ID from local station data
  readonly lineName: string; // Display line name
}

const getLineDisplayName = (lineId: string): string => (
  LINE_NAMES[lineId] || (/^\d+$/.test(lineId) ? `${lineId}호선` : lineId)
);

/**
 * Get all stations with line info for search modal
 * Uses seoulStations.json (station_cd) for consistent ID format
 * Transfer stations appear once per line with unique station_cd
 */
export const getStationsWithLineInfo = (): StationWithLineInfo[] => {
  try {
    initializeCache();
    const jsonData = seoulStationsData as SeoulStationsJson;
    const result: StationWithLineInfo[] = [];

    jsonData.DATA.forEach((stationData) => {
      const lineId = convertLineNumToLineId(stationData.line_num);

      result.push({
        id: stationData.station_cd,           // station_cd for unique identification
        name: stationData.station_nm,
        nameEn: stationData.station_nm_eng,
        lineId,
        lineName: getLineDisplayName(lineId),
      });
    });

    return result;
  } catch (error) {
    console.error('Error getting stations with line info:', error);
    return [];
  }
};

/**
 * Search stations with line info by name
 * Returns stations matching the query with their line info
 */
export const searchStationsWithLineInfo = (query: string): StationWithLineInfo[] => {
  if (!query.trim()) {
    return [];
  }

  const allStations = getStationsWithLineInfo();
  const searchQuery = query.toLowerCase().trim();

  return allStations.filter((station) =>
    station.name.toLowerCase().includes(searchQuery) ||
    station.nameEn.toLowerCase().includes(searchQuery)
  );
};

/**
 * 역명(정확 일치)으로 번들 데이터의 모든 노선 id를 번들 순서대로 반환한다.
 * 환승 노선 목록용 — 동명이역(같은 이름·다른 위치)도 한 목록으로 합쳐진다.
 * 반환 배열은 새 복사본이라 호출부가 변경해도 인덱스는 오염되지 않는다.
 */
export const getLocalLineIdsByStationName = (stationName: string): string[] => {
  try {
    return [...(getLinesByName().get(stationName) ?? [])];
  } catch {
    return [];
  }
};

/**
 * 동명이역 판정 거리(km). 실제 환승역도 번들 좌표(stationCoordinates.json) 오차로
 * 노선 행끼리 최대 ~5.1km 벌어진다(오이도 4↔수인분당 5.12km, 능곡 경의↔서해 5.14km).
 * 진짜 동명이역인 양평(5호선 ↔ 경의중앙선)은 ~53km라 10km면 둘을 가른다.
 * 신촌(2호선 ↔ 경의선, 0.7km)처럼 가까운 별개 역은 거리로 구분할 수 없다(알려진 한계).
 */
const SAME_STATION_MAX_DISTANCE_KM = 10;

const hasCoordinates = (c: { latitude: number; longitude: number } | undefined): c is { latitude: number; longitude: number } =>
  c !== undefined && !(c.latitude === 0 && c.longitude === 0);

/**
 * 역명이 같은 노선 행 중 route 노선 역에서 maxDistanceKm 이내인 노선만 반환한다
 * (양평 5호선 ↔ 경의중앙선 양평 같은 동명이역 합침 방지). route 노선 행이 번들에
 * 없거나 좌표가 없으면(0,0) 거리 판정 없이 포함한다(getLocalLineIdsByStationName과 동일).
 */
export const getLocalLineIdsNearStation = (
  stationName: string,
  routeLineId: string,
  maxDistanceKm: number = SAME_STATION_MAX_DISTANCE_KM,
): string[] => {
  try {
    const coords = stationCoordinates as CoordinateData;
    const rows = (seoulStationsData as SeoulStationsJson).DATA.filter(
      (row) => row.station_nm === stationName,
    );
    const origin = rows.find((row) => convertLineNumToLineId(row.line_num) === routeLineId);
    const originCoords = origin ? coords[origin.station_cd] : undefined;
    const result: string[] = [];
    for (const row of rows) {
      const lineId = convertLineNumToLineId(row.line_num);
      if (result.includes(lineId)) continue;
      const rowCoords = coords[row.station_cd];
      const near =
        !hasCoordinates(originCoords) ||
        !hasCoordinates(rowCoords) ||
        haversineDistanceKm(originCoords, rowCoords) <= maxDistanceKm;
      if (near) result.push(lineId);
    }
    return result;
  } catch {
    return [];
  }
};

/**
 * Find station_cd by station name and lineId
 * Useful for migrating old IDs (station name) to new IDs (station_cd)
 */
export const findStationCdByNameAndLine = (
  stationName: string,
  lineId: string
): string | null => {
  try {
    initializeCache();
    const stations = stationsByLineCache!.get(lineId);

    if (!stations) {
      return null;
    }

    const station = stations.find(
      (s) => s.name === stationName || s.nameEn.toLowerCase() === stationName.toLowerCase()
    );

    return station?.id ?? null;
  } catch (error) {
    console.error('Error finding station_cd:', error);
    return null;
  }
};
