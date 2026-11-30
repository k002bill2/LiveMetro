/**
 * userActivity — idle detection + wake notification.
 */
import {
  IDLE_PAUSE_MS,
  recordUserActivity,
  isUserIdle,
  subscribeUserActivity,
  __resetUserActivityForTests,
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
});
