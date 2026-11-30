/** One arrival row from realtimeStationArrival (string-valued fields kept as-is). */
export type ArrivalRow = Readonly<Record<string, unknown>>;

/** statnNm (trimmed) → rows for that station. */
export type StationRows = Record<string, ArrivalRow[]>;

export type ParseResult =
  | { readonly ok: true; readonly rows: readonly unknown[] }
  | { readonly ok: false; readonly code: string; readonly message: string };
