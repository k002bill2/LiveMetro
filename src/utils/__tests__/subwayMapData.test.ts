/**
 * Subway Map Data Tests
 */

import {
  STATIONS,
  LINE_COLORS,
  LINE_STATIONS,
  MAP_WIDTH,
  MAP_HEIGHT,
  generateLinePathData,
  getStationByName,
  isTransferStation,
  getTransferStations,
  getStationById,
  getLineColor,
  getStationsForLine,
  lineStationSet,
  getLineBranches,
  buildStationNameToIdMap,
  resolveStationIdForPosition,
  resolveLineKey,
} from '../subwayMapData';
import { normalizeStationKey, SERVER_KEY_ALIASES } from '@/services/arrival/serverArrivalSource';

describe('subwayMapData', () => {
  describe('Constants', () => {
    it('should have map dimensions', () => {
      expect(MAP_WIDTH).toBe(4900);
      expect(MAP_HEIGHT).toBe(4400);
    });

    it('should have stations data', () => {
      expect(typeof STATIONS).toBe('object');
      expect(Object.keys(STATIONS).length).toBeGreaterThan(0);
    });

    it('should have line colors', () => {
      expect(typeof LINE_COLORS).toBe('object');
      expect(LINE_COLORS['1']).toBeDefined();
      expect(LINE_COLORS['2']).toBeDefined();
    });

    it('should have line stations', () => {
      expect(typeof LINE_STATIONS).toBe('object');
      expect(LINE_STATIONS['1']).toBeDefined();
      expect(Array.isArray(LINE_STATIONS['1'])).toBe(true);
    });
  });

  describe('Station data structure', () => {
    it('should have valid station objects', () => {
      const stationIds = Object.keys(STATIONS);
      expect(stationIds.length).toBeGreaterThan(0);

      const firstStation = STATIONS[stationIds[0]!];
      expect(firstStation).toBeDefined();
      expect(firstStation!.id).toBeDefined();
      expect(firstStation!.name).toBeDefined();
      expect(typeof firstStation!.x).toBe('number');
      expect(typeof firstStation!.y).toBe('number');
      expect(Array.isArray(firstStation!.lines)).toBe(true);
    });

    it('should have Seoul Station', () => {
      const seoul = STATIONS['seoul'];
      expect(seoul).toBeDefined();
      expect(seoul!.name).toBe('서울역');
    });
  });

  describe('generateLinePathData', () => {
    it('should return array of line path data', () => {
      const paths = generateLinePathData();
      expect(Array.isArray(paths)).toBe(true);
      expect(paths.length).toBeGreaterThan(0);
    });

    it('should have valid path structure', () => {
      const paths = generateLinePathData();
      const path = paths[0]!;
      expect(path.lineId).toBeDefined();
      expect(path.color).toBeDefined();
      expect(Array.isArray(path.segments)).toBe(true);
      expect(Array.isArray(path.stations)).toBe(true);
    });

    it('should start each line path with M segment', () => {
      const paths = generateLinePathData();
      paths.forEach(path => {
        if (path.segments.length > 0) {
          expect(path.segments[0]!.type).toBe('M');
        }
      });
    });

    it('should have L segments after first M', () => {
      const paths = generateLinePathData();
      const pathWithMultiple = paths.find(p => p.segments.length > 1);
      expect(pathWithMultiple).toBeDefined();
      if (pathWithMultiple && pathWithMultiple.segments.length > 1) {
        expect(pathWithMultiple.segments[1]!.type).toBe('L');
      }
    });

    it('should close loop for Line 2', () => {
      const paths = generateLinePathData();
      const line2 = paths.find(p => p.lineId === '2');
      if (line2 && line2.segments.length > 2) {
        const lastSegment = line2.segments[line2.segments.length - 1]!;
        const firstSegment = line2.segments[0]!;
        // Last segment should return to first station
        expect(lastSegment.points[0]).toBe(firstSegment.points[0]);
        expect(lastSegment.points[1]).toBe(firstSegment.points[1]);
      }
    });
  });

  describe('getStationByName', () => {
    it('should find station by Korean name', () => {
      const station = getStationByName('서울역');
      expect(station).toBeDefined();
      expect(station!.id).toBe('seoul');
    });

    it('should find station by English name', () => {
      const station = getStationByName('Seoul Station');
      if (station) {
        expect(station.name).toBe('서울역');
      }
    });

    it('should return undefined for unknown name', () => {
      const station = getStationByName('존재하지않는역');
      expect(station).toBeUndefined();
    });
  });

  describe('isTransferStation', () => {
    it('should return true for transfer stations', () => {
      // Find a known transfer station
      const transferStations = Object.values(STATIONS).filter(s => s.lines.length > 1);
      if (transferStations.length > 0) {
        expect(isTransferStation(transferStations[0]!.id)).toBe(true);
      }
    });

    it('should return false for non-transfer stations', () => {
      const nonTransfer = Object.values(STATIONS).find(s => s.lines.length === 1);
      if (nonTransfer) {
        expect(isTransferStation(nonTransfer.id)).toBe(false);
      }
    });

    it('should return false for unknown station', () => {
      expect(isTransferStation('unknown_station')).toBe(false);
    });
  });

  describe('getTransferStations', () => {
    it('should return array of transfer stations', () => {
      const transfers = getTransferStations();
      expect(Array.isArray(transfers)).toBe(true);
    });

    it('should only include multi-line stations', () => {
      const transfers = getTransferStations();
      transfers.forEach(station => {
        expect(station.lines.length).toBeGreaterThan(1);
      });
    });
  });

  describe('getStationById', () => {
    it('should return station for valid ID', () => {
      const station = getStationById('seoul');
      expect(station).toBeDefined();
      expect(station!.name).toBe('서울역');
    });

    it('should return undefined for invalid ID', () => {
      const station = getStationById('invalid_id');
      expect(station).toBeUndefined();
    });
  });

  describe('getLineColor', () => {
    it('should return color for valid line', () => {
      const color = getLineColor('1');
      expect(typeof color).toBe('string');
      expect(color).not.toBe('#888888');
    });

    it('should return fallback color for unknown line', () => {
      const color = getLineColor('unknown');
      expect(color).toBe('#888888');
    });
  });

  describe('getStationsForLine', () => {
    it('should return stations for valid line', () => {
      const stations = getStationsForLine('1');
      expect(Array.isArray(stations)).toBe(true);
      expect(stations.length).toBeGreaterThan(0);
    });

    it('should return empty array for unknown line', () => {
      const stations = getStationsForLine('unknown');
      expect(stations).toEqual([]);
    });

    it('should return valid station objects', () => {
      const stations = getStationsForLine('1');
      if (stations.length > 0) {
        expect(stations[0]!.id).toBeDefined();
        expect(stations[0]!.name).toBeDefined();
        expect(typeof stations[0]!.x).toBe('number');
      }
    });
  });

  describe('LINE_STATIONS nested shape', () => {
    it('LINE_STATIONS[lineId] is an array of subarrays (string[][])', () => {
      const line1 = LINE_STATIONS['1']!;
      expect(Array.isArray(line1)).toBe(true);
      expect(line1.length).toBeGreaterThan(0);
      // Each element is a subarray of station ids
      expect(Array.isArray(line1[0])).toBe(true);
      expect(typeof line1[0]![0]).toBe('string');
    });

    it('lineStationSet returns membership Set for existing line', () => {
      const set1 = lineStationSet('1');
      expect(set1).toBeInstanceOf(Set);
      expect(set1.size).toBeGreaterThan(0);
      // Each member is a station id from line 1's flat union
      const flatLine1 = LINE_STATIONS['1']!.flat();
      flatLine1.forEach(id => expect(set1.has(id)).toBe(true));
    });

    it('lineStationSet returns empty Set for non-existent line', () => {
      const setNone = lineStationSet('nonexistent_line_id_xyz');
      expect(setNone).toBeInstanceOf(Set);
      expect(setNone.size).toBe(0);
    });

    it('getStationsForLine dedupes stations across subarrays', () => {
      // Current data has all single-segment lines, so dedupe is a no-op
      // for now. This test asserts the contract — when branched lines
      // arrive (Task 9 gyeongui), the same test will catch dedupe regressions.
      const stations1 = getStationsForLine('1');
      const ids = stations1.map(s => s.id);
      const uniqIds = new Set(ids);
      expect(ids.length).toBe(uniqIds.size); // no duplicates
    });
  });

  describe('getLineBranches', () => {
    it('returns 3 branches for Line 2 with the circular trunk first', () => {
      const branches = getLineBranches('2');
      expect(branches).toHaveLength(3);
      expect(branches[0]?.isLoop).toBe(true);
      expect(branches[0]?.label).toBe('순환선');
      expect(branches[0]?.stationIds.length).toBeGreaterThan(40);
    });

    it('labels Line 2 branch subarrays as 첫역–끝역', () => {
      const branches = getLineBranches('2');
      expect(branches[1]?.isLoop).toBe(false);
      expect(branches[1]?.label).toBe('성수–신설동');
      expect(branches[2]?.label).toBe('신도림–까치산');
    });

    it('returns a single non-loop branch for single-trunk lines', () => {
      const branches = getLineBranches('9');
      expect(branches).toHaveLength(1);
      expect(branches[0]?.isLoop).toBe(false);
      expect(branches[0]?.label).toContain('–');
    });

    it('returns [] for unknown line ids', () => {
      expect(getLineBranches('nonexistent_line_id_xyz')).toEqual([]);
    });
  });

  describe('resolveLineKey', () => {
    it('passes through ids that are already lines.json keys', () => {
      expect(resolveLineKey('2')).toBe('2');
      expect(resolveLineKey('bundang')).toBe('bundang');
    });

    it('maps stationsDataService Korean line names to lines.json keys', () => {
      // Station.lineId for non-numeric lines is the Seoul API Korean name
      // (convertLineNumToLineId strips only 호선) — every emitted name must
      // resolve to a LINE_STATIONS key or the position screen renders empty.
      expect(resolveLineKey('수인분당선')).toBe('bundang');
      expect(resolveLineKey('신분당선')).toBe('sinbundang');
      expect(resolveLineKey('경의선')).toBe('gyeongui');
      expect(resolveLineKey('경의중앙선')).toBe('gyeongui');
      expect(resolveLineKey('공항철도')).toBe('airport');
      expect(resolveLineKey('경춘선')).toBe('gyeongchun');
      expect(resolveLineKey('경강선')).toBe('gyeonggang');
      expect(resolveLineKey('서해선')).toBe('seohaeline');
      expect(resolveLineKey('김포도시철도')).toBe('gimpo');
      expect(resolveLineKey('신림선')).toBe('sillim');
      expect(resolveLineKey('용인경전철')).toBe('yongin');
      expect(resolveLineKey('우이신설경전철')).toBe('wooyisinseol');
      expect(resolveLineKey('의정부경전철')).toBe('uijeongbu');
      expect(resolveLineKey('인천선')).toBe('incheon1');
      expect(resolveLineKey('인천2')).toBe('incheon2');
      expect(resolveLineKey('GTX-A')).toBe('gtx_a');
    });

    it('resolves every emitted Korean name to a line with stations', () => {
      const emitted = [
        '수인분당선', '신분당선', '경의선', '공항철도', '경춘선', '경강선',
        '서해선', '김포도시철도', '신림선', '용인경전철', '우이신설경전철',
        '의정부경전철', '인천선', '인천2', 'GTX-A',
      ];
      for (const name of emitted) {
        expect(getLineBranches(resolveLineKey(name)).length).toBeGreaterThan(0);
      }
    });

    it('returns unknown ids unchanged', () => {
      expect(resolveLineKey('nonexistent_line_id_xyz')).toBe('nonexistent_line_id_xyz');
    });
  });

  describe('buildStationNameToIdMap', () => {
    it('maps normalized station names to ids for a branch', () => {
      const loop = getLineBranches('2')[0]!;
      const map = buildStationNameToIdMap(loop.stationIds);
      expect(map.get('시청')).toBe('city_hall_1');
      expect(map.get('동대문역사문화공원')).toBeDefined();
    });

    it('joins names with and without 역 suffix to the same id', () => {
      const loop = getLineBranches('2')[0]!;
      const map = buildStationNameToIdMap(loop.stationIds);
      // normalizeStationKey strips a trailing 역 on the lookup side too —
      // callers normalize API statnNm before lookup with the same rule.
      expect(map.get('시청역'.trim().replace(/역$/, ''))).toBe('city_hall_1');
    });

    it('returns an empty map for ids without station metadata', () => {
      const map = buildStationNameToIdMap(['no_such_station_id']);
      expect(map.size).toBe(0);
    });
  });

  describe('resolveStationIdForPosition', () => {
    const rules = { normalizeServerKey: normalizeStationKey, aliases: SERVER_KEY_ALIASES };
    const line7 = getLineBranches('7')[0]!;
    const map7 = buildStationNameToIdMap(line7.stationIds);
    const id7 = (name: string): string | undefined => map7.get(name);

    it('joins parenthesized sub-name statnNm by stripping the parentheses', () => {
      expect(resolveStationIdForPosition('공릉(서울산업대입구)', map7, rules)).toBe(id7('공릉'));
      expect(resolveStationIdForPosition('어린이대공원(세종대)', map7, rules)).toBe(id7('어린이대공원'));
      expect(resolveStationIdForPosition('상도(중앙대앞)', map7, rules)).toBe(id7('상도'));
      expect(resolveStationIdForPosition('군자(능동)', map7, rules)).toBe(id7('군자'));
      expect(id7('공릉')).toBeDefined();
      expect(id7('군자')).toBeDefined();
    });

    it('joins server-key names onto the app station via reverse aliases in the branch', () => {
      expect(resolveStationIdForPosition('총신대입구(이수)', map7, rules)).toBe(id7('이수'));
      expect(resolveStationIdForPosition('뚝섬유원지', map7, rules)).toBe(id7('자양'));
      expect(id7('이수')).toBeDefined();
      expect(id7('자양')).toBeDefined();
    });

    it('keeps the plain 역 suffix join', () => {
      expect(resolveStationIdForPosition(' 공릉역 ', map7, rules)).toBe(id7('공릉'));
    });

    it('prefers a direct match over an alias (line 4 총신대입구)', () => {
      const line4 = getLineBranches('4')[0]!;
      const map4 = buildStationNameToIdMap(line4.stationIds);
      expect(map4.get('총신대입구')).toBeDefined();
      expect(map4.get('이수')).toBeUndefined();
      expect(resolveStationIdForPosition('총신대입구', map4, rules)).toBe(map4.get('총신대입구'));
    });

    it('returns undefined for stations outside the branch map', () => {
      expect(resolveStationIdForPosition('존재하지않는역', map7, rules)).toBeUndefined();
      expect(resolveStationIdForPosition('시청', map7, rules)).toBeUndefined();
    });
  });
});
