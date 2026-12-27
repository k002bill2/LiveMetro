/**
 * Account Deletion Service
 *
 * 사용자 요청에 의한 계정 삭제 + 개인정보 전수 파기. Admin SDK는
 * firestore.rules를 우회하므로 `users/{uid}`의 `allow delete: if false`
 * 규칙을 바꾸지 않고도 서버에서 파기할 수 있다(규칙 변경 금지).
 *
 * kakaoAuthService와 같은 방식으로 순수 로직 + 의존성 주입으로 작성한다
 * (구조적 `*Like` 인터페이스) — emulator 없이 jest 유닛 테스트가 가능하다.
 *
 * 설계 불변식 두 가지:
 *   1. **순서**: Firestore 파기가 전부 성공한 뒤에만 Auth 레코드를 지운다.
 *      역순이면 파기 실패 시 계정만 사라져 어떤 클라이언트로도 도달할 수
 *      없는 고아 문서가 남는다. 특히 `kakao:{id}` uid는 결정적이라
 *      재로그인 시 같은 uid로 남은 데이터가 되살아난다.
 *   2. **멱등성**: 없는 문서 삭제는 no-op, uid 흔적을 지운 문서는 uid 쿼리에
 *      더 이상 매칭되지 않으므로 재호출은 안전하다(부분 실패 후 재시도).
 *
 * 본인이 쓴 제보·댓글·혼잡도 제보·의견은 익명화하지 않고 **삭제**한다. 자유
 * 입력 본문과 역·시각 조합은 작성자 이름을 지워도 개인을 가리킬 수 있다.
 * 과거 정책으로 이미 익명 처리된 문서(`userId: 'deleted-user'`)는 uid
 * 쿼리에 잡히지 않으므로 대상이 아니다.
 */

import { logger } from 'firebase-functions';

/** Firestore write batch 상한은 500 — 여유를 두고 400으로 청크한다. */
const WRITE_BATCH_LIMIT = 400;
/** 안전 상한: 400 × 50 = 20,000 문서/단계. 초과 시 해당 단계를 실패 처리한다. */
const MAX_PAGES_PER_STEP = 50;

export interface AdminDocumentRefLike {
  /** 문서 전체 경로. uid를 포함할 수 있으므로 로그에 남기지 않는다. */
  readonly path: string;
  /** 이 문서가 속한 컬렉션. `parent.parent`는 상위 문서(최상위 컬렉션이면 null). */
  readonly parent: { readonly parent: AdminDocumentRefLike | null };
  delete(): Promise<unknown>;
}

export interface AdminDocumentSnapshotLike {
  readonly exists: boolean;
  readonly ref: AdminDocumentRefLike;
  get(field: string): unknown;
}

export interface AdminQueryDocumentLike {
  readonly ref: AdminDocumentRefLike;
}

export interface AdminQuerySnapshotLike {
  readonly empty: boolean;
  readonly docs: readonly AdminQueryDocumentLike[];
}

/**
 * `FieldPath`의 최소 형태. 서비스는 만들어 넘기기만 하고 내부를 보지 않는다.
 *
 * uid를 필드 **이름**으로 쓰는 map(`reactedBy`)은 `reactedBy.${uid}` 같은
 * dotted 문자열로 가리키면 uid 속 문자가 경로 해석을 바꿀 수 있다 —
 * 세그먼트를 그대로 담는 `FieldPath`로만 다룬다.
 */
export interface AdminFieldPathLike {
  isEqual(other: AdminFieldPathLike): boolean;
}

export interface AdminQueryLike {
  where(
    field: string | AdminFieldPathLike,
    op: '==' | '!=' | 'array-contains',
    value: string | null,
  ): AdminQueryLike;
  /** 인자 없이 부르면 문서 본문 없이 참조만 돌려준다. */
  select(...fields: string[]): AdminQueryLike;
  limit(count: number): AdminQueryLike;
  get(): Promise<AdminQuerySnapshotLike>;
}

export interface AdminCollectionLike extends AdminQueryLike {
  doc(id: string): AdminDocumentRefLike;
}

