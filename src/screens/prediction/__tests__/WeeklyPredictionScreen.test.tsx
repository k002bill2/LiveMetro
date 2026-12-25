/**
 * WeeklyPredictionScreen Test Suite
 *
 * Phase 7 redesign — single hero answering "오늘 지금 출발하면 몇 분?".
 * Tests target the post-redesign surface: testIDs and stable section
 * titles. Avoid asserting on animated count-up values or dynamic copy
 * that depends on locale/time formatting.
 */

import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { congestionService } from '@/services/congestion/congestionService';
import { WeeklyPredictionScreen } from '../WeeklyPredictionScreen';
import { useCommutePattern } from '@/hooks/useCommutePattern';
import { useMLPrediction } from '@/hooks/useMLPrediction';
import { useFirestoreMorningCommute } from '@/hooks/useFirestoreMorningCommute';
import { useCommuteRouteSummary } from '@/hooks/useCommuteRouteSummary';
import { useCommuteRouteSteps } from '@/hooks/useCommuteRouteSteps';
import { usePredictionFactors } from '@/hooks/usePredictionFactors';
import { useIntegratedAlerts } from '@/hooks/useIntegratedAlerts';
import { selectCommuteRoute } from '@services/route/selectCommuteRoute';
import { routeToGuidanceSteps } from '@/services/guidance/guidanceSteps';
import { trainService } from '@/services/train/trainService';
import { useAuth } from '@/services/auth/AuthContext';


// Auto-map every lucide icon to its name so redesign icon swaps don't break
// the test (Phase 7 imports differ from earlier revisions).
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 48, left: 0 }),
}));

jest.mock('lucide-react-native', () =>
  new Proxy(
    {},
    {
      get: (_, prop: string) => (prop === '__esModule' ? false : prop),
    },
  ),
);

// Animated.timing fires a JS-driven listener that updates state after mount.
// Without taming it, the timer fires after Jest tears down the test env and
// emits noisy ReferenceErrors. Replacing `start` with an immediate callback
// keeps the screen's count-up effect synchronous and side-effect free.
jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native');
  RN.Animated.timing = jest.fn(() => ({
    start: (cb?: () => void) => cb && cb(),
    stop: jest.fn(),
    reset: jest.fn(),
  }));
  return RN;
});

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(() => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
  })),
  NavigationProp: {},
}));

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
  useTheme: jest.fn(() => ({
    colors: {
      primary: '#007AFF',
      background: '#FFFFFF',
      surface: '#FFFFFF',
      textPrimary: '#000000',
      textSecondary: '#8E8E93',
      textTertiary: '#C7C7CC',
      borderLight: '#E5E5EA',
      borderMedium: '#D1D1D6',
      error: '#FF3B30',
      success: '#34C759',
      warning: '#FF9500',
      backgroundSecondary: '#F2F2F7',
      textInverse: '#FFFFFF',
    },
    isDark: false,
  })),
  ThemeColors: {},
}));

jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: jest.fn(() => ({
    user: { id: 'test-user-id', preferences: {} },
  })),
}));

jest.mock('@/hooks/useMLPrediction', () => ({
  useMLPrediction: jest.fn(() => ({
    prediction: null,
    baselineMinutesFor: () => null,
  })),
}));

// Store #2 (Firestore commuteSettings) bridge. Default null = no onboarding
// route; individual tests override to exercise the store-#1 ?? store-#2 path.
jest.mock('@/hooks/useFirestoreMorningCommute', () => ({
  useFirestoreMorningCommute: jest.fn(() => null),
  // useCommuteHeroEstimate now also resolves the evening leg via this hook
  // (gated to enabled=false in direction='morning'); export it so the call
  // doesn't throw. WeeklyPrediction stays on the morning leg (no behavior change).
  useFirestoreCommuteLeg: jest.fn(() => null),
}));

// useCommuteHeroEstimate (the new shared single source of truth for the
// headline number / arrival / departure) composes useCommuteRouteSummary
// internally. The REAL hook runs in these tests — driven by the sub-hook mocks
// above — so the screen and hook are exercised together (regression guard).
// Stub the graph search to stay offline; tests override rideMinutes to drive
// the shared headline.
jest.mock('@/hooks/useCommuteRouteSummary', () => ({
  useCommuteRouteSummary: jest.fn(() => ({ ready: false })),
}));

// Route-timeline source. The real hook runs graph search (getDiverseRoutes);
// stub it to a deterministic step list so the screen test stays offline and
// asserts the screen's wiring (isFirst/isLast/status), not the reshape logic
// (covered by useCommuteRouteSteps.test.ts + guidanceSteps.test.ts).
jest.mock('@/hooks/useCommuteRouteSteps', () => ({
  useCommuteRouteSteps: jest.fn(() => []),
}));

// selectCommuteRoute runs the real graph search (getDiverseRoutes) in prod;
// stub it so the direction-resolution chain (Task 4) is exercised with
// deterministic segments. deriveDirection / deriveLoopDirection stay REAL so
// the id-domain contract (loop trunk membership) is genuinely tested — the
// coverage that loopDirection.test.ts also asserts against lines.json slugs.
jest.mock('@services/route/selectCommuteRoute', () => ({
  __esModule: true,
  selectCommuteRoute: jest.fn(() => null),
  default: jest.fn(() => null),
}));

// GuidanceStepRow has its own test (GuidanceStepRow.test.tsx). Stub it to a
// testID + the props the screen controls so we verify the mapping without
// re-rendering LineBadge/icons here.
jest.mock('@/components/guidance', () => {
  const React = require('react');
  const { View, Text } = require('react-native');
  return {
    GuidanceStepRow: ({
      step,
      status,
      isFirst,
      isLast,
    }: {
      step: { id: string; kind: string };
      status: string;
      isFirst: boolean;
      isLast: boolean;
    }) =>
      React.createElement(
        View,
        { testID: `guidance-step-${step.id}` },
        React.createElement(
          Text,
          null,
          `${step.kind}|${status}|first=${isFirst}|last=${isLast}`,
        ),
      ),
  };
});

