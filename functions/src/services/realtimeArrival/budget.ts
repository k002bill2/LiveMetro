/**
 * Daily call budget guard: realtimeArrivalsMeta/budget-YYYYMMDD.calls (KST day).
 * The store abstraction lets tests use an in-memory implementation; production
 * uses a Firestore transaction (see createFirestoreBudgetStore).
 */
export const DEFAULT_DAILY_LIMIT = 950;
/** Value written after ERROR-337 so every later guard check that day refuses. */
export const BLOCKED_CALLS = 1000;

export interface BudgetTx {
  getCalls(dateKey: string): Promise<number>;
  setCalls(dateKey: string, calls: number): void;
}

export interface BudgetStore {
  runTransaction<T>(fn: (tx: BudgetTx) => Promise<T>): Promise<T>;
}

export const budgetDocId = (dateKey: string): string => `budget-${dateKey}`;

export async function tryConsumeBudget(
  store: BudgetStore,
  dateKey: string,
  limit: number = DEFAULT_DAILY_LIMIT,
): Promise<boolean> {
  return store.runTransaction(async (tx) => {
    const calls = await tx.getCalls(dateKey);
    if (calls >= limit) return false;
    tx.setCalls(dateKey, calls + 1);
    return true;
  });
}

export async function blockBudgetForDay(store: BudgetStore, dateKey: string): Promise<void> {
  await store.runTransaction(async (tx) => {
    const calls = await tx.getCalls(dateKey);
    tx.setCalls(dateKey, Math.max(calls, BLOCKED_CALLS));
  });
}

export interface MemoryBudgetStore extends BudgetStore {
  peek(dateKey: string): number;
}

/** In-memory store (tests). Transactions run serially, writes apply on success. */
export function createMemoryBudgetStore(initial: Record<string, number> = {}): MemoryBudgetStore {
  const data = new Map<string, number>(Object.entries(initial));
  return {
    peek: (dateKey) => data.get(dateKey) ?? 0,
    async runTransaction<T>(fn: (tx: BudgetTx) => Promise<T>): Promise<T> {
      const pending = new Map<string, number>();
      const result = await fn({
        getCalls: async (k) => data.get(k) ?? 0,
        setCalls: (k, c) => { pending.set(k, c); },
      });
      pending.forEach((c, k) => data.set(k, c));
      return result;
    },
  };
}
