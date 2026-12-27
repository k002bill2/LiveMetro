/**
 * accountDeletionService unit tests.
 *
 * 순수 로직 + DI 구조라 emulator 없이 in-memory fake로 검증한다
 * (functions/jest.config.js의 전제와 동일).
 *
 * 커버 대상: 파기 순서(Firestore 전부 → Auth), 부분 실패 시 Auth 미삭제,
 * 본인 작성물 삭제와 부모 commentCount 정합성, 멱등성, 타 사용자 문서 불변, 페이징.
 */

import { logger } from 'firebase-functions';
import {
  deleteAccountAndData,
  purgeUserFirestoreData,
  AccountDeletionError,
  AdminCollectionLike,
  AdminDocumentRefLike,
  AdminFieldPathLike,
  AdminFirestoreLike,
  AdminQueryLike,
  AdminQuerySnapshotLike,
  AdminWriteBatchLike,
} from '../accountDeletionService';

const UID = 'uid-target';
/** 실제 형태의 커스텀 토큰 uid — 콜론이 들어간다(dotted 문자열 경로 함정 검출용). */
const KAKAO_UID = 'kakao:4123456789';
const OTHER_UID = 'uid-bystander';

type DocData = Record<string, unknown>;

/** `FieldPath` double — 세그먼트를 그대로 들고 다닌다(문자열로 쪼개지 않는다). */
class FakeFieldPath implements AdminFieldPathLike {
  constructor(readonly segments: readonly string[]) {}

  isEqual(other: AdminFieldPathLike): boolean {
    return (
      other instanceof FakeFieldPath &&
      other.segments.length === this.segments.length &&
      other.segments.every((segment, i) => segment === this.segments[i])
    );
  }
}

/** `FieldValue.delete()` 센티널 double. */
const DELETE_FIELD = { __deleteField: true } as const;

type FieldRef = string | AdminFieldPathLike;
type QueryOp = '==' | '!=' | 'array-contains';

/**
 * 필드 참조를 실제 Firestore처럼 해석한다. 문자열은 **최상위 필드명 그대로**
 * 본다 — 서비스가 `reactedBy.<uid>` 같은 dotted 문자열을 넘기면 매칭되지 않아
 * 테스트가 실패한다(FieldPath 사용 강제).
 */
const segmentsOf = (field: FieldRef): readonly string[] =>
  field instanceof FakeFieldPath ? field.segments : [field as string];

const readField = (data: DocData, field: FieldRef): { exists: boolean; value: unknown } => {
  let current: unknown = data;
  for (const segment of segmentsOf(field)) {
    if (current === null || typeof current !== 'object' || !(segment in current)) {
      return { exists: false, value: undefined };
    }
    current = (current as DocData)[segment];
  }
  return { exists: true, value: current };
};

/** 중첩 필드를 불변으로 갱신한다. DELETE_FIELD면 키 자체를 지운다. */
const writeField = (data: DocData, segments: readonly string[], value: unknown): DocData => {
  const [head, ...rest] = segments;
  if (rest.length === 0) {
    if (value === DELETE_FIELD) {
      const { [head]: _removed, ...remaining } = data;
      return remaining;
    }
    return { ...data, [head]: value };
  }
  const child = data[head];
  const childData = child !== null && typeof child === 'object' ? (child as DocData) : {};
  return { ...data, [head]: writeField(childData, rest, value) };
};

/** 실 `DocumentReference`처럼 경로와 상위 문서를 아는 ref double. */
interface FakeRef extends AdminDocumentRefLike {
  readonly path: string;
  readonly parent: { readonly parent: FakeRef | null };
}

interface FakeSnapshot {
  readonly exists: boolean;
  readonly ref: FakeRef;
  get(field: string): unknown;
}

interface FakeReadOptions {
  readonly fieldMask?: readonly string[];
}

interface FakeTransaction {
  getAll(...refsOrOptions: (FakeRef | FakeReadOptions)[]): Promise<FakeSnapshot[]>;
  update(ref: AdminDocumentRefLike, data: DocData): unknown;
  delete(ref: AdminDocumentRefLike): unknown;
}

interface Op {
  readonly kind: 'delete' | 'update' | 'recursiveDelete' | 'deleteUser';
  readonly path: string;
}

/**
 * In-memory Firestore double.
 *
 * 문서는 전체 경로('delayReports/r1', 'delayReports/r1/comments/c1')를 키로
 * 저장한다. 컬렉션 쿼리는 경로의 세그먼트 수로, collection group 쿼리는
 * 마지막 컬렉션 세그먼트로 매칭한다 — 실제 Firestore 의미론과 같다.
 */
class FakeFirestore implements AdminFirestoreLike {
  readonly docs = new Map<string, DocData>();
  readonly ops: Op[] = [];
  /** 이 경로들에 대한 쓰기는 실패시킨다(부분 실패 시나리오). */
  failingPaths = new Set<string>();
  /** 실패시킬 collection group id. */
  failingCollectionGroups = new Set<string>();
  /**
   * failingPaths에 대해 던질 커스텀 오류. 지정 없으면 합성 메시지로 폴백한다.
   * 실제 Admin SDK(gRPC) 오류 모양(문서 경로·uid 포함)을 재현해 "message를
   * 로깅하지 않는다"는 방어가 진짜로 동작하는지 검증하기 위함이다.
   */
  failingPathErrors = new Map<string, Error>();
  /** 실행된 쿼리마다 요청한 필드. `null`은 projection 없이 본문 전체를 읽었다는 뜻이다. */
  readonly queryProjections: (readonly string[] | null)[] = [];
  /** 트랜잭션에서 읽은 문서 경로와 필드 마스크(`null`은 본문 전체). */
  readonly transactionReads: { path: string; fieldMask: readonly string[] | null }[] = [];

  /** 커밋 하나가 담을 수 있는 문서 크기 합(`__size` 필드). 넘으면 sizeError로 거부한다. */
  maxCommitSize = Number.POSITIVE_INFINITY;
  sizeError: Error = new Error('unset');
  /** 커밋을 시도할 때마다 그 커밋이 건드린 문서 경로. 실패한 시도도 남는다. */
  readonly commitAttempts: (readonly string[])[] = [];

  seed(path: string, data: DocData): void {
    this.docs.set(path, data);
  }

  /** 트랜잭션 시작 직전에 끼어드는 동시 쓰기(쿼리와 트랜잭션 사이의 경합 재현). */
  beforeTransaction: (() => void) | null = null;

  /** ref → path 역참조 (batch가 받은 ref의 경로를 알아내기 위함). */
  private readonly refPath = new WeakMap<AdminDocumentRefLike, string>();

  private makeRef(path: string): FakeRef {
    const parentPath = path.split('/').slice(0, -2).join('/');
    const ref: FakeRef = {
      path,
      parent: { parent: parentPath === '' ? null : this.makeRef(parentPath) },
      delete: async (): Promise<unknown> => {
        if (this.failingPaths.has(path)) {
          throw this.failingPathErrors.get(path) ?? new Error('simulated delete failure');
        }
        this.ops.push({ kind: 'delete', path });
        this.docs.delete(path);
        return undefined;
      },
    };
    this.refPath.set(ref, path);
    return ref;
  }