// Task 20 / Section 6 wiring: SegmentBreakdownSection consumes
// useCommutePattern. The real hook fetches from Firestore on mount, so a
// minimal stub keeps the test offline.
jest.mock('@/hooks/useCommutePattern', () => ({
  useCommutePattern: jest.fn(() => ({
    todayPrediction: null,
    patterns: [],
    weekPredictions: [],
    recentLogs: [],
    notificationSettings: null,
    todayNotification: null,
    loading: false,
    error: null,
  })),
}));

jest.mock('@/services/train/trainService', () => ({
  trainService: {
    getStation: jest.fn(() => Promise.resolve(null)),
  },
}));

// Task 7 / Section 8 wiring: usePredictionFactors fires off weather/
// congestion/delay service requests on mount. Keep the test offline by
// returning a stable empty-factors snapshot (component still renders the
// section title, which is the assertion this suite cares about).
jest.mock('@/hooks/usePredictionFactors', () => ({
  usePredictionFactors: jest.fn(() => ({ factors: [], loading: false })),
}));

// CTA wire-up: useIntegratedAlerts internally consumes useAuth + subscribes
// to delay/notification services. Stub with a resolved-null scheduleDepartureAlert
// so the CTA press path stays offline and deterministic.
jest.mock('@/hooks/useIntegratedAlerts', () => ({
  useIntegratedAlerts: jest.fn(() => ({
    scheduleDepartureAlert: jest.fn(() => Promise.resolve(null)),
  })),
}));

// Task 10 / Section 7 wiring: congestionService.getHourlyForecast queries
// Firestore historical congestion docs. Stub it with a deterministic
// 7-slot snapshot whose 4th slotTime matches the current rounded HH:MM
// so the "지금" highlight assertion below stays stable. The test mocks
// `Date.now`-style behavior implicitly via `currentTime` derived in the
// screen — to keep the highlight present, we recompute the snapped slot
// time the same way the real service does.
jest.mock('@/services/congestion/congestionService', () => {
  const SLOT_MIN = 15;
  const formatHHMM = (d: Date): string => {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  };
  const snapToSlot = (d: Date): Date => {
    const out = new Date(d);
    out.setSeconds(0, 0);
    out.setMinutes(Math.floor(out.getMinutes() / SLOT_MIN) * SLOT_MIN);
    return out;
  };
  return {
    congestionService: {
      getHourlyForecast: jest.fn(() => {
        const now = snapToSlot(new Date());
        const start = new Date(now.getTime() - 3 * SLOT_MIN * 60_000);
        const slots = Array.from({ length: 7 }, (_, i) => {
          const t = new Date(start.getTime() + i * SLOT_MIN * 60_000);
          return {
            slotTime: formatHHMM(t),
            congestionPercent: 40 + i * 5,
            level: 'moderate' as const,
          };
        });
        return Promise.resolve(slots);
      }),
    },
  };
});

