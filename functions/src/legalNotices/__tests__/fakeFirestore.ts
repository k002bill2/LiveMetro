import { Firestore, Timestamp } from 'firebase-admin/firestore';

type DocData = Record<string, unknown>;

interface FakeRef {
  readonly path: string;
  readonly id: string;
}

const toStored = (data: DocData): DocData =>
  Object.fromEntries(
    Object.entries(data).map(([key, value]) => {
      if (value === undefined) throw new Error(`undefined field: ${key}`);
      return [key, value instanceof Date ? Timestamp.fromDate(value) : value];
    }),
  );

/**
 * In-memory Admin Firestore with optimistic transactions: a commit fails and the
 * body is retried when a document it read changed in the meantime, as in the SDK.
 */
export class FakeFirestore {
  readonly docs = new Map<string, DocData>();
  private readonly versions = new Map<string, number>();
  /** Every call that reached the database. */
  operations = 0;
  /** Throws from the next commits while set. */
  commitError: Error | null = null;

  asFirestore(): Firestore {
    return this as unknown as Firestore;
  }

  private write(path: string, data: DocData | null): void {
    if (data === null) this.docs.delete(path);
    else this.docs.set(path, data);
    this.versions.set(path, (this.versions.get(path) ?? 0) + 1);
  }

  remove(path: string): void {
    this.write(path, null);
  }

  private snapshot(ref: FakeRef) {
    const data = this.docs.get(ref.path);
    return { exists: data !== undefined, id: ref.id, get: (field: string) => data?.[field] };
  }

  collection(name: string) {
    return {
      doc: (id: string): FakeRef => {
        if (id === '' || id === '.' || id === '..' || id.includes('/') || /^__.*__$/.test(id)) {
          throw new Error('invalid document id');
        }
        return { path: `${name}/${id}`, id };
      },
      where: (field: string, _op: '==', value: unknown) => ({
        get: async () => {
          this.operations += 1;
          return {
            docs: [...this.docs.entries()]
              .filter(([path, data]) => path.startsWith(`${name}/`) && data[field] === value)
              .map(([path]) => this.snapshot({ path, id: path.slice(name.length + 1) })),
          };
        },
      }),
    };
  }

  async runTransaction<T>(body: (tx: unknown) => Promise<T>): Promise<T> {
    this.operations += 1;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const readVersions = new Map<string, number>();
      const writes: [string, DocData | null][] = [];
      const result = await body({
        get: async (ref: FakeRef) => {
          readVersions.set(ref.path, this.versions.get(ref.path) ?? 0);
          await Promise.resolve();
          return this.snapshot(ref);
        },
        set: (ref: FakeRef, data: DocData) => { writes.push([ref.path, toStored(data)]); },
        update: (ref: FakeRef, data: DocData) => {
          writes.push([ref.path, { ...this.docs.get(ref.path), ...toStored(data) }]);
        },
        delete: (ref: FakeRef) => { writes.push([ref.path, null]); },
      });
      await Promise.resolve();
      if (this.commitError && writes.length > 0) throw this.commitError;
      const isStale = [...readVersions].some(([path, v]) => (this.versions.get(path) ?? 0) !== v);
      if (!isStale) {
        writes.forEach(([path, data]) => this.write(path, data));
        return result;
      }
    }
    throw Object.assign(new Error('contention'), { code: 10 });
  }
}
