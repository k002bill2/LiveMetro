/**
 * serverArrivalSource tests — Firestore 서버 캐시(realtimeArrivals/{bucket}) 읽기
 * 계약: docs/realtime-arrival-contract.md (v1.1)
 */

import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import {
  bucketOf,
  isFresh,
  toServerStationKey,
  normalizeStationKey,
  subscribeServerStation,
  fetchServerStation,
  SERVER_FRESHNESS_MS,
} from '@/services/arrival/serverArrivalSource';

jest.mock('@/services/firebase/config', () => ({ firestore: { __db: true } }));

jest.mock('firebase/firestore', () => ({
  doc: jest.fn((_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` })),
  getDoc: jest.fn(),
  onSnapshot: jest.fn(),
}));

const mockDoc = doc as jest.Mock;
const mockGetDoc = getDoc as jest.Mock;
const mockOnSnapshot = onSnapshot as jest.Mock;

const row = { subwayId: '1002', statnNm: '강남', statnId: '1002000222', arvlMsg2: '전역 도착' };
const fetchedAt = new Date('2026-11-30T07:00:00Z');

const makeSnap = (data: unknown): { exists: () => boolean; data: () => unknown } => ({
  exists: () => data !== undefined,
  data: () => data,
});

describe('bucketOf (contract test vectors)', () => {
  it.each([
    ['강남', 'b08'],
    ['서울', 'b25'],
    ['잠실', 'b01'],
    ['홍대입구', 'b01'],
    ['시청', 'b02'],
    ['신도림', 'b39'],
    ['김포공항', 'b27'],
  ])('%s → %s', (name, bucket) => {
    expect(bucketOf(name)).toBe(bucket);
  });
});

describe('isFresh', () => {
  const now = fetchedAt.getTime();
  it('treats data up to 180s old as fresh', () => {
    expect(SERVER_FRESHNESS_MS).toBe(180_000);
    expect(isFresh(fetchedAt, now + 180_000)).toBe(true);
  });
  it('treats data older than 180s as stale', () => {
    expect(isFresh(fetchedAt, now + 180_001)).toBe(false);
  });
  it('honors a custom maxAge', () => {
    expect(isFresh(fetchedAt, now + 61_000, 60_000)).toBe(false);
  });
  it('rejects fetchedAt more than 60s in the future (clock skew cap)', () => {
    expect(isFresh(new Date(now + 5 * 60_000), now)).toBe(false);
  });
  it('accepts fetchedAt up to 60s in the future', () => {
    expect(isFresh(new Date(now + 30_000), now)).toBe(true);
  });
});

describe('normalizeStationKey (contract v1.1 test vectors)', () => {
  it.each([
    ['천호(풍납토성)', '천호', 'b25'],
    ['군자(능동)', '군자', 'b45'],
    ['서울역', '서울', 'b25'],
    ['서울', '서울', 'b25'],
    [' 시청 ', '시청', 'b02'],
    ['강남역', '강남', 'b08'],
    ['역삼', '역삼', 'b12'],
    ['총신대입구(이수)', '총신대입구', 'b33'],
    ['오목교(목동운동장앞)', '오목교', 'b26'],
  ])('%s → %s (%s)', (input, key, bucket) => {
    expect(normalizeStationKey(input)).toBe(key);
    expect(bucketOf(normalizeStationKey(input))).toBe(bucket);
  });
});

describe('toServerStationKey (contract v1.1: normalizeStationKey on the raw app name)', () => {
  it('contract v1.1: strips the 역 suffix and surrounding spaces (강남역 → 강남)', () => {
    expect(toServerStationKey('강남역')).toBe('강남');
    expect(toServerStationKey(' 강남 ')).toBe('강남');
  });
  it('contract v1.1: no realtime alias resolution — parenthesized names collapse (군자역 → 군자)', () => {
    expect(toServerStationKey('오목교')).toBe('오목교');
    expect(toServerStationKey('군자역')).toBe('군자');
    expect(toServerStationKey('군자(능동)')).toBe('군자');
  });
});

describe('subscribeServerStation', () => {
  beforeEach(() => jest.clearAllMocks());

  it('listens to realtimeArrivals/{bucketOf(key)} and passes the station rows + fetchedAt', () => {
    const unsubscribe = jest.fn();
    mockOnSnapshot.mockReturnValue(unsubscribe);
    const cb = jest.fn();

    const stop = subscribeServerStation('강남역', cb);

    expect(mockDoc).toHaveBeenCalledWith({ __db: true }, 'realtimeArrivals', 'b08');
    const onNext = mockOnSnapshot.mock.calls[0][1] as (s: unknown) => void;
    onNext(makeSnap({ schemaVersion: 1, fetchedAt: { toDate: () => fetchedAt }, stations: { 강남: [row] } }));
    expect(cb).toHaveBeenCalledWith({ rows: [row], fetchedAt });

    stop();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('emits null for a missing doc and a station-missing marker for a missing key', () => {
    mockOnSnapshot.mockReturnValue(jest.fn());
    const cb = jest.fn();
    subscribeServerStation('강남', cb);
    const onNext = mockOnSnapshot.mock.calls[0][1] as (s: unknown) => void;

    onNext(makeSnap(undefined));
    onNext(makeSnap({ schemaVersion: 1, fetchedAt: { toDate: () => fetchedAt }, stations: { 서울: [row] } }));
    expect(cb.mock.calls).toEqual([[null], [{ stationMissing: true, fetchedAt }]]);
  });

  it('emits null on a listener error (e.g. permission-denied)', () => {
    mockOnSnapshot.mockReturnValue(jest.fn());
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const cb = jest.fn();
    subscribeServerStation('강남', cb);
    const onError = mockOnSnapshot.mock.calls[0][2] as (e: Error) => void;
    onError(Object.assign(new Error('denied'), { code: 'permission-denied' }));
    expect(cb).toHaveBeenCalledWith(null);
  });

  it('reports a listener error through the optional onError hook (after cb(null))', () => {
    mockOnSnapshot.mockReturnValue(jest.fn());
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const order: string[] = [];
    subscribeServerStation('강남', () => order.push('cb'), () => order.push('onError'));
    const onError = mockOnSnapshot.mock.calls[0][2] as (e: Error) => void;
    onError(new Error('unavailable'));
    expect(order).toEqual(['cb', 'onError']);
  });
});

describe('fetchServerStation', () => {
  beforeEach(() => jest.clearAllMocks());

  it('reads the bucket doc once and returns the station snapshot', async () => {
    mockGetDoc.mockResolvedValue(
      makeSnap({ schemaVersion: 1, fetchedAt: { toDate: () => fetchedAt }, stations: { 강남: [row] } }),
    );
    await expect(fetchServerStation('강남')).resolves.toEqual({ rows: [row], fetchedAt });
    expect(mockDoc).toHaveBeenCalledWith({ __db: true }, 'realtimeArrivals', 'b08');
  });

  it('drops malformed rows (non-object, non-string fields) and keeps valid ones', async () => {
    const bad = [{ ...row, arvlMsg2: 123 }, null, { ...row, btrainSttus: 1 }, 'x'];
    mockGetDoc.mockResolvedValue(
      makeSnap({ schemaVersion: 1, fetchedAt: { toDate: () => fetchedAt }, stations: { 강남: [bad[0], row, bad[1], bad[2], bad[3]] } }),
    );
    await expect(fetchServerStation('강남')).resolves.toEqual({ rows: [row], fetchedAt });
  });

  it('returns null when every row is malformed (→ direct fallback)', async () => {
    mockGetDoc.mockResolvedValue(
      makeSnap({
        schemaVersion: 1,
        fetchedAt: { toDate: () => fetchedAt },
        stations: { 강남: [{ ...row, arvlMsg2: 123 }, null, { ...row, trainLineNm: {} }] },
      }),
    );
    await expect(fetchServerStation('강남')).resolves.toBeNull();
  });

  it('returns null (no throw) when the read fails', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockGetDoc.mockRejectedValue(new Error('permission-denied'));
    await expect(fetchServerStation('강남')).resolves.toBeNull();
  });
});