describe('WeeklyPredictionScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset useCommutePattern to its default no-prediction stub.
    // Some tests below use mockReturnValue (persistent) to keep the
    // hook output stable across re-renders triggered by async state
    // updates (Section 7 hourly slots). Re-apply the default here so
    // each test starts from a clean baseline.
    (useCommutePattern as jest.Mock).mockReturnValue({
      todayPrediction: null,
      patterns: [],
      weekPredictions: [],
      recentLogs: [],
      notificationSettings: null,
      todayNotification: null,
      loading: false,
      error: null,
    });
    // Re-apply the no-prediction default. clearAllMocks() wipes call records
    // but not mockReturnValue, so a persistent override in one test would
    // otherwise leak into the next.
    (useMLPrediction as jest.Mock).mockReturnValue({ prediction: null, baselineMinutesFor: () => null });
    // Same leak-guard for the new store-#2 + route-step seams and the station
    // name lookup (a per-test mockImplementation otherwise persists).
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue(null);
    (useCommuteRouteSummary as jest.Mock).mockReturnValue({ ready: false });
    (useCommuteRouteSteps as jest.Mock).mockReturnValue([]);
    (selectCommuteRoute as jest.Mock).mockReturnValue(null);
    (trainService.getStation as jest.Mock).mockResolvedValue(null);
    // Default auth: signed in, empty preferences (store #1 absent). Re-applied
    // here so a per-test override (the gate-discrimination test below) doesn't
    // leak into the next test.
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'test-user-id', preferences: {} },
    });
  });

  it('renders the screen container with stable testID', () => {
    const { getByTestId } = render(<WeeklyPredictionScreen />);
    expect(getByTestId('commute-prediction-screen')).toBeTruthy();
  });

  it('renders top bar with back button labelled 뒤로 가기', () => {
    const { getByLabelText, getByTestId } = render(<WeeklyPredictionScreen />);
    expect(getByLabelText('뒤로 가기')).toBeTruthy();
    expect(getByTestId('commute-prediction-back')).toBeTruthy();
  });

  it('renders 출퇴근 예측 tag in the hero header', () => {
    const { getByTestId, getByText } = render(<WeeklyPredictionScreen />);
    expect(getByTestId('commute-prediction-tag')).toBeTruthy();
    expect(getByText('출퇴근 예측')).toBeTruthy();
  });

  it('renders hero lead text', () => {
    const { getByText } = render(<WeeklyPredictionScreen />);
    expect(getByText('오늘 출근은 약')).toBeTruthy();
  });

  it('renders big number card with 분 unit and confidence section', () => {
    const { getByTestId, getByText } = render(<WeeklyPredictionScreen />);
    expect(getByTestId('commute-prediction-minutes')).toBeTruthy();
    expect(getByText('분')).toBeTruthy();
    expect(getByText('예측 신뢰도')).toBeTruthy();
  });

  // Honest empty state: with no ML prediction AND no resolvable commute route,
  // the shared estimate is null. The old screen invented a 4+3+10+3=20 constant
  // here (diverging from HomeScreen, which showed the graph ride time); the
  // unified screen shows an em-dash and hides the range instead of a fabricated
  // number.
  it('renders an em-dash and hides the range when no shared estimate exists', () => {
    const { getByTestId, queryByText } = render(<WeeklyPredictionScreen />);
    expect(getByTestId('commute-prediction-minutes')).toHaveTextContent('—');
    expect(queryByText(/^예상 /)).toBeNull();
    expect(queryByText(/^최단 /)).toBeNull();
    expect(queryByText(/^최장 /)).toBeNull();
  });

  // The headline number is the user-visible contract that regressed: home and
  // this screen must show the SAME value. Both now read useCommuteHeroEstimate;
  // here the shared ML estimate (departure 08:30 → arrival 09:15 = 45 min)
  // drives the headline, range (±2 band), header timestamp and CTA together.
  // OD-safety contract: the hook promotes an ML prediction only when it is
  // tagged with the registered commute's resolved endpoint names, so the
  // fixture supplies a registered commute + station-name resolution + a
  // matching OD-tagged prediction. Station names resolve async → findByText.
  it('reflects the shared ML estimate in headline, range, header and CTA', async () => {
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue({
      stationId: '0150',
      destinationStationId: '0220',
      departureTime: '08:00',
      bufferMinutes: 0,
    });
    (trainService.getStation as jest.Mock).mockImplementation((id: string) =>
      Promise.resolve(
        id === '0150' ? { id: '0150', name: '서울역' } : { id: '0220', name: '강남역' },
      ),
    );
    (useMLPrediction as jest.Mock).mockReturnValue({
      prediction: {
        predictedDepartureTime: '08:30',
        predictedArrivalTime: '09:15',
        confidence: 0.9,
        originStationName: '서울역',
        destinationStationName: '강남역',
      },
      baselineMinutesFor: () => null,
    });

    const { getByText, findByText } = render(<WeeklyPredictionScreen />);
    expect(await findByText('예상 45분')).toBeTruthy();
    expect(getByText('최단 43분')).toBeTruthy();
    expect(getByText('최장 47분')).toBeTruthy();
    // (B) Header = 도착 시각 (same field as HomeScreen's card), NOT the current
    // wall-clock time. arrival 09:15 → "오늘 오전 9:15 도착".
    expect(getByText('오늘 오전 9:15 도착')).toBeTruthy();
    // CTA echoes the predicted departure — the time the alert is about.
    expect(getByText('출발 시간에 알려드릴게요 (08:30 출발)')).toBeTruthy();
  });

  it('omits the CTA time when no departure time is known', () => {
    const { getByText } = render(<WeeklyPredictionScreen />);
    expect(getByText('출발 시간에 알려드릴게요')).toBeTruthy();
  });

  it('shows the honest "preparing" card instead of the hourly chart and skips the Firestore query', () => {
    // congestionData has no writer anywhere (app, Functions, scripts) and is
    // empty in production, so the hourly forecast would always render fake
    // "0%" slots (and failed on a missing composite index). Until a data
    // source exists the section is a "preparing" card — TODO(혼잡도).
    (useCommutePattern as jest.Mock).mockReturnValue({
      todayPrediction: {
        date: '2026-05-12',
        dayOfWeek: 2,
        predictedDepartureTime: '08:30',
        predictedArrivalTime: '09:15',
        predictedMinutes: 45,
        predictedMinutesRange: [43, 47] as const,
        direction: 'up' as const,
        route: {
          departureStationId: '0150',
          departureStationName: '서울역',
          arrivalStationId: '0220',
          arrivalStationName: '강남역',
          lineIds: ['1'],
        },
        confidence: 0.9,
        suggestedAlertTime: '08:15',
      },
      patterns: [],
      weekPredictions: [],
      recentLogs: [],
      notificationSettings: null,
      todayNotification: null,
      loading: false,
      error: null,
    });
    const { getByTestId, queryByText, getByText } = render(<WeeklyPredictionScreen />);
    expect(getByTestId('hourly-congestion-pending')).toBeTruthy();
    expect(getByText('혼잡도 예측 데이터를 준비하고 있어요')).toBeTruthy();
    expect(queryByText('지금')).toBeNull();
    expect(congestionService.getHourlyForecast).not.toHaveBeenCalled();
    expect(getByText('예측에 반영된 요소')).toBeTruthy();
  });

  it('hides hourly congestion forecast section when direction is undefined', () => {
    // Final-review fix: when the producer signals "unknown direction"
    // (loop line 2, Bundang, Shinbundang, branched lines), the
    // direction-keyed chart subtitle "<line>호선 <direction> 방면" has
    // no honest neutral form, so the entire section is hidden rather
    // than papering over with a fake 'up'. Default mock returns
    // todayPrediction: null, which propagates to direction undefined.
    const { queryByText, getByText } = render(<WeeklyPredictionScreen />);
    expect(queryByText('시간대별 혼잡도 예측')).toBeNull();
    // Other direction-independent sections still render.
    expect(getByText('예측에 반영된 요소')).toBeTruthy();
  });

  // Task 4 — direction fallback chain. Even without an ML todayPrediction, a
  // configured commute route lets the screen derive the boarding direction so
  // the congestion chart (or an honest "unavailable" card) can render. The
  // segment lineId/stationIds carry the real trunk id ('2'), matching the
  // graph output verified in kShortestPath (trunkLineId strips '::N').
  const makeRoute = (seg: {
    fromStationId: string;
    toStationId: string;
    lineId: string;
  }) => ({
    segments: [
      {
        fromStationId: seg.fromStationId,
        fromStationName: seg.fromStationId,
        toStationId: seg.toStationId,
        toStationName: seg.toStationId,
        lineId: seg.lineId,
        lineName: `${seg.lineId}호선`,
        estimatedMinutes: 20,
        isTransfer: false,
      },
    ],
    totalMinutes: 20,
    transferCount: 0,
    lineIds: [seg.lineId],
  });

  it('shows the "unavailable" card for a configured LINEAR (line 1) route — no lexicographic guess', () => {
    // No todayPrediction (default). The fallback intentionally does NOT use
    // deriveDirection (slug lexicographic order ≠ real 상/하행), so a linear
    // line stays direction-undefined → honest card instead of a wrong chart.
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue({
      stationId: '0150',
      destinationStationId: '0159',
      departureTime: '08:00',
      bufferMinutes: 0,
    });
    (selectCommuteRoute as jest.Mock).mockReturnValue(
      makeRoute({ fromStationId: 'seoul_1', toStationId: 'zzz_dongdaemun', lineId: '1' }),
    );

    const { getByTestId, queryByText } = render(<WeeklyPredictionScreen />);
    expect(getByTestId('hourly-congestion-pending')).toBeTruthy();
    expect(queryByText('시간대별 혼잡도 예측')).toBeNull();
  });

  it('shows the preparing card for a configured LOOP (line 2 trunk) route', () => {
    // deriveDirection returns undefined for line 2; deriveLoopDirection (real,
    // against lines.json) resolves 신도림→강남 = 'down' → '외선순환' label.
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue({
      stationId: '0234',
      destinationStationId: '0222',
      departureTime: '08:00',
      bufferMinutes: 0,
    });
    (selectCommuteRoute as jest.Mock).mockReturnValue(
      makeRoute({ fromStationId: 'sindorim', toStationId: 'gangnam', lineId: '2' }),
    );

    const { getByTestId, getByText } = render(<WeeklyPredictionScreen />);
    expect(getByTestId('hourly-congestion-pending')).toBeTruthy();
    expect(getByText('혼잡도 예측 데이터를 준비하고 있어요')).toBeTruthy();
  });

  it('shows the preparing card for the reverse LOOP (line 2 trunk) route', () => {
    // 강남→신도림 = 'up' → '내선순환' label.
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue({
      stationId: '0222',
      destinationStationId: '0234',
      departureTime: '08:00',
      bufferMinutes: 0,
    });
    (selectCommuteRoute as jest.Mock).mockReturnValue(
      makeRoute({ fromStationId: 'gangnam', toStationId: 'sindorim', lineId: '2' }),
    );

    const { getByTestId, getByText } = render(<WeeklyPredictionScreen />);
    expect(getByTestId('hourly-congestion-pending')).toBeTruthy();
    expect(getByText('혼잡도 예측 데이터를 준비하고 있어요')).toBeTruthy();
  });

  it('shows the preparing card even when direction cannot be determined (line 2 branch)', () => {
    // s_0244 lives on the 성수지선 (not the loop trunk) → deriveLoopDirection
    // returns undefined → the direction-keyed chart is impossible, so an honest
    // static card explains why instead of a silent gap.
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue({
      stationId: 's_0244',
      destinationStationId: '0222',
      departureTime: '08:00',
      bufferMinutes: 0,
    });
    (selectCommuteRoute as jest.Mock).mockReturnValue(
      makeRoute({ fromStationId: 's_0244', toStationId: 'gangnam', lineId: '2' }),
    );

    const { getByTestId, getByText, queryByText } = render(<WeeklyPredictionScreen />);
    expect(getByTestId('hourly-congestion-pending')).toBeTruthy();
    expect(getByText('혼잡도 예측 데이터를 준비하고 있어요')).toBeTruthy();
    // The direction-keyed chart is NOT rendered.
    expect(queryByText('시간대별 혼잡도 예측')).toBeNull();
  });

  it('binds (lineId, direction) to a single source — no cross-binding of stale prediction line with route direction', () => {
    // Cross-binding guard: todayPrediction has a line (3호선) but NO direction,
    // while the configured first-ride is on line 2. The old code would have
    // paired todayPrediction's lineId (3) with the route-derived direction.
    // The single-source context must instead take BOTH lineId and direction
    // from the configured route → "2호선 외선순환", never "3호선".
    (useCommutePattern as jest.Mock).mockReturnValue({
      todayPrediction: {
        date: '2026-05-12',
        dayOfWeek: 2,
        predictedDepartureTime: '08:30',
        predictedArrivalTime: '09:15',
        // direction intentionally omitted (undefined) so the fallback engages.
        route: {
          departureStationId: '0320',
          departureStationName: '연신내',
          arrivalStationId: '0330',
          arrivalStationName: '충무로',
          lineIds: ['3'],
        },
        confidence: 0.9,
        suggestedAlertTime: '08:15',
      },
      patterns: [],
      weekPredictions: [],
      recentLogs: [],
      notificationSettings: null,
      todayNotification: null,
      loading: false,
      error: null,
    });
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue({
      stationId: '0234',
      destinationStationId: '0222',
      departureTime: '08:00',
      bufferMinutes: 0,
    });
    (selectCommuteRoute as jest.Mock).mockReturnValue(
      makeRoute({ fromStationId: 'sindorim', toStationId: 'gangnam', lineId: '2' }),
    );

    const { getByTestId, queryByText } = render(<WeeklyPredictionScreen />);
    // The hourly chart is disabled (TODO(혼잡도)) so the (line 2, 외선순환) pair
    // is not rendered; restore the chart-subtitle assertion with the chart.
    expect(getByTestId('hourly-congestion-pending')).toBeTruthy();
    // The stale prediction line must still not leak anywhere on screen.
    expect(queryByText(/3호선/)).toBeNull();
  });

  it('keeps prediction-factors keyed to the prediction line even when direction is unresolved', () => {
    // r2-P1: todayPrediction has a line (3호선) but no direction, and no route
    // resolves → congestionContext is undefined. Factors are direction-
    // independent, so they must still use the prediction's line (3), not the
    // '2' default — otherwise a directionless prediction shows another line's
    // congestion/delay factors.
    (useCommutePattern as jest.Mock).mockReturnValue({
      todayPrediction: {
        date: '2026-05-12',
        dayOfWeek: 2,
        predictedDepartureTime: '08:30',
        predictedArrivalTime: '09:15',
        // direction omitted (undefined).
        route: {
          departureStationId: '0320',
          departureStationName: '연신내',
          arrivalStationId: '0330',
          arrivalStationName: '충무로',
          lineIds: ['3'],
        },
        confidence: 0.9,
        suggestedAlertTime: '08:15',
      },
      patterns: [],
      weekPredictions: [],
      recentLogs: [],
      notificationSettings: null,
      todayNotification: null,
      loading: false,
      error: null,
    });
    // No configured route → congestionContext undefined.
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue(null);
    (selectCommuteRoute as jest.Mock).mockReturnValue(null);

    render(<WeeklyPredictionScreen />);

    expect(usePredictionFactors).toHaveBeenCalledWith(
      expect.objectContaining({ lineId: '3', direction: undefined }),
    );
  });

  it('renders neither the chart nor the unavailable card when no route is configured', () => {
    // Default: selectCommuteRoute → null, no morningCommute → firstRideSeg
    // absent. The route-setup banner already explains the empty state, so this
    // section stays silent (no card, no chart).
    const { queryByText, queryByTestId } = render(<WeeklyPredictionScreen />);
    expect(queryByText('시간대별 혼잡도 예측')).toBeNull();
    expect(queryByTestId('hourly-congestion-pending')).toBeNull();
  });

  it('renders CTA pressable with departure-alert label', () => {
    const { getByTestId, getByLabelText } = render(<WeeklyPredictionScreen />);
    expect(getByTestId('commute-prediction-cta')).toBeTruthy();
    expect(getByLabelText('출발 시간에 알림 예약')).toBeTruthy();
  });

  it('navigates back when the back button is pressed', () => {
    const { getByTestId } = render(<WeeklyPredictionScreen />);
    fireEvent.press(getByTestId('commute-prediction-back'));
    expect(mockGoBack).toHaveBeenCalled();
  });

  // The top-bar gear is the always-available "change route" affordance.
  // WeeklyPrediction sits on the root stack (sibling to `Main`), so reaching
  // CommuteSettings is a 3-level nested navigation:
  //   Root('Main') → Tab('Profile'=SettingsNavigator) → Stack('CommuteSettings').
  // `initial: false` seeds [SettingsHome, CommuteSettings] so back lands on
  // SettingsHome rather than trapping the user (mirrors HomeScreen).
  it('navigates to commute settings when the settings gear is pressed', () => {
    const { getByTestId } = render(<WeeklyPredictionScreen />);
    fireEvent.press(getByTestId('commute-prediction-settings'));
    expect(mockNavigate).toHaveBeenCalledWith(
      'Main',
      {
        screen: 'Profile',
        params: { screen: 'CommuteSettings', initial: false, pop: true },
      },
      { pop: true },
    );
  });

  // Default mocks supply no commuteSchedule (useAuth preferences = {}) and
  // trainService.getStation → null, so routeNames stays empty. Instead of a
  // silent gap, the screen surfaces a tappable setup banner that explains the
  // empty sections ("경로 정보 없음" etc.) and routes to CommuteSettings.
  it('shows an actionable route-setup banner when no commute route is configured', () => {
    const { getByTestId, queryByTestId } = render(<WeeklyPredictionScreen />);
    expect(getByTestId('commute-prediction-route-setup')).toBeTruthy();
    // The configured-route row must be absent in the unconfigured state.
    expect(queryByTestId('commute-prediction-route-row')).toBeNull();
    fireEvent.press(getByTestId('commute-prediction-route-setup'));
    expect(mockNavigate).toHaveBeenCalledWith(
      'Main',
      {
        screen: 'Profile',
        params: { screen: 'CommuteSettings', initial: false, pop: true },
      },
      { pop: true },
    );
  });

  // Regression: the commute route is saved in two stores. Previously this
  // screen read only store #1 (profile.commuteSchedule), so a route registered
  // via CommuteSettings/onboarding (store #2, Firestore commuteSettings) showed
  // "출퇴근 경로를 설정해 주세요" even though HomeScreen rendered it. The screen
  // must fall back to store #2 just like HomeScreen does.
  it('resolves the commute route from store #2 (onboarding) when the profile store is empty', async () => {
    // useAuth default → preferences = {} (store #1 empty). Store #2 returns a
    // usable CommuteTime; station names resolve so the configured route row wins.
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue({
      stationId: '0150',
      destinationStationId: '0228',
      departureTime: '08:00',
      bufferMinutes: 0,
    });
    (trainService.getStation as jest.Mock).mockImplementation((id: string) =>
      Promise.resolve(
        id === '0150'
          ? { id: '0150', name: '서울역' }
          : { id: '0228', name: '상계' },
      ),
    );

    const { findByTestId, queryByTestId } = render(<WeeklyPredictionScreen />);

    // Route row appears once the async station lookup resolves...
    expect(await findByTestId('commute-prediction-route-row')).toBeTruthy();
    // ...and the "set up your route" banner is gone.
    expect(queryByTestId('commute-prediction-route-setup')).toBeNull();
  });

  it('forwards the chosen transferStationId to useCommuteRouteSteps (via-constrained timeline)', async () => {
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue({
      stationId: '0150',
      destinationStationId: '0228',
      departureTime: '08:00',
      bufferMinutes: 0,
      transferStationId: 'stn-via',
    });

    render(<WeeklyPredictionScreen />);

    await waitFor(() =>
      expect(useCommuteRouteSteps).toHaveBeenCalledWith('0150', '0228', 'stn-via', undefined),
    );
  });

  // Discriminates the isUsableCommuteTime GATE (not just the ?? fallback):
  // store #1 holds a non-null morningCommute with empty-string station ids —
  // exactly what NotificationTimeScreen can synthesize (project memory PR #114
  // "empty object shadows fallback"). The gate must drop it to null so store #2
  // wins. A plain `profileMorningCommute ?? onboarding` would let the empty
  // object win → getStation('') → null → setup banner. This test FAILS under
  // plain `??` and PASSES under the gate, so it guards the central new logic.
  it('falls back to store #2 when store #1 is a non-null but unusable commute (empty station ids)', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        id: 'test-user-id',
        preferences: {
          commuteSchedule: {
            weekdays: {
              morningCommute: {
                stationId: '',
                destinationStationId: '',
                departureTime: '08:00',
                bufferMinutes: 0,
              },
            },
          },
        },
      },
    });
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue({
      stationId: '0150',
      destinationStationId: '0228',
      departureTime: '08:00',
      bufferMinutes: 0,
    });
    // Only the store-#2 ids resolve; an empty/unknown id resolves to null
    // (mirrors trainService's falsy-id early return), so the broken `??` path
    // would surface the setup banner instead of a route row.
    (trainService.getStation as jest.Mock).mockImplementation((id: string) =>
      Promise.resolve(
        id === '0150'
          ? { id: '0150', name: '서울역' }
          : id === '0228'
            ? { id: '0228', name: '상계' }
            : null,
      ),
    );

    const { findByTestId, queryByTestId } = render(<WeeklyPredictionScreen />);

    expect(await findByTestId('commute-prediction-route-row')).toBeTruthy();
    expect(queryByTestId('commute-prediction-route-setup')).toBeNull();
  });

  // The user-facing ask: show the configured route as a full timeline (like the
  // 길안내 screen) instead of "경로 정보 없음". When useCommuteRouteSteps yields
  // steps, the screen renders the 전체 경로 timeline with each step as a row,
  // all 'upcoming' (preview, not a live journey), first/last flags wired.
  it('renders the full-route timeline when commute route steps are available', () => {
    (useCommuteRouteSteps as jest.Mock).mockReturnValue([
      { kind: 'board', id: 'board-0' },
      { kind: 'ride', id: 'ride-1' },
      { kind: 'transfer', id: 'transfer-2' },
      { kind: 'alight', id: 'alight-3' },
    ]);

    const { getByTestId, getByText, queryByText } = render(<WeeklyPredictionScreen />);

    expect(getByTestId('commute-prediction-route-timeline')).toBeTruthy();
    // Design 02 has no "전체 경로" caption inside the card (dr2 A6).
    expect(queryByText('전체 경로')).toBeNull();
    expect(getByTestId('guidance-step-board-0')).toBeTruthy();
    expect(getByTestId('guidance-step-ride-1')).toBeTruthy();
    expect(getByTestId('guidance-step-transfer-2')).toBeTruthy();
    expect(getByTestId('guidance-step-alight-3')).toBeTruthy();
    // Endpoint flags + neutral preview status are wired correctly.
    expect(getByText('board|upcoming|first=true|last=false')).toBeTruthy();
    expect(getByText('alight|upcoming|first=false|last=true')).toBeTruthy();
  });

  it('shows 수인분당선, not the internal line id, in the route timeline', () => {
    const guidance = jest.requireMock('@/components/guidance');
    const stub = guidance.GuidanceStepRow;
    guidance.GuidanceStepRow = jest.requireActual('@/components/guidance').GuidanceStepRow;
    const route = jest
      .requireActual('@services/route/selectCommuteRoute')
      .selectCommuteRoute('3762', '0220');
    (useCommuteRouteSteps as jest.Mock).mockReturnValue(routeToGuidanceSteps(route));

    try {
      const { getAllByText, queryByText } = render(<WeeklyPredictionScreen />);
      expect(getAllByText(/수인분당선/).length).toBeGreaterThan(0);
      expect(queryByText(/bundang/)).toBeNull();
    } finally {
      guidance.GuidanceStepRow = stub;
    }
  });

  it('hides the route timeline when no commute route steps are available', () => {
    // Default mock → useCommuteRouteSteps returns [].
    const { queryByTestId } = render(<WeeklyPredictionScreen />);
    expect(queryByTestId('commute-prediction-route-timeline')).toBeNull();
  });

  // Edge: no real ML prediction yet (useMLPrediction → prediction: null, the
  // default mock). The hardcoded "87% · 최근 30일 기록" would be a false claim,
  // so the confidence slot reads "데이터 수집중" instead.
  it('shows "데이터 수집중" when no real ML prediction exists', () => {
    const { getByText, queryByText } = render(<WeeklyPredictionScreen />);
    expect(getByText('데이터 수집중')).toBeTruthy();
    expect(queryByText('· 최근 30일 기록')).toBeNull();
  });

  // Happy: a real prediction (non-null) restores the percentage + record
  // meta and removes the collecting label. Uses mockReturnValue (not Once)
  // because the screen re-renders on async slot state updates and each render
  // re-reads useMLPrediction — a one-shot override would be consumed by the
  // first render and revert to null before assertions run.
  // The 92% figure reads effectiveHero.confidence, so the prediction must
  // survive the OD promotion gate: registered commute + resolved station names
  // + matching OD tags. Name resolution is async → findByText for the pct.
  it('shows confidence percentage and learning meta when a real prediction exists', async () => {
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue({
      stationId: '0150',
      destinationStationId: '0220',
      departureTime: '08:00',
      bufferMinutes: 0,
    });
    (trainService.getStation as jest.Mock).mockImplementation((id: string) =>
      Promise.resolve(
        id === '0150' ? { id: '0150', name: '서울역' } : { id: '0220', name: '강남역' },
      ),
    );
    (useMLPrediction as jest.Mock).mockReturnValue({
      prediction: {
        predictedDepartureTime: '08:23',
        predictedArrivalTime: '09:15',
        confidence: 0.92,
        originStationName: '서울역',
        destinationStationName: '강남역',
      },
      baselineMinutesFor: () => null,
    });
    const { getByText, queryByText, findByText } = render(<WeeklyPredictionScreen />);
    expect(await findByText('92%')).toBeTruthy();
    expect(getByText('· 최근 30일 기록')).toBeTruthy();
    expect(queryByText('3분 빨라요')).toBeNull();
    expect(queryByText('데이터 수집중')).toBeNull();
  });
});

