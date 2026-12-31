/**
 * useTrainSchedule Hook Tests
 */

import { renderHook, act, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTrainSchedule, getFirstTrain, getLastTrain, displayTimeOf } from '../useTrainSchedule';
import { seoulSubwayApi, TimetableUnsupportedOnWebError } from '@/services/api/seoulSubwayApi';
import { findStationCdByNameAndLine } from '@/services/data/stationsDataService';
import seoulTimetableRows from '@/services/api/__tests__/fixtures/seoulTimetableRows.json';
import {
  findKricStationCode,
  fetchKricStationTimetable,
  getKricStationTimetable,
  isKricApiKeyConfigured,
} from '@/services/api/kricTimetableApi';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
  clear: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/services/api/seoulSubwayApi', () => {
  class TimetableUnsupportedOnWebError extends Error {
    constructor() {
      super('Timetable API is not supported on web');
      this.name = 'TimetableUnsupportedOnWebError';
    }
  }
  return {
    seoulSubwayApi: {
      getStationTimetable: jest.fn().mockResolvedValue([]),
    },
    TimetableUnsupportedOnWebError,
  };
});

jest.mock('@/services/data/stationsDataService', () => ({
  findStationCdByNameAndLine: jest.fn().mockReturnValue('0222'),
}));

jest.mock('@/services/api/kricTimetableApi', () => ({
  ...jest.requireActual('@/services/api/kricTimetableApi'),
  isKricApiKeyConfigured: jest.fn().mockReturnValue(false),
  findKricStationCode: jest.fn().mockReturnValue('K215'),
  getKricStationTimetable: jest.fn().mockResolvedValue([]),
  // 훅은 상태 반환 함수를 쓴다 — 기존 행 기반 mock(getKricStationTimetable)을 상태로 변환해 위임
  fetchKricStationTimetable: jest.fn(async (...args: unknown[]) => {
    const api = jest.requireMock('@/services/api/kricTimetableApi') as {
      getKricStationTimetable: (...a: unknown[]) => Promise<unknown[]>;
    };
    const rows = await api.getKricStationTimetable(...args);
    return { status: rows.length > 0 ? 'ok' : 'no-data', rows };
  }),
}));