export interface AdminWriteBatchLike {
  update(ref: AdminDocumentRefLike, data: Record<string, unknown>): unknown;
  update(ref: AdminDocumentRefLike, field: AdminFieldPathLike, value: unknown): unknown;
  delete(ref: AdminDocumentRefLike): unknown;
  commit(): Promise<unknown>;
}

/** `Transaction.getAll`은 마지막 인자로 읽기 옵션도 받는다. 실 SDK 타입과 맞추기 위한 형태다. */
export interface AdminReadOptionsLike {
  readonly fieldMask?: unknown;
}

export interface AdminTransactionLike {
  getAll(
    ...refs: (AdminDocumentRefLike | AdminReadOptionsLike)[]
  ): Promise<readonly AdminDocumentSnapshotLike[]>;
  update(ref: AdminDocumentRefLike, data: Record<string, unknown>): unknown;
  delete(ref: AdminDocumentRefLike): unknown;
}

export interface AdminFirestoreLike {
  collection(path: string): AdminCollectionLike;
  collectionGroup(collectionId: string): AdminQueryLike;
  batch(): AdminWriteBatchLike;
  runTransaction<T>(body: (transaction: AdminTransactionLike) => Promise<T>): Promise<T>;
}

export interface AdminAuthDeleteLike {
  deleteUser(uid: string): Promise<void>;
}

export interface AccountPurgeDeps {
  readonly db: AdminFirestoreLike;
  /**
   * 주어진 경로의 문서와 그 하위 컬렉션 전체를 재귀 삭제한다.
   *
   * `Firestore.recursiveDelete`는 실제 `DocumentReference`(id·path 등 13개
   * 멤버)를 요구해 구조적 `*Like` 타입으로는 만족시킬 수 없다. 그래서
   * 경로 기반 콜백으로 주입받고 어댑터는 합성 지점(index.ts)에 둔다 —
   * 서비스는 순수하게 유지되고 테스트는 fake 하나로 끝난다.
   */
  readonly recursiveDeleteDocument: (path: string) => Promise<void>;
  /**
   * `FieldValue.arrayRemove(value)` 센티널을 만든다.
   *
   * 반응 배열에서 uid만 원자적으로 빼기 위한 것이다. 문서를 읽어 메모리에서
   * 걸러 다시 쓰면 동시에 들어온 다른 사용자의 투표를 덮어쓴다(lost update).
   * 센티널은 Admin SDK 전역이라 순수 서비스에 주입한다(recursiveDelete와 동일한 이유).
   */
  readonly arrayRemoveValue: (value: string) => unknown;
  /** `new FieldPath(...segments)` — 위 두 어댑터와 같은 이유로 주입한다. */
  readonly fieldPath: (...segments: string[]) => AdminFieldPathLike;
  /**
   * `FieldValue.delete()` 센티널. `null`이나 `undefined`로 대체하면 키가
   * 남거나(null) 쓰기가 거부된다(undefined) — 반드시 진짜 센티널이어야 한다.
   */
  readonly deleteFieldValue: () => unknown;
}

export interface AccountDeletionDeps extends AccountPurgeDeps {
  readonly auth: AdminAuthDeleteLike;
}

/** 파기 단계 식별자 — 실패 로깅과 테스트 단언에 쓰인다(응답에는 넣지 않는다). */
export type PurgeStep =
  | 'delayReportUpvotes'
  | 'delayReportReactions'
  | 'delayReportCommentLikes'
  | 'users'
  | 'commuteSettings'
  | 'reportLimits'
  | 'commuteLogs'
  | 'commutePatterns'
  | 'smartNotificationSettings'
  | 'pushTokens'
  | 'fcmTokens'
  | 'legalNoticeDeliveries'
  | 'favorites'
  | 'delayReports'
  | 'delayReportComments'
  | 'congestionReports'
  | 'feedback';

export interface AccountPurgeResult {
  /** 실패한 단계. 비어 있으면 Firestore 파기가 전부 성공한 것이다. */
  readonly failedSteps: readonly PurgeStep[];
}

/** Firestore 파기가 하나라도 실패해 Auth 레코드를 남긴 경우. */
export class AccountDeletionError extends Error {
  constructor(readonly failedSteps: readonly PurgeStep[]) {
    super(`account purge failed at ${failedSteps.length} step(s)`);
    this.name = 'AccountDeletionError';
  }
}

