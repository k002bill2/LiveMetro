/**
 * Station → Firestore bucket mapping (data contract v1, identical on the app side).
 * FNV-1a 32-bit over UTF-16 code units, mod 64 → 'b00'..'b63'.
 */
export const BUCKET_COUNT = 64;

export function bucketOf(stationName: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < stationName.length; i++) {
    h ^= stationName.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 'b' + String(h % 64).padStart(2, '0');
}

/** All bucket ids in order: b00..b63. */
export function allBucketIds(): string[] {
  return Array.from({ length: BUCKET_COUNT }, (_, i) => 'b' + String(i).padStart(2, '0'));
}
