/**
 * Delay Report Service Tests
 */

import { delayReportService } from '../delayReportService';
import { DelayReport, ReportLimitError, ReportType, ReportSeverity } from '@/models/delayReport';

// Mock Firebase
jest.mock('@/services/firebase/config', () => ({
  firestore: {},
}));

// Mock Firestore functions
const mockRunTransaction = jest.fn();
const mockGetDocs = jest.fn();
const mockGetDoc = jest.fn();
const mockUpdateDoc = jest.fn();
const mockDeleteDoc = jest.fn();
const mockOnSnapshot = jest.fn();

jest.mock('firebase/firestore', () => ({
  collection: jest.fn(() => 'mockCollectionRef'),
  // doc(collection) makes a ref with a new id; doc(db, path, id) points at one.
  doc: jest.fn((...args: unknown[]) =>
    args.length === 1 ? { id: 'new-report-id' } : args.slice(1).join('/')),
  runTransaction: (...args: unknown[]) => mockRunTransaction(...args),
  serverTimestamp: jest.fn(() => ({ type: 'serverTimestamp' })),
  getDocs: (...args: unknown[]) => mockGetDocs(...args),
  getDoc: (...args: unknown[]) => mockGetDoc(...args),
  updateDoc: (...args: unknown[]) => mockUpdateDoc(...args),
  deleteDoc: (...args: unknown[]) => mockDeleteDoc(...args),
  onSnapshot: (...args: unknown[]) => mockOnSnapshot(...args),
  query: jest.fn((...args) => args),
  where: jest.fn((...args) => ({ type: 'where', args })),
  orderBy: jest.fn((...args) => ({ type: 'orderBy', args })),
  limit: jest.fn((n) => ({ type: 'limit', value: n })),
  Timestamp: {
    fromDate: jest.fn((date) => ({ toDate: () => date })),
  },
  arrayUnion: jest.fn((val) => ({ type: 'arrayUnion', value: val })),
  arrayRemove: jest.fn((val) => ({ type: 'arrayRemove', value: val })),
  increment: jest.fn((val) => ({ type: 'increment', value: val })),
  deleteField: jest.fn(() => ({ type: 'deleteField' })),
}));

