/**
 * Station name → contract key (data contract v1.1, identical on the app side).
 * Trims, drops a trailing parenthesised sub-name ("천호(풍납토성)" → "천호") and a
 * trailing "역" when the name is 3+ chars ("서울역" → "서울", "역삼" stays).
 * Contract: docs/realtime-arrival-contract.md
 */
export function normalizeStationKey(name: string): string {
  let t = name.trim().replace(/\s*\(.*\)\s*$/, '').trim();
  if (t.length >= 3 && t.endsWith('역')) t = t.slice(0, -1);
  return t;
}