/**
 * 로깅용 안전한 오류 식별자.
 *
 * Admin SDK(gRPC) 오류 `message`에는 실패한 문서 경로가 그대로 들어가고 그
 * 경로에는 uid가 포함된다. 따라서 message는 절대 로깅하지 않고, 구조화된
 * `code`(없으면 생성자 이름)만 남긴다.
 */
const describeErrorCode = (error: unknown): string => {
  const code = (error as { code?: unknown })?.code;
  if (typeof code === 'string' || typeof code === 'number') return String(code);
  return error instanceof Error ? error.name : 'unknown';
};

/**
 * 쿼리에 매칭되는 문서를 페이지 단위로 순회하며 처리한다.
 *
 * 삭제는 문서를 사라지게 하고 흔적 제거는 쿼리 대상 필드 자체를 바꾸므로,
 * 처리된 문서는 다음 페이지 쿼리에 다시 잡히지 않는다 → 루프는 종료한다.
 * 그럼에도 비정상 상황(쓰기가 조건을 바꾸지 못함)에서 무한 루프가 되지
 * 않도록 MAX_PAGES_PER_STEP로 상한을 두고 초과 시 throw 한다.
 *
 * 콜백에는 참조만 넘기므로 빈 `select()`로 본문을 읽지 않는다. 타인이 단
 * 댓글처럼 크기를 통제할 수 없는 문서도 본문을 메모리에 올리지 않는다.
 */
const forEachPage = async (
  query: AdminQueryLike,
  processPage: (refs: readonly AdminDocumentRefLike[]) => Promise<void>,
): Promise<void> => {
  for (let page = 0; page < MAX_PAGES_PER_STEP; page += 1) {
    const snapshot = await query.select().limit(WRITE_BATCH_LIMIT).get();
    if (snapshot.empty || snapshot.docs.length === 0) return;

    await processPage(snapshot.docs.map((document) => document.ref));

    if (snapshot.docs.length < WRITE_BATCH_LIMIT) return;
  }
  throw new Error('paged write exceeded the maximum page count');
};

/** gRPC `INVALID_ARGUMENT`. */
const GRPC_INVALID_ARGUMENT = 3;
/** 커밋 크기 한도 초과 문구: "Transaction too big", 구형은 "transaction or write too big". */
const COMMIT_TOO_BIG_MESSAGE = /transaction (or write )?too big/i;

/**
 * 크기 전용 오류 코드가 없어 코드와 문구를 함께 본다. message는 판정에만
 * 쓰고 로그에 남기지 않는다(문서 경로에 uid가 포함된다).
 */
const isCommitTooBig = (error: unknown): boolean =>
  error instanceof Error &&
  (error as { code?: unknown }).code === GRPC_INVALID_ARGUMENT &&
  COMMIT_TOO_BIG_MESSAGE.test(error.message);

/**
 * 묶음을 커밋하고, 크기 한도에 걸리면 반으로 나눠 차례로 다시 시도한다.
 * 한 건도 커밋할 수 없거나 다른 오류면 그대로 던진다. 거부된 커밋은 아무것도
 * 쓰지 않으므로 나눠서 다시 시도해도 같은 쓰기가 두 번 적용되지 않는다.
 */
const commitInHalvesIfTooBig = async (
  refs: readonly AdminDocumentRefLike[],
  commit: (refs: readonly AdminDocumentRefLike[]) => Promise<unknown>,
): Promise<void> => {
  try {
    await commit(refs);
  } catch (error) {
    if (refs.length < 2 || !isCommitTooBig(error)) throw error;
    const middle = Math.ceil(refs.length / 2);
    await commitInHalvesIfTooBig(refs.slice(0, middle), commit);
    await commitInHalvesIfTooBig(refs.slice(middle), commit);
  }
};

/** 페이지마다 write batch 하나로 쓰기를 적용한다(크기 한도에 걸리면 나눈다). */
const runPagedWrite = (
  db: AdminFirestoreLike,
  query: AdminQueryLike,
  apply: (batch: AdminWriteBatchLike, ref: AdminDocumentRefLike) => void,
): Promise<void> =>
  forEachPage(query, (pageRefs) =>
    commitInHalvesIfTooBig(pageRefs, (refs) => {
      const batch = db.batch();
      refs.forEach((ref) => apply(batch, ref));
      return batch.commit();
    }),
  );

