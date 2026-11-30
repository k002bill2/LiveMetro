import { runCollectorTick, CollectorDeps, DocWrite, FetchLike } from '../collector';
import { createMemoryBudgetStore } from '../budget';

const kst = (h: number, mi: number, s = 0): Date => new Date(Date.UTC(2026, 10, 30, h - 9, mi, s));
/** Stand-in for the secret value; must never reach the logs. */
const STUB = 'stub-value-0000';

const okBody = {
  errorMessage: { status: 200, code: 'INFO-000', message: '정상 처리되었습니다.', total: 3 },
  realtimeArrivalList: [
    { totalCount: 3, rowNum: 1, selectedCount: 3, statnNm: '강남', subwayId: '1002', barvlDt: '60' },
    { totalCount: 3, rowNum: 2, selectedCount: 3, statnNm: '강남', subwayId: '1002', barvlDt: '300' },
    { totalCount: 3, rowNum: 3, selectedCount: 3, statnNm: '잠실', subwayId: '1008', barvlDt: '0' },
  ],
};
const quotaBody = {
  status: 500, code: 'ERROR-337', message: '데이터요청은 일일 호출건수 최대 1000건을 넘을 수 없습니다. ', total: 0,
};

function setup(scheduleTime: Date, body: unknown, budgetInit: Record<string, number> = {}) {
  let clock = scheduleTime.getTime();
  const commits: DocWrite[][] = [];
  const logs: unknown[] = [];
  const fetchMock = jest.fn<ReturnType<FetchLike>, Parameters<FetchLike>>(async () => ({
    ok: true, status: 200, json: async () => body,
  }));
  const budget = createMemoryBudgetStore(budgetInit);
  const deps: CollectorDeps = {
    apiKey: STUB,
    scheduleTime,
    now: () => new Date(clock),
    sleep: async (ms) => { clock += ms; },
    fetch: fetchMock,
    budget,
    writer: { commit: async (w) => { commits.push([...w]); } },
    logger: { info: (...a: unknown[]) => { logs.push(a); }, warn: (...a: unknown[]) => { logs.push(a); } },
  };
  return { deps, commits, logs, fetchMock, budget };
}

