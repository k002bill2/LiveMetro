/**
 * serverPositionSource tests — Firestore 서버 파생 열차 위치(realtimePositions/all) 읽기
 * 계약: dev/active/positions-client/CONTRACT.md (위치 v1), docs/realtime-arrival-contract.md (v1.4)
 */

import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import {
  subscribeServerPositions,
  fetchServerPositions,
  subwayIdsForLine,
} from '@/services/arrival/serverPositionSource';

jest.mock('@/services/firebase/config', () => ({ firestore: { __db: true } }));

jest.mock('firebase/firestore', () => ({
  doc: jest.fn((_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` })),
  getDoc: jest.fn(),
  onSnapshot: jest.fn(),
}));

const mockDoc = doc as jest.Mock;
const mockGetDoc = getDoc as jest.Mock;
const mockOnSnapshot = onSnapshot as jest.Mock;

const fetchedAt = new Date('2026-12-01T07:00:00Z');
const row = (trainNo: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  subwayId: '1007', subwayNm: '7호선', trainNo, statnNm: '강남구청', statnTnm: '장암',
  updnLine: '0', trainSttus: '1', directAt: '0', lstcarAt: '0', recptnDt: '2026-12-01 16:00:00',
  ...extra,
});
const snap = (data: unknown): { exists: () => boolean; data: () => unknown } => ({
  exists: () => data !== undefined,
  data: () => data,
});

describe('serverPositionSource', () => {
  beforeEach(() => jest.clearAllMocks());

  it('subwayIdsForLine maps app lineIds to every Seoul subwayId of that line', () => {
    expect(subwayIdsForLine('7')).toEqual(['1007']);
    expect([...subwayIdsForLine('경의선')].sort()).toEqual(['1061', '1063']);
    expect([...subwayIdsForLine('bundang')].sort()).toEqual(['1071', '1075']);
    expect(subwayIdsForLine('인천2')).toEqual([]);
    expect(subwayIdsForLine('')).toEqual([]);
  });

  it('subscribes to realtimePositions/all and returns fetchedAt + validated lines', () => {
    const cb = jest.fn();
    mockOnSnapshot.mockImplementation((_ref, onNext) => {
      onNext(snap({ schemaVersion: 1, fetchedAt: { toDate: () => fetchedAt },
        lines: { '1007': [row('7001'), row('7002', { trainNo: 7002 }), 'junk'] } }));
      return jest.fn();
    });

    subscribeServerPositions(cb);

    expect(mockDoc).toHaveBeenCalledWith({ __db: true }, 'realtimePositions', 'all');
    const result = cb.mock.calls[0][0];
    expect(result.fetchedAt).toEqual(fetchedAt);
    // malformed rows (non-string field, non-object) dropped
    expect(result.lines['1007']).toHaveLength(1);
    expect(result.lines['1007'][0].trainNo).toBe('7001');
  });

  it('emits null for a missing doc, missing fetchedAt or non-object lines', () => {
    const cb = jest.fn();
    const docs = [undefined, { lines: {} }, { fetchedAt: fetchedAt, lines: [] }];
    for (const d of docs) {
      mockOnSnapshot.mockImplementationOnce((_ref, onNext) => { onNext(snap(d)); return jest.fn(); });
      subscribeServerPositions(cb);
    }
    expect(cb.mock.calls.map((c) => c[0])).toEqual([null, null, null]);
  });

  it('keeps an empty lines map (INFO-200 tick) as a valid snapshot', () => {
    const cb = jest.fn();
    mockOnSnapshot.mockImplementation((_ref, onNext) => {
      onNext(snap({ fetchedAt, lines: {} }));
      return jest.fn();
    });
    subscribeServerPositions(cb);
    expect(cb.mock.calls[0][0]).toEqual({ fetchedAt, lines: {} });
  });

  it('listen error → cb(null) then onError, never throws', () => {
    const cb = jest.fn();
    const onError = jest.fn();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockOnSnapshot.mockImplementation((_ref, _onNext, onErr) => { onErr(new Error('denied')); return jest.fn(); });
    subscribeServerPositions(cb, onError);
    expect(cb).toHaveBeenCalledWith(null);
    expect(onError).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('a throwing listener callback does not escape the snapshot handler', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    let handler: ((s: unknown) => void) | undefined;
    mockOnSnapshot.mockImplementation((_ref, onNext) => { handler = onNext; return jest.fn(); });
    subscribeServerPositions(() => { throw new Error('boom'); });
    expect(() => handler?.(snap({ fetchedAt, lines: {} }))).not.toThrow();
    warn.mockRestore();
  });

  it('fetchServerPositions returns null on read error (no throw)', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockGetDoc.mockRejectedValueOnce(new Error('offline'));
    await expect(fetchServerPositions()).resolves.toBeNull();
    mockGetDoc.mockResolvedValueOnce(snap({ fetchedAt, lines: { '1007': [row('7001')] } }));
    const ok = await fetchServerPositions();
    expect(ok?.lines['1007']).toHaveLength(1);
    warn.mockRestore();
  });
});