describe('useTrainSchedule', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (findStationCdByNameAndLine as jest.Mock).mockReturnValue('0222');
    (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue([]);
  });

  it('should initialize with empty state', async () => {
    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '강남', lineNumber: '2' })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.schedules).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it('should not fetch when disabled', () => {
    renderHook(() =>
      useTrainSchedule({ stationName: '강남', lineNumber: '2', enabled: false })
    );

    expect(seoulSubwayApi.getStationTimetable).not.toHaveBeenCalled();
  });

  it('should not fetch without stationName', () => {
    renderHook(() =>
      useTrainSchedule({ stationName: '', lineNumber: '2' })
    );

    expect(seoulSubwayApi.getStationTimetable).not.toHaveBeenCalled();
  });

  it('should not fetch without lineNumber', () => {
    renderHook(() =>
      useTrainSchedule({ stationName: '강남', lineNumber: '' })
    );

    expect(seoulSubwayApi.getStationTimetable).not.toHaveBeenCalled();
  });

  it('should fetch and convert timetable data', async () => {
    // Pin system time before the mock arrival (06:00) so upcomingTrains is
    // deterministic regardless of when the test runs (CI usually runs UTC
    // past 06:00 → flaky without a fixed clock).
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 3, 27, 5, 0, 0));

    const mockData = [
      {
        TRAIN_NO: '2001',
        ARRIVETIME: '06:00:00',
        LEFTTIME: '06:00:30',
        SUBWAYENAME: '성수',
        SUBWAYSNAME: '신도림',
        STATION_CD: '0222',
        LINE_NUM: '02호선',
        INOUT_TAG: '1',
        FL_FLAG: '',
        EXPRESS_YN: 'G',
      },
    ];

    (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue(mockData);

    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '강남', lineNumber: '2' })
    );

    await waitFor(() => {
      expect(result.current.schedules).toHaveLength(1);
    });

    expect(result.current.schedules[0]).toEqual(
      expect.objectContaining({
        trainNumber: '2001',
        arrivalTime: '06:00:00',
        departureTime: '06:00:30',
        destinationName: '성수',
        originStationName: '신도림',
      })
    );
    expect(result.current.upcomingTrains).toHaveLength(1);

    jest.useRealTimers();
  });

  it('should handle station not found', async () => {
    (findStationCdByNameAndLine as jest.Mock).mockReturnValue(null);

    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '없는역', lineNumber: '2' })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toContain('역 정보를 찾을 수 없습니다');
    expect(result.current.schedules).toEqual([]);
  });

  it('should handle API error', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
    (seoulSubwayApi.getStationTimetable as jest.Mock).mockRejectedValue(
      new Error('API error')
    );

    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '강남', lineNumber: '2' })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toBe('시간표를 불러오는데 실패했습니다.');
    expect(result.current.schedules).toEqual([]);
    consoleSpy.mockRestore();
  });

  it('should refresh data', async () => {
    (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue([]);

    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '강남', lineNumber: '2' })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.refresh();
    });

    expect(seoulSubwayApi.getStationTimetable).toHaveBeenCalledTimes(2);
  });

  it('should use direction parameter', async () => {
    (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue([]);

    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '강남', lineNumber: '2', direction: '2' })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(seoulSubwayApi.getStationTimetable).toHaveBeenCalledWith(
      '0222',
      expect.any(String),
      '2'
    );
  });

  it('uses a full-day cache namespace so caches truncated at 500 rows are bypassed', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 3, 27, 10, 0, 0));
    (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue([]);

    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '강남', lineNumber: '2', direction: '1' })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(AsyncStorage.getItem).toHaveBeenCalledWith(
      'timetable:full-day-v2:0222:2:1:1'
    );
    jest.useRealTimers();
  });

  describe('C1 — midnight rollover (regression)', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it('includes early-morning trains as upcoming when current time is late night', async () => {
      // Current time: 23:55 — Seoul subway runs until ~01:00, so 00:05/00:30
      // last trains must still appear as "upcoming".
      jest.setSystemTime(new Date(2026, 3, 27, 23, 55, 0));

      const mockData = [
        { TRAIN_NO: 'L1', ARRIVETIME: '23:50:00', LEFTTIME: '23:50:30', SUBWAYENAME: 'X', SUBWAYSNAME: 'Y',
          STATION_CD: '0222', LINE_NUM: '02호선', INOUT_TAG: '1', FL_FLAG: '', EXPRESS_YN: 'G' },
        { TRAIN_NO: 'L2', ARRIVETIME: '00:05:00', LEFTTIME: '00:05:30', SUBWAYENAME: 'X', SUBWAYSNAME: 'Y',
          STATION_CD: '0222', LINE_NUM: '02호선', INOUT_TAG: '1', FL_FLAG: '', EXPRESS_YN: 'G' },
        { TRAIN_NO: 'L3', ARRIVETIME: '00:30:00', LEFTTIME: '00:30:30', SUBWAYENAME: 'X', SUBWAYSNAME: 'Y',
          STATION_CD: '0222', LINE_NUM: '02호선', INOUT_TAG: '1', FL_FLAG: '', EXPRESS_YN: 'G' },
      ];
      (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue(mockData);

      const { result } = renderHook(() =>
        useTrainSchedule({ stationName: '강남', lineNumber: '2' })
      );

      await waitFor(() => {
        expect(result.current.schedules).toHaveLength(3);
      });

      // 23:50 already passed; 00:05 and 00:30 must show as upcoming via carry-over
      const upcomingNumbers = result.current.upcomingTrains.map((t) => t.trainNumber);
      expect(upcomingNumbers).toContain('L2');
      expect(upcomingNumbers).toContain('L3');
      expect(upcomingNumbers).not.toContain('L1');
    });

    it('01:24 새벽: 22·23시대는 지나간 열차(upcoming 제외), 00:xx 이전도 제외, 이후만 포함', async () => {
      jest.setSystemTime(new Date(2026, 3, 27, 1, 24, 0));
      const row = (no: string, t: string) => ({ TRAIN_NO: no, ARRIVETIME: t, LEFTTIME: t, SUBWAYENAME: 'X', SUBWAYSNAME: 'Y',
        STATION_CD: '0222', LINE_NUM: '02호선', INOUT_TAG: '1', FL_FLAG: '', EXPRESS_YN: 'G' });
      (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue([
        row('A', '22:10:00'), row('B', '23:50:00'), row('C', '24:10:00'), row('D', '01:30:00'), row('E', '25:40:00'),
      ]);
      const { result } = renderHook(() => useTrainSchedule({ stationName: '강남', lineNumber: '2' }));
      await waitFor(() => { expect(result.current.schedules).toHaveLength(5); });
      expect(result.current.upcomingTrains.map((t) => t.trainNumber)).toEqual(['D', 'E']);
    });

    it('afternoon: 00:05 is tonight\'s last train (운행일 기준 24:05) and stays upcoming', async () => {
      // 운행일 기준: 00:05 = 24:05 > 14:00 → 오늘 밤 막차로 upcoming 포함 (이전엔 제외).
      jest.setSystemTime(new Date(2026, 3, 27, 14, 0, 0));

      const mockData = [
        { TRAIN_NO: 'M1', ARRIVETIME: '00:05:00', LEFTTIME: '00:05:30', SUBWAYENAME: 'X', SUBWAYSNAME: 'Y',
          STATION_CD: '0222', LINE_NUM: '02호선', INOUT_TAG: '1', FL_FLAG: '', EXPRESS_YN: 'G' },
        { TRAIN_NO: 'M2', ARRIVETIME: '15:30:00', LEFTTIME: '15:30:30', SUBWAYENAME: 'X', SUBWAYSNAME: 'Y',
          STATION_CD: '0222', LINE_NUM: '02호선', INOUT_TAG: '1', FL_FLAG: '', EXPRESS_YN: 'G' },
      ];
      (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue(mockData);

      const { result } = renderHook(() =>
        useTrainSchedule({ stationName: '강남', lineNumber: '2' })
      );

      await waitFor(() => {
        expect(result.current.schedules).toHaveLength(2);
      });

      const upcomingNumbers = result.current.upcomingTrains.map((t) => t.trainNumber);
      expect(upcomingNumbers).toEqual(['M1', 'M2']);
    });
  });

  describe('B1 — non-padded time comparison (regression)', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      // Set current time to 14:00:00 on a regular weekday (2026-04-27 Mon)
      jest.setSystemTime(new Date(2026, 3, 27, 14, 0, 0));
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('treats non-padded "9:35:00" as past noon, not future evening', async () => {
      const mockData = [
        // Two non-padded morning entries (9:35, 9:40) and one padded afternoon entry (15:30)
        { TRAIN_NO: 'A', ARRIVETIME: '9:35:00', LEFTTIME: '9:35:30', SUBWAYENAME: 'X', SUBWAYSNAME: 'Y',
          STATION_CD: '0222', LINE_NUM: '02호선', INOUT_TAG: '1', FL_FLAG: '', EXPRESS_YN: 'G' },
        { TRAIN_NO: 'B', ARRIVETIME: '9:40:00', LEFTTIME: '9:40:30', SUBWAYENAME: 'X', SUBWAYSNAME: 'Y',
          STATION_CD: '0222', LINE_NUM: '02호선', INOUT_TAG: '1', FL_FLAG: '', EXPRESS_YN: 'G' },
        { TRAIN_NO: 'C', ARRIVETIME: '15:30:00', LEFTTIME: '15:30:30', SUBWAYENAME: 'X', SUBWAYSNAME: 'Y',
          STATION_CD: '0222', LINE_NUM: '02호선', INOUT_TAG: '1', FL_FLAG: '', EXPRESS_YN: 'G' },
      ];
      (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue(mockData);

      const { result } = renderHook(() =>
        useTrainSchedule({ stationName: '강남', lineNumber: '2' })
      );

      await waitFor(() => {
        expect(result.current.schedules).toHaveLength(3);
      });

      // At 14:00, only the 15:30 train should be upcoming.
      // Old buggy lexicographic compare would have included "9:35:00" too
      // (because '9' > '1' makes "9:35:00" > "14:00:00" in string compare).
      expect(result.current.upcomingTrains).toHaveLength(1);
      expect(result.current.upcomingTrains[0]?.trainNumber).toBe('C');
    });
  });

  describe('B4 — web platform timetable error (regression)', () => {
    it('shows friendly mobile-only message when web error is thrown', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      (seoulSubwayApi.getStationTimetable as jest.Mock).mockRejectedValue(
        new TimetableUnsupportedOnWebError()
      );

      const { result } = renderHook(() =>
        useTrainSchedule({ stationName: '강남', lineNumber: '2' })
      );

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.error).toBe('시간표는 모바일 앱에서 확인할 수 있습니다.');
      consoleSpy.mockRestore();
    });
  });

  describe('B2 — Korean holiday weekTag (regression)', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('uses weekTag=3 (holiday) on 2026-05-05 어린이날 (Tuesday weekday)', async () => {
      jest.useFakeTimers();
      // Children's Day 2026 falls on Tuesday — a normal getDay() check
      // would return 2 (weekday) and pick weekTag '1', causing wrong schedule.
      jest.setSystemTime(new Date(2026, 4, 5, 10, 0, 0));

      (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue([]);

      const { result } = renderHook(() =>
        useTrainSchedule({ stationName: '강남', lineNumber: '2' })
      );

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(seoulSubwayApi.getStationTimetable).toHaveBeenCalledWith(
        '0222',
        '3', // weekTag must be '3' (holiday), not '1' (weekday)
        expect.any(String)
      );
    });

    it('uses weekTag=1 on a regular Tuesday', async () => {
      jest.useFakeTimers();
      // 2026-04-28 is a regular Tuesday (no holiday)
      jest.setSystemTime(new Date(2026, 3, 28, 10, 0, 0));

      (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue([]);

      const { result } = renderHook(() =>
        useTrainSchedule({ stationName: '강남', lineNumber: '2' })
      );

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(seoulSubwayApi.getStationTimetable).toHaveBeenCalledWith(
        '0222',
        '1',
        expect.any(String)
      );
    });
  });

  describe('auto 요일은 운행일(04:00 시작) 기준', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it.each([
      ['2027-01-01T14:00:00+09:00', '3'],
      ['2027-01-01T00:20:00+09:00', '1'],
      ['2027-01-09T00:20:00+09:00', '1'],
      ['2027-01-02T00:20:00+09:00', '3'],
      ['2027-01-11T00:20:00+09:00', '3'],
      ['2027-01-09T03:59:00+09:00', '1'],
      ['2027-01-09T04:00:00+09:00', '2'],
    ] as const)('%s → weekTag %s', async (iso, weekTag) => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date(iso));

      const { result } = renderHook(() =>
        useTrainSchedule({ stationName: '강남', lineNumber: '2' })
      );
      await waitFor(() => expect(result.current.loading).toBe(false));

      expect((seoulSubwayApi.getStationTimetable as jest.Mock).mock.calls).toEqual([
        ['0222', weekTag, '1'],
      ]);
      expect(result.current.isViewingToday).toBe(true);
    });
  });

  // F3.1.1 — Gemini cross-review follow-up (PR #130).
  // When the user manually overrides dayType to a non-today value, the
  // "current time" upcoming filter would incorrectly hide trains that depart
  // before the current wall-clock time on a different day. Fix: skip the
  // time filter and treat the whole list as browsable upcoming.
  describe('upcomingTrains override-aware filtering', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('includes early-morning trains when user overrides to a non-today dayType', async () => {
      jest.useFakeTimers();
      // Friday 10:00. Today's weekTag = '1' (weekday).
      jest.setSystemTime(new Date(2026, 3, 24, 10, 0, 0));

      // Saturday timetable with early trains before 10:00 (would be filtered
      // out on Friday with naive "now" comparison).
      (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue([
        {
          STATION_CD: '0222', TRAIN_NO: 'S-1', LEFTTIME: '05:31:00',
          ARRIVETIME: '05:31:00', SUBWAYENAME: '신도림', SUBWAYSNAME: '강남',
          WEEK_TAG: '2', INOUT_TAG: '1',
        },
        {
          STATION_CD: '0222', TRAIN_NO: 'S-2', LEFTTIME: '09:00:00',
          ARRIVETIME: '09:00:00', SUBWAYENAME: '신도림', SUBWAYSNAME: '강남',
          WEEK_TAG: '2', INOUT_TAG: '1',
        },
      ]);

      const { result } = renderHook(() =>
        useTrainSchedule({ stationName: '강남', lineNumber: '2', dayType: 'saturday' })
      );

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      // 양쪽 다 upcoming에 포함되어야 함 — 사용자는 토요일 시간표를 둘러보는 중
      expect(result.current.upcomingTrains).toHaveLength(2);
    });

    it('still applies "now" filter when override matches today (auto-equivalent)', async () => {
      jest.useFakeTimers();
      // Friday 10:00. Today weekTag '1' — user explicitly picks 'weekday' too.
      jest.setSystemTime(new Date(2026, 3, 24, 10, 0, 0));

      (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue([
        {
          STATION_CD: '0222', TRAIN_NO: 'W-1', LEFTTIME: '05:31:00',
          ARRIVETIME: '05:31:00', SUBWAYENAME: '신도림', SUBWAYSNAME: '강남',
          WEEK_TAG: '1', INOUT_TAG: '1',
        },
        {
          STATION_CD: '0222', TRAIN_NO: 'W-2', LEFTTIME: '11:00:00',
          ARRIVETIME: '11:00:00', SUBWAYENAME: '신도림', SUBWAYSNAME: '강남',
          WEEK_TAG: '1', INOUT_TAG: '1',
        },
      ]);

      const { result } = renderHook(() =>
        useTrainSchedule({ stationName: '강남', lineNumber: '2', dayType: 'weekday' })
      );

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      // 05:31은 지나간 시각 → upcoming에서 제외, 11:00만 남아야 함
      expect(result.current.upcomingTrains).toHaveLength(1);
      expect(result.current.upcomingTrains[0]?.trainNumber).toBe('W-2');
    });
  });

  // Issue #173 — 경의선/광역 노선 timetable 미커버 정직한 안내.
  // 서울교통공사 시간표 데이터셋(SearchSTNTimeTableByIDService)은 숫자
  // 1~9호선만 보유. Korail 운영 경의중앙선 등은 역코드와 무관하게 INFO-200을
  // 반환하므로(라이브 API probe로 확인), API를 호출하기 전에 차단하고 "미제공"
  // 안내를 표시한다 — 빈 화면이 버그처럼 보이는 것 방지 + rate-limit 절약.
  describe('Issue #173 — uncovered line honest messaging', () => {
    it('shows "미제공" message for 경의선 and does NOT call the timetable API', async () => {
      const { result } = renderHook(() =>
        useTrainSchedule({ stationName: '서울역', lineNumber: '경의선' })
      );

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.error).toBe('이 노선의 시간표는 제공되지 않습니다.');
      expect(result.current.schedules).toEqual([]);
      expect(result.current.upcomingTrains).toEqual([]);
      // 미커버 노선은 station_cd 해석조차 시도하지 않고 short-circuit.
      expect(findStationCdByNameAndLine).not.toHaveBeenCalled();
      expect(seoulSubwayApi.getStationTimetable).not.toHaveBeenCalled();
    });

    it('also short-circuits for 공항철도 (another uncovered line)', async () => {
      const { result } = renderHook(() =>
        useTrainSchedule({ stationName: '홍대입구', lineNumber: '공항철도' })
      );

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.error).toBe('이 노선의 시간표는 제공되지 않습니다.');
      expect(seoulSubwayApi.getStationTimetable).not.toHaveBeenCalled();
    });

    it('still fetches normally for a covered numbered line (2호선)', async () => {
      const { result } = renderHook(() =>
        useTrainSchedule({ stationName: '강남', lineNumber: '2' })
      );

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.error).toBeNull();
      expect(findStationCdByNameAndLine).toHaveBeenCalledWith('강남', '2');
      expect(seoulSubwayApi.getStationTimetable).toHaveBeenCalled();
    });
  });
});

