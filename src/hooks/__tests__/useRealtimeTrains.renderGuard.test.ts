/**
 * useRealtimeTrains — skip setState when a poll re-delivers the same
 * displayed content (battery / heat: 5 home rows × 30s ticks re-rendered
 * on every callback even when nothing on screen changed).
 */
import { renderHook, act } from '@testing-library/react-native';
import { useRealtimeTrains } from '@/hooks/useRealtimeTrains';
import { dataManager, RealtimeTrainData } from '@/services/data/dataManager';
import { Train, TrainStatus } from '@/models/train';

jest.mock('@/services/data/dataManager', () => ({
  dataManager: {
    subscribeToRealtimeUpdates: jest.fn(),
  },
}));

const mockDataManager = dataManager as jest.Mocked<typeof dataManager>;
const ARRIVAL_MS = Date.UTC(2026, 11, 3, 8, 0, 0);

// Fresh objects each call: identical content, new references and a new
// per-fetch lastUpdated — exactly what dataManager hands over every tick.
const makeTrains = (destination = '강남', override: Partial<Train> = {}): Train[] => [
  {
    id: 'train-1',
    lineId: '2',
    direction: 'up',
    currentStationId: 'station-1',
    nextStationId: null,
    finalDestination: destination,
    status: TrainStatus.NORMAL,
    arrivalTime: new Date(ARRIVAL_MS),
    delayMinutes: 0,
    lastUpdated: new Date(),
    ...override,
  },
];
const makeData = (trains: Train[]): RealtimeTrainData =>
  ({ stationId: 'station-1', trains, lastUpdated: new Date() } as RealtimeTrainData);

// Record<…> makes this exhaustive at compile time: adding a field to Train
// without deciding "compared or excluded" here fails type-check. lastUpdated is
// the only intentional exclusion (per-fetch anchor, changes every tick).
const FIELD_CHANGES: Record<Exclude<keyof Train, 'lastUpdated'>, Partial<Train>> = {
  id: { id: 'train-2' },
  lineId: { lineId: '3' },
  direction: { direction: 'down' },
  directionLabel: { directionLabel: '하행' },
  currentStationId: { currentStationId: 'station-2' },
  nextStationId: { nextStationId: 'station-3' },
  finalDestination: { finalDestination: '역삼' },
  status: { status: TrainStatus.DELAYED },
  arrivalTime: { arrivalTime: new Date(ARRIVAL_MS + 60_000) },
  delayMinutes: { delayMinutes: 5 },
  trainType: { trainType: 'express' as Train['trainType'] },
};

describe('useRealtimeTrains render guard', () => {
  let deliver: ((data: RealtimeTrainData | null, error?: unknown) => void) | null;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    deliver = null;
    mockDataManager.subscribeToRealtimeUpdates.mockImplementation((_s, cb) => {
      deliver = cb;
      return jest.fn();
    });
  });

  afterEach(() => {
    errorSpy.mockRestore();
    jest.useRealTimers();
  });

  const setup = (): { renders: () => number; result: { current: ReturnType<typeof useRealtimeTrains> } } => {
    let count = 0;
    const { result } = renderHook(() => {
      count += 1;
      return useRealtimeTrains('강남역', { retryAttempts: 1 });
    });
    return { renders: () => count, result };
  };

  it('same data delivered twice → one render, not two', () => {
    const { renders, result } = setup();
    act(() => deliver?.(makeData(makeTrains())));
    const afterFirst = renders();
    act(() => {
      jest.advanceTimersByTime(1_000);
      deliver?.(makeData(makeTrains()));
    });
    expect(renders()).toBe(afterFirst);
    expect(result.current.trains[0]?.finalDestination).toBe('강남');
  });

  it('changed content → exactly one more render with the new trains', () => {
    const { renders, result } = setup();
    act(() => deliver?.(makeData(makeTrains())));
    const afterFirst = renders();
    act(() => deliver?.(makeData(makeTrains('역삼'))));
    expect(renders()).toBe(afterFirst + 1);
    expect(result.current.trains[0]?.finalDestination).toBe('역삼');
  });

  it.each(Object.entries(FIELD_CHANGES))(
    'only %s changed → exactly one more render',
    (_field, change) => {
      const { renders } = setup();
      act(() => deliver?.(makeData(makeTrains())));
      const afterFirst = renders();
      act(() => deliver?.(makeData(makeTrains('강남', change))));
      expect(renders()).toBe(afterFirst + 1);
    },
  );

  it('only lastUpdated changed → no extra render', () => {
    const { renders } = setup();
    act(() => deliver?.(makeData(makeTrains())));
    const afterFirst = renders();
    act(() => deliver?.(makeData(makeTrains('강남', { lastUpdated: new Date(Date.now() + 5_000) }))));
    expect(renders()).toBe(afterFirst);
  });

  it('an error after data is still rendered', () => {
    const { renders, result } = setup();
    act(() => deliver?.(makeData(makeTrains())));
    const afterFirst = renders();
    act(() => deliver?.(null));
    expect(renders()).toBe(afterFirst + 1);
    expect(result.current.error).not.toBeNull();
  });

  it('the same error re-delivered every tick → no extra render', () => {
    const { renders } = setup();
    act(() => deliver?.(null));
    const afterFirst = renders();
    act(() => deliver?.(null));
    expect(renders()).toBe(afterFirst);
  });

  it('stale transition still renders, and the same data afterwards clears it', () => {
    const { renders, result } = setup();
    act(() => deliver?.(makeData(makeTrains())));
    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(result.current.isStale).toBe(true);
    const afterStale = renders();
    act(() => deliver?.(makeData(makeTrains())));
    expect(result.current.isStale).toBe(false);
    expect(renders()).toBe(afterStale + 1);
  });
});
