/**
 * resolveTravelSign — per-train screen travel direction on the timeline
 * (+1 = toward higher row index = screen down).
 */
import { resolveTravelSign } from '@/screens/station/trainTravelSign';
import { getLineBranches, buildStationNameToIdMap } from '@/utils/subwayMapData';

const indexOf = (lineId: string, name: string): number => {
  const branch = getLineBranches(lineId)[0]!;
  return branch.stationIds.indexOf(buildStationNameToIdMap(branch.stationIds).get(name)!);
};

describe('resolveTravelSign', () => {
  const loop = getLineBranches('2')[0]!;

  it('Line 2 loop 내선(up) travels toward higher index (screen down)', () => {
    expect(indexOf('2', '성수')).toBeGreaterThan(indexOf('2', '왕십리'));
    expect(
      resolveTravelSign({ branch: loop, direction: 'up', currentIndex: indexOf('2', '왕십리'), terminalIndex: indexOf('2', '성수') })
    ).toBe(1);
  });

  it('Line 2 loop 외선(down) travels toward lower index (screen up)', () => {
    expect(
      resolveTravelSign({ branch: loop, direction: 'down', currentIndex: indexOf('2', '왕십리'), terminalIndex: indexOf('2', '성수') })
    ).toBe(-1);
  });

  it('loop ignores the terminal index (circular, comparison is meaningless)', () => {
    expect(resolveTravelSign({ branch: loop, direction: 'up', currentIndex: 20, terminalIndex: 3 })).toBe(1);
    expect(resolveTravelSign({ branch: loop, direction: 'down', currentIndex: 3, terminalIndex: 20 })).toBe(-1);
  });

  describe('non-loop line uses the terminal position on the branch', () => {
    const line3 = getLineBranches('3')[0]!;
    const ids = line3.stationIds;
    const mid = Math.floor(ids.length / 2);

    it('terminal at a lower index → -1 (↑) regardless of direction code', () => {
      expect(resolveTravelSign({ branch: line3, direction: 'down', currentIndex: mid, terminalIndex: 0 })).toBe(-1);
    });

    it('terminal at a higher index → +1 (↓) regardless of direction code', () => {
      expect(resolveTravelSign({ branch: line3, direction: 'up', currentIndex: mid, terminalIndex: ids.length - 1 })).toBe(1);
    });
  });

  describe('fallback (terminal unresolved / same station) keeps the legacy mapping', () => {
    const line3 = getLineBranches('3')[0]!;
    it.each([
      ['up', -1, -1],
      ['down', -1, 1],
      ['up', 5, -1],
      ['down', 5, 1],
    ] as const)('direction %s, terminalIndex %s → %s', (direction, terminalIndex, expected) => {
      expect(resolveTravelSign({ branch: line3, direction, currentIndex: 5, terminalIndex })).toBe(expected);
    });
  });
});
