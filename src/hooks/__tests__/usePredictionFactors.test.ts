/**
 * usePredictionFactors Hook Tests
 *
 * Phase 3 of ML prediction Sections 6-9 (spec: 2026-05-12).
 *
 * Adaptations from plan (documented):
 * - DayOfWeek is numeric (0=Sun..6=Sat) per src/models/pattern.ts, NOT string codes.
 *   Wednesday = 3.
 * - weatherService exposes `getCurrentWeather` (returns WeatherData | null), not
 *   `getCurrentForecast`. WeatherData has { condition, precipitation }.
 * - congestionService has no `getDailyAverage`/`getTodayAverage`. We use
 *   `getLineCongestion(lineId)` which returns TrainCongestionSummary[]. The hook
 *   averages `overallLevel` across summaries vs a baseline (MODERATE = 50%).
 * - trainDelayService does not exist. We use `officialDelayService.getActiveDelays()`
 *   from src/services/delay/officialDelayService.ts (no-arg).
 * - CommutePattern has no `averageMin`. We use `stdDevMinutes` only as a "data
 *   present" signal; the pattern factor is informational/neutral.
 */

import { act, renderHook, waitFor } from '@testing-library/react-native';
import { CongestionLevel } from '@/models/train';
import { usePredictionFactors } from '@/hooks/usePredictionFactors';

jest.mock('@/services/weather/weatherService', () => ({
  weatherService: {
    getCurrentWeather: jest.fn(),
  },
}));

jest.mock('@/services/congestion/congestionService', () => ({
  congestionService: {
    getLineCongestion: jest.fn(),
  },
}));

jest.mock('@/services/delay/officialDelayService', () => ({
  officialDelayService: {
    getActiveDelays: jest.fn(),
  },
}));

jest.mock('@/hooks/useCommutePattern', () => ({
  useCommutePattern: jest.fn(),
}));

// Imports must follow jest.mock() above so the mock factories are in place.
/* eslint-disable import/first */
import { weatherService } from '@/services/weather/weatherService';
import { congestionService } from '@/services/congestion/congestionService';
import { officialDelayService } from '@/services/delay/officialDelayService';
import { useCommutePattern } from '@/hooks/useCommutePattern';
/* eslint-enable import/first */

const WEDNESDAY = 3 as const;

function makeSummary(level: CongestionLevel): unknown {
  return {
    id: `s_${level}`,
    trainId: 't1',
    lineId: '2',
    direction: 'up',
    cars: [],
    overallLevel: level,
    reportCount: 5,
    lastUpdated: new Date(),
  };
}

function setMockDefaults(): void {
  (weatherService.getCurrentWeather as jest.Mock).mockResolvedValue({
    condition: 'clear',
    precipitation: 0,
    temperature: 20,
    humidity: 50,
    description: 'clear',
    icon: 'sun',
    timestamp: new Date(),
    location: 'Seoul',
  });
  (congestionService.getLineCongestion as jest.Mock).mockResolvedValue([
    makeSummary(CongestionLevel.MODERATE),
    makeSummary(CongestionLevel.MODERATE),
  ]);
  (officialDelayService.getActiveDelays as jest.Mock).mockResolvedValue([]);
  (useCommutePattern as jest.Mock).mockReturnValue({
    patterns: [
      {
        userId: 'u1',
        dayOfWeek: WEDNESDAY,
        avgDepartureTime: '08:00',
        stdDevMinutes: 5,
        frequentRoute: {
          departureStationId: '1',
          departureStationName: 'A',
          arrivalStationId: '2',
          arrivalStationName: 'B',
          lineIds: ['2'],
        },
        confidence: 0.9,
        sampleCount: 10,
        lastUpdated: new Date(),
      },
    ],
  });
}

