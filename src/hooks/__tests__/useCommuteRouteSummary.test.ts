/**
 * useCommuteRouteSummary tests — derives transfer/station/fare facts
 * for HomeScreen's CommuteRouteCard.
 *
 * The hook is pure given station IDs; tests pin the routeService /
 * fareService surface to verify both happy path and the four
 * graceful-fail modes (missing id, equal ids, null route, throw).
 */
import { renderHook } from '@testing-library/react-native';
import { fareService, getDiverseRoutes } from '@services/route';
import { routeVia } from '@services/route/routeVia';
import { getLineName } from '@/models/route';
import { resolveInternalStationId } from '@utils/stationIdResolver';
import { useCommuteRouteSummary } from '../useCommuteRouteSummary';

jest.mock('@services/route', () => ({
  fareService: {
    calculateFare: jest.fn(),
  },
  getDiverseRoutes: jest.fn(),
}));

// selectCommuteRoute's no-via branch calls getFastestRoute, whose contract
// (same Route as getDiverseRoutes[0]) is pinned by fastestRoute.integration /
// selectCommuteRoute.integration — so it delegates to the mocked seam above.
jest.mock('@services/route/kShortestPath', () => ({
  getFastestRoute: (from: string, to: string) =>
    jest.requireMock('@services/route').getDiverseRoutes(from, to)?.[0] ?? null,
}));

jest.mock('@services/route/routeVia', () => ({ routeVia: jest.fn() }));

// resolver is exercised by its own unit tests (stationIdResolver.test.ts).
// Mock it as identity here so this file can verify the hook's contract
// without coupling to which fixture slugs happen to exist in stations.json.
jest.mock('@utils/stationIdResolver', () => ({
  resolveInternalStationId: jest.fn((id?: string | null) => id ?? null),
}));

const mockedDiverse = getDiverseRoutes as jest.Mock;
const mockedRouteVia = routeVia as jest.Mock;
const mockedFare = fareService.calculateFare as jest.Mock;
const mockedResolve = resolveInternalStationId as jest.Mock;