/**
 * uid를 문서 ID로 쓰는 문서와 그 하위 컬렉션 전체를 재귀 삭제한다
 * (`commuteLogs/{uid}/logs/*` 등).
 *
 * 단일 문서 삭제(`doc().delete()`)와 재귀 삭제를 섞지 않고 **전부 재귀로
 * 통일**한다. 오늘은 `pushTokens`·`smartNotificationSettings`·`commuteSettings`·
 * `users`에 하위 컬렉션이 없지만, 나중에 하나 생기면 조용히 파기 누락이
 * 발생하고 이를 감지할 수단이 없다. 경로 형태가 같고 없는 문서·하위
 * 컬렉션은 no-op이라 비용도 사실상 동일하다.
 *
 * `recursiveDelete`는 개별 삭제가 하나라도 실패하면 reject 하므로
 * (SDK typedoc: "The promise is rejected if any of the deletes fail")
 * 별도 BulkWriter 오류 콜백 없이 try/catch 게이트로 충분하다.
 */
const recursiveDeleteOwnedTree =
  (collectionPath: string) =>
  ({ recursiveDeleteDocument }: AccountPurgeDeps, uid: string): Promise<void> =>
    recursiveDeleteDocument(`${collectionPath}/${uid}`);

/** 댓글 ref를 부모 제보 경로별로 묶는다. */
const groupByParentReport = (
  refs: readonly AdminDocumentRefLike[],
): ReadonlyMap<string, readonly AdminDocumentRefLike[]> =>
  refs.reduce((groups, ref) => {
    const parentPath = ref.parent.parent?.path ?? '';
    return groups.set(parentPath, [...(groups.get(parentPath) ?? []), ref]);
  }, new Map<string, readonly AdminDocumentRefLike[]>());

/**
 * 같은 제보에 달린 댓글들을 지우고 제보의 `commentCount`를 함께 줄인다.
 *
 * 트랜잭션 안에서 다시 읽어 **아직 존재하는** 댓글만 센다. 배치와
 * `increment(-n)`으로는 동시 호출이나 재시도가 이미 지워진 댓글을 또 빼고,
 * 부모가 없으면 update가 NOT_FOUND로 삭제까지 막는다.
 */
const deleteCommentsOfReport = (
  db: AdminFirestoreLike,
  commentRefs: readonly AdminDocumentRefLike[],
): Promise<void> =>
  db.runTransaction(async (transaction) => {
    const reportRef = commentRefs[0]?.parent.parent ?? null;
    const comments = await transaction.getAll(...commentRefs, { fieldMask: [] });
    const report =
      reportRef === null
        ? undefined
        : (await transaction.getAll(reportRef, { fieldMask: ['commentCount'] }))[0];

    const existing = comments.filter((comment) => comment.exists);
    existing.forEach((comment) => transaction.delete(comment.ref));

    const commentCount = report?.exists ? report.get('commentCount') : undefined;
    if (report && typeof commentCount === 'number' && existing.length > 0) {
      transaction.update(report.ref, {
        commentCount: Math.max(0, commentCount - existing.length),
      });
    }
  });

/**
 * 내가 쓴 댓글을 삭제한다. `delayReports/{reportId}/comments` 하위 컬렉션이라
 * collection group 쿼리로 모은다.
 */
const deleteReportComments = ({ db }: AccountPurgeDeps, uid: string): Promise<void> =>
  forEachPage(db.collectionGroup('comments').where('userId', '==', uid), async (refs) => {
    for (const commentRefs of groupByParentReport(refs).values()) {
      await commitInHalvesIfTooBig(commentRefs, (part) => deleteCommentsOfReport(db, part));
    }
  });

/**
 * 내 지연 제보를 하위 댓글까지 삭제한다. 다른 사용자가 단 댓글도 함께
 * 사라지는 것이 의도된 동작이다.
 *
 * 댓글을 **먼저** 비우는 이유: `recursiveDelete`는 하위 조회·삭제가 실패해도
 * 루트 문서를 지운 뒤에 reject 한다. 제보가 먼저 사라지면 재시도의
 * `userId` 쿼리에 잡히지 않아 남은 댓글이 고아가 된 채 성공으로 끝난다.
 */
