/**
 * deleteAccount onCall 배선 테스트.
 *
 * 실제 export된 callable을 `.run(request)`으로 호출해 삭제 대상 uid가
 * `request.auth.uid`에서만 나오는지 검증한다. 클라이언트가 보낸 data의 uid를
 * 받아들이면 타인 계정을 삭제할 수 있다. Admin SDK만 대체하고 핸들러와 파기
 * 서비스는 실제 코드를 쓴다.
 */

const mockDeleteUser = jest.fn<Promise<void>, [string]>();
const mockRecursiveDelete = jest.fn<Promise<void>, [{ path: string }]>();
const mockWhere = jest.fn<void, [unknown, string, unknown]>();

const mockEmptyQuery = {
  where: (field: unknown, op: string, value: unknown): unknown => {
    mockWhere(field, op, value);
    return mockEmptyQuery;
  },
  select: (): unknown => mockEmptyQuery,
  limit: (): unknown => mockEmptyQuery,
  get: async (): Promise<unknown> => ({ empty: true, docs: [] }),
};

const mockDb = {
  collection: (): unknown => mockEmptyQuery,
  collectionGroup: (): unknown => mockEmptyQuery,
  doc: (path: string): { path: string } => ({ path }),
  recursiveDelete: (ref: { path: string }): Promise<void> => mockRecursiveDelete(ref),
};

jest.mock('firebase-admin/app', () => ({
  getApps: () => [{}],
  initializeApp: jest.fn(),
}));

jest.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ deleteUser: (uid: string) => mockDeleteUser(uid) }),
}));

jest.mock('firebase-admin/messaging', () => ({
  getMessaging: () => ({}),
}));

jest.mock('firebase-admin/firestore', () => ({
  getFirestore: () => mockDb,
  FieldValue: { arrayRemove: jest.fn(), delete: jest.fn() },
  FieldPath: class {
    readonly segments: string[];
    constructor(...segments: string[]) {
      this.segments = segments;
    }
  },
  Timestamp: {},
}));

import { deleteAccount } from '../index';

type DeleteAccountRequest = Parameters<typeof deleteAccount.run>[0];

const CALLER_UID = 'uid-caller';
const VICTIM_UID = 'uid-victim';
const FORGED_DATA = { uid: VICTIM_UID, userId: VICTIM_UID };

const makeRequest = (auth?: { uid: string; token: object }): DeleteAccountRequest =>
  ({ data: FORGED_DATA, auth, rawRequest: {} }) as unknown as DeleteAccountRequest;

beforeEach(() => {
  mockDeleteUser.mockReset().mockResolvedValue(undefined);
  mockRecursiveDelete.mockReset().mockResolvedValue(undefined);
  mockWhere.mockReset();
});

describe('deleteAccount', () => {
  it('data에 다른 uid가 있어도 인증된 uid의 Auth 레코드만 삭제한다', async () => {
    const result = await deleteAccount.run(makeRequest({ uid: CALLER_UID, token: {} }));

    expect(result).toEqual({ success: true });
    expect(mockDeleteUser.mock.calls).toEqual([[CALLER_UID]]);
  });

  it('data에 다른 uid가 있어도 Firestore 파기는 인증된 uid만 대상으로 한다', async () => {
    await deleteAccount.run(makeRequest({ uid: CALLER_UID, token: {} }));

    expect(mockRecursiveDelete).toHaveBeenCalledWith({ path: `users/${CALLER_UID}` });
    expect(mockWhere).toHaveBeenCalledWith('userId', '==', CALLER_UID);
    const targets = JSON.stringify([mockRecursiveDelete.mock.calls, mockWhere.mock.calls]);
    expect(targets).not.toContain(VICTIM_UID);
  });

  it('인증이 없으면 data에 uid가 있어도 unauthenticated로 거부하고 아무것도 삭제하지 않는다', async () => {
    await expect(deleteAccount.run(makeRequest())).rejects.toMatchObject({
      code: 'unauthenticated',
    });

    expect(mockWhere).not.toHaveBeenCalled();
    expect(mockRecursiveDelete).not.toHaveBeenCalled();
    expect(mockDeleteUser).not.toHaveBeenCalled();
  });
});