describe('useCommuteRouteSummary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // clearAllMocks wipes the factory-set implementation; restore the
    // default identity mapping so tests that don't customize resolver
    // behavior still see slug pass-through.
    mockedResolve.mockImplementation((id?: string | null) => id ?? null);
  });

  it('returns ready=false when fromStationId is missing', () => {
    const { result } = renderHook(() =>
      useCommuteRouteSummary(undefined, 'gangnam'),
    );
    expect(result.current).toEqual({ ready: false });
    expect(mockedDiverse).not.toHaveBeenCalled();
  });

  it('returns ready=false when toStationId is missing', () => {
    const { result } = renderHook(() =>
      useCommuteRouteSummary('hongdae', undefined),
    );
    expect(result.current).toEqual({ ready: false });
    expect(mockedDiverse).not.toHaveBeenCalled();
  });

  it('returns ready=false when from and to are equal (no journey)', () => {
    const { result } = renderHook(() =>
      useCommuteRouteSummary('hongdae', 'hongdae'),
    );
    expect(result.current).toEqual({ ready: false });
    expect(mockedDiverse).not.toHaveBeenCalled();
  });

  it('returns ready=false when getDiverseRoutes finds no path', () => {
    mockedDiverse.mockReturnValue([]);
    const { result } = renderHook(() =>
      useCommuteRouteSummary('hongdae', 'gangnam'),
    );
    expect(result.current).toEqual({ ready: false });
    expect(mockedFare).not.toHaveBeenCalled();
  });

  it('returns ready=false when calculation throws', () => {
    mockedDiverse.mockImplementation(() => {
      throw new Error('boom');
    });
    const { result } = renderHook(() =>
      useCommuteRouteSummary('hongdae', 'gangnam'),
    );
    expect(result.current).toEqual({ ready: false });
  });

  it('counts non-transfer segments as stationCount and computes fare', () => {
    mockedDiverse.mockReturnValue([
      {
        segments: [
          { isTransfer: false, lineId: '2' }, // station ride 1 (first boarded line)
          { isTransfer: false, lineId: '2' }, // station ride 2
          { isTransfer: true, lineId: '3' },  // transfer leg — excluded
          { isTransfer: false, lineId: '3' }, // station ride 3
        ],
        totalMinutes: 28,
        transferCount: 1,
        lineIds: ['2', '3'],
      },
    ]);
    mockedFare.mockReturnValue({ totalFare: 1450 });

    const { result } = renderHook(() =>
      useCommuteRouteSummary('hongdae', 'gangnam'),
    );

    expect(result.current).toEqual({
      transferCount: 1,
      stationCount: 3,
      fareKrw: 1450,
      rideMinutes: 28,
      lineId: '2',
      legs: expect.any(Array),
      ready: true,
    });
    expect(mockedFare).toHaveBeenCalledWith(3);
  });

  it('uses routeVia (constrained) when a via transfer id is provided', () => {
    mockedRouteVia.mockReturnValue({
      segments: [
        { isTransfer: false, lineId: '1' },
        { isTransfer: true, lineId: '2' },
        { isTransfer: false, lineId: '2' },
      ],
      totalMinutes: 40,
      transferCount: 1,
      lineIds: ['1', '2'],
    });
    mockedFare.mockReturnValue({ totalFare: 1500 });

    const { result } = renderHook(() =>
      useCommuteRouteSummary('singil', 'seolleung', 'sindorim'),
    );

    // via path bypasses the global-fastest getDiverseRoutes entirely.
    expect(mockedRouteVia).toHaveBeenCalledWith('singil', 'sindorim', 'seolleung');
    expect(mockedDiverse).not.toHaveBeenCalled();
    expect(result.current.transferCount).toBe(1);
    expect(result.current.lineId).toBe('1');
    expect(result.current.ready).toBe(true);
  });

  it('exposes the first non-transfer segment lineId (not a transfer leg line)', () => {
    mockedDiverse.mockReturnValue([
      {
        segments: [
          { isTransfer: false, lineId: '1' }, // first boarded line
          { isTransfer: true, lineId: '9' },  // transfer leg
          { isTransfer: false, lineId: '9' },
        ],
        totalMinutes: 30,
        transferCount: 1,
        lineIds: ['1', '9'],
      },
    ]);
    mockedFare.mockReturnValue({ totalFare: 1450 });

    const { result } = renderHook(() =>
      useCommuteRouteSummary('singil', 'seolleung'),
    );

    expect(result.current.lineId).toBe('1');
  });

  it('memoizes by station id pair (same inputs → no re-call)', () => {
    mockedDiverse.mockReturnValue([
      {
        segments: [{ isTransfer: false }],
        totalMinutes: 5,
        transferCount: 0,
        lineIds: ['2'],
      },
    ]);
    mockedFare.mockReturnValue({ totalFare: 1370 });

    const { result, rerender } = renderHook(
      ({ from, to }: { from: string; to: string }) =>
        useCommuteRouteSummary(from, to),
      { initialProps: { from: 'hongdae', to: 'gangnam' } },
    );
    const first = result.current;
    rerender({ from: 'hongdae', to: 'gangnam' });
    // useMemo same identity preserved across rerenders with same deps
    expect(result.current).toBe(first);
    expect(mockedDiverse).toHaveBeenCalledTimes(1);
  });

  it('normalizes external station_cd to internal slug before route lookup', () => {
    // Caller passes Seoul Metro station_cd ("3762", "0220") — what onboarding
    // actually persists. resolver swaps to slugs before getDiverseRoutes runs.
    mockedResolve.mockImplementation((id?: string | null) => {
      if (id === '3762') return 's_ec82b0ea';
      if (id === '0220') return 'seolleung';
      return id ?? null;
    });
    mockedDiverse.mockReturnValue([
      {
        segments: [{ isTransfer: false }],
        totalMinutes: 5,
        transferCount: 0,
        lineIds: ['7'],
      },
    ]);
    mockedFare.mockReturnValue({ totalFare: 1450 });

    renderHook(() => useCommuteRouteSummary('3762', '0220'));

    expect(mockedDiverse).toHaveBeenCalledWith('s_ec82b0ea', 'seolleung');
  });

  it('returns ready=false when resolver cannot map an id', () => {
    mockedResolve.mockReturnValue(null);
    const { result } = renderHook(() =>
      useCommuteRouteSummary('99999', '0220'),
    );
    expect(result.current).toEqual({ ready: false });
    expect(mockedDiverse).not.toHaveBeenCalled();
  });

  it('recomputes when station id pair changes', () => {
    mockedDiverse.mockReturnValue([
      {
        segments: [{ isTransfer: false }],
        totalMinutes: 5,
        transferCount: 0,
        lineIds: ['2'],
      },
    ]);
    mockedFare.mockReturnValue({ totalFare: 1370 });

    const { rerender } = renderHook(
      ({ from, to }: { from: string; to: string }) =>
        useCommuteRouteSummary(from, to),
      { initialProps: { from: 'hongdae', to: 'gangnam' } },
    );
    rerender({ from: 'hongdae', to: 'jamsil' });
    expect(mockedDiverse).toHaveBeenCalledTimes(2);
  });