const deleteDelayReports = (
  { db, recursiveDeleteDocument }: AccountPurgeDeps,
  uid: string,
): Promise<void> =>
  forEachPage(db.collection('delayReports').where('userId', '==', uid), async (refs) => {
    for (const { path } of refs) {
      await runPagedWrite(db, db.collection(`${path}/comments`), (batch, ref) =>
        batch.delete(ref),
      );
      await recursiveDeleteDocument(path);
    }
  });

/**
 * 반응 배열에서 uid만 제거한다 — **집계 카운트는 건드리지 않는다.**
 *
 * `upvotedBy`/`likedBy`는 "누가 무엇에 반응했는가"라는 개인 식별 데이터이고,
 * **타인의 문서**에 남으므로 본인 작성물 삭제로는 지워지지 않는다.
 * 반면 `upvotes`/`likes` 카운트는 커뮤니티 집계다. 탈퇴 계정의 재투표 방지는
 * 무의미하므로 배열에서만 빼도 정합성 문제가 되지 않는다(카운트 보존이 요구사항).
 *
 * `arrayRemove` 센티널을 쓰는 이유는 원자성이다 — 읽고-거르고-쓰면 그 사이
 * 다른 사용자의 투표가 유실된다.
 */
const removeUidFromArray =
  (
    step: 'upvotedBy' | 'likedBy',
    buildQuery: (deps: AccountPurgeDeps, uid: string) => AdminQueryLike,
  ) =>
  (deps: AccountPurgeDeps, uid: string): Promise<void> =>
    runPagedWrite(deps.db, buildQuery(deps, uid), (batch, ref) =>
      batch.update(ref, { [step]: deps.arrayRemoveValue(uid) }),
    );

/** 내가 추천을 누른 (남의) 지연 제보. */
const removeUpvoteTraces = removeUidFromArray('upvotedBy', ({ db }, uid) =>
  db.collection('delayReports').where('upvotedBy', 'array-contains', uid),
);

/** 내가 좋아요를 누른 (남의) 제보 댓글 — 하위 컬렉션이라 collection group. */
const removeCommentLikeTraces = removeUidFromArray('likedBy', ({ db }, uid) =>
  db.collectionGroup('comments').where('likedBy', 'array-contains', uid),
);

/**
 * 내가 반응한 (남의) 지연 제보의 `reactedBy` map에서 **내 uid 키**를 지운다.
 * `reactions.*` 카운트는 upvotes와 같은 이유로 보존한다(커뮤니티 집계).
 *
 * `reactedBy`는 배열이 아니라 uid-키 map이라 arrayRemove를 쓸 수 없다 →
 * 키 자체를 `FieldValue.delete()`로 지운다. 지워진 문서는 다음 페이지 쿼리에
 * 다시 잡히지 않으므로 `runPagedWrite` 루프가 종료한다.
 *
 * 쿼리가 2개인 이유: Firestore `!= null`은 값이 null인 키를 반환하지 않는다.
 * 구버전 `clearReaction`이 키를 지우지 않고 null을 써서 남긴 uid 키(#318)는
 * `== null`로만 잡힌다. 수정판을 받지 않은 앱은 계속 null을 쓰므로 이 쿼리는
 * 일회성 정리가 아니라 상시 필요하다.
 *
 * 새 인덱스는 필요 없다 — map 하위 키는 자동 단일 필드 인덱스 대상이라
 * `reactedBy.<uid>` 항목은 반응을 쓸 때 이미 색인된다(인덱스 빌드 창 없음).
 */
const removeReactionTraces = async (deps: AccountPurgeDeps, uid: string): Promise<void> => {
  const reactionKey = deps.fieldPath('reactedBy', uid);
  for (const op of ['!=', '=='] as const) {
    await runPagedWrite(
      deps.db,
      deps.db.collection('delayReports').where(reactionKey, op, null),
      (batch, ref) => batch.update(ref, reactionKey, deps.deleteFieldValue()),
    );
  }
};