describe('WeeklyPredictionScreen — unified headline source', () => {
  // This block uses persistent mockReturnValue overrides; re-apply the
  // no-prediction / no-route defaults each test so they don't leak forward
  // (memory project_tdd_red_mock_once_leak).
  beforeEach(() => {
    jest.clearAllMocks();
    (useMLPrediction as jest.Mock).mockReturnValue({ prediction: null, baselineMinutesFor: () => null });
    (useCommutePattern as jest.Mock).mockReturnValue({
      todayPrediction: null,
      patterns: [],
      weekPredictions: [],
      recentLogs: [],
      notificationSettings: null,
      todayNotification: null,
      loading: false,
      error: null,
    });
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue(null);
    (useCommuteRouteSummary as jest.Mock).mockReturnValue({ ready: false });
    (useCommuteRouteSteps as jest.Mock).mockReturnValue([]);
    (selectCommuteRoute as jest.Mock).mockReturnValue(null);
    (trainService.getStation as jest.Mock).mockResolvedValue(null);
    (useAuth as jest.Mock).mockReturnValue({ user: { id: 'test-user-id', preferences: {} } });
  });

  // The bug the user hit: this screen and HomeScreen showed different numbers.
  // The headline now reads the shared useCommuteHeroEstimate and must IGNORE the
  // useCommutePattern.todayPrediction.predictedMinutes it used to read (that
  // pipeline still drives the trend / factors / hourly sections, not the hero).
  it('renders the shared estimate minutes and ignores todayPrediction.predictedMinutes', async () => {
    // Shared estimate (ML) = 45 min; todayPrediction carries a *different* 30.
    // The ML prediction must pass the OD promotion gate (registered commute +
    // resolved names + matching OD tags), or the hero would fall back to null.
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue({
      stationId: '0150',
      destinationStationId: '0220',
      departureTime: '08:00',
      bufferMinutes: 0,
    });
    (trainService.getStation as jest.Mock).mockImplementation((id: string) =>
      Promise.resolve(
        id === '0150' ? { id: '0150', name: '서울역' } : { id: '0220', name: '강남역' },
      ),
    );
    (useMLPrediction as jest.Mock).mockReturnValue({
      prediction: {
        predictedDepartureTime: '08:30',
        predictedArrivalTime: '09:15',
        confidence: 0.8,
        originStationName: '서울역',
        destinationStationName: '강남역',
      },
      baselineMinutesFor: () => null,
    });
    (useCommutePattern as jest.Mock).mockReturnValue({
      todayPrediction: {
        date: '2026-05-12',
        dayOfWeek: 2,
        predictedDepartureTime: '08:00',
        predictedArrivalTime: '08:30',
        predictedMinutes: 30,
        predictedMinutesRange: [27, 33],
        direction: 'up',
        route: {
          departureStationId: '0150', departureStationName: '서울역',
          arrivalStationId: '0220', arrivalStationName: '강남역',
          lineIds: ['1'],
        },
        confidence: 0.8,
        suggestedAlertTime: '07:45',
      },
      patterns: [],
      weekPredictions: [],
      recentLogs: [],
      notificationSettings: null,
      todayNotification: null,
      loading: false,
      error: null,
    });

    const { findByText, queryByText } = render(<WeeklyPredictionScreen />);
    expect(await findByText('예상 45분')).toBeTruthy();
    expect(queryByText('예상 30분')).toBeNull();
  });

  it('falls back to graph ride minutes when no ML prediction exists (matches HomeScreen)', async () => {
    // No ML; a registered commute + graph route summary → ride minutes (26)
    // surface as the headline, exactly as HomeScreen derives it.
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue({
      stationId: '0150',
      destinationStationId: '0220',
      departureTime: '08:00',
      bufferMinutes: 0,
    });
    (useCommuteRouteSummary as jest.Mock).mockReturnValue({ ready: true, rideMinutes: 26 });
    (trainService.getStation as jest.Mock).mockImplementation((id: string) =>
      Promise.resolve(
        id === '0150' ? { id: '0150', name: '서울역' } : { id: '0220', name: '강남역' },
      ),
    );

    const { findByText } = render(<WeeklyPredictionScreen />);
    expect(await findByText('예상 26분')).toBeTruthy();
  });

  it('renders an honest ghost — not a fabricated 30분 — for a prediction without predictedMinutes', () => {
    // Prod regression: every weekday prediction existed but lost its duration
    // (unresolved station ids), so all five bars showed the hardcoded 30-min
    // default. A missing duration must render the hasData:false placeholder.
    (useCommutePattern as jest.Mock).mockReturnValue({
      todayPrediction: null,
      patterns: [],
      weekPredictions: [
        {
          // 화 (index 1): real duration → real bar.
          date: '2026-08-11',
          dayOfWeek: 2,
          predictedDepartureTime: '08:30',
          route: {
            departureStationId: '3762',
            departureStationName: '산곡',
            arrivalStationId: '1023',
            arrivalStationName: '선릉',
            lineIds: ['7'],
          },
          confidence: 0.5,
          suggestedAlertTime: '08:15',
          predictedMinutes: 82,
        },
        {
          // 수 (index 2): prediction present but duration undefined.
          date: '2026-08-12',
          dayOfWeek: 3,
          predictedDepartureTime: '08:30',
          route: {
            departureStationId: '3762',
            departureStationName: '산곡',
            arrivalStationId: '1023',
            arrivalStationName: '선릉',
            lineIds: ['7'],
          },
          confidence: 0.5,
          suggestedAlertTime: '08:15',
        },
      ],
      recentLogs: [],
      notificationSettings: null,
      todayNotification: null,
      loading: false,
      error: null,
    });

    const { queryAllByText, getByTestId, getByText } = render(<WeeklyPredictionScreen />);

    expect(getByText('82분')).toBeTruthy();
    expect(getByTestId('weekly-bar-1')).toBeTruthy();
    expect(getByTestId('weekly-bar-placeholder-2')).toBeTruthy();
    expect(queryAllByText('30분')).toHaveLength(0);
  });
});