// GAP_REPORT item #7: 첫차/막차 helper for timetable UI. Critical edge case:
// the "operating day" runs ~04:00 → next 03:59, so 00:30 트레인은 *전날 운행*의
// 막차로 봐야 한다. 단순 string compare("00:30" < "04:00")가 첫차로 오인하는
// 함정을 방지하기 위해 별도 helper로 분리.
describe('getFirstTrain / getLastTrain', () => {
  const sched = (arrivalTime: string, trainNumber: string) => ({
    trainNumber,
    arrivalTime,
    departureTime: arrivalTime,
    destinationName: '잠실',
    originStationName: '강남',
    dayType: 'weekday' as const,
    direction: 'up' as const,
  });

  describe('getFirstTrain', () => {
    it('returns the earliest train among regular daytime entries', () => {
      const schedules = [
        sched('07:00:00', 'A'),
        sched('05:30:00', 'B'),
        sched('06:15:00', 'C'),
      ];
      expect(getFirstTrain(schedules)?.trainNumber).toBe('B');
    });

    it('treats post-midnight (00:30) as later than evening (23:00), not as 첫차', () => {
      // Operating day: 23:00 is hour 23, 00:30 is hour 24:30 (next day).
      // Naive string compare would pick "00:30" — but it is actually 막차.
      const schedules = [
        sched('23:00:00', 'evening'),
        sched('00:30:00', 'after-midnight'),
        sched('05:30:00', 'first-of-next-day'),
      ];
      expect(getFirstTrain(schedules)?.trainNumber).toBe('first-of-next-day');
    });

    it('returns null on empty input', () => {
      expect(getFirstTrain([])).toBeNull();
    });

    it('returns the only entry when schedules has length 1', () => {
      const schedules = [sched('05:30:00', 'only')];
      expect(getFirstTrain(schedules)?.trainNumber).toBe('only');
    });
  });

  describe('getLastTrain', () => {
    it('returns the latest train among regular daytime entries', () => {
      const schedules = [
        sched('05:30:00', 'A'),
        sched('22:45:00', 'B'),
        sched('15:00:00', 'C'),
      ];
      expect(getLastTrain(schedules)?.trainNumber).toBe('B');
    });

    it('picks post-midnight train as 막차 over evening trains', () => {
      // 강남 외선 막차 00:38 시나리오.
      const schedules = [
        sched('22:00:00', 'evening'),
        sched('23:30:00', 'late-evening'),
        sched('00:38:00', 'true-last-after-midnight'),
      ];
      expect(getLastTrain(schedules)?.trainNumber).toBe('true-last-after-midnight');
    });

    it('returns null on empty input', () => {
      expect(getLastTrain([])).toBeNull();
    });

    it('handles malformed arrivalTime by treating it as the latest (Infinity rank)', () => {
      // Defensive: malformed entries should not silently appear as 첫차.
      // They sort to Infinity (latest), so the first-train search ignores them,
      // and the last-train search exposes them (caller can inspect/filter).
      const schedules = [
        sched('06:00:00', 'good'),
        sched('not-a-time', 'bad'),
      ];
      expect(getFirstTrain(schedules)?.trainNumber).toBe('good');
      expect(getLastTrain(schedules)?.trainNumber).toBe('bad');
    });
  });
});