/**
 * uid를 **필드**로 갖는 컬렉션의 문서를 일괄 삭제한다(문서 ID가 uid가 아닌 경우).
 */
const deleteQueriedDocuments =
  (collectionPath: string, ownerField: string) =>
  ({ db }: AccountPurgeDeps, uid: string): Promise<void> =>
    runPagedWrite(
      db,
      db.collection(collectionPath).where(ownerField, '==', uid),
      (batch, ref) => batch.delete(ref),
    );

const deleteCongestionReports = deleteQueriedDocuments('congestionReports', 'reporterId');

/**
 * 앱 의견(`feedback`) — 본문과 이메일(`userEmail`)이 들어간다. 현재
 * firestore.rules에 블록이 없어 클라이언트 쓰기가 거부되지만, 규칙이 열리면
 * 바로 개인정보가 쌓이므로 방어적으로 함께 지운다(비어 있으면 no-op).
 */
const deleteFeedback = deleteQueriedDocuments('feedback', 'userId');

/**
 * 최상위 `favorites` 컬렉션 정리.
 *
 * 현재 클라이언트(favoritesService)는 즐겨찾기를 `users/{uid}` 문서의
 * `preferences.favoriteStations` 배열에 저장하므로 users 삭제로 이미
 * 파기된다. 다만 firestore.rules에 `favorites/{favoriteId}` 블록이 살아
 * 있어 구버전 앱이 쓴 문서가 남아 있을 수 있어 방어적으로 함께 지운다
 * (비어 있으면 no-op).
 */
const deleteLegacyFavorites = deleteQueriedDocuments('favorites', 'userId');

/**
 * FCM 기기 토큰 — `tokenManagementService.ts:41`이 `fcm_tokens` 컬렉션에
 * `{token, userId, deviceId, platform, appVersion}`을 쓴다. `deviceId`는
 * 기기 식별자(PII)다. 문서 ID가 uid가 아니라 `userId` 필드로 소유를 표현한다.
 *
 * 현재 클라이언트 호출처는 0이지만 `registerFcmToken`이 실제로 배포되는
 * 살아 있는 엔드포인트라(인증만 하면 호출 가능) 데이터가 실재할 수 있다 —
 * rules default-deny로 물리적 쓰기가 불가능한 컬렉션들과 다르다.
 */
const deleteFcmTokens = deleteQueriedDocuments('fcm_tokens', 'userId');

/**
 * 약관 변경 이메일의 발송 기록. 문서 ID는 `{noticeId}_{uid}`이고 소유는 `uid`
 * 필드로 표현한다(`legalNotices/deliveryStore.ts`).
 */
const deleteLegalNoticeDeliveries = deleteQueriedDocuments('legalNoticeDeliveries', 'uid');

interface PurgeStepRunner {
  readonly step: PurgeStep;
  readonly run: (deps: AccountPurgeDeps, uid: string) => Promise<unknown>;
}

/**
 * 실행 순서 고정 — 로그와 테스트 단언이 결정적이어야 하고, **부분 실패 시
 * 사용자가 남는 상태**가 순서로 결정된다.
 *
 * 순서 원칙(되돌릴 수 없는 것일수록 뒤):
 *   1. 남의 문서에 남은 내 uid 흔적 제거. 내 데이터는 아직 하나도 지우지
 *      않았으므로 여기서 멈추면 잃는 것이 없다. 특히 collection group
 *      인덱스가 필요한 `delayReportCommentLikes`를 **맨 앞**에 둬 인덱스
 *      미배포 사고를 즉시 드러낸다.
 *   2. 내 작성물 삭제. 댓글이 제보보다 먼저다 — 역시 collection group
 *      인덱스가 필요해 제보를 지우기 전에 실패해야 한다.
 *   3. 부수 문서 삭제 → 4. `users`를 **맨 뒤**에 둔다.
 *
 * `users`가 앞에 있으면 뒤 단계 하나가 실패했을 때 프로필과 즐겨찾기
 * (`preferences.favoriteStations`)가 이미 사라진 채 계정은 살아 있는
 * 최악의 상태가 된다.
 */