describe('WeeklyPredictionScreen — 출퇴근 시간 예측 스위치', () => {
  const scheduleDepartureAlert = jest.fn();
  let alertSpy: jest.SpyInstance;
  const route = {
    departureStationId: '0150',
    departureStationName: '서울역',
    arrivalStationId: '0220',
    arrivalStationName: '강남역',
    lineIds: ['4'],
  };

  const setup = (mlPredictionEnabled: boolean): void => {
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        id: 'test-user-id',
        preferences: { commuteSchedule: { smartFeatures: { mlPredictionEnabled } } },
      },
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    scheduleDepartureAlert.mockResolvedValue(null);
    (useIntegratedAlerts as jest.Mock).mockReturnValue({ scheduleDepartureAlert });
    (useFirestoreMorningCommute as jest.Mock).mockReturnValue({
      stationId: '0150',
      destinationStationId: '0220',
      departureTime: '08:00',
      bufferMinutes: 0,
    });
    (trainService.getStation as jest.Mock).mockImplementation((id: string) =>
      Promise.resolve(
        id === '0150' ? { id: '0150', name: '서울역' } : { id: '0220', name: '강남역' },
      ),
    );
    (useCommuteRouteSummary as jest.Mock).mockReturnValue({ ready: true, rideMinutes: 26 });
    (useCommuteRouteSteps as jest.Mock).mockReturnValue([]);
    (selectCommuteRoute as jest.Mock).mockReturnValue({
      segments: [{ fromStationId: 'a', toStationId: 'b', lineId: '1', isTransfer: false }],
    });
    (useMLPrediction as jest.Mock).mockReturnValue({
      prediction: {
        predictedDepartureTime: '08:30',
        predictedArrivalTime: '09:15',
        confidence: 0.9,
        originStationName: '서울역',
        destinationStationName: '강남역',
      },
      baselineMinutesFor: () => null,
    });
    (useCommutePattern as jest.Mock).mockReturnValue({
      todayPrediction: { dayOfWeek: 2, predictedMinutes: 45, direction: 'up', route },
      weekPredictions: [{ dayOfWeek: 2, predictedMinutes: 82, route }],
      patterns: [],
    });
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  it('꺼짐이면 경로 기준 문구와 경로 검색 시간을 보여준다', async () => {
    setup(false);
    const { findByText, getByText, queryByText } = render(<WeeklyPredictionScreen />);

    expect(await findByText('예상 26분')).toBeTruthy();
    expect(getByText('경로 기준 예상')).toBeTruthy();
    expect(getByText('예측 꺼짐')).toBeTruthy();
    expect(queryByText('출퇴근 예측')).toBeNull();
    expect(queryByText('데이터 수집중')).toBeNull();
    expect(queryByText('90%')).toBeNull();
  });

  it('꺼짐이면 요일별 추세는 빈 상태이고 요인은 등록 경로만 쓴다', async () => {
    setup(false);
    const { findByText, getByText, queryByText } = render(<WeeklyPredictionScreen />);

    await findByText('예상 26분');
    expect(getByText('이번 주 데이터 부족')).toBeTruthy();
    expect(queryByText('82분')).toBeNull();
    expect(usePredictionFactors).toHaveBeenLastCalledWith(
      expect.objectContaining({ lineId: '1', direction: undefined, historyEnabled: false }),
    );
  });

  it('꺼짐이면 알림 버튼이 예약하지 않고 안내를 띄운다', async () => {
    setup(false);
    const { findByText, getByTestId } = render(<WeeklyPredictionScreen />);
    await findByText('예상 26분');

    fireEvent.press(getByTestId('commute-prediction-cta'));

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        '출퇴근 예측이 꺼져 있어요',
        '출퇴근 설정에서 출퇴근 시간 예측을 켜면 출발 알림을 예약할 수 있어요.',
      ),
    );
    expect(scheduleDepartureAlert).toHaveBeenCalledTimes(0);
  });

  it('켜짐이면 기록 기반 문구·추세·노선을 그대로 쓴다', async () => {
    setup(true);
    const { findByText, getByText, queryByText } = render(<WeeklyPredictionScreen />);

    expect(await findByText('예상 45분')).toBeTruthy();
    expect(getByText('출퇴근 예측')).toBeTruthy();
    expect(getByText('90%')).toBeTruthy();
    expect(getByText('82분')).toBeTruthy();
    expect(queryByText('예측 꺼짐')).toBeNull();
    expect(usePredictionFactors).toHaveBeenLastCalledWith(
      expect.objectContaining({ lineId: '4', direction: 'up' }),
    );
  });

  it('켜짐에서 알림 예약이 실패하면 기록 부족 안내를 띄운다', async () => {
    setup(true);
    const { findByText, getByTestId } = render(<WeeklyPredictionScreen />);
    await findByText('예상 45분');

    fireEvent.press(getByTestId('commute-prediction-cta'));

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        '알림 설정 실패',
        '출퇴근 기록이 부족하거나 일시적 오류입니다. 잠시 후 다시 시도해주세요.',
      ),
    );
    expect(scheduleDepartureAlert).toHaveBeenCalledTimes(1);
  });
});
