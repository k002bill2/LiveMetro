/**
 * useGuidanceBackgroundLocationSync — starts native background location while a
 * guidance session is ACTIVE and stops it otherwise. "Active" is the store SSOT
 * (isActiveGuidanceSession), used here as the real pure function so the W1
 * local-completion marker is exercised end-to-end: only the session hook and the
 * native task module are mocked.
 */
import { AppState } from 'react-native';
import { renderHook } from '@testing-library/react-native';
import { useGuidanceBackgroundLocationSync } from '../useGuidanceBackgroundLocationSync';
import { useGuidanceSession } from '@/hooks/useGuidanceSession';
import {
  removeLegacyGuidanceLocationSnapshot,
  startGuidanceBackgroundLocation,
  stopGuidanceBackgroundLocation,
} from '@/services/guidance/guidanceBackgroundLocationTask';
import { createRoute, type RouteSegment } from '@/models/route';
import type { GuidanceSession } from '@/models/guidance';

jest.mock('@/hooks/useGuidanceSession', () => ({
  useGuidanceSession: jest.fn(),
}));

jest.mock('@/services/guidance/guidanceSessionStore', () => ({
  ...jest.requireActual('@/services/guidance/guidanceSessionStore'),
  expireStaleGuidanceSession: jest.fn(() => false),
}));

jest.mock('@/services/guidance/guidanceBackgroundLocationTask', () => ({
  startGuidanceBackgroundLocation: jest.fn(() => Promise.resolve(true)),
  stopGuidanceBackgroundLocation: jest.fn(() => Promise.resolve()),
  removeLegacyGuidanceLocationSnapshot: jest.fn(() => Promise.resolve()),
}));

const mockUseGuidanceSession = useGuidanceSession as jest.Mock;
const mockStart = startGuidanceBackgroundLocation as jest.Mock;
const mockStop = stopGuidanceBackgroundLocation as jest.Mock;

const seg: RouteSegment = {
  fromStationId: 's1',
  fromStationName: 'A',
  toStationId: 's2',
  toStationName: 'B',
  lineId: '2',
  lineName: '2호선',
  estimatedMinutes: 2,
  isTransfer: false,
};

const makeSession = (extra: Partial<GuidanceSession> = {}): GuidanceSession => ({
  route: createRoute([seg]),
  fromStationName: 'A',
  toStationName: 'B',
  startedAt: 1_000,
  ...extra,
});

describe('useGuidanceBackgroundLocationSync', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStart.mockResolvedValue(true);
    mockStop.mockResolvedValue(undefined);
  });

  it('앱 실행당 한 번만 구버전 좌표 키를 지운다 (세션 변경에는 반복하지 않음)', () => {
    mockUseGuidanceSession.mockReturnValue(null);
    const { rerender } = renderHook(() => useGuidanceBackgroundLocationSync());
    mockUseGuidanceSession.mockReturnValue(makeSession());
    rerender({});

    expect(removeLegacyGuidanceLocationSnapshot).toHaveBeenCalledTimes(1);
  });

  it('does not start for an active session — stop-only safety net (keep-alive is owned by the guidance screen)', () => {
    mockUseGuidanceSession.mockReturnValue(makeSession());
    renderHook(() => useGuidanceBackgroundLocationSync());

    expect(mockStart).not.toHaveBeenCalled();
    expect(mockStop).not.toHaveBeenCalled();
  });

  it('does not start (stops) for a locally-completed session — no restart on hydrate (W1)', () => {
    // The screen marked arrival (localCompletedAt); a mid-TTL restart hydrates
    // this session. The SSOT treats it as inactive, so tracking must not restart.
    mockUseGuidanceSession.mockReturnValue(makeSession({ localCompletedAt: 5_000 }));
    renderHook(() => useGuidanceBackgroundLocationSync());

    expect(mockStart).not.toHaveBeenCalled();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('does not start for a remotely-completed session', () => {
    mockUseGuidanceSession.mockReturnValue(makeSession({ commuteLogCompletedAt: 5_000 }));
    renderHook(() => useGuidanceBackgroundLocationSync());

    expect(mockStart).not.toHaveBeenCalled();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('cold boot: first render with a not-yet-hydrated (null) session stops the task restored from a previous run', () => {
    mockUseGuidanceSession.mockReturnValue(null);
    renderHook(() => useGuidanceBackgroundLocationSync());

    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('does not start when there is no session', () => {
    mockUseGuidanceSession.mockReturnValue(null);
    renderHook(() => useGuidanceBackgroundLocationSync());

    expect(mockStart).not.toHaveBeenCalled();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('stops when an active session transitions to locally completed (W1)', () => {
    mockUseGuidanceSession.mockReturnValue(makeSession());
    const { rerender } = renderHook(() => useGuidanceBackgroundLocationSync());
    expect(mockStop).not.toHaveBeenCalled();

    mockUseGuidanceSession.mockReturnValue(makeSession({ localCompletedAt: 6_000 }));
    rerender(undefined);

    expect(mockStop).toHaveBeenCalledTimes(1);
    expect(mockStart).not.toHaveBeenCalled();
  });

  describe('runtime TTL while the process stays alive', () => {
    const { expireStaleGuidanceSession, GUIDANCE_SESSION_TTL_MS } = jest.requireMock(
      '@/services/guidance/guidanceSessionStore'
    ) as { expireStaleGuidanceSession: jest.Mock; GUIDANCE_SESSION_TTL_MS: number };
    const NOW = 1_800_000_000_000;

    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(NOW);
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it('expires the session once the remaining TTL elapses', () => {
      mockUseGuidanceSession.mockReturnValue(
        makeSession({ startedAt: NOW - GUIDANCE_SESSION_TTL_MS + 5_000 })
      );
      renderHook(() => useGuidanceBackgroundLocationSync());
      expect(expireStaleGuidanceSession).not.toHaveBeenCalled();

      jest.advanceTimersByTime(5_001);

      expect(expireStaleGuidanceSession).toHaveBeenCalled();
    });

    it('re-checks expiry when the app returns to the foreground', () => {
      const addSpy = jest.spyOn(AppState, 'addEventListener');
      mockUseGuidanceSession.mockReturnValue(makeSession({ startedAt: NOW }));
      const { unmount } = renderHook(() => useGuidanceBackgroundLocationSync());
      const handler = addSpy.mock.calls.find(([type]) => type === 'change')?.[1] as
        | ((s: string) => void)
        | undefined;
      expect(handler).toBeDefined();

      handler?.('active');

      expect(expireStaleGuidanceSession).toHaveBeenCalled();
      unmount();
      addSpy.mockRestore();
    });
  });
});