const PURGE_STEPS: readonly PurgeStepRunner[] = [
  { step: 'delayReportCommentLikes', run: removeCommentLikeTraces },
  { step: 'delayReportUpvotes', run: removeUpvoteTraces },
  { step: 'delayReportReactions', run: removeReactionTraces },
  { step: 'delayReportComments', run: deleteReportComments },
  { step: 'delayReports', run: deleteDelayReports },
  { step: 'congestionReports', run: deleteCongestionReports },
  { step: 'feedback', run: deleteFeedback },
  { step: 'favorites', run: deleteLegacyFavorites },
  { step: 'fcmTokens', run: deleteFcmTokens },
  { step: 'legalNoticeDeliveries', run: deleteLegalNoticeDeliveries },
  { step: 'pushTokens', run: recursiveDeleteOwnedTree('pushTokens') },
  {
    step: 'smartNotificationSettings',
    run: recursiveDeleteOwnedTree('smartNotificationSettings'),
  },
  { step: 'commuteLogs', run: recursiveDeleteOwnedTree('commuteLogs') },
  { step: 'commutePatterns', run: recursiveDeleteOwnedTree('commutePatterns') },
  { step: 'commuteSettings', run: recursiveDeleteOwnedTree('commuteSettings') },
  { step: 'reportLimits', run: recursiveDeleteOwnedTree('reportLimits') },
  { step: 'users', run: recursiveDeleteOwnedTree('users') },
];

/**
 * Firestore 개인정보를 전수 파기한다. **첫 실패에서 즉시 중단한다(fail-fast).**
 *
 * 계속 진행하면 PURGE_STEPS의 순서 설계가 통째로 무의미해진다: 인덱스 빌드
 * 창처럼 앞 단계가 영구 실패하는 상황에서 뒤 단계가 전부 실행되면 `users`까지
 * 지워진 채 Auth 레코드는 남는다 → 본인 데이터는 영구 소실됐는데 댓글은
 * 실제 uid·닉네임과 함께 그대로 남고, 재시도는 매번 같은 지점에서 실패하는
 * **삭제 불가능한 계정**이 된다. 게다가 세션이 살아 있어 다음 앱 실행에서
 * users 문서가 기본값으로 재생성된다.
 *
 * 중단해도 잃는 것이 없다: 계정이 살아 있고 파기가 멱등이므로 재호출하면
 * 완료된 단계는 no-op으로 지나가고 실패 지점부터 다시 진행한다.
 *
 * 실패는 throw 하지 않고 결과로 반환한다(호출자가 Auth 삭제 여부를 결정).
 */
export const purgeUserFirestoreData = async (
  deps: AccountPurgeDeps,
  uid: string,
): Promise<AccountPurgeResult> => {
  const failedSteps: PurgeStep[] = [];

  for (const runner of PURGE_STEPS) {
    try {
      await runner.run(deps, uid);
    } catch (error) {
      failedSteps.push(runner.step);
      // 단계명과 에러 코드만 남긴다. Admin SDK gRPC 오류 메시지에는 실패한
      // 문서 경로(= uid)가 포함되므로 message를 그대로 로깅하면 안 된다.
      logger.error('deleteAccount purge step failed', {
        step: runner.step,
        code: describeErrorCode(error),
      });
      break;
    }
  }

  return { failedSteps };
};

const isUserNotFound = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { code?: unknown }).code === 'auth/user-not-found';

/**
 * 계정 전수 파기: Firestore 파기 → (전부 성공 시에만) Auth 레코드 삭제.
 *
 * 하나라도 실패하면 `AccountDeletionError`를 던지고 Auth 레코드는 그대로
 * 둔다. 사용자는 로그인 상태를 유지한 채 재시도할 수 있다.
 *
 * 이미 삭제된 계정에 대한 재호출은 `auth/user-not-found`를 성공으로
 * 간주한다(멱등).
 */
export const deleteAccountAndData = async (
  deps: AccountDeletionDeps,
  uid: string,
): Promise<void> => {
  const { failedSteps } = await purgeUserFirestoreData(deps, uid);
  if (failedSteps.length > 0) {
    throw new AccountDeletionError(failedSteps);
  }

  try {
    await deps.auth.deleteUser(uid);
  } catch (error) {
    if (isUserNotFound(error)) return;
    throw error;
  }
};
