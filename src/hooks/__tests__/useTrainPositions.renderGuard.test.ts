/**
 * useTrainPositions — skip setState when the server snapshot / 30s tick
 * yields the same positions (same content → React bail-out, no re-render).
 */
import { renderHook, act } from '@testing-library/react-native';
import { onSnapshot } from 'firebase/firestore';
import { useTrainPositions } from '@/hooks/useTrainPositions';

jest.mock('@/services/firebase/config', () => ({ firestore: {} }));
jest.mock('@/services/arrival/serverFallbackPolicy', () => ({
  ...jest.requireActual('@/services/arrival/serverFallbackPolicy'),
  isCollectionPausedKst: jest.fn(() => false),
}));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn(() => ({ path: 'realtimePositions/all' })),
  getDoc: jest.fn(),
  onSnapshot: jest.fn(),
}));
jest.mock('@/services/api/seoulSubwayApi', () => ({
  seoulSubwayApi: {
    getRealtimePosition: jest.fn(),
    convertToTrainPosition: jest.fn((row: { trainNo: string; subwayId: string; statnNm: string; updnLine: string }) => ({
      trainNo: row.trainNo,
      subwayId: row.subwayId,
      stationId: '',
      stationName: row.statnNm,
      direction: row.updnLine === '0' ? 'up' : 'down',
      terminalName: '장암',
      status: 'arrived',
      isExpress: false,
      isLastTrain: false,
      receivedAt: null,
    })),
  },
}));

const mockOnSnapshot = onSnapshot as jest.Mock;

const row = (trainNo: string, statnNm = '강남구청'): Record<string, string> => ({
  subwayId: '1007', subwayNm: '', trainNo, statnNm, statnTnm: '장암',
  updnLine: '0', trainSttus: '1', directAt: '0', lstcarAt: '0', recptnDt: '2026-12-01 16:00:00',
});
const docSnap = (fetchedAt: Date, rows: Record<string, string>[]): unknown => ({
  exists: () => true,
  data: () => ({ schemaVersion: 1, fetchedAt, lines: { '1007': rows } }),
});

describe('useTrainPositions render guard (server mode)', () => {
  const ORIGINAL = process.env.EXPO_PUBLIC_ARRIVAL_SOURCE;
  let emit: ((snap: unknown) => void) | null;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'server';
    emit = null;
    mockOnSnapshot.mockImplementation((_ref, onNext) => {
      emit = onNext;
      return jest.fn();
    });
  });

  afterEach(() => {
    warnSpy.mockRestore();
    jest.useRealTimers();
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = ORIGINAL;
  });

  const setup = (): { renders: () => number; result: { current: ReturnType<typeof useTrainPositions> } } => {
    let count = 0;
    const { result } = renderHook(() => {
      count += 1;
      return useTrainPositions('7');
    });
    return { renders: () => count, result };
  };

  it('the same snapshot emitted twice → no extra render', () => {
    const fetchedAt = new Date(Date.now() - 10_000);
    const { renders, result } = setup();
    act(() => emit?.(docSnap(fetchedAt, [row('7001')])));
    const afterFirst = renders();
    act(() => emit?.(docSnap(new Date(fetchedAt.getTime()), [row('7001')])));
    expect(renders()).toBe(afterFirst);
    expect(result.current.positions.map((p) => p.trainNo)).toEqual(['7001']);
  });

  it('a 30s tick re-applying the same fresh snapshot → no extra render', () => {
    const { renders } = setup();
    act(() => emit?.(docSnap(new Date(), [row('7001')])));
    const afterFirst = renders();
    act(() => {
      jest.advanceTimersByTime(30_000);
    });
    expect(renders()).toBe(afterFirst);
  });

  it('a changed snapshot is still applied', () => {
    const fetchedAt = new Date(Date.now() - 10_000);
    const { renders, result } = setup();
    act(() => emit?.(docSnap(fetchedAt, [row('7001')])));
    const afterFirst = renders();
    act(() => emit?.(docSnap(new Date(fetchedAt.getTime() + 30_000), [row('7001', '논현')])));
    expect(renders()).toBe(afterFirst + 1);
    expect(result.current.positions[0]?.stationName).toBe('논현');
  });
});