describe('runCollectorTick', () => {
  it('(a) success → 64 bucket docs + 1 status doc in one commit', async () => {
    const { deps, commits, fetchMock, budget } = setup(kst(10, 0), okBody);
    await runCollectorTick(deps);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://swopenapi.seoul.go.kr/api/subway/' + STUB + '/json/realtimeStationArrival/ALL',
    );
    expect(budget.peek('20261130')).toBe(1);
    expect(commits).toHaveLength(1);
    const writes = commits[0];
    expect(writes).toHaveLength(65);
    const buckets = writes.filter((w) => w.collection === 'realtimeArrivals');
    expect(buckets).toHaveLength(64);
    expect(new Set(buckets.map((w) => w.id)).size).toBe(64);

    const b08 = buckets.find((w) => w.id === 'b08');
    expect(b08?.data).toEqual({
      schemaVersion: 1,
      fetchedAt: kst(10, 0),
      stations: {
        강남: [
          { statnNm: '강남', subwayId: '1002', barvlDt: '60' },
          { statnNm: '강남', subwayId: '1002', barvlDt: '300' },
        ],
      },
    });
    expect(buckets.find((w) => w.id === 'b63')?.data.stations).toEqual({});

    const status = writes.find((w) => w.collection === 'realtimeArrivalsMeta');
    expect(status).toEqual({
      collection: 'realtimeArrivalsMeta',
      id: 'status',
      data: { fetchedAt: kst(10, 0), rowCount: 3, stationCount: 2, lastErrorCode: null, lastErrorAt: null },
    });
  });

  it('(b) ERROR-337 → no bucket writes, budget raised to 1000, later offset not fetched', async () => {
    const { deps, commits, fetchMock, budget } = setup(kst(7, 10), quotaBody);
    await runCollectorTick(deps);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(budget.peek('20261130')).toBe(1000);
    const all = commits.flat();
    expect(all.filter((w) => w.collection === 'realtimeArrivals')).toHaveLength(0);
    expect(all).toEqual([
      {
        collection: 'realtimeArrivalsMeta', id: 'status', merge: true,
        data: { lastErrorCode: 'ERROR-337', lastErrorAt: expect.any(Date) },
      },
    ]);
  });

  it('INFO-200 (no data) → 65 docs written, empty stations, lastErrorCode null', async () => {
    const noData = { status: 200, code: 'INFO-200', message: '해당하는 데이터가 없습니다.', total: 0 };
    const { deps, commits, fetchMock } = setup(kst(23, 40), noData);
    await runCollectorTick(deps);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(commits).toHaveLength(1);
    const writes = commits[0];
    expect(writes).toHaveLength(65);
    const buckets = writes.filter((w) => w.collection === 'realtimeArrivals');
    expect(buckets).toHaveLength(64);
    for (const b of buckets) {
      expect(b.data).toEqual({ schemaVersion: 1, fetchedAt: kst(23, 40), stations: {} });
    }
    expect(writes.find((w) => w.collection === 'realtimeArrivalsMeta')).toEqual({
      collection: 'realtimeArrivalsMeta',
      id: 'status',
      data: { fetchedAt: kst(23, 40), rowCount: 0, stationCount: 0, lastErrorCode: null, lastErrorAt: null },
    });
  });

  it('(c) budget at 950 → fetch is never called', async () => {
    const { deps, commits, fetchMock, budget } = setup(kst(7, 0), okBody, { '20261130': 950 });
    await runCollectorTick(deps);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(commits).toHaveLength(0);
    expect(budget.peek('20261130')).toBe(950);
  });

  it('(d) night → fetch is never called', async () => {
    const { deps, fetchMock, commits } = setup(kst(3, 0), okBody);
    await runCollectorTick(deps);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(commits).toHaveLength(0);
  });

  it('off-peak odd minute → fetch is never called', async () => {
    const { deps, fetchMock } = setup(kst(10, 1), okBody);
    await runCollectorTick(deps);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('peak → two fetches, the second one 30 s after schedule time', async () => {
    const { deps, fetchMock, commits, budget } = setup(kst(8, 0), okBody);
    const fetchTimes: number[] = [];
    fetchMock.mockImplementation(async () => {
      fetchTimes.push(deps.now().getTime());
      return { ok: true, status: 200, json: async () => okBody };
    });
    await runCollectorTick(deps);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchTimes).toEqual([kst(8, 0).getTime(), kst(8, 0, 30).getTime()]);
    expect(commits).toHaveLength(2);
    expect(budget.peek('20261130')).toBe(2);
  });

  it('network error → status error recorded, no retry, no throw', async () => {
    const { deps, fetchMock, commits } = setup(kst(10, 0), okBody);
    fetchMock.mockRejectedValue(new Error('ECONNRESET'));
    await expect(runCollectorTick(deps)).resolves.toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(commits.flat()).toEqual([
      {
        collection: 'realtimeArrivalsMeta', id: 'status', merge: true,
        data: { lastErrorCode: 'NETWORK', lastErrorAt: expect.any(Date) },
      },
    ]);
  });

  it('a throw while handling one offset (commit) → FIRESTORE outcome, next offset still runs', async () => {
    const { deps, fetchMock, logs } = setup(kst(8, 0), okBody);
    let calls = 0;
    const secretMsg = 'boom ' + STUB;
    deps.writer.commit = async () => {
      calls += 1;
      if (calls === 1) throw new Error(secretMsg);
    };
    const outcomes = await runCollectorTick(deps);
    expect(outcomes).toEqual([{ error: 'FIRESTORE' }, 'ok']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const logged = JSON.stringify(logs);
    expect(logged).toContain('FIRESTORE');
    expect(logged).not.toContain('boom');
    expect(logged).not.toContain(STUB);
  });

  it('aborted fetch (timeout) → TIMEOUT error code', async () => {
    const { deps, fetchMock, commits } = setup(kst(10, 0), okBody);
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    fetchMock.mockRejectedValue(abort);
    await runCollectorTick(deps);
    expect(commits.flat()[0].data.lastErrorCode).toBe('TIMEOUT');
  });

  it('passes an AbortSignal to fetch', async () => {
    const { deps, fetchMock } = setup(kst(10, 0), okBody);
    await runCollectorTick(deps);
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('never logs the secret value', async () => {
    for (const body of [okBody, quotaBody]) {
      const { deps, logs, fetchMock } = setup(kst(7, 0), body);
      fetchMock.mockRejectedValueOnce(new Error('boom http://x/' + STUB + '/json'));
      await runCollectorTick(deps);
      expect(JSON.stringify(logs)).not.toContain(STUB);
    }
  });
});

describe('lastErrorCode allow-list (public status doc)', () => {
  const lastCode = (commits: DocWrite[][]): unknown =>
    commits.flat().find((w) => w.id === 'status')?.data.lastErrorCode;

  it('an arbitrary long upstream code is recorded as UNKNOWN', async () => {
    const body = { errorMessage: { status: 500, code: 'x'.repeat(500), message: 'm' } };
    const { deps, commits } = setup(kst(10, 0), body);
    await runCollectorTick(deps);
    expect(lastCode(commits)).toBe('UNKNOWN');
  });

  it('a Seoul API code shape (ERROR-337) is kept', async () => {
    const { deps, commits } = setup(kst(7, 10), quotaBody);
    await runCollectorTick(deps);
    expect(lastCode(commits)).toBe('ERROR-337');
  });

  it('an internal HTTP-<3 digits> code is kept', async () => {
    const { deps, commits, fetchMock } = setup(kst(10, 0), null);
    fetchMock.mockImplementation(async () => ({
      ok: false, status: 503, json: async () => { throw new Error('not json'); },
    }));
    await runCollectorTick(deps);
    expect(lastCode(commits)).toBe('HTTP-503');
  });
});
