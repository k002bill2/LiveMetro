/**
 * Firestore storage size of a document (#467 R2), following the official storage-size rules:
 * https://firebase.google.com/docs/firestore/storage-size
 *
 * - document = document name + Σ(field name + field value) + 32
 * - document name = Σ(each collection id / document id: UTF-8 bytes + 1) + 16
 * - field name / string = UTF-8 bytes + 1
 * - number (integer or double) = 8, boolean = 1, null = 1, Date (timestamp) = 8
 * - array = Σ(element sizes); map = Σ(field name + field value) + 32 (counted like a document)
 *
 * A value of any other type (class instance, undefined, …) is never stored by the collector; it is
 * counted conservatively as its JSON bytes + 32 so an unexpected value can only overstate the size.
 */
const MAP_OVERHEAD_BYTES = 32;
const DOC_OVERHEAD_BYTES = 32;
const DOC_NAME_OVERHEAD_BYTES = 16;

const stringBytes = (s: string): number => Buffer.byteLength(s, 'utf8') + 1;

const isPlainObject = (v: unknown): v is Record<string, unknown> => {
  if (typeof v !== 'object' || v === null) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

const fieldsBytes = (data: Record<string, unknown>): number =>
  Object.entries(data).reduce((sum, [name, value]) => sum + stringBytes(name) + firestoreValueBytes(value), 0);

/** Conservative fallback for a value type Firestore sizing does not cover here. */
const unknownBytes = (v: unknown): number => {
  const json = JSON.stringify(v) as string | undefined;
  return Buffer.byteLength(json ?? '', 'utf8') + MAP_OVERHEAD_BYTES;
};

export function firestoreValueBytes(v: unknown): number {
  if (typeof v === 'string') return stringBytes(v);
  if (typeof v === 'number' || typeof v === 'bigint') return 8;
  if (typeof v === 'boolean' || v === null) return 1;
  if (v instanceof Date) return 8;
  if (Array.isArray(v)) return v.reduce((sum: number, el: unknown) => sum + firestoreValueBytes(el), 0);
  if (isPlainObject(v)) return fieldsBytes(v) + MAP_OVERHEAD_BYTES;
  return unknownBytes(v);
}

/** docPath like 'realtimeArrivals/b08' (collection id / document id segments). */
export function firestoreDocNameBytes(docPath: string): number {
  return docPath.split('/').reduce((sum, seg) => sum + stringBytes(seg), 0) + DOC_NAME_OVERHEAD_BYTES;
}

export function firestoreDocBytes(docPath: string, data: Record<string, unknown>): number {
  return firestoreDocNameBytes(docPath) + fieldsBytes(data) + DOC_OVERHEAD_BYTES;
}
