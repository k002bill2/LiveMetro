/**
 * Daily realtime-call counter (KST day).
 *
 * Counts Seoul realtime requests that actually went to the network so the app
 * can tell how much of the per-key daily quota (1,000 calls) it burned.
 * Observability only — it never blocks a request (ERROR-337 handling stays in
 * ApiKeyManager).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { nextKstMidnight } from '@/services/api/apiKeyManager';

export const DAILY_CALL_STORAGE_KEY = '@livemetro/seoulApiDailyCalls';
export const DAILY_CALL_WARN_THRESHOLDS: readonly number[] = Object.freeze([500, 800, 950]);
const DEFAULT_PERSIST_DEBOUNCE_MS = 5000;
const DAY_MS = 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export interface DailyCallStats {
  date: string;
  total: number;
  byEndpoint: Record<string, number>;
}

interface DailyCallCounterOptions {
  now?: () => number;
  persistDebounceMs?: number;
  storageKey?: string;
}

/** KST calendar date (YYYY-MM-DD) of the day that ends at nextKstMidnight(nowMs). */
export const kstDateKey = (nowMs: number): string =>
  new Date(nextKstMidnight(nowMs) - DAY_MS + KST_OFFSET_MS).toISOString().slice(0, 10);

const isDailyCallStats = (value: unknown): value is DailyCallStats => {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.date === 'string' &&
    typeof v.total === 'number' &&
    typeof v.byEndpoint === 'object' &&
    v.byEndpoint !== null
  );
};

export class DailyCallCounter {
  private readonly now: () => number;
  private readonly persistDebounceMs: number;
  private readonly storageKey: string;
  private stats: DailyCallStats;
  private warned = new Set<number>();
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: DailyCallCounterOptions = {}) {
    this.now = options.now ?? Date.now;
    this.persistDebounceMs = options.persistDebounceMs ?? DEFAULT_PERSIST_DEBOUNCE_MS;
    this.storageKey = options.storageKey ?? DAILY_CALL_STORAGE_KEY;
    this.stats = { date: kstDateKey(this.now()), total: 0, byEndpoint: {} };
  }

  /** Merge same-day counts persisted by a previous app session. */
  async hydrate(): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(this.storageKey);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      this.rollIfNewDay();
      if (!isDailyCallStats(parsed) || parsed.date !== this.stats.date) return;
      const byEndpoint = { ...this.stats.byEndpoint };
      Object.entries(parsed.byEndpoint).forEach(([endpoint, count]) => {
        if (typeof count === 'number') byEndpoint[endpoint] = (byEndpoint[endpoint] ?? 0) + count;
      });
      this.stats = { ...this.stats, total: this.stats.total + parsed.total, byEndpoint };
    } catch {
      // Corrupt/unavailable storage: counting continues in memory.
    }
  }

  record(endpoint: string): void {
    this.rollIfNewDay();
    const byEndpoint = {
      ...this.stats.byEndpoint,
      [endpoint]: (this.stats.byEndpoint[endpoint] ?? 0) + 1,
    };
    this.stats = { ...this.stats, total: this.stats.total + 1, byEndpoint };
    this.warnOnThreshold();
    this.schedulePersist();
  }

  getStats(): DailyCallStats {
    this.rollIfNewDay();
    return { ...this.stats, byEndpoint: { ...this.stats.byEndpoint } };
  }

  dispose(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
  }

  private rollIfNewDay(): void {
    const today = kstDateKey(this.now());
    if (today === this.stats.date) return;
    this.stats = { date: today, total: 0, byEndpoint: {} };
    this.warned = new Set<number>();
  }

  private warnOnThreshold(): void {
    if (typeof __DEV__ !== 'undefined' && !__DEV__) return;
    DAILY_CALL_WARN_THRESHOLDS.forEach((threshold) => {
      if (this.stats.total >= threshold && !this.warned.has(threshold)) {
        this.warned.add(threshold);
        console.warn(
          `[DailyCallCounter] ${this.storageKey} calls today reached ${threshold} (${this.stats.date})`,
          this.stats.byEndpoint
        );
      }
    });
  }

  private schedulePersist(): void {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      AsyncStorage.setItem(this.storageKey, JSON.stringify(this.stats)).catch(() => {
        // best-effort persistence
      });
    }, this.persistDebounceMs);
  }
}