  pathOf(ref: AdminDocumentRefLike): string {
    return this.refPath.get(ref) ?? '<unknown>';
  }

  private query(
    matches: (path: string, data: DocData) => boolean,
    groupId: string | null,
  ): AdminQueryLike {
    // 실 Firestore 의미론: `==`·`!=` 모두 필드가 **존재하는** 문서만 매칭한다.
    // 즉 `!= null`은 값이 null인 키를 반환하지 않는다.
    const matchesField = (
      data: DocData,
      field: FieldRef,
      op: QueryOp,
      value: string | null,
    ): boolean => {
      const { exists, value: current } = readField(data, field);
      if (!exists) return false;
      if (op === 'array-contains') {
        return Array.isArray(current) && current.includes(value);
      }
      return op === '==' ? current === value : current !== value;
    };

    const build = (
      predicate: (path: string, data: DocData) => boolean,
      max: number | null,
      projection: readonly string[] | null,
    ): AdminQueryLike => ({
      where: (field: FieldRef, op: QueryOp, value: string | null): AdminQueryLike =>
        build(
          (path, data) => predicate(path, data) && matchesField(data, field, op, value),
          max,
          projection,
        ),
      select: (...fields: string[]): AdminQueryLike => build(predicate, max, fields),
      limit: (count: number): AdminQueryLike => build(predicate, count, projection),
      get: async (): Promise<AdminQuerySnapshotLike> => {
        if (groupId !== null && this.failingCollectionGroups.has(groupId)) {
          throw new Error('simulated collection group query failure');
        }
        this.queryProjections.push(projection);
        const hits = [...this.docs.entries()].filter(([path, data]) =>
          predicate(path, data),
        );
        const page = max === null ? hits : hits.slice(0, max);
        return {
          empty: page.length === 0,
          docs: page.map(([path]) => ({ ref: this.makeRef(path) })),
        };
      },
    });
    return build(matches, null, null);
  }

  collection(collectionPath: string): AdminCollectionLike {
    const base = this.query(
      (path) =>
        path.startsWith(`${collectionPath}/`) &&
        path.split('/').length === collectionPath.split('/').length + 1,
      null,
    );
    return {
      ...base,
      doc: (id: string): AdminDocumentRefLike =>
        this.makeRef(`${collectionPath}/${id}`),
    };
  }

  collectionGroup(collectionId: string): AdminQueryLike {
    return this.query((path) => {
      const segments = path.split('/');
      return segments.length >= 2 && segments[segments.length - 2] === collectionId;
    }, collectionId);
  }

  /** 읽기 후 쓰기 순서와 원자적 커밋을 실 SDK처럼 강제한다. */
  async runTransaction<R>(body: (transaction: FakeTransaction) => Promise<R>): Promise<R> {
    this.beforeTransaction?.();
    const batch = this.batch();
    let hasWritten = false;
    const result = await body({
      getAll: async (
        ...refsOrOptions: (FakeRef | FakeReadOptions)[]
      ): Promise<FakeSnapshot[]> => {
        if (hasWritten) throw new Error('transactions require all reads before all writes');
        const refs = refsOrOptions.filter((arg): arg is FakeRef => 'path' in arg);
        const options = refsOrOptions.find((arg): arg is FakeReadOptions => !('path' in arg));
        const fieldMask = options?.fieldMask ?? null;
        return refs.map((ref) => {
          this.transactionReads.push({ path: ref.path, fieldMask });
          return {
            exists: this.docs.has(ref.path),
            ref,
            // 실 SDK처럼 마스크에 없는 필드는 스냅샷에 담기지 않는다.
            get: (field: string): unknown =>
              fieldMask === null || fieldMask.includes(field)
                ? this.docs.get(ref.path)?.[field]
                : undefined,
          };
        });
      },
      update: (ref: AdminDocumentRefLike, data: DocData): unknown => {
        hasWritten = true;
        return batch.update(ref, data);
      },
      delete: (ref: AdminDocumentRefLike): unknown => {
        hasWritten = true;
        return batch.delete(ref);
      },
    });
    await batch.commit();
    return result;
  }

  batch(): AdminWriteBatchLike {
    const staged: (() => void)[] = [];
    const updatedPaths: string[] = [];
    const touchedPaths: string[] = [];
    let failed: string | null = null;
    return {
      update: (
        ref: AdminDocumentRefLike,
        dataOrField: DocData | AdminFieldPathLike,
        fieldValue?: unknown,
      ): unknown => {
        const path = this.pathOf(ref);
        if (this.failingPaths.has(path)) failed = path;
        updatedPaths.push(path);
        touchedPaths.push(path);
        if (dataOrField instanceof FakeFieldPath) {
          staged.push(() => {
            this.ops.push({ kind: 'update', path });
            const current = this.docs.get(path) ?? {};
            this.docs.set(path, writeField(current, dataOrField.segments, fieldValue));
          });
          return undefined;
        }
        const data = dataOrField as DocData;
        staged.push(() => {
          this.ops.push({ kind: 'update', path });
          const current = this.docs.get(path) ?? {};
          const resolved: DocData = {};
          // arrayRemove 센티널을 실제 배열 연산으로 해석한다(실 SDK 의미론 재현).
          for (const [field, value] of Object.entries(data)) {
            const sentinel = value as { __arrayRemove?: string } | null;
            if (sentinel && typeof sentinel === 'object' && '__arrayRemove' in sentinel) {
              const existing = current[field];
              resolved[field] = Array.isArray(existing)
                ? existing.filter((entry) => entry !== sentinel.__arrayRemove)
                : existing;
            } else {
              resolved[field] = value;
            }
          }
          this.docs.set(path, { ...current, ...resolved });
        });
        return undefined;
      },
      delete: (ref: AdminDocumentRefLike): unknown => {
        const path = this.pathOf(ref);
        if (this.failingPaths.has(path)) failed = path;
        touchedPaths.push(path);
        staged.push(() => {
          this.ops.push({ kind: 'delete', path });
          this.docs.delete(path);
        });
        return undefined;
      },
      commit: async (): Promise<unknown> => {
        this.commitAttempts.push(touchedPaths);
        const size = touchedPaths.reduce(
          (sum, path) => sum + Number(this.docs.get(path)?.__size ?? 0),
          0,
        );
        if (size > this.maxCommitSize) throw this.sizeError;
        if (failed !== null) {
          throw (
            this.failingPathErrors.get(failed) ?? new Error('simulated batch commit failure')
          );
        }
        // 실 Firestore: 없는 문서의 update는 배치 전체를 NOT_FOUND로 거부한다.
        if (updatedPaths.some((path) => !this.docs.has(path))) {
          throw Object.assign(new Error('5 NOT_FOUND'), { code: 5 });
        }
        staged.forEach((apply) => apply());
        return undefined;
      },
    };
  }
}

