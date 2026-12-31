/**
 * StationTimetableSection — 1~9호선 실제 응답 행 + 실제 useTrainSchedule 통합.
 * 서울 API 호출만 mock 하고 역 코드 조회·변환·칩 필터·첫차/막차는 실제 코드로 검증한다.
 */

import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import seoulTimetableRows from '@/services/api/__tests__/fixtures/seoulTimetableRows.json';
import { seoulSubwayApi } from '@/services/api/seoulSubwayApi';

import { StationTimetableSection } from '../StationTimetableSection';

jest.mock('@/services/theme/themeContext', () => ({
  useTheme: () => ({ isDark: false }),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/services/api/seoulSubwayApi', () => {
  class TimetableUnsupportedOnWebError extends Error {}
  return {
    seoulSubwayApi: { getStationTimetable: jest.fn() },
    TimetableUnsupportedOnWebError,
  };
});

const rowsByKey: Readonly<Record<string, readonly unknown[]>> = seoulTimetableRows;

const renderSection = (
  stationName: string,
  direction: 'up' | 'down',
  onSwitchDirection?: jest.Mock
): ReturnType<typeof render> =>
  render(
    <StationTimetableSection
      stationName={stationName}
      lineId="7"
      direction={direction}
      enabled
      onSwitchDirection={onSwitchDirection}
      testID="tt"
    />
  );

describe('StationTimetableSection + 서울 시간표 실제 행', () => {
  beforeEach(() => {
    // 평일(수) 00:20 KST 고정(운행일 끝 시간대라 접힌 그리드에 막차가 보인다) — Date만 가짜로 둔다.
    jest.useFakeTimers({
      now: new Date('2026-12-02T00:20:00+09:00'),
      doNotFake: [
        'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate',
        'clearImmediate', 'nextTick', 'queueMicrotask', 'performance',
        'requestAnimationFrame', 'cancelAnimationFrame',
      ],
    });
    (seoulSubwayApi.getStationTimetable as jest.Mock).mockImplementation(
      async (stationCode: string, weekTag: string, direction: string) =>
        rowsByKey[`${stationCode}-${weekTag}-${direction}`] ?? []
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([
    ['강남구청', ['장암', '도봉산', '수락산', '청담', '태릉입구', '건대입구']],
    ['산곡', ['장암', '도봉산', '수락산', '태릉입구', '건대입구', '내방', '온수']],
  ] as const)('%s 상행: 행선지마다 칩을 하나씩 보여준다', async (stationName, destinations) => {
    const { getByTestId } = renderSection(stationName, 'up');
    await waitFor(() => expect(getByTestId('tt-destinations')).toBeTruthy());
    const chips = getByTestId('tt-destinations').props.data as readonly { label: string }[];
    expect(chips[0]?.label).toBe('전체');
    expect(chips.slice(1).map((chip) => chip.label).sort()).toEqual([...destinations].sort());
  });

  it('강남구청 상행: 칩을 바꾸면 머리글·첫차/막차·그리드가 그 행선지로 바뀌고 전체로 돌아온다', async () => {
    const { getByTestId, getByText, getByLabelText, queryByLabelText } = renderSection('강남구청', 'up');
    await waitFor(() => expect(getByText('첫차 05:48 ・ 막차 00:49')).toBeTruthy());
    expect(getByText('상행')).toBeTruthy();

    fireEvent.press(getByTestId('tt-destinations-chip-태릉입구'));
    expect(getByText('첫차 00:34 ・ 막차 00:34')).toBeTruthy();
    expect(getByText('태릉입구 방면')).toBeTruthy();
    expect(getByLabelText(/^00시 34분/)).toBeTruthy();
    expect(queryByLabelText(/^00시 49분/)).toBeNull();

    fireEvent.press(getByTestId('tt-destinations-chip-건대입구'));
    expect(getByText('첫차 00:49 ・ 막차 00:49')).toBeTruthy();
    expect(getByText('건대입구 방면')).toBeTruthy();
    expect(queryByLabelText(/^00시 34분/)).toBeNull();

    fireEvent.press(getByTestId('tt-destinations-chip-__all__'));
    expect(getByText('첫차 05:48 ・ 막차 00:49')).toBeTruthy();
  });

  it('석남 하행(모두 종착): 종착역 안내와 반대 방향 버튼을 보여준다', async () => {
    const onSwitch = jest.fn();
    const { getByTestId, getByText } = renderSection('석남', 'down', onSwitch);
    await waitFor(() => expect(getByTestId('tt-switch-direction')).toBeTruthy());
    expect(getByText('이 방향으로 출발하는 열차가 없습니다(종착역)')).toBeTruthy();
    fireEvent.press(getByTestId('tt-switch-direction'));
    expect(onSwitch).toHaveBeenCalledWith('up');
  });
});

describe('StationTimetableSection 초기 요일 탭은 운행일·공휴일 기준', () => {
  // 산곡 7호선 상행의 요일별 첫차·막차(평일 00:33, 휴일 23:48)를 줄인 행.
  const LAST_TRAIN_BY_WEEK_TAG: Readonly<Record<string, string>> = {
    '1': '00:33:00',
    '2': '23:48:00',
    '3': '23:48:00',
  };
  const makeRow = (trainNo: string, time: string, weekTag: string): Record<string, string> => ({
    STATION_CD: '3762',
    TRAIN_NO: trainNo,
    ARRIVETIME: time,
    LEFTTIME: time,
    SUBWAYSNAME: '석남',
    SUBWAYENAME: '장암',
    DESTSTATION: '2711',
    WEEK_TAG: weekTag,
    INOUT_TAG: '1',
  });
  const getTimetable = seoulSubwayApi.getStationTimetable as jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers({
      doNotFake: [
        'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate',
        'clearImmediate', 'nextTick', 'queueMicrotask', 'performance',
        'requestAnimationFrame', 'cancelAnimationFrame',
      ],
    });
    getTimetable.mockReset();
    getTimetable.mockImplementation(async (_stationCode: string, weekTag: string) => [
      makeRow('7001', '05:40:00', weekTag),
      makeRow('7999', LAST_TRAIN_BY_WEEK_TAG[weekTag] ?? '', weekTag),
    ]);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([
    ['2027-01-01T14:00:00+09:00', 'holiday', '3', '23:48', '14:00'],
    ['2027-01-01T00:20:00+09:00', 'weekday', '1', '00:33', '00:20'],
    ['2027-01-09T00:20:00+09:00', 'weekday', '1', '00:33', '00:20'],
    ['2027-01-02T00:20:00+09:00', 'holiday', '3', '23:48', '00:20'],
    ['2027-01-11T00:20:00+09:00', 'holiday', '3', '23:48', '00:20'],
    ['2027-01-09T03:59:00+09:00', 'weekday', '1', '00:33', '03:59'],
    ['2027-01-09T04:00:00+09:00', 'saturday', '2', '23:48', '04:00'],
  ] as const)('%s → %s 탭, weekTag %s, 막차 %s, 현재 %s', async (iso, tab, weekTag, last, clock) => {
    jest.setSystemTime(new Date(iso));
    const { getByTestId, getByText } = renderSection('산곡', 'up');

    await waitFor(() => expect(getByText(/^첫차 /)).toBeTruthy());
    expect(getByTestId(`tt-tab-${tab}`).props.accessibilityState).toEqual({ selected: true });
    expect(getTimetable.mock.calls.map((call) => call[1])).toEqual([weekTag]);
    expect(getByText(`첫차 05:40 ・ 막차 ${last}`)).toBeTruthy();
    expect(getByTestId('tt-now')).toHaveTextContent(`현재 ${clock}`);
  });

  it('직접 고른 탭은 운행일이 바뀐 뒤 다시 조회해도 유지한다', async () => {
    jest.setSystemTime(new Date('2027-01-09T03:59:00+09:00'));
    const { getByTestId, getByText, rerender } = renderSection('산곡', 'up');
    await waitFor(() => expect(getByText('첫차 05:40 ・ 막차 00:33')).toBeTruthy());

    fireEvent.press(getByTestId('tt-tab-holiday'));
    await waitFor(() => expect(getByText('첫차 05:40 ・ 막차 23:48')).toBeTruthy());

    jest.setSystemTime(new Date('2027-01-09T04:01:00+09:00'));
    getTimetable.mockClear();
    rerender(
      <StationTimetableSection stationName="산곡" lineId="7" direction="down" enabled testID="tt" />
    );
    await waitFor(() => expect(getTimetable).toHaveBeenCalled());
    await waitFor(() => expect(getByText('첫차 05:40 ・ 막차 23:48')).toBeTruthy());

    expect(getTimetable.mock.calls.map((call) => call[1])).toEqual(['3']);
    expect(getByTestId('tt-tab-holiday').props.accessibilityState).toEqual({ selected: true });
  });
});
