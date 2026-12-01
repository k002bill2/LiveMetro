/**
 * ArrivalService — server source mode (EXPO_PUBLIC_ARRIVAL_SOURCE=server)
 * Fresh server cache → zero Seoul API calls; anything else → the direct path.
 */

import { AppState, type AppStateStatus } from 'react-native';
import { getDoc, onSnapshot } from 'firebase/firestore';
import { ArrivalService, type ArrivalInfo } from '@/services/arrival/arrivalService';
import { seoulSubwayApi } from '@/services/api/seoulSubwayApi';
import { isUserIdle } from '@/services/activity/userActivity';

jest.mock('@/services/firebase/config', () => ({ firestore: {} }));

// Pin the collector pause window off: these tests run on the real clock and
// would flip to "no direct fallback" between KST 01:00 and 05:30.
jest.mock('@/services/arrival/serverFallbackPolicy', () => ({
  ...jest.requireActual('@/services/arrival/serverFallbackPolicy'),
  isCollectionPausedKst: jest.fn(() => false),
}));

jest.mock('firebase/firestore', () => ({
  doc: jest.fn((_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` })),
  getDoc: jest.fn(),
  onSnapshot: jest.fn(),
}));

// Real conversion functions (convertToAppTrain, resolveRealtimeStationQueryName);
// only the network call is spied per test.
jest.mock('@/services/api/seoulSubwayApi', () => jest.requireActual('@/services/api/seoulSubwayApi'));

let wakeUser: (() => void) | null = null;
jest.mock('@/services/activity/userActivity', () => ({
  isUserIdle: jest.fn(() => false),
  subscribeUserActivity: jest.fn((cb: () => void) => {
    wakeUser = cb;
    return jest.fn();
  }),
}));

const mockGetDoc = getDoc as jest.Mock;
const mockOnSnapshot = onSnapshot as jest.Mock;
const mockIsUserIdle = isUserIdle as jest.Mock;

const PAGING = { beginRow: null, endRow: null, curPage: null, pageRow: null, totalCount: 2, rowNum: 1, selectedCount: 2 };
const ROWS = [
  {
    subwayId: '1002', updnLine: '내선', trainLineNm: '성수행 - 역삼방면', statnId: '1002000222',
    statnNm: '강남', btrainNo: '2234', bstatnNm: '성수', arvlMsg2: '전역 도착', arvlMsg3: '역삼',
    arvlCd: '5', barvlDt: '0', btrainSttus: '일반', recptnDt: '', ordkey: '01000강남0',
  },
  {
    subwayId: '1002', updnLine: '외선', trainLineNm: '신도림행 - 교대방면', statnId: '1002000222',
    statnNm: '강남', btrainNo: '2235', bstatnNm: '신도림', arvlMsg2: '3분 후 (교대)', arvlMsg3: '교대',
    arvlCd: '99', barvlDt: '180', btrainSttus: '일반', recptnDt: '', ordkey: '11003신도림0',
  },
];
const API_ROWS = ROWS.map((r) => ({ ...PAGING, ...r }));

const bucketSnap = (fetchedAt: Date, stations: Record<string, unknown>): unknown => ({
  exists: () => true,
  data: () => ({ schemaVersion: 1, fetchedAt: { toDate: () => fetchedAt }, stations }),
});
const missingSnap = { exists: () => false, data: () => undefined };

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

const stripTime = (info: ArrivalInfo | null): unknown =>
  info && { ...info, lastUpdated: undefined, source: undefined };

describe('ArrivalService (server source)', () => {
  const ORIGINAL = process.env.EXPO_PUBLIC_ARRIVAL_SOURCE;
  let service: ArrivalService;
  let apiSpy: jest.SpyInstance;
  let appStateHandler: ((s: AppStateStatus) => void) | null;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'server';
    service = new ArrivalService();
    apiSpy = jest.spyOn(seoulSubwayApi, 'getRealtimeArrival').mockResolvedValue(API_ROWS as never);
    appStateHandler = null;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, h) => {
      appStateHandler = h as (s: AppStateStatus) => void;
      return { remove: jest.fn() } as never;
    });
    mockIsUserIdle.mockReturnValue(false);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    service.destroy();
    await service.clearCache();
    apiSpy.mockRestore();
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = ORIGINAL;
  });

  it('fresh server data → Seoul API is called 0 times', async () => {
    mockGetDoc.mockResolvedValue(bucketSnap(new Date(), { 강남: ROWS }));
    const info = await service.getArrivals('강남');
    expect(apiSpy).not.toHaveBeenCalled();
    expect(info.arrivals).toHaveLength(2);
    expect(info.source).toBe('api');
  });

  it('stale server data (> 180s) → direct call once', async () => {
    mockGetDoc.mockResolvedValue(bucketSnap(new Date(Date.now() - 181_000), { 강남: ROWS }));
    await service.getArrivals('강남');
    expect(apiSpy).toHaveBeenCalledTimes(1);
  });

  it('no doc / no station key / permission error → direct call', async () => {
    mockGetDoc.mockResolvedValueOnce(missingSnap);
    await service.getArrivals('강남');
    mockGetDoc.mockResolvedValueOnce(bucketSnap(new Date(), { 서울: ROWS }));
    await service.getArrivals('역삼');
    mockGetDoc.mockRejectedValueOnce(Object.assign(new Error('denied'), { code: 'permission-denied' }));
    await service.getArrivals('교대');
    expect(apiSpy).toHaveBeenCalledTimes(3);
  });

  it('server-converted result deep-equals the direct-call result for the same rows', async () => {
    mockGetDoc.mockResolvedValue(bucketSnap(new Date(), { 강남: ROWS }));
    const fromServer = await service.getArrivals('강남');

    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'direct';
    const direct = new ArrivalService();
    await direct.clearCache();
    const fromApi = await direct.getArrivals('강남');
    direct.destroy();

    expect(apiSpy).toHaveBeenCalledTimes(1);
    expect(stripTime(fromServer)).toEqual(stripTime(fromApi));
  });

  it('server-converted lastUpdated is the bucket fetchedAt, not the conversion time', async () => {
    const fetchedAt = new Date(Date.now() - 90_000);
    mockGetDoc.mockResolvedValue(bucketSnap(fetchedAt, { 강남: ROWS }));
    const info = await service.getArrivals('강남');
    expect(apiSpy).not.toHaveBeenCalled();
    expect(info.lastUpdated?.getTime()).toBe(fetchedAt.getTime());
  });

  it('listener-pushed lastUpdated is the bucket fetchedAt', async () => {
    mockOnSnapshot.mockReturnValue(jest.fn());
    mockGetDoc.mockResolvedValue(missingSnap);
    const cb = jest.fn();
    const stop = service.subscribe('강남', cb);
    await flush();
    const fetchedAt = new Date(Date.now() - 120_000);
    const onNext = mockOnSnapshot.mock.calls[0][1] as (s: unknown) => void;
    onNext(bucketSnap(fetchedAt, { 강남: ROWS }));
    const pushed = cb.mock.calls[cb.mock.calls.length - 1][0] as ArrivalInfo;
    expect(pushed.lastUpdated?.getTime()).toBe(fetchedAt.getTime());
    stop();
  });

  it('server rows with recptnDt get the elapsed-seconds correction (barvlDt − age)', async () => {
    // recptnDt is KST wall-clock "YYYY-MM-DD HH:MM:SS", 60s before now.
    const kst = new Date(Date.now() - 60_000 + 9 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
    const row = { ...ROWS[1], recptnDt: kst };
    mockGetDoc.mockResolvedValue(bucketSnap(new Date(), { 강남: [row] }));
    const info = await service.getArrivals('강남');
    expect(apiSpy).not.toHaveBeenCalled();
    const secs = info.arrivals[0]?.arrivalSeconds as number;
    // 180 − 60 (±1s for the second boundary / test runtime)
    expect(secs).toBeGreaterThanOrEqual(118);
    expect(secs).toBeLessThanOrEqual(120);
  });

  it('server ETA (lastUpdated + arrivalSeconds) stays recptnDt + barvlDt across re-conversions', async () => {
    // Field repro 2026-11-30: each re-conversion of the same bucket subtracted
    // (now − recptnDt) on top of the fetchedAt anchor, so the countdown jumped
    // −30s per poll and +71s when the next bucket landed.
    const T0 = Date.UTC(2026, 10, 30, 13, 44, 3);
    const recptnMs = T0 - 20_000;
    const recptnKst = new Date(recptnMs + 9 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
    const row = { ...ROWS[1], barvlDt: '600', recptnDt: recptnKst };
    const expectedEta = recptnMs + 600_000;
    jest.useFakeTimers();
    try {
      jest.setSystemTime(T0);
      mockOnSnapshot.mockReturnValue(jest.fn());
      mockGetDoc.mockResolvedValue(missingSnap);
      const cb = jest.fn();
      const stop = service.subscribe('강남', cb);
      await jest.advanceTimersByTimeAsync(0);
      const onNext = mockOnSnapshot.mock.calls[0][1] as (s: unknown) => void;

      const etas = [30_000, 60_000, 120_000].map((offset) => {
        jest.setSystemTime(T0 + offset);
        onNext(bucketSnap(new Date(T0), { 강남: [row] }));
        const pushed = cb.mock.calls[cb.mock.calls.length - 1][0] as ArrivalInfo;
        const secs = pushed.arrivals[0]?.arrivalSeconds as number;
        return (pushed.lastUpdated?.getTime() ?? 0) + secs * 1000;
      });

      expect(etas).toEqual([expectedEta, expectedEta, expectedEta]);
      stop();
    } finally {
      jest.useRealTimers();
    }
  });

  it('direct mode never touches Firestore', async () => {
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'direct';
    const stop = service.subscribe('강남', jest.fn());
    await flush();
    expect(mockGetDoc).not.toHaveBeenCalled();
    expect(mockOnSnapshot).not.toHaveBeenCalled();
    expect(apiSpy).toHaveBeenCalledTimes(1);
    stop();
  });

  it('subscribe listens to the bucket, pushes fresh snapshots, and releases the listener on unsubscribe', async () => {
    const release = jest.fn();
    mockOnSnapshot.mockReturnValue(release);
    mockGetDoc.mockResolvedValue(missingSnap);
    const cb = jest.fn();

    const stop = service.subscribe('강남', cb);
    await flush();
    expect(mockOnSnapshot).toHaveBeenCalledTimes(1);
    const onNext = mockOnSnapshot.mock.calls[0][1] as (s: unknown) => void;
    onNext(bucketSnap(new Date(), { 강남: ROWS }));
    const pushed = cb.mock.calls[cb.mock.calls.length - 1][0] as ArrivalInfo;
    expect(pushed.arrivals).toHaveLength(2);

    stop();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('background pause releases the listener; foreground resubscribes', async () => {
    const release = jest.fn();
    mockOnSnapshot.mockReturnValue(release);
    mockGetDoc.mockResolvedValue(bucketSnap(new Date(), { 강남: ROWS }));
    const stop = service.subscribe('강남', jest.fn());
    await flush();
    expect(mockOnSnapshot).toHaveBeenCalledTimes(1);

    appStateHandler?.('background');
    expect(release).toHaveBeenCalledTimes(1);
    appStateHandler?.('active');
    expect(mockOnSnapshot).toHaveBeenCalledTimes(2);
    await flush();
    expect(apiSpy).not.toHaveBeenCalled();
    stop();
  });

  it('keepPollingInBackground keeps the listener while backgrounded', async () => {
    const release = jest.fn();
    mockOnSnapshot.mockReturnValue(release);
    mockGetDoc.mockResolvedValue(bucketSnap(new Date(), { 강남: ROWS }));
    const stop = service.subscribe('강남', jest.fn(), undefined, { keepPollingInBackground: true });
    await flush();
    appStateHandler?.('background');
    expect(release).not.toHaveBeenCalled();
    stop();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('listener error drops the registration; the next poll tick resubscribes once, direct fallback in between', async () => {
    jest.useFakeTimers();
    try {
      const release1 = jest.fn();
      const release2 = jest.fn();
      mockOnSnapshot.mockReturnValueOnce(release1).mockReturnValueOnce(release2);
      mockGetDoc.mockResolvedValue(missingSnap);
      const stop = service.subscribe('강남', jest.fn());
      await jest.advanceTimersByTimeAsync(0);
      expect(mockOnSnapshot).toHaveBeenCalledTimes(1);
      expect(apiSpy).toHaveBeenCalledTimes(1);

      const onError = mockOnSnapshot.mock.calls[0][2] as (e: Error) => void;
      onError(Object.assign(new Error('unavailable'), { code: 'unavailable' }));
      expect(mockOnSnapshot).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(30_000);
      expect(mockOnSnapshot).toHaveBeenCalledTimes(2);
      expect(apiSpy).toHaveBeenCalledTimes(2);

      await jest.advanceTimersByTimeAsync(30_000);
      expect(mockOnSnapshot).toHaveBeenCalledTimes(2);

      stop();
      expect(release1).toHaveBeenCalledTimes(1);
      expect(release2).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('fetch path: server conversion throwing falls back to the direct call once', async () => {
    mockGetDoc.mockResolvedValue(bucketSnap(new Date(), { 강남: ROWS }));
    const convertSpy = jest.spyOn(seoulSubwayApi, 'convertToAppTrain').mockImplementationOnce(() => {
      throw new TypeError('boom');
    });
    try {
      const info = await service.getArrivals('강남');
      expect(apiSpy).toHaveBeenCalledTimes(1);
      expect(info.arrivals).toHaveLength(2);
    } finally {
      convertSpy.mockRestore();
    }
  });

  it('listener: a snapshot whose conversion throws does not throw, and the next poll goes direct', async () => {
    jest.useFakeTimers();
    const convertSpy = jest.spyOn(seoulSubwayApi, 'convertToAppTrain');
    try {
      mockOnSnapshot.mockReturnValue(jest.fn());
      mockGetDoc.mockResolvedValue(missingSnap);
      const stop = service.subscribe('강남', jest.fn());
      await jest.advanceTimersByTimeAsync(0);
      expect(apiSpy).toHaveBeenCalledTimes(1);

      convertSpy.mockImplementationOnce(() => {
        throw new TypeError('boom');
      });
      const onNext = mockOnSnapshot.mock.calls[0][1] as (s: unknown) => void;
      expect(() => onNext(bucketSnap(new Date(), { 강남: ROWS }))).not.toThrow();

      await jest.advanceTimersByTimeAsync(30_000);
      expect(apiSpy).toHaveBeenCalledTimes(2);
      stop();
    } finally {
      convertSpy.mockRestore();
      jest.useRealTimers();
    }
  });

  it('onSnapshot calling onError synchronously does not throw; the next tick resubscribes', async () => {
    jest.useFakeTimers();
    try {
      const release1 = jest.fn();
      const release2 = jest.fn();
      mockOnSnapshot
        .mockImplementationOnce((_ref: unknown, _next: unknown, onError: (e: Error) => void) => {
          onError(new Error('unavailable'));
          return release1;
        })
        .mockReturnValueOnce(release2);
      mockGetDoc.mockResolvedValue(missingSnap);
      let stop: () => void = () => undefined;
      expect(() => {
        stop = service.subscribe('강남', jest.fn());
      }).not.toThrow();
      await jest.advanceTimersByTimeAsync(0);
      expect(mockOnSnapshot).toHaveBeenCalledTimes(1);
      expect(release1).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(30_000);
      expect(mockOnSnapshot).toHaveBeenCalledTimes(2);
      stop();
      expect(release2).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('idle tick releases the listener; user wake resubscribes', async () => {
    jest.useFakeTimers();
    try {
      const release = jest.fn();
      mockOnSnapshot.mockReturnValue(release);
      mockGetDoc.mockResolvedValue(bucketSnap(new Date(), { 강남: ROWS }));
      const stop = service.subscribe('강남', jest.fn());
      expect(mockOnSnapshot).toHaveBeenCalledTimes(1);

      mockIsUserIdle.mockReturnValue(true);
      await jest.advanceTimersByTimeAsync(30_000);
      expect(release).toHaveBeenCalledTimes(1);

      mockIsUserIdle.mockReturnValue(false);
      wakeUser?.();
      expect(mockOnSnapshot).toHaveBeenCalledTimes(2);
      await jest.advanceTimersByTimeAsync(0);
      expect(apiSpy).not.toHaveBeenCalled();
      stop();
    } finally {
      jest.useRealTimers();
    }
  });
});
