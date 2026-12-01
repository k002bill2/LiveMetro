/**
 * userActivity — idle detection + wake notification.
 */
import { AppState, Keyboard, type AppStateStatus } from 'react-native';
import {
  IDLE_PAUSE_MS,
  startUserActivityTracking,
  recordUserActivity,
  isUserIdle,
  subscribeUserActivity,
  __resetUserActivityForTests,
  shouldSkipBackgroundPoll,
} from '@/services/activity/userActivity';

describe('userActivity', () => {
  beforeEach(() => {
    __resetUserActivityForTests(1_000_000);
  });

  it('is not idle right after activity, idle after IDLE_PAUSE_MS', () => {
    expect(IDLE_PAUSE_MS).toBe(10 * 60_000);
    expect(isUserIdle(1_000_000 + IDLE_PAUSE_MS - 1)).toBe(false);
    expect(isUserIdle(1_000_000 + IDLE_PAUSE_MS)).toBe(true);
  });

  it('notifies listeners only when activity is recorded after being idle', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeUserActivity(listener);

    recordUserActivity(1_000_000 + 1000);
    expect(listener).not.toHaveBeenCalled();

    recordUserActivity(1_000_000 + 1000 + IDLE_PAUSE_MS);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(isUserIdle(1_000_000 + 2000 + IDLE_PAUSE_MS)).toBe(false);

    unsubscribe();
    recordUserActivity(1_000_000 + 1000 + 3 * IDLE_PAUSE_MS);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  describe('startUserActivityTracking (foreground return = activity)', () => {
    let handlers: ((next: AppStateStatus) => void)[];
    let removeSpy: jest.Mock;
    let addSpy: jest.SpyInstance;
    let nowSpy: jest.SpyInstance;
    const emit = (next: AppStateStatus): void => handlers.forEach((h) => h(next));

    beforeEach(() => {
      handlers = [];
      removeSpy = jest.fn();
      addSpy = jest
        .spyOn(AppState, 'addEventListener')
        .mockImplementation(((_type: string, handler: (next: AppStateStatus) => void) => {
          handlers.push(handler);
          return { remove: removeSpy };
        }) as unknown as typeof AppState.addEventListener);
      (AppState as unknown as { currentState: string }).currentState = 'active';
      nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_000_000 + 15 * 60_000);
    });

    afterEach(() => {
      addSpy.mockRestore();
      nowSpy.mockRestore();
    });

    it('records activity on background → active without firing wake listeners', () => {
      const listener = jest.fn();
      subscribeUserActivity(listener);
      const stop = startUserActivityTracking();
      expect(isUserIdle()).toBe(true);

      emit('background');
      emit('active');

      expect(isUserIdle()).toBe(false);
      expect(listener).not.toHaveBeenCalled();
      stop();
      expect(removeSpy).toHaveBeenCalledTimes(1);
    });

    it('does not record activity on inactive → active', () => {
      const stop = startUserActivityTracking();
      emit('inactive');
      emit('active');
      expect(isUserIdle()).toBe(true);
      stop();
    });
  });
});

describe('userActivity — keyboard + background poll guard', () => {
  beforeEach(() => {
    __resetUserActivityForTests(1_000_000);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('records keyboardDidShow as activity and removes the listener on cleanup', () => {
    const remove = jest.fn();
    let onShow: (() => void) | undefined;
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, cb: () => void) => {
      if (event === 'keyboardDidShow') onShow = cb;
      return { remove } as unknown as ReturnType<typeof Keyboard.addListener>;
    }) as unknown as typeof Keyboard.addListener);
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>);
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_000_000 + IDLE_PAUSE_MS + 5);

    const cleanup = startUserActivityTracking();
    expect(isUserIdle(1_000_000 + IDLE_PAUSE_MS + 5)).toBe(true);
    expect(onShow).toBeDefined();
    onShow?.();
    expect(isUserIdle(1_000_000 + IDLE_PAUSE_MS + 5)).toBe(false);

    cleanup();
    expect(remove).toHaveBeenCalled();
    nowSpy.mockRestore();
  });

  it('shouldSkipBackgroundPoll: skips when backgrounded or idle, runs when active', () => {
    const state = jest.replaceProperty(AppState, 'currentState', 'active' as AppStateStatus);
    expect(shouldSkipBackgroundPoll(1_000_000 + 1)).toBe(false);
    expect(shouldSkipBackgroundPoll(1_000_000 + IDLE_PAUSE_MS)).toBe(true);
    state.replaceValue('background' as AppStateStatus);
    expect(shouldSkipBackgroundPoll(1_000_000 + 1)).toBe(true);
    // 'inactive' (iOS transient: control center, incoming call) and 'unknown'
    // do not pause — only background does (same rule as arrivalService).
    state.replaceValue('inactive' as AppStateStatus);
    expect(shouldSkipBackgroundPoll(1_000_000 + 1)).toBe(false);
    expect(shouldSkipBackgroundPoll(1_000_000 + IDLE_PAUSE_MS)).toBe(true);
    state.replaceValue('unknown' as AppStateStatus);
    expect(shouldSkipBackgroundPoll(1_000_000 + 1)).toBe(false);
    state.restore();
  });
});