interface Harness {
  readonly db: FakeFirestore;
  readonly deletedUsers: string[];
  readonly deps: {
    readonly db: FakeFirestore;
    readonly auth: { deleteUser(uid: string): Promise<void> };
    readonly recursiveDeleteDocument: (path: string) => Promise<void>;
    readonly arrayRemoveValue: (value: string) => unknown;
    readonly fieldPath: (...segments: string[]) => AdminFieldPathLike;
    readonly deleteFieldValue: () => unknown;
  };
  recursiveFailures: Set<string>;
  authError: unknown;
}

const makeHarness = (): Harness => {
  const db = new FakeFirestore();
  const deletedUsers: string[] = [];
  const harness: Harness = {
    db,
    deletedUsers,
    recursiveFailures: new Set<string>(),
    authError: null,
    deps: {
      db,
      arrayRemoveValue: (value: string): unknown => ({ __arrayRemove: value }),
      fieldPath: (...segments: string[]): AdminFieldPathLike => new FakeFieldPath(segments),
      deleteFieldValue: (): unknown => DELETE_FIELD,
      auth: {
        deleteUser: async (uid: string): Promise<void> => {
          db.ops.push({ kind: 'deleteUser', path: uid });
          if (harness.authError !== null) throw harness.authError;
          deletedUsers.push(uid);
        },
      },
      recursiveDeleteDocument: async (path: string): Promise<void> => {
        if (harness.recursiveFailures.has(path)) {
          throw new Error('simulated recursiveDelete failure');
        }
        db.ops.push({ kind: 'recursiveDelete', path });
        // 하위 문서까지 실제로 지운다(재귀 삭제 의미론 재현).
        // 실 SDK는 하위 삭제가 실패해도 루트 문서까지 지운 뒤에 reject 한다.
        const targets = [...db.docs.keys()].filter(
          (key) => key === path || key.startsWith(`${path}/`),
        );
        const blocked = targets.filter((key) => db.failingPaths.has(key));
        targets.filter((key) => !blocked.includes(key)).forEach((key) => db.docs.delete(key));
        if (blocked.length > 0) throw new Error('simulated descendant delete failure');
      },
    },
  };
  return harness;
};

/** 대상 사용자의 전형적인 데이터 세트를 심는다. */
const seedFullDataset = (db: FakeFirestore): void => {
  db.seed(`users/${UID}`, { email: 'target@example.com' });
  db.seed(`users/${OTHER_UID}`, { email: 'bystander@example.com' });
  db.seed(`commuteSettings/${UID}`, { departureTime: '08:00' });
  db.seed(`reportLimits/${UID}`, { count: 2, lastReportId: 'r1' });
  db.seed(`reportLimits/${OTHER_UID}`, { count: 1, lastReportId: 'r2' });
  db.seed(`commuteLogs/${UID}/logs/log1`, { startedAt: 1 });
  db.seed(`commutePatterns/${UID}/patterns/mon`, { confidence: 0.8 });
  db.seed(`smartNotificationSettings/${UID}`, { enabled: true });
  db.seed(`pushTokens/${UID}`, { token: 'ExponentPushToken[x]' });
  db.seed('favorites/f1', { userId: UID, stationId: '0222' });
  db.seed('favorites/f2', { userId: OTHER_UID, stationId: '0223' });
  db.seed('fcm_tokens/t-mine', {
    token: 'tok-1',
    userId: UID,
    deviceId: 'device-abc',
  });
  db.seed('fcm_tokens/t-mine-2', {
    token: 'tok-2',
    userId: UID,
    deviceId: 'device-def',
  });
  db.seed('fcm_tokens/t-other', {
    token: 'tok-other',
    userId: OTHER_UID,
    deviceId: 'device-other',
  });
  db.seed('delayReports/r1', {
    userId: UID,
    userDisplayName: '홍길동',
    description: '2호선 지연 심함',
    upvotes: 7,
    upvotedBy: ['a', 'b'],
    commentCount: 1,
    timestamp: 1700000000,
  });
  // 남의 제보에 내가 추천을 누른 흔적 — 작성물 삭제로는 지워지지 않는다.
  db.seed('delayReports/r2', {
    userId: OTHER_UID,
    userDisplayName: '김철수',
    upvotes: 2,
    commentCount: 2,
    upvotedBy: [UID, OTHER_UID],
    // 남의 제보에 내가 남긴 반응 — uid가 map의 **키**라 arrayRemove로 못 지운다.
    reactions: { helped: 0, same: 2, recovered: 0, differ: 0 },
    reactedBy: { [UID]: 'same', [OTHER_UID]: 'same' },
  });
  // 구버전 clearReaction은 키를 지우지 않고 null을 써서 uid 키가 남았다(#318).
  db.seed('delayReports/r3', {
    userId: OTHER_UID,
    reactions: { helped: 1, same: 0, recovered: 0, differ: 0 },
    reactedBy: { [UID]: null, [OTHER_UID]: 'helped' },
  });
  db.seed('delayReports/r1/comments/c1', {
    userId: UID,
    userDisplayName: '홍**',
    badge: '교대',
    text: '저도 겪었어요',
    likes: 3,
    likedBy: ['a', 'b', 'c'],
    replyCount: 0,
  });
  // 내 제보에 달린 남의 댓글 — 제보와 함께 사라진다(의도된 동작).
  db.seed('delayReports/r1/comments/c-other', { userId: OTHER_UID, text: '힘내세요' });
  // 남의 제보에 내가 단 댓글.
  db.seed('delayReports/r2/comments/c-mine', {
    userId: UID,
    userDisplayName: '홍**',
    text: '저는 강남역에서 갇혔어요',
    likedBy: [],
  });
  db.seed('feedback/fb1', { userId: UID, message: '내 의견' });
  db.seed('feedback/fb2', { userId: OTHER_UID, message: '남의 의견' });
  // 남의 댓글에 내가 좋아요를 누른 흔적.
  db.seed('delayReports/r2/comments/c2', {
    userId: OTHER_UID,
    text: '남의 댓글',
    likes: 2,
    likedBy: [OTHER_UID, UID],
  });
  db.seed('congestionReports/cr1', {
    reporterId: UID,
    congestionLevel: 'CROWDED',
    carNumber: 3,
    trainId: 't-1',
  });
  db.seed('congestionReports/cr2', { reporterId: OTHER_UID, congestionLevel: 'NORMAL' });
};