// feat-korail-timetable — 수인분당선은 KRIC stationTimetable 키 게이트 provider.
describe('useTrainSchedule — KRIC provider (수인분당선)', () => {
  const KRIC_ROWS = [
    {
      trainNo: 'K1001',
      arrivalTime: '23:59:00',
      departureTime: '23:59:30',
      originStationName: '인천',
      destinationName: '청량리',
      direction: '1' as const,
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    (isKricApiKeyConfigured as jest.Mock).mockReturnValue(false);
    (findKricStationCode as jest.Mock).mockReturnValue('K215');
    (getKricStationTimetable as jest.Mock).mockResolvedValue([]);
    (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue([]);
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  });

  it('keeps the 미제공 message and makes no KRIC call when the env value is missing', async () => {
    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '선릉', lineNumber: '수인분당선' })
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBe('이 노선의 시간표는 제공되지 않습니다.');
    expect(getKricStationTimetable).not.toHaveBeenCalled();
    expect(seoulSubwayApi.getStationTimetable).not.toHaveBeenCalled();
  });

  it.each(['수인분당선', '분당선', 'bundang'])(
    'fetches from KRIC for %s when configured and maps ScheduleItem fields',
    async (lineNumber) => {
      (isKricApiKeyConfigured as jest.Mock).mockReturnValue(true);
      (getKricStationTimetable as jest.Mock).mockResolvedValue(KRIC_ROWS);

      const { result } = renderHook(() =>
        useTrainSchedule({ stationName: '선릉', lineNumber, direction: '1', dayType: 'weekday' })
      );
      await waitFor(() => expect(result.current.schedules).toHaveLength(1));

      expect(getKricStationTimetable).toHaveBeenCalledWith(
        'K215',
        expect.objectContaining({ lnCd: 'K1', railOprIsttCd: 'KR' }),
        '8',
        '1'
      );
      expect(seoulSubwayApi.getStationTimetable).not.toHaveBeenCalled();
      expect(result.current.error).toBeNull();
      expect(result.current.schedules[0]).toEqual({
        trainNumber: 'K1001',
        arrivalTime: '23:59:00',
        departureTime: '23:59:30',
        destinationName: '청량리',
        originStationName: '인천',
        dayType: 'weekday',
        direction: 'up',
      });
    }
  );

  it('maps saturday/holiday to KRIC dayCd 7/9 and caches under a kric-scoped key', async () => {
    (isKricApiKeyConfigured as jest.Mock).mockReturnValue(true);
    (getKricStationTimetable as jest.Mock).mockResolvedValue(KRIC_ROWS);

    const { result, rerender } = renderHook(
      (props: { dayType: 'saturday' | 'holiday' }) =>
        useTrainSchedule({ stationName: '선릉', lineNumber: '수인분당선', direction: '2', dayType: props.dayType }),
      { initialProps: { dayType: 'saturday' as 'saturday' | 'holiday' } }
    );
    await waitFor(() => expect(result.current.schedules).toHaveLength(1));
    expect(getKricStationTimetable).toHaveBeenLastCalledWith('K215', expect.anything(), '7', '2');

    rerender({ dayType: 'holiday' });
    await waitFor(() =>
      expect(getKricStationTimetable).toHaveBeenLastCalledWith('K215', expect.anything(), '9', '2')
    );

    const keys = (AsyncStorage.setItem as jest.Mock).mock.calls.map((c) => c[0] as string);
    expect(keys.length).toBeGreaterThan(0);
    keys.forEach((k) => expect(k).toMatch(/^timetable:kric-v2:KR:K1:K215:/));
  });

  it('같은 stinCd(청량리 K209)라도 노선(lnCd)이 다르면 캐시 키가 달라 서로의 캐시를 쓰지 않는다', async () => {
    (isKricApiKeyConfigured as jest.Mock).mockReturnValue(true);
    (findKricStationCode as jest.Mock).mockReturnValue('K209');
    (getKricStationTimetable as jest.Mock).mockResolvedValue(KRIC_ROWS);

    const { result, rerender } = renderHook(
      (props: { lineNumber: string }) =>
        useTrainSchedule({ stationName: '청량리', lineNumber: props.lineNumber, direction: '1', dayType: 'weekday' }),
      { initialProps: { lineNumber: '수인분당선' } }
    );
    await waitFor(() => expect(result.current.schedules).toHaveLength(1));
    rerender({ lineNumber: '경의중앙선' });
    await waitFor(() => expect(getKricStationTimetable).toHaveBeenCalledTimes(2));

    const lnCds = (getKricStationTimetable as jest.Mock).mock.calls.map(
      (c) => (c[1] as { lnCd: string }).lnCd
    );
    expect(lnCds).toEqual(['K1', 'K4']);
    await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalledTimes(2));
    const keys = (AsyncStorage.setItem as jest.Mock).mock.calls.map((c) => c[0] as string);
    expect(keys).toEqual(['timetable:kric-v2:KR:K1:K209:1:1', 'timetable:kric-v2:KR:K4:K209:1:1']);
  });

  it('토요일: dayCd 7이 0행이면 9로 1회 더 조회하고 토요일 키에 캐시', async () => {
    (isKricApiKeyConfigured as jest.Mock).mockReturnValue(true);
    (getKricStationTimetable as jest.Mock).mockImplementation(
      async (_stinCd: string, _line: unknown, dayCd: string) => (dayCd === '9' ? KRIC_ROWS : [])
    );

    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '선릉', lineNumber: '수인분당선', direction: '2', dayType: 'saturday' })
    );
    await waitFor(() => expect(result.current.schedules).toHaveLength(1));

    const dayCds = (getKricStationTimetable as jest.Mock).mock.calls.map((c) => c[2]);
    expect(dayCds).toEqual(['7', '9']);
    expect(result.current.schedules[0]?.dayType).toBe('saturday');
    const keys = (AsyncStorage.setItem as jest.Mock).mock.calls.map((c) => c[0] as string);
    expect(keys).toEqual(['timetable:kric-v2:KR:K1:K215:2:2']);
  });

  it('토요일: dayCd 7에 데이터가 있으면 9를 호출하지 않는다', async () => {
    (isKricApiKeyConfigured as jest.Mock).mockReturnValue(true);
    (getKricStationTimetable as jest.Mock).mockResolvedValue(KRIC_ROWS);

    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '선릉', lineNumber: '수인분당선', direction: '2', dayType: 'saturday' })
    );
    await waitFor(() => expect(result.current.schedules).toHaveLength(1));
    const dayCds = (getKricStationTimetable as jest.Mock).mock.calls.map((c) => c[2]);
    expect(dayCds).toEqual(['7']);
  });

  it.each([
    ['weekday', ['8']],
    ['saturday', ['7', '9']],
    ['holiday', ['9']],
  ] as const)('%s: 0행 결과는 캐시에 저장하지 않는다 (호출 dayCd %p)', async (dayType, expected) => {
    (isKricApiKeyConfigured as jest.Mock).mockReturnValue(true);
    (getKricStationTimetable as jest.Mock).mockResolvedValue([]);

    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '선릉', lineNumber: '수인분당선', direction: '1', dayType })
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() =>
      expect((getKricStationTimetable as jest.Mock).mock.calls.map((c) => c[2])).toEqual(expected)
    );
    expect(result.current.schedules).toEqual([]);
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });

  describe('오류 vs 데이터 없음 구분', () => {
    const FAIL_MSG = '시간표를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
    const byDay = (m: Record<string, { status: string; rows: unknown[] }>) =>
      (fetchKricStationTimetable as jest.Mock).mockImplementation(
        async (_s: string, _l: unknown, dayCd: string) => m[dayCd] ?? { status: 'error', rows: [] }
      );
    const run = (dayType: 'weekday' | 'saturday') =>
      renderHook(() =>
        useTrainSchedule({ stationName: '선릉', lineNumber: '수인분당선', direction: '1', dayType })
      );

    const defaultFetchImpl = (fetchKricStationTimetable as jest.Mock).getMockImplementation();
    beforeEach(() => {
      (isKricApiKeyConfigured as jest.Mock).mockReturnValue(true);
    });
    afterEach(() => {
      (fetchKricStationTimetable as jest.Mock).mockImplementation(defaultFetchImpl);
    });

    it('전부 error → error 메시지, 캐시 안 함', async () => {
      byDay({});
      const { result } = run('saturday');
      await waitFor(() => expect(result.current.error).toBe(FAIL_MSG));
      expect(result.current.schedules).toEqual([]);
      expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    });

    it('7 no-data · 9 ok → 시간표', async () => {
      byDay({ '7': { status: 'no-data', rows: [] }, '9': { status: 'ok', rows: KRIC_ROWS } });
      const { result } = run('saturday');
      await waitFor(() => expect(result.current.schedules).toHaveLength(1));
      expect(result.current.error).toBeNull();
    });

    it('7 error · 9 no-data → 빈 시간표(오류 아님), 캐시 안 함', async () => {
      byDay({ '7': { status: 'error', rows: [] }, '9': { status: 'no-data', rows: [] } });
      const { result } = run('saturday');
      await waitFor(() => expect(fetchKricStationTimetable).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.error).toBeNull();
      expect(result.current.schedules).toEqual([]);
      expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    });

    it('7 error · 9 ok → 시간표', async () => {
      byDay({ '7': { status: 'error', rows: [] }, '9': { status: 'ok', rows: KRIC_ROWS } });
      const { result } = run('saturday');
      await waitFor(() => expect(result.current.schedules).toHaveLength(1));
    });

    it('평일 error → error 메시지, refresh 로 재조회하면 복구', async () => {
      byDay({});
      const { result } = run('weekday');
      await waitFor(() => expect(result.current.error).toBe(FAIL_MSG));
      byDay({ '8': { status: 'ok', rows: KRIC_ROWS } });
      await act(async () => {
        await result.current.refresh();
      });
      await waitFor(() => expect(result.current.schedules).toHaveLength(1));
      expect(result.current.error).toBeNull();
    });
  });

  it('serves a cached KRIC timetable without calling the API', async () => {
    (isKricApiKeyConfigured as jest.Mock).mockReturnValue(true);
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
      JSON.stringify({ data: KRIC_ROWS, timestamp: Date.now() })
    );

    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '선릉', lineNumber: '수인분당선', dayType: 'weekday' })
    );
    await waitFor(() => expect(result.current.schedules).toHaveLength(1));
    expect(getKricStationTimetable).not.toHaveBeenCalled();
  });

  it('shows station-not-found when the station has no fr_code', async () => {
    (isKricApiKeyConfigured as jest.Mock).mockReturnValue(true);
    (findKricStationCode as jest.Mock).mockReturnValue(null);

    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '없는역', lineNumber: '수인분당선' })
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toContain('역 정보를 찾을 수 없습니다');
    expect(getKricStationTimetable).not.toHaveBeenCalled();
  });

  it('leaves 1~9호선 on the Seoul path even with the KRIC env value set', async () => {
    (isKricApiKeyConfigured as jest.Mock).mockReturnValue(true);
    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '선릉', lineNumber: '2' })
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(seoulSubwayApi.getStationTimetable).toHaveBeenCalled();
    expect(getKricStationTimetable).not.toHaveBeenCalled();
  });

  // 경의선·경춘선은 feat-kric-branch-lines에서 KRIC provider가 됐다 → provider 'none' 노선('10')으로 검증
  it('keeps 미제공 for other non-KRIC lines even with the env value set', async () => {
    (isKricApiKeyConfigured as jest.Mock).mockReturnValue(true);
    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '서울역', lineNumber: '10' })
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('이 노선의 시간표는 제공되지 않습니다.');
    expect(getKricStationTimetable).not.toHaveBeenCalled();
  });
});


