/**
 * StationTimetableSection Tests
 *
 * Covers: header render, dayType 3-segment tab(평일/토요일/일요일·공휴일),
 * tab 선택 시 hook 재호출, loading/error/empty 상태, first/last train surfacing.
 *
 * dayType tab은 이미지 디자인(2026-05-17)을 따름 — 사용자가 요일을
 * 직접 전환하면 useTrainSchedule이 새 weekTag로 재요청.
 */

import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import type { TrainScheduleItem, UseTrainScheduleResult } from '@/hooks/useTrainSchedule';

import { StationTimetableSection } from '../StationTimetableSection';

// useTheme - 다른 station 테스트와 동일 패턴 (memory: [useTheme 두 경로 mock])
const mockIsDark = { value: false };
jest.mock('@/services/theme/themeContext', () => ({
  useTheme: () => ({ isDark: mockIsDark.value }),
}));

// useTrainSchedule mock — 기본은 빈 결과. 각 it에서 mockReturnValue로 override.
const mockUseTrainSchedule = jest.fn();
jest.mock('@/hooks/useTrainSchedule', () => ({
  __esModule: true,
  useTrainSchedule: (...args: unknown[]) => mockUseTrainSchedule(...args),
  // 진짜 helper를 그대로 import — 첫차/막차 계산은 hook 결과 처리에 필요
  getFirstTrain: jest.requireActual('@/hooks/useTrainSchedule').getFirstTrain,
  getLastTrain: jest.requireActual('@/hooks/useTrainSchedule').getLastTrain,
  displayTimeOf: jest.requireActual('@/hooks/useTrainSchedule').displayTimeOf,
}));

// react-native-svg mock — lucide Clock 아이콘 렌더용
// (memory: [lucide+svg 테스트 mock])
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

const makeScheduleItem = (overrides: Partial<TrainScheduleItem> = {}): TrainScheduleItem => ({
  trainNumber: 'T-001',
  arrivalTime: '05:31:00',
  // 표시 기준이 출발 시각으로 바뀌어(2026-12-02) arrivalTime만 덮어쓴 픽스처가
  // 기본 출발 시각(05:31:30)에 끌려가지 않도록 출발=도착+30초 관계를 유지한다.
  departureTime: overrides.departureTime ?? overrides.arrivalTime ?? '05:31:30',
  destinationName: '잠실',
  originStationName: '서울대입구',
  dayType: 'weekday',
  direction: 'up',
  ...overrides,
});

const makeHookResult = (
  overrides: Partial<UseTrainScheduleResult> = {}
): UseTrainScheduleResult => ({
  schedules: [],
  upcomingTrains: [],
  loading: false,
  error: null,
  refresh: jest.fn(),
  isViewingToday: true,
  ...overrides,
});

