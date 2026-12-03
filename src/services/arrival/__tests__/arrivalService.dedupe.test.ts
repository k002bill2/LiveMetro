/**
 * ArrivalService — server mode dedupe (arrival-dedupe).
 * Identical server content must not re-write the cache or re-notify, and a
 * fresh live snapshot makes the 30s tick a no-op (no fetch, no notify).
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { getDoc, onSnapshot } from 'firebase/firestore';
import { ArrivalService, type ArrivalInfo } from '@/services/arrival/arrivalService';
import { seoulSubwayApi } from '@/services/api/seoulSubwayApi';

jest.mock('@/services/firebase/config', () => ({ firestore: {} }));

// Pin the collector pause window off (real-clock KST 01:00–05:30 flake).
jest.mock('@/services/arrival/serverFallbackPolicy', () => ({
  ...jest.requireActual('@/services/arrival/serverFallbackPolicy'),
  isCollectionPausedKst: jest.fn(() => false),
}));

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
const mockOnSnapshot = onSnapshot as jest.Mock;

const T0 = Date.UTC(2026, 11, 3, 0, 0, 0);
const kst = (ms: number): string =>
  new Date(ms + 9 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');

// Rows carry recptnDt (as the real API does), so a re-write of the same rows
// with a later fetchedAt keeps the absolute ETA (recptnDt + barvlDt) fixed.
const rowsWith = (barvlDt: string): Record<string, string>[] => [
  {
    subwayId: '1002', updnLine: '외선', trainLineNm: '신도림행 - 교대방면', statnId: '1002000222',
    statnNm: '강남', btrainNo: '2235', bstatnNm: '신도림', arvlMsg2: '10분 후 (교대)', arvlMsg3: '교대',
    arvlCd: '99', barvlDt, btrainSttus: '일반', recptnDt: kst(T0 - 20_000), ordkey: '11003신도림0',
  },
];
const ROWS = rowsWith('600');

const bucketSnap = (fetchedAtMs: number, stations: Record<string, unknown>): unknown => ({
  exists: () => true,
  data: () => ({ schemaVersion: 1, fetchedAt: { toDate: () => new Date(fetchedAtMs) }, stations }),
});
const missingSnap = { exists: () => false, data: () => undefined };

describe('ArrivalService (server source) — dedupe', () => {
  const ORIGINAL = process.env.EXPO_PUBLIC_ARRIVAL_SOURCE;
  let service: ArrivalService;
  let apiSpy: jest.SpyInstance;
  let setItemSpy: jest.SpyInstance;

  const pushSnapshot = (snap: unknown, call = 0): void => {
    const onNext = mockOnSnapshot.mock.calls[call][1] as (s: unknown) => void;
    onNext(snap);
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'server';
    service = new ArrivalService();
    apiSpy = jest.spyOn(seoulSubwayApi, 'getRealtimeArrival').mockResolvedValue([] as never);
    // Never restored: restoring the AsyncStorage spy resets the mock store.
    setItemSpy = jest.spyOn(AsyncStorage, 'setItem');
    jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }) as never);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockOnSnapshot.mockReturnValue(jest.fn());
  });

  afterEach(async () => {
    service.destroy();
    jest.useRealTimers();
    await service.clearCache();
    apiSpy.mockRestore();
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = ORIGINAL;
  });

  it('same server content twice → one cache write, one callback', async () => {
    mockGetDoc.mockResolvedValue(missingSnap);
    const cb = jest.fn();
    const stop = service.subscribe('강남', cb);
    await jest.advanceTimersByTimeAsync(0);
    const baseCalls = cb.mock.calls.length;
    const baseWrites = setItemSpy.mock.calls.length;

    pushSnapshot(bucketSnap(T0, { 강남: ROWS }));
    await jest.advanceTimersByTimeAsync(0);
    pushSnapshot(bucketSnap(T0, { 강남: ROWS }));
    await jest.advanceTimersByTimeAsync(0);

    expect(cb.mock.calls.length - baseCalls).toBe(1);
    expect(setItemSpy.mock.calls.length - baseWrites).toBe(1);
    stop();
  });

  it('a re-write differing only in fetchedAt (same ETA) does not re-notify', async () => {
    mockGetDoc.mockResolvedValue(missingSnap);
    const cb = jest.fn();
    const stop = service.subscribe('강남', cb);
    await jest.advanceTimersByTimeAsync(0);
    pushSnapshot(bucketSnap(T0, { 강남: ROWS }));
    const baseCalls = cb.mock.calls.length;

    jest.setSystemTime(T0 + 30_000);
    pushSnapshot(bucketSnap(T0 + 30_000, { 강남: ROWS }));
    await jest.advanceTimersByTimeAsync(0);

    expect(cb.mock.calls.length).toBe(baseCalls);
    stop();
  });

  it('fresh live snapshot: 10 poll ticks → 0 callbacks, 0 direct calls', async () => {
    mockGetDoc.mockResolvedValue(bucketSnap(T0, { 강남: ROWS }));
    const cb = jest.fn();
    const stop = service.subscribe('강남', cb);
    await jest.advanceTimersByTimeAsync(0);
    pushSnapshot(bucketSnap(T0, { 강남: ROWS }));
    await jest.advanceTimersByTimeAsync(0);
    const baseCalls = cb.mock.calls.length;
    expect(apiSpy).not.toHaveBeenCalled();

    for (let i = 1; i <= 10; i++) {
      await jest.advanceTimersByTimeAsync(30_000);
      // The collector re-writes identical content each run (fresh fetchedAt).
      pushSnapshot(bucketSnap(T0 + i * 30_000, { 강남: ROWS }));
    }
    await jest.advanceTimersByTimeAsync(0);

    expect(cb.mock.calls.length).toBe(baseCalls);
    expect(apiSpy).not.toHaveBeenCalled();
    stop();
  });

  it('stale snapshot: the tick still falls back to the direct call', async () => {
    mockGetDoc.mockResolvedValue(bucketSnap(T0, { 강남: ROWS }));
    const stop = service.subscribe('강남', jest.fn());
    await jest.advanceTimersByTimeAsync(0);
    pushSnapshot(bucketSnap(T0, { 강남: ROWS }));

    await jest.advanceTimersByTimeAsync(180_000);
    expect(apiSpy).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(30_000);
    expect(apiSpy).toHaveBeenCalledTimes(1);
    stop();
  });

  it('changed content is delivered immediately, once', async () => {
    mockGetDoc.mockResolvedValue(missingSnap);
    const cb = jest.fn();
    const stop = service.subscribe('강남', cb);
    await jest.advanceTimersByTimeAsync(0);
    pushSnapshot(bucketSnap(T0, { 강남: ROWS }));
    const baseCalls = cb.mock.calls.length;

    pushSnapshot(bucketSnap(T0, { 강남: rowsWith('540') }));

    expect(cb.mock.calls.length - baseCalls).toBe(1);
    const pushed = cb.mock.calls[cb.mock.calls.length - 1][0] as ArrivalInfo;
    expect(pushed.arrivals[0]?.arrivalSeconds).toBe(540 - 20);
    stop();
  });

  it('after unsubscribe, a re-subscriber gets the first result again', async () => {
    mockGetDoc.mockResolvedValue(missingSnap);
    const stop1 = service.subscribe('강남', jest.fn());
    await jest.advanceTimersByTimeAsync(0);
    pushSnapshot(bucketSnap(T0, { 강남: ROWS }));
    stop1();

    const cb2 = jest.fn();
    const stop2 = service.subscribe('강남', cb2);
    await jest.advanceTimersByTimeAsync(0);
    pushSnapshot(bucketSnap(T0, { 강남: ROWS }), mockOnSnapshot.mock.calls.length - 1);
    await jest.advanceTimersByTimeAsync(0);

    const withRows = cb2.mock.calls.filter(([info]) => (info as ArrivalInfo | null)?.arrivals.length);
    expect(withRows.length).toBeGreaterThanOrEqual(1);
    stop2();
  });

  it('a late second subscriber gets data even after the cache TTL lapsed', async () => {
    mockGetDoc.mockResolvedValue(bucketSnap(T0, { 강남: ROWS }));
    const stop1 = service.subscribe('강남', jest.fn());
    await jest.advanceTimersByTimeAsync(0);
    pushSnapshot(bucketSnap(T0, { 강남: ROWS }));
    for (let i = 1; i <= 3; i++) {
      await jest.advanceTimersByTimeAsync(30_000);
      pushSnapshot(bucketSnap(T0 + i * 30_000, { 강남: ROWS }));
    }

    const cb2 = jest.fn();
    const stop2 = service.subscribe('강남', cb2);
    await jest.advanceTimersByTimeAsync(0);

    expect(cb2).toHaveBeenCalledTimes(1);
    expect((cb2.mock.calls[0][0] as ArrivalInfo).arrivals).toHaveLength(1);
    stop2();
    stop1();
  });

  it('an error notify clears the fingerprint: the same content after it is delivered', async () => {
    mockGetDoc.mockResolvedValue(missingSnap);
    const cb = jest.fn();
    const stop = service.subscribe('강남', cb, undefined, { throwOnError: true });
    await jest.advanceTimersByTimeAsync(0);
    pushSnapshot(bucketSnap(T0, { 강남: ROWS }));
    // Snapshot goes stale → tick goes direct → direct fails → error notify.
    apiSpy.mockRejectedValue(new Error('network'));
    await jest.advanceTimersByTimeAsync(210_000);
    expect(cb.mock.calls.some(([, err]) => err instanceof Error)).toBe(true);
    const baseCalls = cb.mock.calls.length;

    jest.setSystemTime(T0 + 210_000);
    pushSnapshot(bucketSnap(T0 + 210_000, { 강남: ROWS }));
    expect(cb.mock.calls.length - baseCalls).toBe(1);
    stop();
  });
  it('fetchedAt with a ms remainder ≥ 500 (same ETA) does not re-notify', async () => {
    mockGetDoc.mockResolvedValue(missingSnap);
    const cb = jest.fn();
    const stop = service.subscribe('강남', cb);
    await jest.advanceTimersByTimeAsync(0);
    jest.setSystemTime(T0 + 400);
    pushSnapshot(bucketSnap(T0 + 400, { 강남: ROWS }));
    const baseCalls = cb.mock.calls.length;

    jest.setSystemTime(T0 + 30_700);
    pushSnapshot(bucketSnap(T0 + 30_700, { 강남: ROWS }));
    await jest.advanceTimersByTimeAsync(0);

    expect(cb.mock.calls.length).toBe(baseCalls);
    stop();
  });

  it('a 0s row (arvlCd 1, barvlDt 0) re-written later does not re-notify', async () => {
    const arrivedRow = {
      ...ROWS[0], btrainNo: '2237', arvlMsg2: '강남 도착', arvlCd: '1', barvlDt: '0',
    };
    const rows = [...ROWS, arrivedRow];
    mockGetDoc.mockResolvedValue(missingSnap);
    const cb = jest.fn();
    const stop = service.subscribe('강남', cb);
    await jest.advanceTimersByTimeAsync(0);
    pushSnapshot(bucketSnap(T0, { 강남: rows }));
    const baseCalls = cb.mock.calls.length;
    const pushed = cb.mock.calls[baseCalls - 1][0] as ArrivalInfo;
    expect(pushed.arrivals.some((a) => a.arrivalSeconds === 0)).toBe(true);

    jest.setSystemTime(T0 + 30_000);
    pushSnapshot(bucketSnap(T0 + 30_000, { 강남: rows }));
    await jest.advanceTimersByTimeAsync(0);

    expect(cb.mock.calls.length).toBe(baseCalls);
    stop();
  });

  it('a real ETA shift of 1s is delivered (no false "same")', async () => {
    mockGetDoc.mockResolvedValue(missingSnap);
    const cb = jest.fn();
    const stop = service.subscribe('강남', cb);
    await jest.advanceTimersByTimeAsync(0);
    pushSnapshot(bucketSnap(T0, { 강남: ROWS }));
    const baseCalls = cb.mock.calls.length;

    pushSnapshot(bucketSnap(T0, { 강남: rowsWith('601') }));

    expect(cb.mock.calls.length - baseCalls).toBe(1);
    stop();
  });

  it('a row with null seconds: an arvlMsg2-only change is delivered once', async () => {
    const unknownRow = (arvlMsg2: string): Record<string, string>[] => [
      { ...ROWS[0], arvlMsg2, arvlCd: '99', barvlDt: '0' },
    ];
    mockGetDoc.mockResolvedValue(missingSnap);
    const cb = jest.fn();
    const stop = service.subscribe('강남', cb);
    await jest.advanceTimersByTimeAsync(0);
    pushSnapshot(bucketSnap(T0, { 강남: unknownRow('[5]번째 전역 (서초)') }));
    const baseCalls = cb.mock.calls.length;
    const first = cb.mock.calls[baseCalls - 1][0] as ArrivalInfo;
    expect(first.arrivals[0]?.arrivalSeconds).toBeNull();

    pushSnapshot(bucketSnap(T0, { 강남: unknownRow('[4]번째 전역 (서초)') }));
    await jest.advanceTimersByTimeAsync(0);

    expect(cb.mock.calls.length - baseCalls).toBe(1);
    const pushed = cb.mock.calls[cb.mock.calls.length - 1][0] as ArrivalInfo;
    expect(pushed.arrivals[0]?.arrivalMessage).toContain('[4]');
    stop();
  });
});
