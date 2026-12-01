import { firestoreDocBytes, firestoreDocNameBytes, firestoreValueBytes } from '../docSize';
import { ROW_FIELDS } from '../group';

/**
 * Firestore storage size (#467 R2): https://firebase.google.com/docs/firestore/storage-size
 * Examples marked "official" use the values from that page.
 */
describe('firestoreDocNameBytes', () => {
  it('official: users/jeff/tasks/my_task_id → 6 + 5 + 6 + 11 + 16 = 44', () => {
    expect(firestoreDocNameBytes('users/jeff/tasks/my_task_id')).toBe(44);
  });

  it('realtimeArrivals/b08 → 17 + 4 + 16 = 37', () => {
    expect(firestoreDocNameBytes('realtimeArrivals/b08')).toBe(37);
  });

  it('multibyte document id is counted in UTF-8 bytes + 1', () => {
    expect(firestoreDocNameBytes('c/강남')).toBe(2 + 7 + 16);
  });
});

describe('firestoreValueBytes', () => {
  it('string → UTF-8 bytes + 1 (official: "Learn Cloud Firestore" = 22)', () => {
    expect(firestoreValueBytes('Learn Cloud Firestore')).toBe(22);
  });

  it('empty string → 1', () => {
    expect(firestoreValueBytes('')).toBe(1);
  });

  it('multibyte string → UTF-8 bytes + 1 (강남 = 6 + 1)', () => {
    expect(firestoreValueBytes('강남')).toBe(7);
  });

  it.each([[1], [0], [-42], [1.5], [Number.MAX_SAFE_INTEGER]])('number %p → 8', (n) => {
    expect(firestoreValueBytes(n)).toBe(8);
  });

  it('bigint → 8', () => {
    expect(firestoreValueBytes(BigInt(10))).toBe(8);
  });

  it.each([[true], [false]])('boolean %p → 1', (b) => {
    expect(firestoreValueBytes(b)).toBe(1);
  });

  it('null → 1', () => {
    expect(firestoreValueBytes(null)).toBe(1);
  });

  it('Date (timestamp) → 8', () => {
    expect(firestoreValueBytes(new Date(0))).toBe(8);
  });

  it('array → sum of its elements, no overhead', () => {
    expect(firestoreValueBytes(['a', 'bc', 1])).toBe(2 + 3 + 8);
    expect(firestoreValueBytes([])).toBe(0);
  });

  it('map → 32 + sum of (field name UTF-8 + 1) + value sizes', () => {
    expect(firestoreValueBytes({})).toBe(32);
    expect(firestoreValueBytes({ a: 'b' })).toBe(32 + 2 + 2);
  });

  it('nested map → 32 per map', () => {
    expect(firestoreValueBytes({ a: { b: 'c' } })).toBe(32 + 2 + (32 + 2 + 2));
  });

  it('map with a long multibyte field name (1,500 B) → name counted as 1,501', () => {
    const key = '가'.repeat(500);
    expect(firestoreValueBytes({ [key]: '' })).toBe(32 + 1501 + 1);
  });

  it('unknown object (class instance) → conservative JSON bytes + 32', () => {
    class Opaque { readonly x = 'abc'; }
    expect(firestoreValueBytes(new Opaque())).toBe(Buffer.byteLength('{"x":"abc"}', 'utf8') + 32);
  });

  it('undefined → conservative 32, never throws', () => {
    expect(firestoreValueBytes(undefined)).toBe(32);
  });
});

describe('firestoreDocBytes', () => {
  it('official task document example → 147', () => {
    const data = { type: 'Personal', done: false, priority: 1, description: 'Learn Cloud Firestore' };
    // name 44 + fields (14 + 6 + 17 + 34 = 71) + 32
    expect(firestoreDocBytes('users/jeff/tasks/my_task_id', data)).toBe(147);
  });

  it('empty document → name + 32', () => {
    expect(firestoreDocBytes('realtimeArrivals/b08', {})).toBe(37 + 32);
  });

  describe('bucket rows (field names + string values, 32 B per row map)', () => {
    const rowBytes = (row: Record<string, string>): number => firestoreValueBytes(row);

    it('1 field: { statnNm: "강남" } → 32 + 8 + 7 = 47', () => {
      expect(rowBytes({ statnNm: '강남' })).toBe(47);
    });

    it('2 fields: + subwayId "1002" → 47 + 9 + 5 = 61', () => {
      expect(rowBytes({ statnNm: '강남', subwayId: '1002' })).toBe(61);
    });

    it('3 fields: + arvlMsg2 of 37 ASCII chars → 61 + 9 + 38 = 108 (JSON is 89)', () => {
      const row = { statnNm: '강남', subwayId: '1002', arvlMsg2: 'M'.repeat(37) };
      expect(rowBytes(row)).toBe(108);
      expect(Buffer.byteLength(JSON.stringify(row), 'utf8')).toBe(89);
    });

    it('24 fields (every ROW_FIELDS name) with empty strings → 32 + Σ(name + 1 + 1)', () => {
      const row = Object.fromEntries([...ROW_FIELDS].map((f) => [f, '']));
      const names = [...ROW_FIELDS].reduce((s, f) => s + f.length, 0);
      expect(ROW_FIELDS.size).toBe(24);
      expect(rowBytes(row)).toBe(32 + names + 24 * 2);
    });
  });

  it('security counterexample: 10,000 three-field 강남 rows → 1,080,157 B (over 1 MiB) while JSON is 900,082 B', () => {
    const row = { statnNm: '강남', subwayId: '1002', arvlMsg2: 'M'.repeat(37) };
    const data = {
      schemaVersion: 1,
      fetchedAt: new Date(0),
      stations: { 강남: Array.from({ length: 10_000 }, () => ({ ...row })) },
    };
    const bytes = firestoreDocBytes('realtimeArrivals/b08', data);
    // name 37 + schemaVersion (14 + 8) + fetchedAt (10 + 8) + stations (9 + 32 + 강남 7 + 10,000 × 108) + 32
    expect(bytes).toBe(1_080_157);
    expect(bytes).toBeGreaterThan(1_048_576);
  });
});