describe('StationTimetableSection', () => {
  const defaultProps = {
    stationName: '강남',
    lineId: '2',
    direction: 'up' as const,
    enabled: true,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseTrainSchedule.mockReturnValue(makeHookResult());
  });

  describe('Header', () => {
    it('renders the 시간표 title', () => {
      const { getByText } = render(<StationTimetableSection {...defaultProps} />);
      expect(getByText('시간표')).toBeTruthy();
    });

    it('exposes 시간표 as header role', () => {
      const { getByRole } = render(<StationTimetableSection {...defaultProps} />);
      expect(getByRole('header')).toBeTruthy();
    });

    // F3.A polish: 헤더에 "현재 HH:MM" timestamp — isViewingToday 분기 검증.
    it('renders 현재 HH:MM timestamp when isViewingToday=true', () => {
      mockUseTrainSchedule.mockReturnValue(makeHookResult({ isViewingToday: true }));
      const { getByText } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      // 정확한 시각 값은 매 실행마다 달라지므로 prefix만 매칭.
      // TZ=Asia/Seoul pin(jest.config) 덕에 HH:MM 포맷은 결정적.
      expect(getByText(/^현재 \d{2}:\d{2}$/)).toBeTruthy();
    });

    it('hides 현재 timestamp when isViewingToday=false (browsing another dayType)', () => {
      mockUseTrainSchedule.mockReturnValue(makeHookResult({ isViewingToday: false }));
      const { queryByText } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      expect(queryByText(/^현재 \d{2}:\d{2}$/)).toBeNull();
    });

    it('exposes 현재 시각 accessibilityLabel for screen readers', () => {
      mockUseTrainSchedule.mockReturnValue(makeHookResult({ isViewingToday: true }));
      const { getByLabelText } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      expect(getByLabelText(/^현재 시각 \d{2}:\d{2}$/)).toBeTruthy();
    });
  });

  // F3.B polish: grid chip 분류 legend — 파란 swatch="다음 출발",
  // strikethrough sample="지난 열차". 분류가 활성인 isViewingToday=true 케이스
  // + schedules 있을 때만 노출.
  describe('Grid legend (F3.B)', () => {
    it('renders 다음 출발 and 지난 열차 legend labels when grid is visible (isViewingToday=true)', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({
          schedules: [makeScheduleItem({ arrivalTime: '05:31:00' })],
          isViewingToday: true,
        }),
      );
      const { getByText } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      expect(getByText('다음 출발')).toBeTruthy();
      expect(getByText('지난 열차')).toBeTruthy();
    });

    it('hides legend when isViewingToday=false (browse mode disables past/next)', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({
          schedules: [makeScheduleItem({ arrivalTime: '05:31:00' })],
          isViewingToday: false,
        }),
      );
      const { queryByText } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      expect(queryByText('다음 출발')).toBeNull();
      expect(queryByText('지난 열차')).toBeNull();
    });

    it('hides legend when no schedules (grid is also null)', () => {
      // 빈 schedules → firstLabel/lastLabel null → "시간표 정보가 없습니다"
      // empty 분기로 진입. legend가 들어있는 fragment 자체에 도달하지 않음.
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ schedules: [], isViewingToday: true }),
      );
      const { queryByText } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      expect(queryByText('다음 출발')).toBeNull();
      expect(queryByText('지난 열차')).toBeNull();
    });
  });

  // F3.C polish: 전체 시간표 expand/collapse — 기본 collapsed, 토글로 펼침.
  describe('Expand/collapse toggle (F3.C)', () => {
    const makeMultiHourFixture = () => [
      makeScheduleItem({ trainNumber: 'T-05', arrivalTime: '05:00:00' }),
      makeScheduleItem({ trainNumber: 'T-06', arrivalTime: '06:00:00' }),
      makeScheduleItem({ trainNumber: 'T-07', arrivalTime: '07:00:00' }),
      makeScheduleItem({ trainNumber: 'T-08', arrivalTime: '08:00:00' }),
      makeScheduleItem({ trainNumber: 'T-09', arrivalTime: '09:00:00' }),
      makeScheduleItem({ trainNumber: 'T-12', arrivalTime: '12:00:00' }),
      makeScheduleItem({ trainNumber: 'T-18', arrivalTime: '18:00:00' }),
      makeScheduleItem({ trainNumber: 'T-23', arrivalTime: '23:00:00' }),
      makeScheduleItem({ trainNumber: 'T-00', arrivalTime: '00:30:00' }),
    ];

    it('renders 전체 시간표 보기 CTA when schedules present (default collapsed)', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ schedules: makeMultiHourFixture(), isViewingToday: false }),
      );
      const { getByText } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      expect(getByText('전체 시간표 보기')).toBeTruthy();
    });

    it('hides toggle when no schedules', () => {
      mockUseTrainSchedule.mockReturnValue(makeHookResult({ schedules: [] }));
      const { queryByText } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      expect(queryByText('전체 시간표 보기')).toBeNull();
      expect(queryByText('접기')).toBeNull();
    });

    it('toggles label and accessibilityState.expanded when pressed', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ schedules: makeMultiHourFixture(), isViewingToday: false }),
      );
      const { getByTestId, getByText } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      const toggle = getByTestId('tt-toggle');
      // 초기 상태 — collapsed
      expect(toggle.props.accessibilityState).toEqual(
        expect.objectContaining({ expanded: false }),
      );
      expect(getByText('전체 시간표 보기')).toBeTruthy();

      // press 1 — expanded
      fireEvent.press(toggle);
      expect(getByText('접기')).toBeTruthy();
      expect(getByTestId('tt-toggle').props.accessibilityState).toEqual(
        expect.objectContaining({ expanded: true }),
      );

      // press 2 — collapsed
      fireEvent.press(toggle);
      expect(getByText('전체 시간표 보기')).toBeTruthy();
    });

    it('collapsed grid (default) shows only first N hour rows (browse mode anchors at first)', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ schedules: makeMultiHourFixture(), isViewingToday: false }),
      );
      const { getByText, queryByText } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      // Collapsed default → 3 hour groups (COLLAPSED_HOUR_GROUPS=3)
      expect(getByText('05')).toBeTruthy();
      expect(getByText('06')).toBeTruthy();
      expect(getByText('07')).toBeTruthy();
      // 4번째 이후 hour 미노출
      expect(queryByText('08')).toBeNull();
      expect(queryByText('09')).toBeNull();
    });

    it('expanded grid shows all hours after toggle', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ schedules: makeMultiHourFixture(), isViewingToday: false }),
      );
      const { getByLabelText, getByTestId, getByText } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      fireEvent.press(getByTestId('tt-toggle'));
      // 전체보기는 API가 받아온 하루치 시간대를 모두 노출해야 한다.
      expect(getByText('05')).toBeTruthy();
      expect(getByText('06')).toBeTruthy();
      expect(getByText('07')).toBeTruthy();
      expect(getByText('08')).toBeTruthy();
      expect(getByText('09')).toBeTruthy();
      expect(getByText('12')).toBeTruthy();
      expect(getByText('18')).toBeTruthy();
      expect(getByText('23')).toBeTruthy();
      expect(getByLabelText('00시')).toBeTruthy();
    });

    // Gemini #142 followup: toggle 노출 조건 강화 — uniqueHourCount가
    // COLLAPSED_HOUR_GROUPS(=3) 초과여야만 의미 있음.
    it('hides toggle when total unique hours <= COLLAPSED_HOUR_GROUPS (no-op collapse)', () => {
      // 같은 hour의 여러 분 단위는 unique=1. 2 hours도 ≤3이라 toggle 숨김.
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({
          schedules: [
            makeScheduleItem({ trainNumber: 'T-1', arrivalTime: '07:00:00' }),
            makeScheduleItem({ trainNumber: 'T-2', arrivalTime: '07:15:00' }),
            makeScheduleItem({ trainNumber: 'T-3', arrivalTime: '08:00:00' }),
            makeScheduleItem({ trainNumber: 'T-4', arrivalTime: '09:00:00' }),
          ],
          isViewingToday: false,
        }),
      );
      const { queryByText, queryByTestId } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      // uniqueHourCount=3 → 3 > 3 false → toggle 숨김
      expect(queryByText('전체 시간표 보기')).toBeNull();
      expect(queryByTestId('tt-toggle')).toBeNull();
    });

    it('shows toggle when total unique hours > COLLAPSED_HOUR_GROUPS (collapse meaningful)', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({
          schedules: makeMultiHourFixture(), // 5 unique hours
          isViewingToday: false,
        }),
      );
      const { getByText } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      // uniqueHourCount=5 > 3 → toggle 노출
      expect(getByText('전체 시간표 보기')).toBeTruthy();
    });
  });

  describe('dayType tab segments', () => {
    it('renders all three tab labels regardless of data', () => {
      const { getByText } = render(<StationTimetableSection {...defaultProps} />);
      expect(getByText('평일')).toBeTruthy();
      expect(getByText('토요일')).toBeTruthy();
      expect(getByText('일요일·공휴일')).toBeTruthy();
    });

    it('exposes tablist role with 3 tabs', () => {
      const { getAllByRole } = render(<StationTimetableSection {...defaultProps} />);
      const tabs = getAllByRole('tab');
      expect(tabs).toHaveLength(3);
    });

    it('renders all tab testIDs when testID prop given', () => {
      const { getByTestId } = render(
        <StationTimetableSection {...defaultProps} testID="t" />
      );
      expect(getByTestId('t-tab-weekday')).toBeTruthy();
      expect(getByTestId('t-tab-saturday')).toBeTruthy();
      expect(getByTestId('t-tab-holiday')).toBeTruthy();
    });

    it('draws no temporary border on the dark selected tab (dark bgBase now contrasts with the track)', () => {
      mockIsDark.value = true;
      try {
        const { getAllByRole } = render(<StationTimetableSection {...defaultProps} />);
        const selected = getAllByRole('tab').find((tab) => tab.props.accessibilityState?.selected === true);
        expect(selected).toBeDefined();
        expect(selected).not.toHaveStyle({ borderWidth: 1 });
      } finally {
        mockIsDark.value = false;
      }
    });

    it('marks exactly one tab as selected via accessibilityState', () => {
      const { getAllByRole } = render(<StationTimetableSection {...defaultProps} />);
      const tabs = getAllByRole('tab');
      const selectedCount = tabs.filter(
        (tab) => tab.props.accessibilityState?.selected === true
      ).length;
      expect(selectedCount).toBe(1);
    });

    it('switches selection when user presses 토요일 tab', () => {
      const { getByTestId } = render(
        <StationTimetableSection {...defaultProps} testID="t" />
      );
      const saturdayTab = getByTestId('t-tab-saturday');
      fireEvent.press(saturdayTab);
      expect(saturdayTab.props.accessibilityState?.selected).toBe(true);
    });

    it('re-invokes useTrainSchedule with new dayType after tab press', () => {
      const { getByTestId } = render(
        <StationTimetableSection {...defaultProps} testID="t" />
      );

      fireEvent.press(getByTestId('t-tab-holiday'));

      // 마지막 호출은 사용자 선택 dayType='holiday'로 들어가야 함
      const lastCall = mockUseTrainSchedule.mock.calls.at(-1)?.[0];
      expect(lastCall?.dayType).toBe('holiday');
    });

    it('switches between all three tabs preserving last selection', () => {
      const { getByTestId } = render(
        <StationTimetableSection {...defaultProps} testID="t" />
      );
      fireEvent.press(getByTestId('t-tab-saturday'));
      fireEvent.press(getByTestId('t-tab-holiday'));
      fireEvent.press(getByTestId('t-tab-weekday'));

      const lastCall = mockUseTrainSchedule.mock.calls.at(-1)?.[0];
      expect(lastCall?.dayType).toBe('weekday');
      // 다른 두 tab은 unselected 상태
      expect(getByTestId('t-tab-saturday').props.accessibilityState?.selected).toBe(false);
      expect(getByTestId('t-tab-holiday').props.accessibilityState?.selected).toBe(false);
      expect(getByTestId('t-tab-weekday').props.accessibilityState?.selected).toBe(true);
    });
  });

  describe('Data states', () => {
    it('surfaces first and last train (trimmed seconds)', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({
          schedules: [
            // 막차는 자정 넘긴 00:21 - operating-day arithmetic이 last로 처리해야 함
            makeScheduleItem({ trainNumber: 'last', arrivalTime: '00:21:00' }),
            makeScheduleItem({ trainNumber: 'mid', arrivalTime: '14:00:00' }),
            makeScheduleItem({ trainNumber: 'first', arrivalTime: '05:31:00' }),
          ],
        })
      );

      const { getByText } = render(<StationTimetableSection {...defaultProps} />);
      // "HH:MM:SS" → "HH:MM" trimSeconds 변환 검증
      expect(getByText('첫차 05:31 ・ 막차 00:21')).toBeTruthy();
    });

    it('shows loading message while initial fetch in progress (no cached data)', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ loading: true, schedules: [] })
      );

      const { getByText } = render(
        <StationTimetableSection {...defaultProps} testID="t" />
      );
      expect(getByText('시간표를 불러오는 중...')).toBeTruthy();
    });

    it('오류 시 문구 + 「다시 시도」 버튼, 탭하면 refresh 호출', () => {
      const refresh = jest.fn();
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ error: '시간표를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.', refresh })
      );
      const { getByText, getByLabelText } = render(<StationTimetableSection {...defaultProps} />);
      expect(getByText('시간표를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.')).toBeTruthy();
      const btn = getByLabelText('시간표 다시 불러오기');
      expect(btn.props.accessibilityRole).toBe('button');
      fireEvent.press(btn);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('no-data(오류 없음·빈 시간표)면 「시간표 정보가 없습니다」, 다시 시도 버튼 없음', () => {
      mockUseTrainSchedule.mockReturnValue(makeHookResult({ schedules: [], error: null }));
      const { getByText, queryByLabelText } = render(<StationTimetableSection {...defaultProps} />);
      expect(getByText('시간표 정보가 없습니다')).toBeTruthy();
      expect(queryByLabelText('시간표 다시 불러오기')).toBeNull();
    });

    it('shows error message when hook returns error', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ error: '시간표는 모바일 앱에서 확인할 수 있습니다.' })
      );

      const { getByText, getByRole } = render(<StationTimetableSection {...defaultProps} />);
      expect(getByText('시간표는 모바일 앱에서 확인할 수 있습니다.')).toBeTruthy();
      expect(getByRole('alert')).toBeTruthy();
    });

    it('shows empty message when schedule loaded but list is empty', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ schedules: [], loading: false, error: null })
      );

      const { getByText } = render(<StationTimetableSection {...defaultProps} />);
      expect(getByText('시간표 정보가 없습니다')).toBeTruthy();
    });
  });

  describe('Terminal-station empty direction (실기기 2026-12-02)', () => {
    const withData = makeHookResult({
      schedules: [makeScheduleItem({ arrivalTime: '05:30:00', departureTime: '05:30:00' })],
    });
    // 실제 훅 수명: 마운트 직후 {loading:false, []} → fetch 시작 {loading:true} →
    // 완료 {loading:false, []}. 이 순서를 흉내 내야 첫 렌더 경합을 잡는다.
    // memo 컴포넌트라 같은 props rerender는 생략되므로, mock 자체가 훅처럼
    // 상태를 갖고 initial → loading → done으로 스스로 전이한다.
    const renderTerminal = (onSwitch: jest.Mock): ReturnType<typeof render> => {
      mockUseTrainSchedule.mockImplementation((opts: { direction?: string }) => {
        const ReactActual = jest.requireActual('react') as typeof React;
        const [phase, setPhase] = ReactActual.useState<'initial' | 'loading' | 'done'>('initial');
        ReactActual.useEffect(() => {
          if (phase === 'initial') setPhase('loading');
          else if (phase === 'loading') setPhase('done');
        }, [phase]);
        if (opts.direction === '2') return withData;
        return phase === 'loading' ? makeHookResult({ loading: true }) : makeHookResult();
      });
      return render(
        <StationTimetableSection {...defaultProps} lineId="경강선" onSwitchDirection={onSwitch} testID="tt" />,
      );
    };

    it('현재 방향 조회가 끝나기 전(마운트 직후)에는 반대 방향 조회를 켜지 않는다', () => {
      mockUseTrainSchedule.mockImplementation((opts: { direction?: string }) =>
        opts.direction === '2' ? withData : makeHookResult(),
      );
      const { queryByTestId } = render(
        <StationTimetableSection {...defaultProps} onSwitchDirection={jest.fn()} testID="tt" />,
      );
      const oppositeCalls = mockUseTrainSchedule.mock.calls.filter(
        ([opts]) => (opts as { direction?: string }).direction === '2',
      );
      expect(oppositeCalls.length).toBeGreaterThan(0);
      expect(oppositeCalls.every(([opts]) => (opts as { enabled?: boolean }).enabled === false)).toBe(true);
      expect(queryByTestId('tt-switch-direction')).toBeNull();
    });

    it('현재 방향 조회가 빈 결과로 끝난 뒤에만 반대 방향 조회를 켠다', () => {
      renderTerminal(jest.fn());
      const last = [...mockUseTrainSchedule.mock.calls]
        .reverse()
        .find(([opts]) => (opts as { direction?: string }).direction === '2');
      expect((last?.[0] as { enabled?: boolean }).enabled).toBe(true);
    });

    it('반대 방향에 시간표가 있으면 종착역 안내와 반대 방향 보기 버튼을 보여준다', () => {
      const onSwitch = jest.fn();
      const { getByTestId, getByText, queryByTestId } = renderTerminal(onSwitch);
      expect(getByText('이 방향으로 출발하는 열차가 없습니다(종착역)')).toBeTruthy();
      const btn = getByTestId('tt-switch-direction');
      expect(btn.props.accessibilityRole).toBe('button');
      expect(btn.props.accessibilityLabel).toBe('하행 시간표 보기');
      expect(getByText('하행 시간표 보기')).toBeTruthy();
      expect(queryByTestId('tt-empty')).toBeNull();
    });

    it('버튼을 누르면 반대 방향으로 전환 콜백을 부른다 (자동 전환 없음)', () => {
      const onSwitch = jest.fn();
      const { getByTestId } = renderTerminal(onSwitch);
      expect(onSwitch).not.toHaveBeenCalled();
      fireEvent.press(getByTestId('tt-switch-direction'));
      expect(onSwitch).toHaveBeenCalledWith('down');
    });

    it('반대 방향도 비어 있으면 기존 「시간표 정보가 없습니다」 문구', () => {
      mockUseTrainSchedule.mockReturnValue(makeHookResult());
      const { getByTestId, queryByTestId } = render(
        <StationTimetableSection {...defaultProps} onSwitchDirection={jest.fn()} testID="tt" />,
      );
      expect(getByTestId('tt-empty')).toBeTruthy();
      expect(queryByTestId('tt-switch-direction')).toBeNull();
    });

    it('현재 방향에 시간표가 있으면 반대 방향 조회를 켜지 않는다 (추가 호출 0)', () => {
      mockUseTrainSchedule.mockReturnValue(withData);
      render(<StationTimetableSection {...defaultProps} onSwitchDirection={jest.fn()} testID="tt" />);
      const oppositeCalls = mockUseTrainSchedule.mock.calls.filter(
        ([opts]) => (opts as { direction?: string }).direction === '2',
      );
      expect(oppositeCalls.every(([opts]) => (opts as { enabled?: boolean }).enabled === false)).toBe(true);
    });
  });

  describe('Display time — 출발 시각 우선 (실기기 2026-12-02)', () => {
    it('KRIC 도착 05:31:30·출발 05:32:00이면 첫차를 공식 시간표처럼 05:32로 표시', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({
          schedules: [
            makeScheduleItem({ trainNumber: 'first', arrivalTime: '05:31:30', departureTime: '05:32:00' }),
            makeScheduleItem({ trainNumber: 'last', arrivalTime: '00:17:30', departureTime: '00:18:00' }),
          ],
        }),
      );
      const { getByText } = render(<StationTimetableSection {...defaultProps} testID="tt" />);
      expect(getByText('첫차 05:32 ・ 막차 00:18')).toBeTruthy();
    });

    it('출발 시각이 비면(서울 종착 행) 도착 시각으로 표시', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({
          schedules: [makeScheduleItem({ arrivalTime: '05:27:30', departureTime: '' })],
        }),
      );
      const { getByText } = render(<StationTimetableSection {...defaultProps} testID="tt" />);
      expect(getByText('첫차 05:27 ・ 막차 05:27')).toBeTruthy();
    });
  });

  describe('Hook integration', () => {
    it('passes stationName, lineNumber, direction code, enabled, and dayType to useTrainSchedule', () => {
      render(
        <StationTimetableSection
          stationName="서울대입구"
          lineId="2"
          direction="down"
          enabled={true}
        />
      );

      expect(mockUseTrainSchedule).toHaveBeenCalledWith(
        expect.objectContaining({
          stationName: '서울대입구',
          lineNumber: '2',
          direction: '2', // 'down' → '2' (하행/외선)
          enabled: true,
          // dayType은 today(TZ 의존)에 따라 weekday/saturday/holiday — 정확 값
          // 대신 union membership 검증으로 CI flakiness 회피
          dayType: expect.stringMatching(/^(weekday|saturday|holiday)$/),
        })
      );
    });

    it('disables hook when parent screen is unfocused (enabled=false)', () => {
      render(
        <StationTimetableSection
          stationName="강남"
          lineId="2"
          direction="up"
          enabled={false}
        />
      );

      expect(mockUseTrainSchedule).toHaveBeenCalledWith(
        expect.objectContaining({ enabled: false })
      );
    });

    it('maps direction="up" to direction code "1"', () => {
      render(<StationTimetableSection {...defaultProps} direction="up" />);
      expect(mockUseTrainSchedule).toHaveBeenCalledWith(
        expect.objectContaining({ direction: '1' })
      );
    });
  });

  describe('Accessibility', () => {
    it('forwards testID to root container', () => {
      const { getByTestId } = render(
        <StationTimetableSection {...defaultProps} testID="my-tt" />
      );
      expect(getByTestId('my-tt')).toBeTruthy();
    });

    it('combines first/last into accessibilityLabel for screen readers', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({
          schedules: [
            makeScheduleItem({ trainNumber: 'first', arrivalTime: '05:31:00' }),
            makeScheduleItem({ trainNumber: 'last', arrivalTime: '00:21:00' }),
          ],
        })
      );

      const { getByLabelText } = render(<StationTimetableSection {...defaultProps} />);
      expect(getByLabelText('첫차 05:31, 막차 00:21')).toBeTruthy();
    });

    it('exposes each tab with accessibilityLabel matching its display text', () => {
      const { getByLabelText } = render(<StationTimetableSection {...defaultProps} />);
      expect(getByLabelText('평일')).toBeTruthy();
      expect(getByLabelText('토요일')).toBeTruthy();
      expect(getByLabelText('일요일·공휴일')).toBeTruthy();
    });
  });

  // F3.3 — DestinationChipRow integration. schedules에서 unique destinations
  // 추출 + 사용자가 chip 선택 시 schedules 필터링.
  describe('Destination chip filter', () => {
    const multiDestSchedules = [
      makeScheduleItem({ trainNumber: 'A1', arrivalTime: '05:31:00', destinationName: '잠실' }),
      makeScheduleItem({ trainNumber: 'A2', arrivalTime: '06:00:00', destinationName: '잠실' }),
      makeScheduleItem({ trainNumber: 'B1', arrivalTime: '05:45:00', destinationName: '서울대입구' }),
      makeScheduleItem({ trainNumber: 'B2', arrivalTime: '07:00:00', destinationName: '서울대입구' }),
    ];

    beforeEach(() => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ schedules: multiDestSchedules }),
      );
    });

    it('renders destination chips when schedules have multiple destinations', () => {
      const { getByText } = render(
        <StationTimetableSection {...defaultProps} testID="t" />,
      );
      expect(getByText('잠실')).toBeTruthy();
      expect(getByText('서울대입구')).toBeTruthy();
      expect(getByText('전체')).toBeTruthy();
    });

    it('starts with "전체" selected (no filter applied)', () => {
      const { getByTestId } = render(
        <StationTimetableSection {...defaultProps} testID="t" />,
      );
      const allChip = getByTestId('t-destinations-chip-__all__');
      expect(allChip.props.accessibilityState?.selected).toBe(true);
    });

    it('filters schedules when a destination chip is pressed', () => {
      const { getByTestId, queryByTestId } = render(
        <StationTimetableSection {...defaultProps} testID="t" />,
      );

      // 누르기 전: 둘 다 grid에 노출되는지 chip testID로 간접 확인
      // (grid chip은 testID 패턴 `t-grid-chip-<class>-<minute>` — 05:31 잠실 + 05:45 서울대입구)
      expect(queryByTestId(/t-grid-chip-.*-31/)).toBeTruthy();
      expect(queryByTestId(/t-grid-chip-.*-45/)).toBeTruthy();

      // 잠실 선택 → 서울대입구 출발(05:45, 07:00) 사라져야 함
      fireEvent.press(getByTestId('t-destinations-chip-잠실'));
      expect(queryByTestId(/t-grid-chip-.*-31/)).toBeTruthy(); // 잠실 05:31
      expect(queryByTestId(/t-grid-chip-.*-45/)).toBeNull(); // 서울대 05:45 사라짐
    });

    it('restores all schedules when "전체" pressed after filter', () => {
      const { getByTestId, queryByTestId } = render(
        <StationTimetableSection {...defaultProps} testID="t" />,
      );

      fireEvent.press(getByTestId('t-destinations-chip-잠실'));
      expect(queryByTestId(/t-grid-chip-.*-45/)).toBeNull();

      fireEvent.press(getByTestId('t-destinations-chip-__all__'));
      // 서울대 05:45 다시 표시
      expect(queryByTestId(/t-grid-chip-.*-45/)).toBeTruthy();
    });

    it('resets destination filter when user switches dayType tab', () => {
      const { getByTestId } = render(
        <StationTimetableSection {...defaultProps} testID="t" />,
      );

      fireEvent.press(getByTestId('t-destinations-chip-잠실'));
      expect(getByTestId('t-destinations-chip-잠실').props.accessibilityState?.selected).toBe(true);

      // dayType 전환 → destination filter는 자동 리셋 (다른 요일 destination set이 다를 수 있음)
      fireEvent.press(getByTestId('t-tab-saturday'));
      expect(
        getByTestId('t-destinations-chip-__all__').props.accessibilityState?.selected,
      ).toBe(true);
    });

    it('does not render chips when schedules have only one destination', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({
          schedules: [
            makeScheduleItem({ arrivalTime: '05:31:00', destinationName: '잠실' }),
            makeScheduleItem({ arrivalTime: '06:00:00', destinationName: '잠실' }),
          ],
        }),
      );

      const { queryByText } = render(<StationTimetableSection {...defaultProps} />);
      // chip row 자체가 null → 잠실 chip text 없음 (헤더만)
      expect(queryByText('전체')).toBeNull();
    });

    it('updates first/last subtitle to reflect filtered schedules', () => {
      const { getByText, getByTestId } = render(
        <StationTimetableSection {...defaultProps} testID="t" />,
      );

      // 전체: 첫차 05:31(잠실 A1), 막차 07:00(서울대 B2)
      expect(getByText('첫차 05:31 ・ 막차 07:00')).toBeTruthy();

      // 잠실만: 첫차 05:31, 막차 06:00
      fireEvent.press(getByTestId('t-destinations-chip-잠실'));
      expect(getByText('첫차 05:31 ・ 막차 06:00')).toBeTruthy();
    });
  });

  // dr3 15: design 03 card head row (배지 + 방면 + 현재) and bottom row inside the card.
  describe('Card head and bottom rows (dr3 15)', () => {
    const twoDest = [
      makeScheduleItem({ trainNumber: 'A', arrivalTime: '05:31:00', destinationName: '잠실' }),
      makeScheduleItem({ trainNumber: 'B', arrivalTime: '06:31:00', destinationName: '성수' }),
    ];

    it('names the single destination as 「OO 방면」 in the card head', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ schedules: [makeScheduleItem()], isViewingToday: true }),
      );
      const { getByText } = render(<StationTimetableSection {...defaultProps} testID="tt" />);
      expect(getByText('잠실 방면')).toBeTruthy();
    });

    it('falls back to the line direction label when several destinations are unfiltered', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ schedules: twoDest, isViewingToday: true }),
      );
      const { getByText, queryByText } = render(
        <StationTimetableSection {...defaultProps} lineId="7" direction="up" testID="tt" />,
      );
      expect(getByText('상행')).toBeTruthy();
      expect(queryByText('잠실 방면')).toBeNull();
    });

    it('shows 현재 HH:MM exactly once, inside the card head, when the grid is visible', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ schedules: [makeScheduleItem()], isViewingToday: true }),
      );
      const { getAllByText, getByTestId } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      expect(getAllByText(/^현재 \d{2}:\d{2}$/)).toHaveLength(1);
      expect(getByTestId('tt-card-head')).toBeTruthy();
    });

    it('renders no bottom row when legend and toggle are both hidden', () => {
      mockUseTrainSchedule.mockReturnValue(
        makeHookResult({ schedules: [makeScheduleItem()], isViewingToday: false }),
      );
      const { queryByTestId, queryByText } = render(
        <StationTimetableSection {...defaultProps} testID="tt" />,
      );
      expect(queryByTestId('tt-legend')).toBeNull();
      expect(queryByText('전체 시간표 보기')).toBeNull();
    });
  });

  it('서울 24:xx 막차는 라벨에 00:xx로 표시 (24:32 노출 금지)', () => {
    mockUseTrainSchedule.mockReturnValue(
      makeHookResult({
        schedules: [
          makeScheduleItem({ arrivalTime: '05:22:00', departureTime: '05:22:30' }),
          makeScheduleItem({ arrivalTime: '24:32:00', departureTime: '24:32:30' }),
        ],
      }),
    );
    const { getByText, queryByText } = render(<StationTimetableSection {...defaultProps} />);
    expect(getByText('첫차 05:22 ・ 막차 00:32')).toBeTruthy();
    expect(queryByText(/24:32/)).toBeNull();
  });
});