describe('usePredictionFactors', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setMockDefaults();
  });

  it('maps weather=clear to neutral "맑음" factor', async () => {
    const { result } = renderHook(() =>
      usePredictionFactors({ lineId: '2', direction: 'up', dayOfWeek: WEDNESDAY })
    );

    await waitFor(() => expect(result.current.loading).toBe(false));

    const weather = result.current.factors.find(f => f.id === 'weather');
    expect(weather).toBeDefined();
    expect(weather).toMatchObject({ label: '맑음', impact: 'neutral' });
  });

  it('maps weather=rain to negative factor with +N분', async () => {
    (weatherService.getCurrentWeather as jest.Mock).mockResolvedValue({
      condition: 'rain',
      precipitation: 5,
      temperature: 15,
      humidity: 80,
      description: 'rain',
      icon: 'rain',
      timestamp: new Date(),
      location: 'Seoul',
    });

    const { result } = renderHook(() =>
      usePredictionFactors({ lineId: '2', direction: 'up', dayOfWeek: WEDNESDAY })
    );

    await waitFor(() => expect(result.current.loading).toBe(false));

    const weather = result.current.factors.find(f => f.id === 'weather');
    expect(weather?.label).toBe('비 예보');
    expect(weather?.impact).toBe('negative');
    expect(weather?.value).toMatch(/^\+\d+분$/);
  });

  it('reports congestion as negative when CROWDED summaries dominate', async () => {
    // CROWDED (90%+) vs baseline 50% (MODERATE) → diff > +5 → negative + ↑
    (congestionService.getLineCongestion as jest.Mock).mockResolvedValue([
      makeSummary(CongestionLevel.CROWDED),
      makeSummary(CongestionLevel.CROWDED),
      makeSummary(CongestionLevel.HIGH),
    ]);

    const { result } = renderHook(() =>
      usePredictionFactors({ lineId: '2', direction: 'up', dayOfWeek: WEDNESDAY })
    );

    await waitFor(() => expect(result.current.loading).toBe(false));

    const congestion = result.current.factors.find(f => f.id === 'congestion');
    expect(congestion?.impact).toBe('negative');
    // Implementation produces only the ↑ arrow; tighten regex to match.
    expect(congestion?.value).toMatch(/↑/);
  });

  it('reports delay as neutral "지연 정보 없음" when no official source (no false on-time claim)', async () => {
    // 공식 지연 실소스(data.go.kr 등) 미통합 상태에서는 빈 결과를 '정시 운행'으로
    // 단정하면 안 된다(거짓 확신). 정직한 표시는 neutral '지연 정보 없음'.
    const { result } = renderHook(() =>
      usePredictionFactors({ lineId: '2', direction: 'up', dayOfWeek: WEDNESDAY })
    );

    await waitFor(() => expect(result.current.loading).toBe(false));

    const delay = result.current.factors.find(f => f.id === 'delay');
    expect(delay).toMatchObject({
      label: '지연 정보 없음',
      value: '-',
      impact: 'neutral',
    });
  });

  it('운행 중단을 "1건 지연"으로 표시하지 않는다', async () => {
    (officialDelayService.getActiveDelays as jest.Mock).mockResolvedValueOnce([
      { lineId: '2', lineName: '2호선', status: 'suspended', updatedAt: new Date(), source: 'seoul_metro' },
    ]);
    const { result } = renderHook(() =>
      usePredictionFactors({ lineId: '2', direction: 'up', dayOfWeek: WEDNESDAY })
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.factors.find(f => f.id === 'delay')).toMatchObject({
      label: '일부 또는 전체 구간 운행 중단',
      impact: 'negative',
    });
  });

  it('falls back to neutral weather when service throws but keeps 4 factors', async () => {
    (weatherService.getCurrentWeather as jest.Mock).mockRejectedValue(
      new Error('network')
    );

    const { result } = renderHook(() =>
      usePredictionFactors({ lineId: '2', direction: 'up', dayOfWeek: WEDNESDAY })
    );

    await waitFor(() => expect(result.current.loading).toBe(false));

    const weather = result.current.factors.find(f => f.id === 'weather');
    expect(weather?.label).toBe('날씨 정보 없음');
    expect(weather?.impact).toBe('neutral');
    expect(result.current.factors).toHaveLength(4);
  });

  describe('날씨 요청이 응답하지 않을 때', () => {
    const originalFetch = global.fetch;

    beforeEach(() => {
      jest.useFakeTimers();
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      // 타임아웃은 weatherService가 책임지므로 이 사례는 실제 서비스로 확인한다.
      const actual = jest.requireActual<{ weatherService: typeof weatherService }>(
        '@/services/weather/weatherService'
      );
      (weatherService.getCurrentWeather as jest.Mock).mockImplementation(() =>
        actual.weatherService.getCurrentWeather()
      );
      global.fetch = jest.fn(() => new Promise<Response>(() => undefined));
    });

    afterEach(() => {
      global.fetch = originalFetch;
      jest.clearAllTimers();
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    it('10초 뒤 로딩을 끝내고 나머지 요소를 표시한다', async () => {
      const { result } = renderHook(() =>
        usePredictionFactors({ lineId: '2', direction: 'up', dayOfWeek: WEDNESDAY })
      );

      await act(async () => {
        await jest.advanceTimersByTimeAsync(10000);
      });

      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(result.current.loading).toBe(false);
      expect(result.current.factors.map(f => f.id)).toEqual([
        'weather', 'congestion', 'delay', 'pattern',
      ]);
      expect(result.current.factors[0]?.label).toBe('날씨 정보 없음');
    });
  });

  it('historyEnabled=false이면 패턴 기록이 있어도 "데이터 부족"을 표시한다', async () => {
    const { result } = renderHook(() =>
      usePredictionFactors({
        lineId: '2',
        direction: 'up',
        dayOfWeek: WEDNESDAY,
        historyEnabled: false,
      })
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.factors.find(f => f.id === 'pattern')?.value).toBe('데이터 부족');
  });
});
