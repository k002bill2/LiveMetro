/**
 * StationTimetableSection — 실제 useTrainSchedule 통합 (FIX1 P3-1)
 *
 * mock 훅 테스트는 settle 가드의 렌더 경합을 못 잡는다 → 실제 훅 + KRIC fetch만 mock.
 * 호출 기록은 `${dayCd}/${direction}` 문자열.
 */

import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { fetchKricStationTimetable } from '@/services/api/kricTimetableApi';

import { StationTimetableSection } from '../StationTimetableSection';

jest.mock('@/services/theme/themeContext', () => ({
  useTheme: () => ({ isDark: false }),
}));

jest.mock('react-native-svg', () => {
  const View = require('react-native').View;
  return {
    __esModule: true,
    default: View,
    Svg: View,
    G: View,
    Path: View,
    Circle: View,
    Rect: View,
    Line: View,
    Polyline: View,
    Polygon: View,
    Defs: View,
    LinearGradient: View,
    Stop: View,
  };
});

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/services/api/seoulSubwayApi', () => {
  class TimetableUnsupportedOnWebError extends Error {}
  return {
    seoulSubwayApi: { getStationTimetable: jest.fn().mockResolvedValue([]) },
    TimetableUnsupportedOnWebError,
  };
});

jest.mock('@/services/data/stationsDataService', () => ({
  findStationCdByNameAndLine: jest.fn().mockReturnValue('0222'),
}));

jest.mock('@/services/api/kricTimetableApi', () => ({
  ...jest.requireActual('@/services/api/kricTimetableApi'),
  isKricApiKeyConfigured: jest.fn().mockReturnValue(true),
  findKricStationCode: jest.fn().mockReturnValue('K515'),
  fetchKricStationTimetable: jest.fn(),
}));

const ROW = {
  trainNo: 'K1',
  arrivalTime: '05:30:00',
  departureTime: '05:30:30',
  originStationName: '판교',
  destinationName: '여주',
  direction: '2' as const,
};

type Status = 'ok' | 'no-data' | 'error';
const mockFetch = fetchKricStationTimetable as jest.Mock;

/** direction별 응답 지정. 호출 기록은 mockFetch.mock.calls (dayCd = 3번째, direction = 4번째 인자). */
const setResponses = (byDirection: Record<string, Status>): void => {
  mockFetch.mockImplementation(async (_stin: string, _line: unknown, _dayCd: string, dir: string) => {
    const status = byDirection[dir] ?? 'no-data';
    return { status, rows: status === 'ok' ? [ROW] : [] };
  });
};
const calls = (): string[] => mockFetch.mock.calls.map((c) => `${c[2] as string}/${c[3] as string}`);
const flush = async (): Promise<void> => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
};

const renderSection = (onSwitch?: jest.Mock): ReturnType<typeof render> =>
  render(
    <StationTimetableSection
      stationName="판교"
      lineId="경강선"
      direction="up"
      enabled
      onSwitchDirection={onSwitch}
      testID="tt"
    />,
  );

describe('StationTimetableSection + 실제 useTrainSchedule', () => {
  beforeEach(() => {
    // 실행 요일에 따라 getCurrentWeekTag의 dayCd(평일 8/토 7/휴일 9)가 바뀌므로 Date만 평일(수 10:00 KST)로 고정
    jest.useFakeTimers({
      now: new Date('2026-12-02T10:00:00+09:00'),
      doNotFake: [
        'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate',
        'clearImmediate', 'nextTick', 'queueMicrotask', 'performance',
        'requestAnimationFrame', 'cancelAnimationFrame',
      ],
    });
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('종착역 마운트 → 호출 [현재, 반대], 버튼 표시', async () => {
    setResponses({ '1': 'no-data', '2': 'ok' });
    const { getByTestId } = renderSection(jest.fn());
    await waitFor(() => expect(getByTestId('tt-switch-direction')).toBeTruthy());
    expect(calls()).toEqual(['8/1', '8/2']);
  });

  it('버튼 탭 후에도 추가 fetch 0 (방금 빈 결과로 확인한 방향을 다시 조회하지 않음)', async () => {
    setResponses({ '1': 'no-data', '2': 'ok' });
    const onSwitch = jest.fn();
    const { getByTestId } = renderSection(onSwitch);
    await waitFor(() => expect(getByTestId('tt-switch-direction')).toBeTruthy());
    const before = calls().length;
    fireEvent.press(getByTestId('tt-switch-direction'));
    await flush();
    expect(onSwitch).toHaveBeenCalledWith('down');
    expect(calls()).toHaveLength(before);
  });

  it('요일 전환 시 현재 방향 조회(7→9 폴백)가 끝난 뒤에만 반대 방향 조회', async () => {
    setResponses({ '1': 'no-data', '2': 'ok' });
    const { getByTestId } = renderSection(jest.fn());
    await waitFor(() => expect(getByTestId('tt-switch-direction')).toBeTruthy());
    mockFetch.mockClear();

    fireEvent.press(getByTestId('tt-tab-saturday'));
    await waitFor(() => expect(calls().some((c) => c.endsWith('/2'))).toBe(true));

    const seq = calls();
    expect(seq.filter((c) => c.endsWith('/1'))).toEqual(['7/1', '9/1']);
    const lastCurrent = seq.map((c) => c.endsWith('/1')).lastIndexOf(true);
    const firstOpposite = seq.findIndex((c) => c.endsWith('/2'));
    expect(firstOpposite).toBeGreaterThan(lastCurrent);
  });

  it('일반 역(현재 방향에 데이터) → 반대 방향 호출 0, 버튼 없음', async () => {
    setResponses({ '1': 'ok', '2': 'ok' });
    const { queryByTestId } = renderSection(jest.fn());
    await flush();
    expect(calls()).toEqual(['8/1']);
    expect(queryByTestId('tt-switch-direction')).toBeNull();
  });

  it('현재 방향 조회 오류 → 반대 방향 호출 0, 버튼 없음', async () => {
    setResponses({ '1': 'error', '2': 'ok' });
    const { queryByTestId } = renderSection(jest.fn());
    await flush();
    expect(calls().every((c) => c.endsWith('/1'))).toBe(true);
    expect(queryByTestId('tt-switch-direction')).toBeNull();
  });
});
