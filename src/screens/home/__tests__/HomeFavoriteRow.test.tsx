/**
 * HomeFavoriteRow — which train's ETA reaches the FavoriteRow.
 *
 * Regression 1 (2026-10-05, SM-N971N): 4 of 5 home favorites showed "0분" while
 * the API was healthy. trains[0] often has arrivalTime === null (#358 leaves
 * unknown ETAs as null), and the row turned that null into 0 seconds.
 *
 * Regression 2 (same day, raw API at 선릉): the snapshot is per station, so a
 * 수인분당 favorite also received 2호선 trains and both directions. Picking the
 * earliest of all of them pinned transfer stations to "0분" almost constantly.
 * The row now follows the favorite's own line and saved direction, matching
 * the Favorites tab.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { HomeFavoriteRow } from '../HomeFavoriteRow';
import type { Station } from '@models/train';

jest.mock('@hooks/useRealtimeTrains', () => ({
  useRealtimeTrains: jest.fn(() => ({ trains: [] })),
}));

// FavoriteRow stub surfaces the props this row computes.
jest.mock('@components/design', () => {
  const ReactModule = require('react');
  const { Text, View } = require('react-native');
  return {
    FavoriteRow: ({
      nextMinutes,
      imminent,
      destinationLabel,
      connectionLost,
      lines,
      lineBadgeLayout,
    }: {
      nextMinutes: number | null;
      imminent?: boolean;
      destinationLabel?: string;
      connectionLost?: boolean;
      lines: string[];
      lineBadgeLayout?: string;
    }) =>
      ReactModule.createElement(
        View,
        null,
        ReactModule.createElement(Text, { testID: 'lines' }, lines.join(',')),
        ReactModule.createElement(Text, { testID: 'layout' }, lineBadgeLayout ?? ''),
        ReactModule.createElement(Text, { testID: 'conn' }, String(Boolean(connectionLost))),
        ReactModule.createElement(
          Text,
          { testID: 'minutes' },
          nextMinutes === null ? 'null' : String(nextMinutes),
        ),
        ReactModule.createElement(Text, { testID: 'imminent' }, String(Boolean(imminent))),
        ReactModule.createElement(Text, { testID: 'dest' }, destinationLabel ?? ''),
      ),
  };
});

const { useRealtimeTrains } = jest.requireMock('@hooks/useRealtimeTrains') as {
  useRealtimeTrains: jest.Mock;
};

const station: Station = {
  id: '1023',
  name: '선릉',
  nameEn: 'Seolleung',
  lineId: '2',
  coordinates: { latitude: 0, longitude: 0 },
  transfers: [],
};

const inSec = (sec: number): Date => new Date(Date.now() + sec * 1000 + 500);

type RowOverrides = Partial<React.ComponentProps<typeof HomeFavoriteRow>>;

const renderRow = (overrides: RowOverrides = {}) =>
  render(
    <HomeFavoriteRow station={station} isFocused onPress={jest.fn()} {...overrides} />,
  );

describe('HomeFavoriteRow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('transfer line badges (dr2-shell, artboard 01)', () => {
    it('passes only its own line for a non-transfer station, stacked', () => {
      useRealtimeTrains.mockReturnValue({ trains: [] });
      const { getByTestId } = renderRow();
      expect(getByTestId('lines')).toHaveTextContent('2');
      expect(getByTestId('layout')).toHaveTextContent('stack');
    });

    it('appends the transfer line after its own line', () => {
      useRealtimeTrains.mockReturnValue({ trains: [] });
      const { getByTestId } = renderRow({
        station: { ...station, transfers: ['수인분당선'] },
      });
      expect(getByTestId('lines')).toHaveTextContent('2,수인분당선');
    });

    it('drops a transfer equal to its own line and caps at two badges', () => {
      useRealtimeTrains.mockReturnValue({ trains: [] });
      const { getByTestId } = renderRow({
        station: { ...station, transfers: ['2', '수인분당선', '9'] },
      });
      expect(getByTestId('lines')).toHaveTextContent('2,수인분당선');
    });
  });

  describe('unknown ETA (null) is not "0분"', () => {
    it('passes null when there are no trains', () => {
      useRealtimeTrains.mockReturnValue({ trains: [] });
      const { getByTestId } = renderRow();
      expect(getByTestId('minutes')).toHaveTextContent('null');
    });

    it('passes null when no train has a known arrival time', () => {
      useRealtimeTrains.mockReturnValue({
        trains: [{ lineId: '2', direction: 'up', arrivalTime: null, finalDestination: '성수' }],
      });
      const { getByTestId } = renderRow({ isFirst: true });
      expect(getByTestId('minutes')).toHaveTextContent('null');
      expect(getByTestId('imminent')).toHaveTextContent('false');
    });

    it('skips a leading null-ETA train and uses the next known arrival', () => {
      useRealtimeTrains.mockReturnValue({
        trains: [
          { lineId: '2', direction: 'up', arrivalTime: null, finalDestination: '성수' },
          { lineId: '2', direction: 'up', arrivalTime: inSec(250), finalDestination: '홍대입구' },
        ],
      });
      const { getByTestId } = renderRow();
      expect(getByTestId('minutes')).toHaveTextContent('4');
      expect(getByTestId('dest')).toHaveTextContent('홍대입구 방면');
    });

    it('still reports 0 minutes for a train that is genuinely arriving', () => {
      useRealtimeTrains.mockReturnValue({
        trains: [{ lineId: '2', direction: 'up', arrivalTime: inSec(20), finalDestination: '성수' }],
      });
      const { getByTestId } = renderRow({ isFirst: true });
      expect(getByTestId('minutes')).toHaveTextContent('0');
      expect(getByTestId('imminent')).toHaveTextContent('true');
    });
  });

  describe('connection lost', () => {
    it('flags connectionLost when the realtime hook reports an error', () => {
      useRealtimeTrains.mockReturnValue({ trains: [], error: '최대 재시도 횟수(3)에 도달했습니다.' });
      const { getByTestId } = renderRow();
      expect(getByTestId('conn')).toHaveTextContent('true');
    });

    it('does not flag connectionLost when there is no error', () => {
      useRealtimeTrains.mockReturnValue({ trains: [], error: null });
      const { getByTestId } = renderRow();
      expect(getByTestId('conn')).toHaveTextContent('false');
    });
  });

  describe('stale cached ETA (#360)', () => {
    it('passes null when the only ETA is long past (API failing, cache stale)', () => {
      useRealtimeTrains.mockReturnValue({
        trains: [{ lineId: '2', direction: 'up', arrivalTime: inSec(-300), finalDestination: '성수' }],
      });
      const { getByTestId } = renderRow();
      expect(getByTestId('minutes')).toHaveTextContent('null');
    });

    it('skips a stale ETA and uses the next fresh one', () => {
      useRealtimeTrains.mockReturnValue({
        trains: [
          { lineId: '2', direction: 'up', arrivalTime: inSec(-300), finalDestination: '성수' },
          { lineId: '2', direction: 'up', arrivalTime: inSec(130), finalDestination: '홍대입구' },
        ],
      });
      const { getByTestId } = renderRow();
      expect(getByTestId('minutes')).toHaveTextContent('2');
      expect(getByTestId('dest')).toHaveTextContent('홍대입구 방면');
    });

    it('re-judges a non-first row on a clock tick, with no new data (quota exhausted)', () => {
      jest.useFakeTimers();
      try {
        jest.setSystemTime(new Date('2026-10-05T07:00:00.000Z'));
        const cached = [
          { lineId: '2', direction: 'up', arrivalTime: new Date(Date.now() + 30_000), finalDestination: '성수' },
        ];
        useRealtimeTrains.mockReturnValue({ trains: cached });
        const { getByTestId } = renderRow({ isFirst: false });
        expect(getByTestId('minutes')).toHaveTextContent('0');

        // 5 minutes pass, no callback, no parent re-render.
        act(() => {
          jest.advanceTimersByTime(5 * 60_000);
        });
        expect(getByTestId('minutes')).toHaveTextContent('null');
      } finally {
        jest.useRealTimers();
      }
    });

    it('keeps "0분" for a train that arrived moments ago (within grace)', () => {
      useRealtimeTrains.mockReturnValue({
        trains: [{ lineId: '2', direction: 'up', arrivalTime: inSec(-20), finalDestination: '성수' }],
      });
      const { getByTestId } = renderRow();
      expect(getByTestId('minutes')).toHaveTextContent('0');
    });
  });

  describe("follows the favorite's line and saved direction", () => {
    // 선릉 snapshot shape from the 2026-10-05 raw API: 수인분당(1075) + 2호선(1002).
    const seolleungSnapshot = [
      { lineId: '1075', direction: 'down', arrivalTime: inSec(0), finalDestination: '죽전' },
      { lineId: '1002', direction: 'up', arrivalTime: inSec(30), finalDestination: '성수' },
      { lineId: '1075', direction: 'up', arrivalTime: inSec(150), finalDestination: '왕십리' },
      { lineId: '1002', direction: 'down', arrivalTime: inSec(270), finalDestination: '성수' },
    ];

    it('ignores other lines at a transfer station (bundang slug vs 1075 subwayId)', () => {
      useRealtimeTrains.mockReturnValue({ trains: seolleungSnapshot });
      const { getByTestId } = renderRow({ lineId: 'bundang', direction: 'up' });
      expect(getByTestId('minutes')).toHaveTextContent('2');
      expect(getByTestId('dest')).toHaveTextContent('왕십리 방면');
    });

    it('ignores the opposite direction when a direction is saved', () => {
      useRealtimeTrains.mockReturnValue({ trains: seolleungSnapshot });
      const { getByTestId } = renderRow({ lineId: '2', direction: 'down' });
      expect(getByTestId('minutes')).toHaveTextContent('4');
    });

    it("considers both directions of the favorite's line when direction is 'both'", () => {
      useRealtimeTrains.mockReturnValue({ trains: seolleungSnapshot });
      const { getByTestId } = renderRow({ lineId: 'bundang', direction: 'both' });
      expect(getByTestId('minutes')).toHaveTextContent('0');
      expect(getByTestId('dest')).toHaveTextContent('죽전 방면');
    });

    it("falls back to the station's line when the favorite has no lineId", () => {
      useRealtimeTrains.mockReturnValue({ trains: seolleungSnapshot });
      const { getByTestId } = renderRow({ direction: 'up' });
      expect(getByTestId('minutes')).toHaveTextContent('0');
      expect(getByTestId('dest')).toHaveTextContent('성수 방면');
    });

    it('passes null when only other lines have trains', () => {
      useRealtimeTrains.mockReturnValue({
        trains: [{ lineId: '1002', direction: 'up', arrivalTime: inSec(30), finalDestination: '성수' }],
      });
      const { getByTestId } = renderRow({ lineId: 'bundang', direction: 'both' });
      expect(getByTestId('minutes')).toHaveTextContent('null');
    });
  });
});


// timer-adaptive: RCTTiming keeps the display link awake every frame while any
// JS timer is due within 1s. The first row never shows seconds, so it must wake
// only at the boundaries where nextMinutes / imminent actually change.
describe('adaptive display clock (no 1Hz tick)', () => {
  const T0 = new Date('2026-10-05T07:00:10.000Z').getTime();
  const shortDelays = (spy: jest.SpyInstance): number[] =>
    spy.mock.calls
      .map((c: unknown[]) => c[1])
      .filter((d): d is number => typeof d === 'number' && d > 0 && d <= 1000);
  const firstTrainAt = (ms: number) => ({
    trains: [{ lineId: '2', direction: 'up', arrivalTime: new Date(T0 + ms), finalDestination: '성수' }],
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
  });
  afterEach(() => {
    jest.useRealTimers();
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  });

  it('schedules no timer of 1000ms or less for the first row', () => {
    const iSpy = jest.spyOn(global, 'setInterval');
    const tSpy = jest.spyOn(global, 'setTimeout');
    try {
      useRealtimeTrains.mockReturnValue(firstTrainAt(150_000));
      renderRow({ isFirst: true });
      act(() => {
        jest.advanceTimersByTime(140_000);
      });
      expect(shortDelays(iSpy)).toEqual([]);
      expect(shortDelays(tSpy)).toEqual([]);
    } finally {
      iSpy.mockRestore();
      tSpy.mockRestore();
    }
  });

  // act() batches renders to its end — step like a real clock so each wake renders
  // (and re-arms) at its own time.
  const advanceStepwise = (ms: number): void => {
    for (let done = 0; done < ms; done += 100) {
      act(() => {
        jest.advanceTimersByTime(Math.min(100, ms - done));
      });
    }
  };

  // Arrival at +155s keeps the 30s staleness interval (30s, 60s, 90s) off both
  // boundaries, so only the adaptive wake can flip the value. ≤1s late allowed.
  it('changes nextMinutes at the minute boundary via a one-shot timeout', () => {
    useRealtimeTrains.mockReturnValue(firstTrainAt(155_000));
    const { getByTestId } = renderRow({ isFirst: true });
    expect(getByTestId('minutes')).toHaveTextContent('2');
    advanceStepwise(35_400); // 119.6s left → rounds to 120 → 2분
    expect(getByTestId('minutes')).toHaveTextContent('2');
    advanceStepwise(1_100); // boundary at 35.5s; now 36.5s → 1분
    expect(getByTestId('minutes')).toHaveTextContent('1');
  });

  it('turns imminent on 90s before arrival without a 1Hz tick', () => {
    useRealtimeTrains.mockReturnValue(firstTrainAt(155_000));
    const { getByTestId } = renderRow({ isFirst: true });
    advanceStepwise(64_400); // 90.6s left → 91
    expect(getByTestId('imminent')).toHaveTextContent('false');
    advanceStepwise(1_100); // boundary at 64.5s; now 65.5s → 89.5s left → imminent
    expect(getByTestId('imminent')).toHaveTextContent('true');
  });

  // QA P1 (H-S): when the shown train's 60s stale grace ends, the row must move
  // to the next train within ≤1s — not at the next 30s tick / wall-clock minute.
  // A at +5s, grace end at +65s; the 30s interval fires at +60s and +90s and the
  // wall-clock minute at +50s, so only a grace-end wake can switch at +65s.
  it('switches to the next train within 1s of the shown train\'s grace end (no new data)', () => {
    useRealtimeTrains.mockReturnValue({
      trains: [
        { lineId: '2', direction: 'up', arrivalTime: new Date(T0 + 5_000), finalDestination: '종합운동장' },
        { lineId: '2', direction: 'up', arrivalTime: new Date(T0 + 400_000), finalDestination: '성수' },
      ],
    });
    const { getByTestId } = renderRow({ isFirst: true });
    expect(getByTestId('dest')).toHaveTextContent('종합운동장 방면');
    advanceStepwise(64_900); // 59.9s past A — still within grace
    expect(getByTestId('dest')).toHaveTextContent('종합운동장 방면');
    expect(getByTestId('minutes')).toHaveTextContent('0');
    advanceStepwise(1_100); // grace end at +65s; now +66s → B (334s left → 5분)
    expect(getByTestId('dest')).toHaveTextContent('성수 방면');
    expect(getByTestId('minutes')).toHaveTextContent('5');
  });

  it('schedules no display timer while unfocused or in the background', () => {
    const iSpy = jest.spyOn(global, 'setInterval');
    const tSpy = jest.spyOn(global, 'setTimeout');
    try {
      useRealtimeTrains.mockReturnValue(firstTrainAt(150_000));
      const unfocused = renderRow({ isFirst: true, isFocused: false });
      unfocused.unmount();
      Object.defineProperty(AppState, 'currentState', { value: 'background', configurable: true });
      renderRow({ isFirst: true });
      const ours = (spy: jest.SpyInstance): number[] =>
        spy.mock.calls
          .map((c: unknown[]) => c[1])
          .filter((d): d is number => typeof d === 'number' && d >= 1000);
      expect(ours(iSpy)).toEqual([]);
      expect(ours(tSpy)).toEqual([]);
    } finally {
      iSpy.mockRestore();
      tSpy.mockRestore();
    }
  });
});