describe('DelayReportService', () => {
  const mockReportInput = {
    userId: 'user-123',
    userDisplayName: '테스트유저',
    lineId: '2',
    stationId: '0222',
    stationName: '강남',
    reportType: ReportType.DELAY,
    severity: ReportSeverity.MEDIUM,
    description: '열차 지연 발생',
    estimatedDelayMinutes: 10,
  };

  const mockReportDoc = {
    id: 'report-123',
    data: () => ({
      userId: 'user-123',
      userDisplayName: '테스트유저',
      lineId: '2',
      stationId: '0222',
      stationName: '강남',
      reportType: ReportType.DELAY,
      severity: ReportSeverity.MEDIUM,
      description: '열차 지연 발생',
      estimatedDelayMinutes: 10,
      timestamp: { toDate: () => new Date('2024-01-15T08:30:00') },
      upvotes: 5,
      upvotedBy: ['user-1', 'user-2'],
      verified: false,
      active: true,
      updatedAt: { toDate: () => new Date('2024-01-15T08:30:00') },
    }),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getReport', () => {
    it('returns the mapped report when the document exists', async () => {
      mockGetDoc.mockResolvedValue({ ...mockReportDoc, exists: () => true });

      const result = await delayReportService.getReport('report-123');

      expect(result?.id).toBe('report-123');
      expect(result?.upvotes).toBe(5);
    });

    it('returns null when the document does not exist', async () => {
      mockGetDoc.mockResolvedValue({ id: 'missing', exists: () => false, data: () => undefined });

      await expect(delayReportService.getReport('missing')).resolves.toBeNull();
    });

    it('returns null instead of throwing when the read fails', async () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      mockGetDoc.mockRejectedValue(new Error('unavailable'));

      await expect(delayReportService.getReport('report-123')).resolves.toBeNull();
      errorSpy.mockRestore();
    });
  });

  /**
   * Firestore stand-in for submitReport: `limits` holds what the server returns
   * on each transaction attempt, and writes count only once an attempt commits.
   */
  const mockServer = (
    limits: (Record<string, unknown> | undefined)[],
    commitError?: Error,
  ): { ref: unknown; data: Record<string, unknown> }[] => {
    const saved: { ref: unknown; data: Record<string, unknown> }[] = [];
    mockRunTransaction.mockImplementation(
      async (_db: unknown, body: (transaction: unknown) => Promise<unknown>) => {
        let writes: typeof saved = [];
        for (const limit of limits) {
          const attempt: typeof saved = [];
          const write = (ref: unknown, data: Record<string, unknown>): void => {
            attempt.push({ ref, data });
          };
          await body({ get: async () => ({ data: () => limit }), set: write, update: write });
          writes = attempt;
        }
        if (commitError) throw commitError;
        saved.push(...writes);
      },
    );
    return saved;
  };
  const firestoreError = (code: string): Error => Object.assign(new Error(code), { code });
  const LIMIT_PATH = 'reportLimits/user-123';

  describe('submitReport', () => {
    it('should submit a new delay report', async () => {
      const saved = mockServer([undefined]);

      const result = await delayReportService.submitReport(mockReportInput);

      expect(result.id).toBe('new-report-id');
      expect(result.lineId).toBe('2');
      expect(result.stationName).toBe('강남');
      expect(result.reportType).toBe(ReportType.DELAY);
      expect(result.timestamp).toBeInstanceOf(Date);
      expect(saved[0]).toMatchObject({ ref: { id: 'new-report-id' }, data: { lineId: '2' } });
    });

    it('should use default values for optional fields', async () => {
      mockServer([undefined]);

      const minimalInput = {
        userId: 'user-123',
        lineId: '2',
        stationId: '0222',
        stationName: '강남',
        reportType: ReportType.DELAY,
      };

      const result = await delayReportService.submitReport(minimalInput);

      expect(result.userDisplayName).toBe('익명');
      expect(result.severity).toBe(ReportSeverity.MEDIUM);
    });
  });

  describe('submitReport 횟수 제한', () => {
    const newWindow = {
      ref: LIMIT_PATH,
      data: { windowStart: { type: 'serverTimestamp' }, count: 1, lastReportId: 'new-report-id' },
    };

    it('첫 제보는 제보와 새 창을 저장 요청 한 번으로 저장한다', async () => {
      const saved = mockServer([undefined]);

      await delayReportService.submitReport(mockReportInput);

      expect(mockRunTransaction).toHaveBeenCalledTimes(1);
      expect(saved).toHaveLength(2);
      expect(saved[1]).toEqual(newWindow);
    });

    it('상한 전에는 windowStart를 건드리지 않고 횟수만 1 올린다', async () => {
      const saved = mockServer([{ windowStart: 'server-time', count: 4, lastReportId: 'old' }]);

      await delayReportService.submitReport(mockReportInput);

      expect(saved).toHaveLength(2);
      expect(saved[1]).toEqual({
        ref: LIMIT_PATH,
        data: { count: 5, lastReportId: 'new-report-id' },
      });
    });

    it('5건을 채운 뒤에는 새 창을 요청한다', async () => {
      const saved = mockServer([{ windowStart: 'server-time', count: 5, lastReportId: 'old' }]);

      await delayReportService.submitReport(mockReportInput);

      expect(saved[1]).toEqual(newWindow);
    });

    it('서버가 새 창을 거부하면 ReportLimitError를 던지고 아무것도 저장하지 않는다', async () => {
      const saved = mockServer([{ count: 5, lastReportId: 'old' }], firestoreError('permission-denied'));

      await expect(delayReportService.submitReport(mockReportInput))
        .rejects.toBeInstanceOf(ReportLimitError);
      expect(saved).toEqual([]);
    });

    it('상한 전의 거부는 원래 오류를 그대로 던진다', async () => {
      const error = firestoreError('permission-denied');
      const saved = mockServer([{ count: 2, lastReportId: 'old' }], error);

      await expect(delayReportService.submitReport(mockReportInput)).rejects.toBe(error);
      expect(saved).toEqual([]);
    });

    it('상한이어도 네트워크 오류는 원래 오류를 그대로 던진다', async () => {
      const error = firestoreError('unavailable');
      mockServer([{ count: 5, lastReportId: 'old' }], error);

      await expect(delayReportService.submitReport(mockReportInput)).rejects.toBe(error);
    });

    it('다른 기기와 겹쳐 다시 시도하면 새로 읽은 횟수로 저장한다', async () => {
      const saved = mockServer([
        { count: 2, lastReportId: 'old' },
        { count: 3, lastReportId: 'other-device' },
      ]);

      await delayReportService.submitReport(mockReportInput);

      expect(saved[1]?.data).toEqual({ count: 4, lastReportId: 'new-report-id' });
    });

    it('응답만 잃은 저장을 다시 시도해도 두 번 세지 않는다', async () => {
      const saved = mockServer([
        { count: 2, lastReportId: 'old' },
        { count: 3, lastReportId: 'new-report-id' },
      ]);

      const result = await delayReportService.submitReport(mockReportInput);

      expect(result.id).toBe('new-report-id');
      expect(saved).toEqual([]);
    });
  });

  describe('submitReport 표시 이름 길이', () => {
    const submittedName = async (userDisplayName: string): Promise<unknown> => {
      const saved = mockServer([undefined]);
      await delayReportService.submitReport({ ...mockReportInput, userDisplayName });
      return saved[0]?.data.userDisplayName;
    };

    it('256자까지는 그대로 보낸다', async () => {
      await expect(submittedName('가'.repeat(256))).resolves.toBe('가'.repeat(256));
    });

    it('규칙 상한 256자를 넘으면 줄인다', async () => {
      await expect(submittedName('가'.repeat(300))).resolves.toBe('가'.repeat(256));
    });

    it('이모지를 반으로 자르지 않는다', async () => {
      await expect(submittedName(`${'가'.repeat(255)}😀`)).resolves.toBe('가'.repeat(255));
    });
  });

  describe('getLineReports', () => {
    it('should return reports for a specific line', async () => {
      mockGetDocs.mockResolvedValue({
        docs: [mockReportDoc],
      });

      const result = await delayReportService.getLineReports('2');

      expect(result).toHaveLength(1);
      expect(result[0]?.lineId).toBe('2');
    });

    it('should respect maxResults parameter', async () => {
      mockGetDocs.mockResolvedValue({ docs: [] });

      await delayReportService.getLineReports('2', 10);

      expect(mockGetDocs).toHaveBeenCalled();
    });
  });

  describe('getActiveReports', () => {
    it('should return all active reports', async () => {
      mockGetDocs.mockResolvedValue({
        docs: [mockReportDoc],
      });

      const result = await delayReportService.getActiveReports();

      expect(result).toHaveLength(1);
      expect(result[0]?.active).toBe(true);
    });
  });

  describe('subscribeToLineReports', () => {
    it('should set up snapshot listener', () => {
      const callback = jest.fn();
      mockOnSnapshot.mockImplementation((_, cb) => {
        cb({ docs: [mockReportDoc] });
        return jest.fn();
      });

      const unsubscribe = delayReportService.subscribeToLineReports('2', callback);

      expect(callback).toHaveBeenCalledWith(expect.any(Array));
      expect(typeof unsubscribe).toBe('function');
    });
  });

  describe('subscribeToActiveReports', () => {
    it('should set up snapshot listener for all active reports', () => {
      const callback = jest.fn();
      mockOnSnapshot.mockImplementation((_, cb) => {
        cb({ docs: [mockReportDoc] });
        return jest.fn();
      });

      const unsubscribe = delayReportService.subscribeToActiveReports(callback);

      expect(callback).toHaveBeenCalled();
      expect(typeof unsubscribe).toBe('function');
    });
  });

  describe('잘못된 문서가 섞인 목록', () => {
    const docWith = (id: string, overrides: Record<string, unknown>) => ({
      id,
      data: () => ({ ...mockReportDoc.data(), ...overrides }),
    });

    const listReaders: [string, (docs: unknown[]) => Promise<DelayReport[]>][] = [
      ['getLineReports', docs => {
        mockGetDocs.mockResolvedValue({ docs });
        return delayReportService.getLineReports('2');
      }],
      ['getActiveReports', docs => {
        mockGetDocs.mockResolvedValue({ docs });
        return delayReportService.getActiveReports();
      }],
      ['subscribeToLineReports', docs => {
        mockOnSnapshot.mockImplementation((_, next) => {
          next({ docs });
          return jest.fn();
        });
        return new Promise(resolve => {
          delayReportService.subscribeToLineReports('2', resolve);
        });
      }],
      ['subscribeToActiveReports', docs => {
        mockOnSnapshot.mockImplementation((_, next) => {
          next({ docs });
          return jest.fn();
        });
        return new Promise(resolve => {
          delayReportService.subscribeToActiveReports(resolve);
        });
      }],
    ];

    it.each(listReaders)('%s는 변환할 수 없는 문서만 건너뛴다', async (_name, read) => {
      const reports = await read([
        docWith('good-1', {}),
        docWith('bad-date', { updatedAt: 'tomorrow' }),
        docWith('bad-text', { description: ['x'] }),
        docWith('good-2', {}),
      ]);

      expect(reports.map(r => r.id)).toEqual(['good-1', 'good-2']);
    });

    it.each<[string, Record<string, unknown>]>([
      ['문자열 timestamp', { timestamp: 'tomorrow' }],
      ['문자열 updatedAt', { updatedAt: 'tomorrow' }],
      ['문자열 resolvedAt', { resolvedAt: 'tomorrow' }],
      ['맵 updatedAt', { updatedAt: { toDate: 'x' } }],
      ['숫자 userId', { userId: 1 }],
      ['맵 userDisplayName', { userDisplayName: {} }],
      ['맵 lineId', { lineId: {} }],
      ['숫자 stationId', { stationId: 1 }],
      ['stationName 없는', { stationName: undefined }],
      ['맵 stationName', { stationName: {} }],
      ['허용값 밖 reportType', { reportType: 'alien' }],
      ['허용값 밖 severity', { severity: 'apocalyptic' }],
      ['맵 description', { description: {} }],
      ['문자열 estimatedDelayMinutes', { estimatedDelayMinutes: '10' }],
      ['맵 direction', { direction: {} }],
      ['맵 upvotes', { upvotes: {} }],
      ['문자열 upvotedBy', { upvotedBy: 'user-1' }],
      ['맵 upvotedBy', { upvotedBy: {} }],
      ['문자열이 아닌 원소가 있는 upvotedBy', { upvotedBy: ['user-1', 1] }],
      ['문자열 verified', { verified: 'yes' }],
      ['문자열 active', { active: 'yes' }],
      ['문자열 reactions', { reactions: 'x' }],
      ['개수가 맵인 reactions', { reactions: { helped: {} } }],
      ['배열 reactedBy', { reactedBy: [] }],
      ['맵 commentCount', { commentCount: {} }],
    ])('%s 문서는 목록에서 빠지고 getReport는 null을 반환한다', async (_name, overrides) => {
      mockGetDocs.mockResolvedValue({ docs: [docWith('bad', overrides), docWith('good', {})] });
      const reports = await delayReportService.getActiveReports();
      expect(reports.map(r => r.id)).toEqual(['good']);

      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      mockGetDoc.mockResolvedValue({ ...docWith('bad', overrides), exists: () => true });
      await expect(delayReportService.getReport('bad')).resolves.toBeNull();
      errorSpy.mockRestore();
    });

    it('나중에 추가된 필드가 없는 옛 문서는 유지한다', async () => {
      const oldDoc = {
        id: 'old',
        data: () => ({
          userId: 'user-123',
          lineId: '2',
          stationId: '0222',
          stationName: '강남',
          reportType: ReportType.DELAY,
          severity: ReportSeverity.MEDIUM,
          description: '',
          estimatedDelayMinutes: null,
          timestamp: { toDate: () => new Date('2024-01-15T08:30:00') },
        }),
      };
      mockGetDocs.mockResolvedValue({ docs: [oldDoc] });

      const [report] = await delayReportService.getActiveReports();

      expect(report).toMatchObject({ id: 'old', upvotes: 0, upvotedBy: [], verified: false, active: true });
      expect(report?.direction).toBeUndefined();
      expect(report?.reactions).toBeUndefined();
      expect(report?.commentCount).toBeUndefined();
    });

    it('일부 종류만 있는 reactions와 null 반응이 남은 reactedBy를 유지한다', async () => {
      mockGetDocs.mockResolvedValue({
        docs: [docWith('partial', { reactions: { helped: 1 }, reactedBy: { 'user-1': null }, direction: null })],
      });

      const reports = await delayReportService.getActiveReports();

      expect(reports.map(r => r.id)).toEqual(['partial']);
    });

    it('음수 reactions 문서를 유지한다', async () => {
      mockGetDocs.mockResolvedValue({ docs: [docWith('negative', { reactions: { helped: -1 } })] });

      const reports = await delayReportService.getActiveReports();

      expect(reports.map(r => r.id)).toEqual(['negative']);
    });

    it('필드 오류가 아닌 예외는 삼키지 않는다', async () => {
      const broken = {
        id: 'broken',
        data: () => {
          throw new TypeError('unexpected');
        },
      };
      mockGetDocs.mockResolvedValue({ docs: [broken] });

      await expect(delayReportService.getActiveReports()).rejects.toThrow('unexpected');
    });
  });

  describe('upvoteReport', () => {
    it('should increment upvote count', async () => {
      mockUpdateDoc.mockResolvedValue(undefined);

      await delayReportService.upvoteReport('report-123', 'user-456');

      expect(mockUpdateDoc).toHaveBeenCalled();
    });
  });

  describe('removeUpvote', () => {
    it('should decrement upvote count', async () => {
      mockUpdateDoc.mockResolvedValue(undefined);

      await delayReportService.removeUpvote('report-123', 'user-456');

      expect(mockUpdateDoc).toHaveBeenCalled();
    });
  });

  describe('clearReaction', () => {
    beforeEach(() => {
      mockUpdateDoc.mockResolvedValue(undefined);
    });

    // null을 쓰면 uid 키가 map에 남는다 — 탈퇴 후에도 "누가 반응했는가"가
    // 타인 문서에 잔존한다(#318). 키 자체를 지우는 deleteField 센티널이어야 한다.
    it('반응 키를 null이 아니라 deleteField 센티널로 지운다', async () => {
      await delayReportService.clearReaction('report-123', 'kakao:4123456789', 'same');

      const updates = mockUpdateDoc.mock.calls[0][1] as Record<string, unknown>;
      expect(updates['reactedBy.kakao:4123456789']).toEqual({ type: 'deleteField' });
    });

    it('해당 종류의 반응 카운트를 1 감소시킨다', async () => {
      await delayReportService.clearReaction('report-123', 'user-456', 'same');

      const updates = mockUpdateDoc.mock.calls[0][1] as Record<string, unknown>;
      expect(updates['reactions.same']).toEqual({ type: 'increment', value: -1 });
    });

    it('updateDoc 실패를 호출자에게 전파한다', async () => {
      mockUpdateDoc.mockRejectedValueOnce(new Error('permission-denied'));

      await expect(
        delayReportService.clearReaction('report-123', 'user-456', 'same'),
      ).rejects.toThrow('permission-denied');
    });
  });

  describe('resolveReport', () => {
    it('should mark report as inactive', async () => {
      mockUpdateDoc.mockResolvedValue(undefined);

      await delayReportService.resolveReport('report-123');

      expect(mockUpdateDoc).toHaveBeenCalled();
    });
  });

  describe('deleteReport', () => {
    it('should delete report from firestore', async () => {
      mockDeleteDoc.mockResolvedValue(undefined);

      await delayReportService.deleteReport('report-123');

      expect(mockDeleteDoc).toHaveBeenCalled();
    });
  });

  describe('getLineSummaries', () => {
    it('should return summaries grouped by line', async () => {
      const docs = [
        mockReportDoc,
        {
          id: 'report-456',
          data: () => ({
            ...mockReportDoc.data(),
            lineId: '3',
          }),
        },
      ];
      mockGetDocs.mockResolvedValue({ docs });

      const result = await delayReportService.getLineSummaries();

      expect(result.length).toBeGreaterThan(0);
    });

    it('should calculate total upvotes per line', async () => {
      const docs = [
        {
          id: 'report-1',
          data: () => ({
            ...mockReportDoc.data(),
            upvotes: 5,
          }),
        },
        {
          id: 'report-2',
          data: () => ({
            ...mockReportDoc.data(),
            upvotes: 3,
          }),
        },
      ];
      mockGetDocs.mockResolvedValue({ docs });

      const result = await delayReportService.getLineSummaries();

      const line2Summary = result.find(s => s.lineId === '2');
      expect(line2Summary?.totalUpvotes).toBe(8);
    });
  });

  describe('hasRecentReport', () => {
    it('should return true if user has recent report', async () => {
      mockGetDocs.mockResolvedValue({
        empty: false,
        docs: [mockReportDoc],
      });

      const result = await delayReportService.hasRecentReport('user-123', '2');

      expect(result).toBe(true);
    });

    it('should return false if no recent report', async () => {
      mockGetDocs.mockResolvedValue({
        empty: true,
        docs: [],
      });

      const result = await delayReportService.hasRecentReport('user-123', '2');

      expect(result).toBe(false);
    });
  });
});
