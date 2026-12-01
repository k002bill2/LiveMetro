/**
 * useTrainPositions — direct fallback backoff (#468, CWE-770/400).
 * Server doc unusable → direct calls spaced 30s → 120s → 300s cap (±20% jitter,
 * never < 30s); a usable server snapshot resets the streak.
 */
import { nextDirectDelayMs } from '@/hooks/useTrainPositions';

describe('nextDirectDelayMs', () => {
  it.each([
    [0, 0.5, 30_000],
    [1, 0.5, 120_000],
    [2, 0.5, 300_000],
    [10, 0.5, 300_000],
    [1, 0, 96_000],
    [2, 0, 240_000],
    [0, 0.999, 35_988],
    [1, 0.999, 143_952],
    [10, 0.999, 359_880],
  ])('n=%i rand=%f → %i ms', (n, rand, expected) => {
    expect(nextDirectDelayMs(n, rand)).toBe(expected);
  });

  it('never goes below the 30s Seoul API minimum (n=0, rand=0 → 24s clamped)', () => {
    expect(nextDirectDelayMs(0, 0)).toBe(30_000);
    for (let n = 0; n <= 10; n += 1) {
      for (const rand of [0, 0.25, 0.5, 0.75, 0.999]) {
        expect(nextDirectDelayMs(n, rand)).toBeGreaterThanOrEqual(30_000);
      }
    }
  });

  it('defaults the jitter source to Math.random', () => {
    const spy = jest.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(nextDirectDelayMs(1)).toBe(120_000);
    spy.mockRestore();
  });
});
