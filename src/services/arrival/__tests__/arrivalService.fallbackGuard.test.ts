/**
 * ArrivalService — server-mode fallback guard (fix-server-mode-fallback-guard).
 * Collection pause window → no direct call; fresh bucket without the station
 * key → direct once, empty result suppresses the station for 6h.
 */
import { AppState } from 'react-native';
import { getDoc } from 'firebase/firestore';
import { ArrivalService } from '@/services/arrival/arrivalService';
import { seoulSubwayApi } from '@/services/api/seoulSubwayApi';

jest.mock('@/services/firebase/config', () => ({ firestore: {} }));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn((_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` })),
  getDoc: jest.fn(),
  onSnapshot: jest.fn(),
}));
jest.mock('@/services/api/seoulSubwayApi', () => jest.requireActual('@/services/api/seoulSubwayApi'));
jest.mock('@/services/activity/userActivity', () => ({
  isUserIdle: jest.fn(() => false),
  subscribeUserActivity: jest.fn(() => jest.fn()),
}));

const mockGetDoc = getDoc as jest.Mock;

const ROW = {
  subwayId: '1002', updnLine: '외선', trainLineNm: '신도림행 - 교대방면', statnId: '1002000222',
  statnNm: '강남', btrainNo: '2235', bstatnNm: '신도림', arvlMsg2: '3분 후 (교대)', arvlMsg3: '교대',
  arvlCd: '99', barvlDt: '180', btrainSttus: '일반', recptnDt: '', ordkey: '11003신도림0',
};

const kst = (h: number, m: number): number => Date.UTC(2026, 11, 2, h - 9, m);
const HOUR = 60 * 60 * 1000;

/** Bucket doc whose fetchedAt is "now" (fake clock) at read time. */
const freshBucket = (stations: Record<string, unknown>): (() => Promise<unknown>) => async () => ({
  exists: () => true,
  data: () => ({ schemaVersion: 1, fetchedAt: { toDate: () => new Date(Date.now()) }, stations }),
});
const staleBucket = (stations: Record<string, unknown>): (() => Promise<unknown>) => async () => ({
  exists: () => true,
  data: () => ({ schemaVersion: 1, fetchedAt: { toDate: () => new Date(Date.now() - 10 * 60_000) }, stations }),
});

describe('ArrivalService server-mode fallback guard', () => {
  const ORIGINAL = process.env.EXPO_PUBLIC_ARRIVAL_SOURCE;
  let service: ArrivalService;
  let apiSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'server';
    jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }) as never);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    service = new ArrivalService();
    apiSpy = jest.spyOn(seoulSubwayApi, 'getRealtimeArrival').mockResolvedValue([]);
  });

  afterEach(async () => {
    service.destroy();
    await service.clearCache();
    apiSpy.mockRestore();
    jest.useRealTimers();
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = ORIGINAL;
  });

  it('KST 02:00 + server null → 0 direct calls, empty arrivals, no error', async () => {
    jest.setSystemTime(kst(2, 0));
    mockGetDoc.mockResolvedValue({ exists: () => false, data: () => undefined });
    const info = await service.getArrivals('강남', { throwOnError: true });
    expect(apiSpy).not.toHaveBeenCalled();
    expect(info.arrivals).toEqual([]);
  });

  it('KST 02:00 pause-window empty result → lastUpdated null (no refresh time to show)', async () => {
    jest.setSystemTime(kst(2, 0));
    mockGetDoc.mockResolvedValue({ exists: () => false, data: () => undefined });
    const info = await service.getArrivals('강남', { throwOnError: true });
    expect(info.lastUpdated).toBeNull();
  });

  it('KST 12:00 fresh server rows → lastUpdated stays the bucket fetchedAt', async () => {
    jest.setSystemTime(kst(12, 0));
    mockGetDoc.mockImplementation(freshBucket({ 강남: [ROW] }));
    const info = await service.getArrivals('강남');
    expect(apiSpy).not.toHaveBeenCalled();
    expect(info.lastUpdated?.getTime()).toBe(kst(12, 0));
  });

  it('daytime station-missing suppression → empty result keeps a lastUpdated', async () => {
    jest.setSystemTime(kst(12, 0));
    mockGetDoc.mockImplementation(freshBucket({ 서울: [ROW] }));
    await service.getArrivals('강남');
    jest.setSystemTime(Date.now() + HOUR);
    const info = await service.getArrivals('강남');
    expect(apiSpy).toHaveBeenCalledTimes(1);
    expect(info.lastUpdated).toBeInstanceOf(Date);
  });

  it.each([
    ['00:59', 0, 59, 1],
    ['01:00', 1, 0, 0],
    ['05:29', 5, 29, 0],
    ['05:30', 5, 30, 1],
  ])('boundary KST %s + stale server → %i direct calls', async (_l, h, m, calls) => {
    jest.setSystemTime(kst(h, m));
    mockGetDoc.mockImplementation(staleBucket({ 강남: [ROW] }));
    await service.getArrivals('강남');
    expect(apiSpy).toHaveBeenCalledTimes(calls);
  });

  it('KST 12:00 + stale server → direct call once (collector outage fallback kept)', async () => {
    jest.setSystemTime(kst(12, 0));
    mockGetDoc.mockImplementation(staleBucket({ 강남: [ROW] }));
    await service.getArrivals('강남');
    expect(apiSpy).toHaveBeenCalledTimes(1);
  });

  it('direct mode + KST 02:00 → direct call as before', async () => {
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'direct';
    jest.setSystemTime(kst(2, 0));
    await service.getArrivals('강남');
    expect(apiSpy).toHaveBeenCalledTimes(1);
    expect(mockGetDoc).not.toHaveBeenCalled();
  });

  it('fresh bucket without the station key + empty direct result → suppressed for 6h', async () => {
    jest.setSystemTime(kst(12, 0));
    mockGetDoc.mockImplementation(freshBucket({ 서울: [ROW] }));
    await service.getArrivals('강남');
    expect(apiSpy).toHaveBeenCalledTimes(1);

    for (let i = 0; i < 5; i++) {
      jest.setSystemTime(Date.now() + HOUR);
      const info = await service.getArrivals('강남');
      expect(info.arrivals).toEqual([]);
    }
    jest.setSystemTime(kst(12, 0) + 6 * HOUR - 1);
    await service.getArrivals('강남');
    expect(apiSpy).toHaveBeenCalledTimes(1);

    jest.setSystemTime(kst(12, 0) + 6 * HOUR);
    await service.getArrivals('강남');
    expect(apiSpy).toHaveBeenCalledTimes(2);
  });

  it('fresh bucket without the station key + direct rows → next poll calls direct again', async () => {
    jest.setSystemTime(kst(12, 0));
    apiSpy.mockResolvedValue([ROW] as never);
    mockGetDoc.mockImplementation(freshBucket({ 서울: [ROW] }));
    const first = await service.getArrivals('강남');
    expect(first.arrivals).toHaveLength(1);
    jest.setSystemTime(Date.now() + 31_000);
    await service.getArrivals('강남');
    expect(apiSpy).toHaveBeenCalledTimes(2);
  });

  it('stale bucket (not key-missing) + empty direct result → no suppression', async () => {
    jest.setSystemTime(kst(12, 0));
    mockGetDoc.mockImplementation(staleBucket({ 서울: [ROW] }));
    await service.getArrivals('강남');
    jest.setSystemTime(Date.now() + 31_000);
    await service.getArrivals('강남');
    expect(apiSpy).toHaveBeenCalledTimes(2);
  });
});