// 2026-12-30 실제 SearchSTNTimeTableByIDService 평일 응답에서 줄인 행 (키: <station_cd>-<요일>-<방향>)
describe('useTrainSchedule — 1~9호선 실제 응답 행', () => {
  const load = async (
    key: keyof typeof seoulTimetableRows,
    stationName: string,
    lineNumber: string
  ): Promise<ReturnType<typeof useTrainSchedule>> => {
    const [stationCode, , direction] = key.split('-');
    (findStationCdByNameAndLine as jest.Mock).mockReturnValue(stationCode);
    (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue(seoulTimetableRows[key]);
    const { result } = renderHook(() =>
      useTrainSchedule({ stationName, lineNumber, direction: direction === '1' ? '1' : '2', dayType: 'weekday' })
    );
    await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalled());
    await waitFor(() => expect(result.current.loading).toBe(false));
    return result.current;
  };
  const timeAndDestination = (
    item: ReturnType<typeof getLastTrain>
  ): readonly [string, string] | null => (item ? [displayTimeOf(item), item.destinationName] : null);

  beforeEach(() => {
    jest.clearAllMocks();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  });

  it('행선지·출발역 이름을 SUBWAYENAME·SUBWAYSNAME에서 읽는다', async () => {
    const { schedules } = await load('3763-1-1', '석남', '7');
    expect(schedules[0]).toEqual(expect.objectContaining({ destinationName: '장암', originStationName: '석남' }));
  });

  it('건대입구 상행 막차는 종착 열차(00:55)가 아니라 00:41 태릉입구행이다', async () => {
    const { schedules } = await load('2729-1-1', '건대입구', '7');
    expect(timeAndDestination(getLastTrain(schedules))).toEqual(['24:41:30', '태릉입구']);
  });

  it('산곡 상행은 첫차 05:31, 막차 00:33 온수행이다', async () => {
    const { schedules } = await load('3762-1-1', '산곡', '7');
    expect(timeAndDestination(getFirstTrain(schedules))).toEqual(['05:31:30', '장암']);
    expect(timeAndDestination(getLastTrain(schedules))).toEqual(['24:33:30', '온수']);
  });

  it.each([
    ['3763-1-2', '석남'],
    ['2711-1-1', '장암'],
  ] as const)('%s %s: 모두 종착 열차면 0행이고 오류가 아니다', async (key, stationName) => {
    const { schedules, upcomingTrains, error } = await load(key, stationName, '7');
    expect(schedules).toEqual([]);
    expect(upcomingTrains).toEqual([]);
    expect(error).toBeNull();
  });

  it('성수 방향 1: 성수행이라도 출발 시각이 있으면 남기고 종착 행만 뺀다', async () => {
    const rows = seoulTimetableRows['0211-1-1'];
    const { schedules } = await load('0211-1-1', '성수', '2');
    const departing = rows.filter((row) => row.LEFTTIME !== '00:00:00');
    expect(departing.length).toBeLessThan(rows.length);
    expect(schedules.map((item) => item.trainNumber)).toEqual(departing.map((row) => row.TRAIN_NO));
    expect(schedules.some((item) => item.destinationName === '성수')).toBe(true);
    expect(schedules.some((item) => item.departureTime > '17:24:00')).toBe(true);
  });

  it('자정 출발(24:00:00)은 종착 자리표시(00:00:00)와 구분해 남긴다', async () => {
    const base = seoulTimetableRows['0211-1-1'][0]!;
    (findStationCdByNameAndLine as jest.Mock).mockReturnValue('0211');
    (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue([
      { ...base, TRAIN_NO: 'MIDNIGHT', DESTSTATION: '0211', LEFTTIME: '24:00:00' },
      { ...base, TRAIN_NO: 'BLANK', DESTSTATION: '0211', LEFTTIME: '' },
    ]);
    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '성수', lineNumber: '2', dayType: 'weekday' })
    );
    await waitFor(() => expect(result.current.schedules).not.toEqual([]));
    expect(result.current.schedules.map((item) => item.trainNumber)).toEqual(['MIDNIGHT']);
  });

  // 합성 데이터: 실제 응답에서 관측된 행이 아니다. 도착역 조건만 따로 고정한다.
  it('도착역이 다른 역이면 LEFTTIME 00:00:00 행도 남긴다 (합성 데이터)', async () => {
    const base = seoulTimetableRows['0211-1-1'][0]!;
    (findStationCdByNameAndLine as jest.Mock).mockReturnValue('0211');
    (seoulSubwayApi.getStationTimetable as jest.Mock).mockResolvedValue([
      { ...base, TRAIN_NO: 'SYNTHETIC', STATION_CD: '0211', DESTSTATION: '0201', LEFTTIME: '00:00:00' },
    ]);
    const { result } = renderHook(() =>
      useTrainSchedule({ stationName: '성수', lineNumber: '2', dayType: 'weekday' })
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.schedules.map((item) => item.trainNumber)).toEqual(['SYNTHETIC']);
  });
});