describe('accountDeletionService', () => {
  let errorSpy: jest.SpyInstance;
  let loggerErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    // firebase-functions logger는 require 시점에 UNPATCHED_CONSOLE.error(원본
    // console.error 참조)를 캡처해 두므로 console.error spy로는 잡히지 않는다.
    // exports 객체의 error 메서드 자체를 스파이해야 한다.
    loggerErrorSpy = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorSpy.mockRestore();
    loggerErrorSpy.mockRestore();
  });

  describe('파기 순서 (Firestore 전부 → Auth)', () => {
    it('Auth 삭제는 모든 Firestore 파기 작업 이후에 일어난다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);

      const authIndex = h.db.ops.findIndex((op) => op.kind === 'deleteUser');
      expect(authIndex).toBeGreaterThan(-1);
      // deleteUser 뒤에 남은 Firestore 작업이 하나도 없어야 한다.
      expect(h.db.ops.slice(authIndex + 1)).toEqual([]);
      expect(h.db.ops.slice(0, authIndex).length).toBeGreaterThan(0);
      expect(h.deletedUsers).toEqual([UID]);
    });

    it('uid 소유 문서와 하위 트리를 전부 파기한다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);

      expect(h.db.docs.has(`users/${UID}`)).toBe(false);
      expect(h.db.docs.has(`commuteSettings/${UID}`)).toBe(false);
      expect(h.db.docs.has(`reportLimits/${UID}`)).toBe(false);
      expect(h.db.docs.has(`reportLimits/${OTHER_UID}`)).toBe(true);
      expect(h.db.docs.has(`commuteLogs/${UID}/logs/log1`)).toBe(false);
      expect(h.db.docs.has(`commutePatterns/${UID}/patterns/mon`)).toBe(false);
      expect(h.db.docs.has(`smartNotificationSettings/${UID}`)).toBe(false);
      expect(h.db.docs.has(`pushTokens/${UID}`)).toBe(false);
      expect(h.db.docs.has('favorites/f1')).toBe(false);
    });

    // uid를 문서 ID로 쓰는 컬렉션은 하위 컬렉션 유무와 무관하게 전부 재귀 삭제로
    // 통일한다 — 나중에 하위 컬렉션이 생겨도 조용히 누락되지 않는다.
    it('내 제보와 uid 소유 문서는 전부 경로 기반 재귀 삭제로 처리한다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);

      const recursivePaths = h.db.ops
        .filter((op) => op.kind === 'recursiveDelete')
        .map((op) => op.path);
      expect(recursivePaths).toEqual([
        'delayReports/r1',
        `pushTokens/${UID}`,
        `smartNotificationSettings/${UID}`,
        `commuteLogs/${UID}`,
        `commutePatterns/${UID}`,
        `commuteSettings/${UID}`,
        `reportLimits/${UID}`,
        `users/${UID}`,
      ]);
    });

    // fcm_tokens는 문서 ID가 uid가 아니라 userId **필드**로 소유를 표현한다.
    // deviceId(기기 식별자)를 담고 있고 registerFcmToken이 실제 배포된다.
    it('fcm_tokens에서 내 기기 토큰을 삭제하고 타인 것은 남긴다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);

      expect(h.db.docs.has('fcm_tokens/t-mine')).toBe(false);
      expect(h.db.docs.has('fcm_tokens/t-mine-2')).toBe(false);
      expect(h.db.docs.get('fcm_tokens/t-other')).toEqual({
        token: 'tok-other',
        userId: OTHER_UID,
        deviceId: 'device-other',
      });
    });

    it.each([UID, KAKAO_UID])('약관 변경 이메일 발송 기록을 삭제하고 타인 것은 남긴다 (%s)', async (uid) => {
      const h = makeHarness();
      h.db.seed(`legalNoticeDeliveries/terms-3-0_${uid}`, { uid, noticeId: 'terms-3-0', status: 'sent' });
      h.db.seed(`legalNoticeDeliveries/privacy-5-0_${uid}`, { uid, noticeId: 'privacy-5-0', status: 'failed' });
      const other = { uid: OTHER_UID, noticeId: 'terms-3-0', status: 'sent' };
      h.db.seed(`legalNoticeDeliveries/terms-3-0_${OTHER_UID}`, other);

      await deleteAccountAndData(h.deps, uid);

      expect([...h.db.docs.entries()]).toEqual([
        [`legalNoticeDeliveries/terms-3-0_${OTHER_UID}`, other],
      ]);
      expect(h.deletedUsers).toEqual([uid]);
    });

    it('발송 기록 삭제가 실패하면 그 단계로 보고하고 프로필과 Auth를 남긴다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);
      h.db.seed(`legalNoticeDeliveries/terms-3-0_${UID}`, { uid: UID, noticeId: 'terms-3-0' });
      h.db.failingPaths.add(`legalNoticeDeliveries/terms-3-0_${UID}`);

      await expect(deleteAccountAndData(h.deps, UID)).rejects.toMatchObject({
        failedSteps: ['legalNoticeDeliveries'],
      });
      expect(h.db.docs.has(`users/${UID}`)).toBe(true);
      expect(h.deletedUsers).toEqual([]);
    });

    it('다른 사용자의 문서는 건드리지 않는다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);

      expect(h.db.docs.get(`users/${OTHER_UID}`)).toEqual({
        email: 'bystander@example.com',
      });
      expect(h.db.docs.get('favorites/f2')).toEqual({
        userId: OTHER_UID,
        stationId: '0223',
      });
      // 남의 제보/댓글은 작성자 정보와 본문이 그대로다(반응 배열의 내 uid만 빠진다).
      expect(h.db.docs.get('delayReports/r2')).toMatchObject({
        userId: OTHER_UID,
        userDisplayName: '김철수',
      });
      expect(h.db.docs.get('delayReports/r2/comments/c2')).toMatchObject({
        userId: OTHER_UID,
        text: '남의 댓글',
      });
      expect(h.db.docs.get('congestionReports/cr2')).toEqual({
        reporterId: OTHER_UID,
        congestionLevel: 'NORMAL',
      });
    });
  });

  describe('본인 작성물 삭제와 타인 문서의 흔적 제거', () => {
    it('내 지연 제보를 하위 댓글(타인 것 포함)까지 삭제한다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);

      expect([...h.db.docs.keys()].filter((key) => key.startsWith('delayReports/r1'))).toEqual([]);
    });

    it('남의 제보에 단 내 댓글을 삭제하고 commentCount를 삭제한 수만큼 줄인다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);

      expect(h.db.docs.has('delayReports/r2/comments/c-mine')).toBe(false);
      expect(h.db.docs.has('delayReports/r2/comments/c2')).toBe(true);
      expect(h.db.docs.get('delayReports/r2')!.commentCount).toBe(1);
    });

    it('부모 제보가 이미 없어도 내 댓글을 삭제하고 부모를 되살리지 않는다', async () => {
      const h = makeHarness();
      h.db.seed('delayReports/gone/comments/c1', { userId: UID, text: '고아 댓글' });

      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps).toEqual([]);
      expect([...h.db.docs.keys()]).toEqual([]);
    });

    it.each([
      ['없으면 만들지 않는다', {}, undefined],
      ['실제보다 작으면 0에서 멈춘다', { commentCount: 1 }, 0],
    ])('부모 commentCount가 %s', async (_label, counter, expected) => {
      const h = makeHarness();
      h.db.seed('delayReports/legacy', { userId: OTHER_UID, ...counter });
      h.db.seed('delayReports/legacy/comments/a', { userId: UID });
      h.db.seed('delayReports/legacy/comments/b', { userId: UID });

      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps).toEqual([]);
      expect(h.db.docs.get('delayReports/legacy')!.commentCount).toBe(expected);
    });

    it('동시 호출이 먼저 지운 댓글은 commentCount에서 다시 빼지 않는다', async () => {
      const h = makeHarness();
      h.db.seed('delayReports/busy', { userId: OTHER_UID, commentCount: 5 });
      h.db.seed('delayReports/busy/comments/a', { userId: UID });
      h.db.seed('delayReports/busy/comments/b', { userId: UID });
      // 조회 후 트랜잭션 전에 다른 호출이 a를 지우고 카운트도 줄였다.
      h.db.beforeTransaction = (): void => {
        h.db.beforeTransaction = null;
        h.db.docs.delete('delayReports/busy/comments/a');
        h.db.seed('delayReports/busy', { userId: OTHER_UID, commentCount: 4 });
      };

      await purgeUserFirestoreData(h.deps, UID);

      expect(h.db.docs.get('delayReports/busy')!.commentCount).toBe(3);
    });

    it('과거 탈퇴로 익명 처리된 문서는 건드리지 않는다', async () => {
      const h = makeHarness();
      const legacy: [string, DocData][] = [
        ['delayReports/old', { userId: 'deleted-user', description: '과거 제보', commentCount: 1 }],
        ['delayReports/old/comments/c', { userId: 'deleted-user', text: '과거 댓글' }],
        ['congestionReports/old', { reporterId: 'deleted-user', carNumber: 1 }],
      ];
      seedFullDataset(h.db);
      legacy.forEach(([path, data]) => h.db.seed(path, data));

      await deleteAccountAndData(h.deps, UID);

      legacy.forEach(([path, data]) => expect(h.db.docs.get(path)).toEqual(data));
    });

    it('내 의견을 삭제하고 타인 의견은 남긴다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);

      expect(h.db.docs.has('feedback/fb1')).toBe(false);
      expect(h.db.docs.get('feedback/fb2')).toEqual({ userId: OTHER_UID, message: '남의 의견' });
    });

    // "누가 무엇에 반응했는가"는 개인 식별 데이터이고 **타인의 문서**에 남으므로
    // 작성물 삭제로는 지워지지 않는다. 반면 카운트는 커뮤니티 집계라 보존한다.
    it('남의 제보 upvotedBy에서 내 uid만 빼고 upvotes 카운트는 보존한다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);

      const report = h.db.docs.get('delayReports/r2');
      expect(report!.upvotedBy).toEqual([OTHER_UID]);
      expect(report!.upvotes).toBe(2);
    });

    it('남의 댓글 likedBy에서 내 uid만 빼고 likes 카운트는 보존한다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);

      const comment = h.db.docs.get('delayReports/r2/comments/c2');
      expect(comment!.likedBy).toEqual([OTHER_UID]);
      expect(comment!.likes).toBe(2);
    });

    it('반응 흔적 제거는 멱등이다 (재호출 시 대상 0건)', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await purgeUserFirestoreData(h.deps, UID);
      const opsAfterFirst = h.db.ops.length;
      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps).toEqual([]);
      expect(h.db.ops.slice(opsAfterFirst).filter((op) => op.kind === 'update')).toEqual(
        [],
      );
      expect(h.db.docs.get('delayReports/r2')!.upvotedBy).toEqual([OTHER_UID]);
      expect(h.db.docs.get('delayReports/r2')!.reactedBy).toEqual({ [OTHER_UID]: 'same' });
    });

    it('남의 제보 reactedBy에서 내 uid 키를 지우고 타인 키·reactions 카운트는 보존한다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);

      const report = h.db.docs.get('delayReports/r2')!;
      expect(report.reactedBy).toEqual({ [OTHER_UID]: 'same' });
      expect(report.reactions).toEqual({ helped: 0, same: 2, recovered: 0, differ: 0 });
    });

    it('구버전 clearReaction이 남긴 null 값 키도 지운다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);

      const report = h.db.docs.get('delayReports/r3')!;
      expect(report.reactedBy).toEqual({ [OTHER_UID]: 'helped' });
      expect(report.reactions).toEqual({ helped: 1, same: 0, recovered: 0, differ: 0 });
    });

    it('콜론이 든 커스텀 토큰 uid의 반응 키도 지운다', async () => {
      const h = makeHarness();
      h.db.seed('delayReports/rk', {
        userId: OTHER_UID,
        reactedBy: { [KAKAO_UID]: 'differ', [OTHER_UID]: 'same' },
      });

      await deleteAccountAndData(h.deps, KAKAO_UID);

      expect(h.db.docs.get('delayReports/rk')!.reactedBy).toEqual({ [OTHER_UID]: 'same' });
    });

    it('반응 키 제거는 배치 상한(400)을 넘어도 전부 처리하고 종료한다', async () => {
      const h = makeHarness();
      for (let i = 0; i < 450; i += 1) {
        h.db.seed(`delayReports/bulk${i}`, {
          userId: OTHER_UID,
          reactedBy: { [UID]: i % 2 === 0 ? 'same' : null },
        });
      }

      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps).toEqual([]);
      const leftovers = [...h.db.docs.values()].filter((data) =>
        readField(data, new FakeFieldPath(['reactedBy', UID])).exists,
      );
      expect(leftovers).toEqual([]);
    });

    it('내 혼잡도 제보를 삭제한다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);

      expect(h.db.docs.has('congestionReports/cr1')).toBe(false);
    });
  });

  describe('부분 실패 → Auth 레코드 보존', () => {
    it('문서 삭제가 실패하면 Auth를 삭제하지 않고 실패 단계를 담아 throw 한다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);
      h.recursiveFailures.add(`pushTokens/${UID}`);

      await expect(deleteAccountAndData(h.deps, UID)).rejects.toBeInstanceOf(
        AccountDeletionError,
      );
      expect(h.deletedUsers).toEqual([]);
      expect(h.db.ops.some((op) => op.kind === 'deleteUser')).toBe(false);
    });

    it('재귀 삭제 실패도 Auth 삭제를 막는다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);
      h.recursiveFailures.add(`commuteLogs/${UID}`);

      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps).toEqual(['commuteLogs']);
      await expect(deleteAccountAndData(h.deps, UID)).rejects.toBeInstanceOf(
        AccountDeletionError,
      );
      expect(h.deletedUsers).toEqual([]);
    });

    it('제보 횟수 문서 삭제가 실패하면 그 단계로 보고하고 프로필과 Auth를 남긴다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);
      h.recursiveFailures.add(`reportLimits/${UID}`);

      await expect(deleteAccountAndData(h.deps, UID)).rejects.toMatchObject({
        failedSteps: ['reportLimits'],
      });
      expect(h.db.docs.has(`users/${UID}`)).toBe(true);
      expect(h.deletedUsers).toEqual([]);
    });

    // fail-fast가 핵심 안전장치다. 계속 진행하면 앞 단계가 영구 실패하는
    // 상황(인덱스 빌드 창 등)에서 users까지 지워진 채 Auth만 남아
    // "본인 데이터는 소실됐는데 댓글엔 uid가 남은 삭제 불가능한 계정"이 된다.
    it('앞선 단계가 실패하면 뒤 단계는 실행되지 않는다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);
      // 첫 단계(댓글 좋아요 흔적)부터 collection group 인덱스가 필요하다.
      h.db.failingCollectionGroups.add('comments');

      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps).toEqual(['delayReportCommentLikes']);
      // 뒤따르는 파괴적 단계는 하나도 실행되지 않아야 한다.
      expect(h.db.docs.has(`users/${UID}`)).toBe(true);
      expect(h.db.docs.has(`pushTokens/${UID}`)).toBe(true);
      expect(h.db.docs.has(`commuteSettings/${UID}`)).toBe(true);
      expect(h.db.docs.has('favorites/f1')).toBe(true);
      expect(h.db.docs.has('fcm_tokens/t-mine')).toBe(true);
      // 첫 단계에서 멈췄으므로 내 작성물도 그대로다.
      expect(h.db.docs.has('delayReports/r2/comments/c-mine')).toBe(true);
      expect(h.db.docs.get('delayReports/r1')).toMatchObject({ userId: UID });
    });

    it('반응 키 제거가 실패하면 그 단계로 보고하고 뒤 단계를 멈춘다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);
      // r3은 reactedBy 단계만 건드리는 문서다.
      h.db.failingPaths.add('delayReports/r3');

      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps).toEqual(['delayReportReactions']);
      // 앞 단계(upvotedBy 제거)는 완료됐다.
      expect(h.db.docs.get('delayReports/r2')!.upvotedBy).toEqual([OTHER_UID]);
      // 뒤 단계는 실행되지 않았다.
      expect(h.db.docs.has(`users/${UID}`)).toBe(true);
      expect(h.db.docs.has('congestionReports/cr1')).toBe(true);
      expect(h.db.docs.get('congestionReports/cr1')!.reporterId).toBe(UID);
    });

    it('중간 단계가 실패하면 그 지점에서 멈춘다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);
      h.db.failingPaths.add('favorites/f1');

      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps).toEqual(['favorites']);
      // favorites 앞 단계(작성물 삭제)는 완료됐다.
      expect(h.db.docs.has('delayReports/r1')).toBe(false);
      // favorites 뒤 단계는 실행되지 않았다.
      expect(h.db.docs.has('fcm_tokens/t-mine')).toBe(true);
      expect(h.db.docs.has(`users/${UID}`)).toBe(true);
    });

    it('재시도는 실패 지점부터 이어서 완료한다 (멱등 + fail-fast)', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);
      h.db.failingPaths.add('favorites/f1');

      expect((await purgeUserFirestoreData(h.deps, UID)).failedSteps).toEqual([
        'favorites',
      ]);

      // 일시적 오류가 해소된 뒤 재호출 → 완주한다.
      h.db.failingPaths.clear();
      const retry = await purgeUserFirestoreData(h.deps, UID);

      expect(retry.failedSteps).toEqual([]);
      expect(h.db.docs.has(`users/${UID}`)).toBe(false);
      expect(h.db.docs.has('favorites/f1')).toBe(false);
      expect(h.db.docs.has('fcm_tokens/t-mine')).toBe(false);
    });

    it('댓글 삭제가 중간에 실패한 뒤 재시도해도 commentCount는 한 번만 줄어든다', async () => {
      const h = makeHarness();
      ['p1', 'p2'].forEach((id) => {
        h.db.seed(`delayReports/${id}`, { userId: OTHER_UID, commentCount: 5 });
        h.db.seed(`delayReports/${id}/comments/a`, { userId: UID });
        h.db.seed(`delayReports/${id}/comments/b`, { userId: UID });
      });
      h.db.failingPaths.add('delayReports/p2/comments/b');

      const first = await deleteAccountAndData(h.deps, UID).catch((error: unknown) => error);
      expect(first).toMatchObject({ failedSteps: ['delayReportComments'] });
      expect(h.db.docs.get('delayReports/p1')!.commentCount).toBe(3);
      // 실패한 부모는 댓글도 카운트도 그대로여야 한다(원자성).
      expect(h.db.docs.get('delayReports/p2')!.commentCount).toBe(5);
      expect(h.db.docs.has('delayReports/p2/comments/a')).toBe(true);
      expect(h.deletedUsers).toEqual([]);

      h.db.failingPaths.clear();
      await deleteAccountAndData(h.deps, UID);

      expect(h.db.docs.get('delayReports/p1')!.commentCount).toBe(3);
      expect(h.db.docs.get('delayReports/p2')!.commentCount).toBe(3);
      expect(h.deletedUsers).toEqual([UID]);
    });

    // 재귀 삭제는 하위 삭제가 실패해도 루트를 지운다. 제보가 먼저 사라지면
    // 재시도의 userId 쿼리에 잡히지 않아 하위 댓글이 고아로 남는다.
    it('내 제보의 하위 댓글 삭제가 실패하면 제보를 남겨 재시도가 완주한다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);
      h.db.failingPaths.add('delayReports/r1/comments/c-other');

      const first = await purgeUserFirestoreData(h.deps, UID);
      expect(first.failedSteps).toEqual(['delayReports']);
      expect(h.db.docs.has('delayReports/r1')).toBe(true);

      h.db.failingPaths.clear();
      const retry = await purgeUserFirestoreData(h.deps, UID);

      expect(retry.failedSteps).toEqual([]);
      expect([...h.db.docs.keys()].filter((key) => key.startsWith('delayReports/r1'))).toEqual([]);
    });

    // 순서가 곧 실패 안전성이다: users에는 프로필과 즐겨찾기 배열
    // (preferences.favoriteStations)이 들어 있다. 앞에서 지워버리면 뒤 단계가
    // 실패했을 때 "계정은 살아 있는데 프로필·즐겨찾기는 소멸" 상태가 된다.
    it('users 문서 삭제는 다른 모든 파기 단계 이후에 일어난다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await purgeUserFirestoreData(h.deps, UID);

      const usersIndex = h.db.ops.findIndex((op) => op.path === `users/${UID}`);
      expect(usersIndex).toBe(h.db.ops.length - 1);
    });

    // 인덱스 미배포(FAILED_PRECONDITION)는 유일한 외부 전제조건 실패다.
    // 첫 단계로 배치했으므로 실패 보고의 선두에 온다 — 운영 로그에서
    // 원인을 즉시 식별할 수 있다.
    it('collection group 인덱스 실패는 첫 번째 실패 단계로 보고된다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);
      h.db.failingCollectionGroups.add('comments');
      h.recursiveFailures.add(`pushTokens/${UID}`);

      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps[0]).toBe('delayReportCommentLikes');
    });

    // Admin SDK(gRPC) 오류 message에는 실패한 문서의 **전체 경로**가 들어가고
    // 그 경로에는 uid가 포함된다. fake가 실제와 같은 모양의 메시지를 던지게 해
    // "message를 로깅하지 않는다"는 방어가 실제로 동작하는지 검증한다
    // (합성 문자열만 던지면 통과가 보장된 vacuous 단언이 된다).
    it('실패 로그에 문서 경로·uid를 남기지 않는다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);
      h.db.failingPathErrors.set(
        'favorites/f1',
        Object.assign(
          new Error(
            `7 PERMISSION_DENIED: projects/livemetro/databases/(default)/documents/favorites/f1 (uid=${UID}, target@example.com)`,
          ),
          { code: 7 },
        ),
      );
      h.db.failingPaths.add('favorites/f1');

      await purgeUserFirestoreData(h.deps, UID);

      const logged = JSON.stringify(loggerErrorSpy.mock.calls);
      expect(logged).toContain('favorites');
      expect(logged).not.toContain(UID);
      expect(logged).not.toContain('target@example.com');
      expect(logged).not.toContain('PERMISSION_DENIED');
    });
  });

  describe('멱등성', () => {
    it('두 번 호출해도 안전하며 두 번째는 파기 대상이 없다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      await deleteAccountAndData(h.deps, UID);
      const opsAfterFirst = h.db.ops.length;
      h.authError = Object.assign(new Error('no user'), {
        code: 'auth/user-not-found',
      });

      await expect(deleteAccountAndData(h.deps, UID)).resolves.toBeUndefined();

      // 2회차엔 수정/삭제 대상이 없어 batch 쓰기가 발생하지 않는다.
      const secondRunOps = h.db.ops.slice(opsAfterFirst);
      expect(secondRunOps.filter((op) => op.kind === 'update' || op.kind === 'delete')).toEqual([]);
      expect(h.db.docs.get('delayReports/r2')!.commentCount).toBe(1);
    });

    it('이미 삭제된 Auth 계정(auth/user-not-found)은 성공으로 간주한다', async () => {
      const h = makeHarness();
      h.authError = Object.assign(new Error('no user'), {
        code: 'auth/user-not-found',
      });

      await expect(deleteAccountAndData(h.deps, UID)).resolves.toBeUndefined();
    });

    it('그 외 Auth 오류는 그대로 전파한다', async () => {
      const h = makeHarness();
      h.authError = Object.assign(new Error('boom'), { code: 'auth/internal-error' });

      await expect(deleteAccountAndData(h.deps, UID)).rejects.toThrow('boom');
    });
  });

  describe('읽는 필드 최소화', () => {
    it('파기 쿼리는 모두 문서 본문 없이 참조만 읽는다', async () => {
      const h = makeHarness();
      seedFullDataset(h.db);

      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps).toEqual([]);
      expect(h.db.queryProjections.length).toBeGreaterThan(0);
      expect(h.db.queryProjections.filter((fields) => fields?.length !== 0)).toEqual([]);
    });

    it('댓글 삭제 트랜잭션은 댓글의 존재 여부와 부모의 commentCount만 읽는다', async () => {
      const h = makeHarness();
      h.db.seed('delayReports/r', { userId: OTHER_UID, commentCount: 3, description: '지연' });
      h.db.seed('delayReports/r/comments/a', { userId: UID, text: '첫 댓글' });
      h.db.seed('delayReports/r/comments/b', { userId: UID, text: '둘째 댓글' });

      await purgeUserFirestoreData(h.deps, UID);

      expect(h.db.transactionReads).toEqual([
        { path: 'delayReports/r/comments/a', fieldMask: [] },
        { path: 'delayReports/r/comments/b', fieldMask: [] },
        { path: 'delayReports/r', fieldMask: ['commentCount'] },
      ]);
      expect([...h.db.docs.entries()]).toEqual([
        ['delayReports/r', { userId: OTHER_UID, commentCount: 1, description: '지연' }],
      ]);
    });
  });

  describe('커밋 크기 한도', () => {
    const grpcError = (code: number, message: string): Error =>
      Object.assign(new Error(message), { code });
    const TOO_BIG = '3 INVALID_ARGUMENT: Transaction too big. Decrease transaction size.';

    /** 내 제보 하나와 거기 달린 남의 큰 댓글 5개. 커밋 하나에는 2개까지만 들어간다. */
    const seedBigForeignComments = (): Harness => {
      const h = makeHarness();
      h.db.maxCommitSize = 2;
      h.db.sizeError = grpcError(3, TOO_BIG);
      h.db.seed('delayReports/r', { userId: UID });
      for (let i = 0; i < 5; i += 1) {
        h.db.seed(`delayReports/r/comments/c${i}`, { userId: OTHER_UID, __size: 1 });
      }
      return h;
    };

    it.each([TOO_BIG, '3 INVALID_ARGUMENT: datastore transaction or write too big.'])(
      '남의 댓글 묶음이 크면 나눠서 모두 지우고 탈퇴를 끝낸다 (%s)',
      async (message) => {
        const h = seedBigForeignComments();
        h.db.sizeError = grpcError(3, message);

        await deleteAccountAndData(h.deps, UID);

        expect([...h.db.docs.keys()]).toEqual([]);
        expect(h.deletedUsers).toEqual([UID]);
        const reportIndex = h.db.ops.findIndex((op) => op.path === 'delayReports/r');
        const lastCommentIndex = h.db.ops.map((op) => op.kind).lastIndexOf('delete');
        expect(lastCommentIndex).toBeLessThan(reportIndex);
      },
    );

    it('댓글 하나도 한도를 넘으면 그 단계를 실패로 보고하고 제보와 Auth를 남긴다', async () => {
      const h = seedBigForeignComments();
      h.db.seed('delayReports/r/comments/c4', { userId: OTHER_UID, __size: 3 });

      await expect(deleteAccountAndData(h.deps, UID)).rejects.toMatchObject({
        failedSteps: ['delayReports'],
      });

      expect(h.db.commitAttempts[h.db.commitAttempts.length - 1]).toEqual([
        'delayReports/r/comments/c4',
      ]);
      expect([...h.db.docs.keys()]).toEqual(['delayReports/r', 'delayReports/r/comments/c4']);
      expect(h.deletedUsers).toEqual([]);
    });

    it.each([
      ['권한 오류', 7, '7 PERMISSION_DENIED: denied'],
      ['크기와 무관한 INVALID_ARGUMENT', 3, '3 INVALID_ARGUMENT: bad field'],
      ['문구만 같은 다른 코드', 13, '13 INTERNAL: Transaction too big'],
    ])('%s는 나누지 않고 바로 실패한다', async (_name, code, message) => {
      const h = seedBigForeignComments();
      h.db.sizeError = grpcError(code, message);

      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps).toEqual(['delayReports']);
      expect(h.db.commitAttempts).toHaveLength(1);
      expect(h.db.docs.size).toBe(6);
    });

    it('크기 오류의 message를 로그에 남기지 않는다', async () => {
      const h = seedBigForeignComments();
      h.db.maxCommitSize = 0;
      h.db.sizeError = grpcError(3, `${TOO_BIG} documents/users/${UID}`);

      await purgeUserFirestoreData(h.deps, UID);

      expect(loggerErrorSpy.mock.calls).toEqual([
        ['deleteAccount purge step failed', { step: 'delayReports', code: '3' }],
      ]);
      expect(errorSpy).not.toHaveBeenCalled();
    });

    /** 남의 제보에 내가 단 큰 댓글 5개(그 제보의 전체 댓글은 9개). */
    const seedMyBigComments = (): Harness => {
      const h = makeHarness();
      h.db.maxCommitSize = 2;
      h.db.sizeError = grpcError(3, TOO_BIG);
      h.db.seed('delayReports/r', { userId: OTHER_UID, commentCount: 9 });
      for (let i = 0; i < 5; i += 1) {
        h.db.seed(`delayReports/r/comments/c${i}`, { userId: UID, __size: 1 });
      }
      return h;
    };

    it('내 댓글 묶음이 크면 나눠 지우고 commentCount를 지운 수만큼만 줄인다', async () => {
      const h = seedMyBigComments();

      await deleteAccountAndData(h.deps, UID);

      expect([...h.db.docs.entries()]).toEqual([
        ['delayReports/r', { userId: OTHER_UID, commentCount: 4 }],
      ]);
      expect(h.deletedUsers).toEqual([UID]);
    });

    // 뒤쪽 절반만 실패시키면 앞쪽 절반의 오류가 삼켜지는 회귀를 놓친다.
    it('나눈 앞쪽 절반이 계속 실패하면 그 단계를 실패로 보고하고 Auth를 남긴다', async () => {
      const h = seedMyBigComments();
      h.db.failingPaths.add('delayReports/r/comments/c0');

      await expect(deleteAccountAndData(h.deps, UID)).rejects.toMatchObject({
        failedSteps: ['delayReportComments'],
      });

      expect(h.db.docs.has('delayReports/r/comments/c0')).toBe(true);
      expect(h.deletedUsers).toEqual([]);
    });

    it('좋아요·반응 흔적 제거 묶음이 크면 나눠서 모두 지우고 다른 필드와 집계는 보존한다', async () => {
      const h = makeHarness();
      h.db.maxCommitSize = 2;
      h.db.sizeError = grpcError(3, TOO_BIG);
      const indexes = [0, 1, 2, 3, 4];
      const comment = { userId: OTHER_UID, text: '남의 댓글', likes: 2, __size: 1 };
      const report = {
        userId: OTHER_UID,
        description: '지연',
        reactions: { helped: 0, same: 2, recovered: 0, differ: 0 },
        __size: 1,
      };
      indexes.forEach((i) => {
        h.db.seed(`delayReports/liked/comments/c${i}`, {
          ...comment,
          likedBy: [UID, OTHER_UID],
        });
        h.db.seed(`delayReports/reacted${i}`, {
          ...report,
          reactedBy: { [UID]: 'same', [OTHER_UID]: 'same' },
        });
        // 값이 null인 구버전 키는 `== null` 쿼리로만 잡힌다.
        h.db.seed(`delayReports/cleared${i}`, {
          ...report,
          reactedBy: { [UID]: null, [OTHER_UID]: 'same' },
        });
      });

      await deleteAccountAndData(h.deps, UID);

      indexes.forEach((i) => {
        expect(h.db.docs.get(`delayReports/liked/comments/c${i}`)).toEqual({
          ...comment,
          likedBy: [OTHER_UID],
        });
        [`delayReports/reacted${i}`, `delayReports/cleared${i}`].forEach((path) => {
          expect(h.db.docs.get(path)).toEqual({ ...report, reactedBy: { [OTHER_UID]: 'same' } });
        });
      });
      expect(h.db.docs.size).toBe(15);
      expect(h.deletedUsers).toEqual([UID]);
    });

    it('나눈 뒤 일부만 성공해도 재시도까지 합쳐 commentCount를 한 번씩만 줄인다', async () => {
      const h = seedMyBigComments();
      h.db.failingPaths.add('delayReports/r/comments/c4');

      const first = await purgeUserFirestoreData(h.deps, UID);

      expect(first.failedSteps).toEqual(['delayReportComments']);
      const remaining = [...h.db.docs.keys()].filter((path) => path.includes('/comments/'));
      expect(remaining).toContain('delayReports/r/comments/c4');
      expect(remaining.length).toBeLessThan(5);
      expect(h.db.docs.get('delayReports/r')!.commentCount).toBe(4 + remaining.length);

      h.db.failingPaths.clear();
      await deleteAccountAndData(h.deps, UID);

      expect(h.db.docs.get('delayReports/r')!.commentCount).toBe(4);
      expect(h.deletedUsers).toEqual([UID]);
    });
  });

  describe('페이지네이션', () => {
    it('배치 상한(400)을 넘는 문서는 여러 배치로 나눠 처리한다', async () => {
      const h = makeHarness();
      for (let i = 0; i < 450; i += 1) {
        h.db.seed(`favorites/f${i}`, { userId: UID, stationId: `${i}` });
      }

      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps).toEqual([]);
      const favoriteDeletes = h.db.ops.filter(
        (op) => op.kind === 'delete' && op.path.startsWith('favorites/'),
      );
      expect(favoriteDeletes).toHaveLength(450);
      expect(
        [...h.db.docs.keys()].filter((key) => key.startsWith('favorites/')),
      ).toEqual([]);
    });

    it('여러 페이지에 걸친 내 댓글을 모두 지우고 commentCount를 정확히 줄인다', async () => {
      const h = makeHarness();
      h.db.seed('delayReports/hot', { userId: OTHER_UID, commentCount: 1000 });
      h.db.seed('delayReports/warm', { userId: OTHER_UID, commentCount: 60 });
      for (let i = 0; i < 850; i += 1) {
        h.db.seed(`delayReports/hot/comments/c${i}`, { userId: UID });
      }
      for (let i = 0; i < 50; i += 1) {
        h.db.seed(`delayReports/warm/comments/c${i}`, { userId: UID });
      }

      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps).toEqual([]);
      expect([...h.db.docs.keys()]).toEqual(['delayReports/hot', 'delayReports/warm']);
      expect(h.db.docs.get('delayReports/hot')!.commentCount).toBe(150);
      expect(h.db.docs.get('delayReports/warm')!.commentCount).toBe(10);
    });

    it('여러 페이지에 걸친 내 제보를 모두 지운다', async () => {
      const h = makeHarness();
      for (let i = 0; i < 450; i += 1) {
        h.db.seed(`delayReports/mine${i}`, { userId: UID });
      }

      const result = await purgeUserFirestoreData(h.deps, UID);

      expect(result.failedSteps).toEqual([]);
      expect([...h.db.docs.keys()]).toEqual([]);
    });

    it('페이지 상한을 넘기면 실패로 보고하고 Auth를 남긴다', async () => {
      const h = makeHarness();
      h.db.seed('favorites/stuck', { userId: UID });
      const stuck = Array.from({ length: 400 }, () => ({
        ref: h.db.collection('favorites').doc('stuck'),
      }));
      const query = {
        where: () => query,
        select: () => query,
        limit: () => query,
        get: async () => ({ empty: false, docs: stuck }),
      } as unknown as AdminQueryLike;
      jest.spyOn(h.db, 'collectionGroup').mockImplementation(() => query);

      await expect(deleteAccountAndData(h.deps, UID)).rejects.toBeInstanceOf(AccountDeletionError);
      expect(h.deletedUsers).toEqual([]);
    });
  });
});