describe('legs (display-only derivation of route.segments)', () => {
    const seg = (
      from: string,
      to: string,
      lineId: string,
      minutes: number,
      isTransfer = false,
    ) => ({
      fromStationId: from,
      fromStationName: from,
      toStationId: to,
      toStationName: to,
      lineId,
      lineName: getLineName(lineId),
      estimatedMinutes: minutes,
      isTransfer,
    });

    it('groups consecutive rides per line and splits on transfer segments', () => {
      mockedDiverse.mockReturnValue([
        {
          segments: [
            seg('홍대입구', '신촌', '2', 2),
            seg('신촌', '교대', '2', 22),
            seg('교대', '교대', '3', 4, true),
            seg('교대', '양재', '3', 2),
            seg('양재', '양재', 'sinbundang', 5, true),
            seg('양재', '양재시민의숲', 'sinbundang', 3),
            seg('양재시민의숲', '판교', 'sinbundang', 10),
          ],
          totalMinutes: 48,
          transferCount: 2,
          lineIds: ['2', '3', 'sinbundang'],
        },
      ]);
      mockedFare.mockReturnValue({ totalFare: 1900 });

      const { result } = renderHook(() => useCommuteRouteSummary('a', 'b'));

      expect(result.current.legs).toEqual([
        { lineId: '2', lineName: '2호선', fromStationName: '홍대입구', toStationName: '교대', stationCount: 2, minutes: 24 },
        { lineId: '3', lineName: '3호선', fromStationName: '교대', toStationName: '양재', stationCount: 1, minutes: 2 },
        { lineId: 'sinbundang', lineName: '신분당선', fromStationName: '양재', toStationName: '판교', stationCount: 2, minutes: 13 },
      ]);
    });

    it('starts a new leg on a line change even without a transfer segment', () => {
      mockedDiverse.mockReturnValue([
        {
          segments: [seg('A', 'B', '1', 3), seg('B', 'C', '4', 5)],
          totalMinutes: 8,
          transferCount: 1,
          lineIds: ['1', '4'],
        },
      ]);
      mockedFare.mockReturnValue({ totalFare: 1400 });

      const { result } = renderHook(() => useCommuteRouteSummary('a', 'b'));

      expect(result.current.legs?.map((l) => l.lineId)).toEqual(['1', '4']);
    });

    it('ignores leading/trailing transfer segments', () => {
      mockedDiverse.mockReturnValue([
        {
          segments: [seg('A', 'A', '2', 3, true), seg('A', 'B', '2', 4), seg('B', 'B', '5', 3, true)],
          totalMinutes: 10,
          transferCount: 0,
          lineIds: ['2'],
        },
      ]);
      mockedFare.mockReturnValue({ totalFare: 1400 });

      const { result } = renderHook(() => useCommuteRouteSummary('a', 'b'));

      expect(result.current.legs).toHaveLength(1);
      expect(result.current.legs?.[0]).toMatchObject({ lineId: '2', stationCount: 1, minutes: 4 });
    });
  });
});