describe('displayTimeOf (출발 시각 우선 표시 — 실기기 2026-12-02 공식 시간표 대조)', () => {
  const item = (arrivalTime: string, departureTime: string) => ({
    trainNumber: 'T',
    arrivalTime,
    departureTime,
    destinationName: 'X',
    originStationName: 'Y',
    dayType: 'weekday' as const,
    direction: 'up' as const,
  });

  it('홍대입구 경의중앙 첫차: KRIC arv 05:31:30 · dpt 05:32:00 → 05:32:00', () => {
    expect(displayTimeOf(item('05:31:30', '05:32:00'))).toBe('05:32:00');
  });

  it('정자 신분당 막차: 자정 넘긴 출발 시각을 그대로 쓴다', () => {
    expect(displayTimeOf(item('00:17:30', '00:18:00'))).toBe('00:18:00');
  });

  it('자정 경계(arv 23:59:40 · dpt 00:00:10)도 출발 시각', () => {
    expect(displayTimeOf(item('23:59:40', '00:00:10'))).toBe('00:00:10');
  });

  it('서울 API 종착 행: LEFTTIME 빈 문자열이면 도착 시각으로 폴백', () => {
    expect(displayTimeOf(item('05:27:30', ''))).toBe('05:27:30');
  });

  it("서울 API 종착 행: LEFTTIME '00:00:00' 자리표시면 도착 시각으로 폴백", () => {
    expect(displayTimeOf(item('23:41:00', '00:00:00'))).toBe('23:41:00');
  });

  it("도착이 '00:00:00' 자리표시(시발역 행)이고 출발이 정상이면 출발 시각", () => {
    expect(displayTimeOf(item('00:00:00', '05:30:00'))).toBe('05:30:00');
  });

  it('출발이 도착보다 이른 비정상 값이면 도착 시각으로 폴백', () => {
    expect(displayTimeOf(item('10:00:00', '09:10:00'))).toBe('10:00:00');
  });

  it('파싱 불가 출발 시각이면 도착 시각으로 폴백', () => {
    expect(displayTimeOf(item('10:00:00', 'not-a-time'))).toBe('10:00:00');
  });

  it('getFirstTrain/getLastTrain도 출발 시각 기준으로 고른다', () => {
    // 도착 기준이면 A가 첫차지만, 출발 기준이면 B(05:30:00)가 먼저 떠난다.
    const a = { ...item('05:29:00', '05:31:00'), trainNumber: 'A' };
    const b = { ...item('05:29:30', '05:30:00'), trainNumber: 'B' };
    expect(getFirstTrain([a, b])?.trainNumber).toBe('B');
    expect(getLastTrain([a, b])?.trainNumber).toBe('A');
  });
});

describe('displayTimeOf — 자정·운행일 경계 (FIX1 P3-2)', () => {
  const item = (arrivalTime: string, departureTime: string) => ({ arrivalTime, departureTime });

  it('도착 23:59:30 · 출발 00:00:00은 정상 자정 출발 → 00:00:00', () => {
    expect(displayTimeOf(item('23:59:30', '00:00:00'))).toBe('00:00:00');
  });

  it('운행일 경계 도착 03:59:30 · 출발 04:00:00 → 04:00:00', () => {
    expect(displayTimeOf(item('03:59:30', '04:00:00'))).toBe('04:00:00');
  });

  it('같은 분 안의 역전(출발 10:00:00 < 도착 10:00:30)은 도착 폴백', () => {
    expect(displayTimeOf(item('10:00:30', '10:00:00'))).toBe('10:00:30');
  });

  it('출발 00:00:00이어도 도착이 10분 넘게 앞서면(23:41) 자리표시 → 도착', () => {
    expect(displayTimeOf(item('23:41:00', '00:00:00'))).toBe('23:41:00');
  });

  it('10분 경계: 차이 600초는 출발, 601초는 도착', () => {
    expect(displayTimeOf(item('10:00:00', '10:10:00'))).toBe('10:10:00');
    expect(displayTimeOf(item('10:00:00', '10:10:01'))).toBe('10:00:00');
  });

  it('서울 빈 값·00:00:00 자리표시 폴백 유지', () => {
    expect(displayTimeOf(item('10:00:00', ''))).toBe('10:00:00');
    expect(displayTimeOf(item('10:00:00', '00:00:00'))).toBe('10:00:00');
    expect(displayTimeOf(item('00:00:00', '05:30:00'))).toBe('05:30:00');
    expect(displayTimeOf(item('00:00:00', '00:00:00'))).toBe('00:00:00');
  });
});
