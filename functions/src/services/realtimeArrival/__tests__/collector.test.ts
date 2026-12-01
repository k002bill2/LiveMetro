import { runCollectorTick, CollectorDeps, DocWrite, FetchLike, MAX_RESPONSE_BYTES } from '../collector';
import { MAX_ROWS } from '../parse';
import { CONSUMER_ROW_FIELDS } from './consumerRowFields';
import { createMemoryBudgetStore } from '../budget';
import * as positions from '../positions';

afterEach(() => jest.restoreAllMocks());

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
    ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(body),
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
  it('(a) success → 64 bucket docs + 1 status doc in the first commit', async () => {
    const { deps, commits, fetchMock, budget } = setup(kst(10, 0), okBody);
    await runCollectorTick(deps);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://swopenapi.seoul.go.kr/api/subway/' + STUB + '/json/realtimeStationArrival/ALL',
    );
    expect(budget.peek('20261130')).toBe(1);
    expect(commits).toHaveLength(2); // buckets+status, then positions (contract positions v1)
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
      merge: true,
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
    expect(commits).toHaveLength(2);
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
      merge: true,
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
      return { ok: true, status: 200, text: async () => JSON.stringify(okBody) };
    });
    await runCollectorTick(deps);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchTimes).toEqual([kst(8, 0).getTime(), kst(8, 0, 30).getTime()]);
    expect(commits).toHaveLength(4);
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

  it('offset throw → status.lastErrorCode FIRESTORE is recorded (not left stale)', async () => {
    const { deps, commits } = setup(kst(10, 0), okBody);
    deps.writer.commit = async (w) => {
      if (w.some((x) => x.collection === 'realtimeArrivals')) throw new Error('bucket commit down');
      commits.push([...w]);
    };
    const outcomes = await runCollectorTick(deps);
    expect(outcomes).toEqual([{ error: 'FIRESTORE' }]);
    expect(commits).toEqual([[{
      collection: 'realtimeArrivalsMeta', id: 'status', merge: true,
      data: { lastErrorCode: 'FIRESTORE', lastErrorAt: kst(10, 0) },
    }]]);
  });

  it('offset throw and failing status write → still FIRESTORE outcome, no throw, code-only log', async () => {
    const { deps, logs } = setup(kst(8, 0), okBody);
    deps.writer.commit = async () => { throw new Error('down ' + STUB); };
    await expect(runCollectorTick(deps)).resolves.toEqual([{ error: 'FIRESTORE' }, { error: 'FIRESTORE' }]);
    const logged = JSON.stringify(logs);
    expect(logged).toContain('FIRESTORE');
    expect(logged).not.toContain('down');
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
      ok: false, status: 503, text: async () => '<html>not json</html>',
    }));
    await runCollectorTick(deps);
    expect(lastCode(commits)).toBe('HTTP-503');
  });
});

describe('realtimePositions/all (positions contract v1)', () => {
  const trainRow = (o: Record<string, unknown>): Record<string, unknown> => ({
    subwayId: '1007', updnLine: '하행', statnNm: '노원', btrainSttus: '급행', barvlDt: '0', btrainNo: '7016',
    bstatnNm: '석남', recptnDt: '2026-11-30 10:00:00', arvlMsg3: '노원', arvlCd: '1', lstcarAt: '0', ...o,
  });
  const trainBody = (rows: unknown[]): unknown => ({
    errorMessage: { status: 200, code: 'INFO-000', message: '정상 처리되었습니다.', total: rows.length },
    realtimeArrivalList: rows,
  });
  const positionsWrite = (commits: DocWrite[][]): DocWrite | undefined =>
    commits.flat().find((w) => w.collection === 'realtimePositions');
  const statusMerges = (commits: DocWrite[][]): DocWrite[] =>
    commits.flat().filter((w) => w.id === 'status' && w.merge === true && 'positionsOk' in w.data);

  it('mixed valid and prototype-like subwayIds preserve the valid position and log only a count', async () => {
    const { deps, commits, logs } = setup(kst(10, 0), trainBody([
      trainRow({}),
      ...['constructor', '__proto__', 'toString'].map((subwayId) => trainRow({ subwayId })),
    ]));
    await expect(runCollectorTick(deps)).resolves.toEqual(['ok']);
    expect(positionsWrite(commits)?.data.lines).toEqual({
      '1007': [expect.objectContaining({ subwayId: '1007', trainNo: '7016' })],
    });
    expect(logs).toEqual([['collectRealtimeArrivals: invalid positions subwayIds skipped', { count: 3 }]]);
  });

  it.each(['derivePositions', 'estimateDocBytes'] as const)(
    '%s throwing is isolated as DERIVE while buckets stay ok', async (method) => {
      const { deps, commits, logs } = setup(kst(10, 0), trainBody([trainRow({})]));
      jest.spyOn(positions, method).mockImplementation(() => { throw new Error('boom ' + STUB); });
      await expect(runCollectorTick(deps)).resolves.toEqual(['ok']);
      expect(commits[0].filter((w) => w.collection === 'realtimeArrivals')).toHaveLength(64);
      expect(positionsWrite(commits)).toBeUndefined();
      expect(statusMerges(commits)).toEqual([
        { collection: 'realtimeArrivalsMeta', id: 'status', merge: true,
          data: { positionsOk: false, positionsErrorCode: 'DERIVE' } },
      ]);
      expect(JSON.stringify(logs)).not.toMatch(/boom|stub-value-0000/);
    },
  );

  it.each([true, false])('bucket status preserves previous positionsOk=%s until positions finishes', async (ok) => {
    const { deps } = setup(kst(10, 0), trainBody([trainRow({})]));
    let status: Record<string, unknown> = {
      positionsOk: ok, positionsErrorCode: ok ? null : 'FIRESTORE', lastErrorCode: 'NETWORK',
    };
    let afterBuckets: Record<string, unknown> = {};
    deps.writer.commit = async (writes) => {
      for (const write of writes.filter((w) => w.id === 'status')) {
        status = write.merge ? { ...status, ...write.data } : { ...write.data };
      }
      if (writes.some((w) => w.collection === 'realtimeArrivals')) afterBuckets = { ...status };
    };
    await runCollectorTick(deps);
    expect(afterBuckets).toMatchObject({
      positionsOk: ok, positionsErrorCode: ok ? null : 'FIRESTORE',
      lastErrorCode: null, lastErrorAt: null, fetchedAt: kst(10, 0), rowCount: 1, stationCount: 1,
    });
    expect(status).toMatchObject({ positionsOk: true, positionsErrorCode: null });
  });

  it('DERIVE status write failing still preserves both peak bucket outcomes', async () => {
    const { deps } = setup(kst(8, 0), trainBody([trainRow({})]));
    jest.spyOn(positions, 'derivePositions').mockImplementation(() => { throw new Error('derive failed'); });
    const bucketWrites: DocWrite[] = [];
    deps.writer.commit = async (writes) => {
      if (writes.some((w) => 'positionsOk' in w.data)) throw new Error('status down');
      bucketWrites.push(...writes.filter((w) => w.collection === 'realtimeArrivals'));
    };
    await expect(runCollectorTick(deps)).resolves.toEqual(['ok', 'ok']);
    expect(bucketWrites).toHaveLength(128);
  });

  it('after the bucket commit, writes realtimePositions/all with the same fetchedAt + positionsOk true', async () => {
    const body = trainBody([trainRow({}), trainRow({ statnNm: '상계', arvlMsg3: '노원', arvlCd: '99', barvlDt: '120' })]);
    const { deps, commits } = setup(kst(10, 0), body);
    const outcomes = await runCollectorTick(deps);

    expect(outcomes).toEqual(['ok']);
    expect(commits).toHaveLength(2);
    expect(commits[0].some((w) => w.collection === 'realtimePositions')).toBe(false);
    const bucketFetchedAt = commits[0].find((w) => w.collection === 'realtimeArrivals')?.data.fetchedAt;
    expect(commits[1]).toEqual([
      {
        collection: 'realtimePositions',
        id: 'all',
        data: {
          schemaVersion: 1,
          fetchedAt: bucketFetchedAt,
          lines: {
            '1007': [{
              subwayId: '1007', subwayNm: '', trainNo: '7016', statnNm: '노원', statnTnm: '석남', updnLine: '1',
              trainSttus: '1', directAt: '1', lstcarAt: '0', recptnDt: '2026-11-30 10:00:00',
            }],
          },
        },
      },
      {
        collection: 'realtimeArrivalsMeta', id: 'status', merge: true,
        data: { positionsOk: true, positionsErrorCode: null },
      },
    ]);
  });

  it('INFO-200 → realtimePositions/all written with lines: {}', async () => {
    const noData = { status: 200, code: 'INFO-200', message: '해당하는 데이터가 없습니다.', total: 0 };
    const { deps, commits } = setup(kst(23, 40), noData);
    await runCollectorTick(deps);
    expect(positionsWrite(commits)?.data).toEqual({ schemaVersion: 1, fetchedAt: kst(23, 40), lines: {} });
  });

  it('positions write failure does not change the bucket result (outcome ok, positionsOk false)', async () => {
    const { deps, commits, logs } = setup(kst(10, 0), trainBody([trainRow({})]));
    const written: DocWrite[][] = [];
    deps.writer.commit = async (w) => {
      if (w.some((x) => x.collection === 'realtimePositions')) throw new Error('boom ' + STUB);
      written.push([...w]);
    };
    const outcomes = await runCollectorTick(deps);

    expect(outcomes).toEqual(['ok']);
    expect(written[0].filter((w) => w.collection === 'realtimeArrivals')).toHaveLength(64);
    expect(statusMerges(written)).toEqual([
      { collection: 'realtimeArrivalsMeta', id: 'status', merge: true,
        data: { positionsOk: false, positionsErrorCode: 'FIRESTORE' } },
    ]);
    expect(commits).toHaveLength(0);
    const logged = JSON.stringify(logs);
    expect(logged).not.toContain('boom');
    expect(logged).not.toContain(STUB);
  });

  it('positions write and the follow-up status write both failing → still ok, no throw', async () => {
    const { deps } = setup(kst(10, 0), trainBody([trainRow({})]));
    let n = 0;
    deps.writer.commit = async () => { n += 1; if (n > 1) throw new Error('down'); };
    await expect(runCollectorTick(deps)).resolves.toEqual(['ok']);
  });

  it('bucket commit failure → positions doc is not written', async () => {
    const { deps } = setup(kst(10, 0), trainBody([trainRow({})]));
    const seen: DocWrite[][] = [];
    deps.writer.commit = async (w) => { seen.push([...w]); throw new Error('down'); };
    await expect(runCollectorTick(deps)).resolves.toEqual([{ error: 'FIRESTORE' }]);
    // 1st: bucket commit (throws); 2nd: best-effort FIRESTORE status record (also throws).
    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual([{
      collection: 'realtimeArrivalsMeta', id: 'status', merge: true,
      data: { lastErrorCode: 'FIRESTORE', lastErrorAt: expect.any(Date) },
    }]);
    expect(positionsWrite(seen)).toBeUndefined();
  });

  it('doc over 900KB → not written, status records positionsOk false + TOO_LARGE', async () => {
    const long = '가'.repeat(2000);
    const rows = Array.from({ length: 200 }, (_, i) =>
      trainRow({ btrainNo: String(9000 + i), statnNm: long, arvlMsg3: long, bstatnNm: long }));
    const { deps, commits, logs } = setup(kst(10, 0), trainBody(rows));
    const outcomes = await runCollectorTick(deps);

    expect(outcomes).toEqual(['ok']);
    expect(positionsWrite(commits)).toBeUndefined();
    expect(commits[0].filter((w) => w.collection === 'realtimeArrivals')).toHaveLength(64);
    expect(statusMerges(commits)).toEqual([
      { collection: 'realtimeArrivalsMeta', id: 'status', merge: true,
        data: { positionsOk: false, positionsErrorCode: 'TOO_LARGE' } },
    ]);
    expect(JSON.stringify(logs)).toContain('TOO_LARGE');
  });

  it('Seoul API call count is unchanged by positions: peak tick = 2 fetches, even when positions writes fail', async () => {
    const { deps, fetchMock, budget } = setup(kst(8, 0), trainBody([trainRow({})]));
    deps.writer.commit = async (w) => {
      if (w.some((x) => x.collection === 'realtimePositions')) throw new Error('down');
    };
    const outcomes = await runCollectorTick(deps);
    expect(outcomes).toEqual(['ok', 'ok']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(budget.peek('20261130')).toBe(2);
  });
});

describe('response size limits (#467)', () => {
  const statusCode = (commits: DocWrite[][]): unknown =>
    commits.flat().find((w) => w.id === 'status')?.data.lastErrorCode;

  it('content-length over the cap → body is never read, TOO_LARGE recorded, no bucket writes', async () => {
    const { deps, commits, fetchMock } = setup(kst(10, 0), okBody);
    const text = jest.fn(async () => JSON.stringify(okBody));
    fetchMock.mockImplementation(async () => ({
      ok: true, status: 200,
      headers: { get: (n: string) => (n.toLowerCase() === 'content-length' ? String(MAX_RESPONSE_BYTES + 1) : null) },
      text,
    }));
    await expect(runCollectorTick(deps)).resolves.toEqual([{ error: 'TOO_LARGE' }]);
    expect(text).not.toHaveBeenCalled();
    expect(commits.flat().filter((w) => w.collection !== 'realtimeArrivalsMeta')).toHaveLength(0);
    expect(statusCode(commits)).toBe('TOO_LARGE');
  });

  it('non-ok response (503) with an oversized content-length → HTTP-503, body never read', async () => {
    const { deps, commits, fetchMock } = setup(kst(10, 0), okBody);
    const text = jest.fn(async () => '<html>busy</html>');
    fetchMock.mockImplementation(async () => ({
      ok: false, status: 503,
      headers: { get: (n: string) => (n.toLowerCase() === 'content-length' ? String(MAX_RESPONSE_BYTES + 1) : null) },
      text,
    }));
    await expect(runCollectorTick(deps)).resolves.toEqual([{ error: 'HTTP-503' }]);
    expect(text).not.toHaveBeenCalled();
    expect(statusCode(commits)).toBe('HTTP-503');
  });

  it('body over the cap in UTF-8 bytes (no content-length) → TOO_LARGE without parsing', async () => {
    const { deps, commits, fetchMock } = setup(kst(10, 0), okBody);
    // '가' is 3 UTF-8 bytes: the string length is under the cap, its byte length is over it.
    const huge = '가'.repeat(Math.floor(MAX_RESPONSE_BYTES / 3) + 1);
    const parseSpy = jest.spyOn(JSON, 'parse');
    fetchMock.mockImplementation(async () => ({ ok: true, status: 200, text: async () => huge }));
    await expect(runCollectorTick(deps)).resolves.toEqual([{ error: 'TOO_LARGE' }]);
    expect(parseSpy).not.toHaveBeenCalledWith(huge);
    expect(commits.flat().filter((w) => w.collection !== 'realtimeArrivalsMeta')).toHaveLength(0);
    expect(statusCode(commits)).toBe('TOO_LARGE');
  });

  it('row count over MAX_ROWS → TOO_LARGE kept as public code, nothing but status written', async () => {
    const rows = Array.from({ length: MAX_ROWS + 1 }, () => ({ statnNm: '강남', subwayId: '1002' }));
    const body = { errorMessage: { status: 200, code: 'INFO-000', message: 'ok' }, realtimeArrivalList: rows };
    const { deps, commits } = setup(kst(10, 0), body);
    await expect(runCollectorTick(deps)).resolves.toEqual([{ error: 'TOO_LARGE' }]);
    expect(commits.flat().filter((w) => w.collection !== 'realtimeArrivalsMeta')).toHaveLength(0);
    expect(statusCode(commits)).toBe('TOO_LARGE');
  });
});

describe('bucket doc size guard (#467)', () => {
  it('a bucket over 900KB → nothing but status TOO_LARGE committed (no buckets, no positions)', async () => {
    const long = 'x'.repeat(4000);
    const rows = Array.from({ length: 300 }, (_, i) =>
      ({ statnNm: '강남', subwayId: '1002', btrainNo: String(i), arvlMsg2: long, arvlMsg3: long }));
    const body = { errorMessage: { status: 200, code: 'INFO-000', message: 'ok' }, realtimeArrivalList: rows };
    const { deps, commits, logs } = setup(kst(10, 0), body);
    await expect(runCollectorTick(deps)).resolves.toEqual([{ error: 'TOO_LARGE' }]);
    expect(commits).toEqual([[{
      collection: 'realtimeArrivalsMeta', id: 'status', merge: true,
      data: { lastErrorCode: 'TOO_LARGE', lastErrorAt: kst(10, 0) },
    }]]);
    const logged = JSON.stringify(logs);
    expect(logged).toContain('TOO_LARGE');
    expect(logged).toContain('b08');
    expect(logged).not.toContain(long);
  });

  it('security counterexample: 10,000 three-field 강남 rows (JSON 900,082 B, Firestore 1,080,157 B) → TOO_LARGE, nothing but status', async () => {
    const msg = 'M'.repeat(37);
    const rows = Array.from({ length: MAX_ROWS }, () => ({ statnNm: '강남', subwayId: '1002', arvlMsg2: msg }));
    const body = { errorMessage: { status: 200, code: 'INFO-000', message: 'ok' }, realtimeArrivalList: rows };
    const { deps, commits, logs } = setup(kst(10, 0), body);
    await expect(runCollectorTick(deps)).resolves.toEqual([{ error: 'TOO_LARGE' }]);
    expect(commits).toEqual([[{
      collection: 'realtimeArrivalsMeta', id: 'status', merge: true,
      data: { lastErrorCode: 'TOO_LARGE', lastErrorAt: kst(10, 0) },
    }]]);
    const logged = JSON.stringify(logs);
    expect(logged).toContain('{"id":"b08","bytes":1080157}');
    expect(logged).not.toContain(msg);
  });

  it('normal scale: 2,959 full 24-field rows over 559 stations → every bucket committed (no false TOO_LARGE)', async () => {
    const fullRow = (statnNm: string, i: number): Record<string, string> => ({
      subwayId: '1002', subwayNm: '2호선', updnLine: '외선', trainLineNm: '성수행 - 역삼방면', subwayHeading: '오른쪽',
      statnFid: '1002000221', statnTid: '1002000223', statnId: '1002000222', statnNm, trainCo: '서울교통공사',
      trnsitCo: '2', ordkey: '01000성수0', subwayList: '1002,1007,1077', statnList: '1002000222,1007000730,1077000016',
      btrainSttus: '일반', barvlDt: '120', btrainNo: String(2000 + i), bstatnId: '211', bstatnNm: '성수',
      recptnDt: '2026-11-30 10:00:00', arvlMsg2: '[3]번째 전역 (선릉)', arvlMsg3: '선릉', arvlCd: '99', lstcarAt: '0',
    });
    const rows = Array.from({ length: 2959 }, (_, i) => fullRow('역' + String(i % 559), i));
    const body = { errorMessage: { status: 200, code: 'INFO-000', message: 'ok' }, realtimeArrivalList: rows };
    const { deps, commits } = setup(kst(10, 0), body);
    await expect(runCollectorTick(deps)).resolves.toEqual(['ok']);
    expect(commits[0].filter((w) => w.collection === 'realtimeArrivals')).toHaveLength(64);
  });

  it('arvlMsg2 as an array of 140,000 integers → that field is not stored, bucket commit succeeds', async () => {
    const huge = new Array<number>(140_000).fill(0);
    const body = {
      errorMessage: { status: 200, code: 'INFO-000', message: 'ok' },
      realtimeArrivalList: [{ statnNm: '강남', subwayId: '1002', barvlDt: '60', arvlMsg2: huge }],
    };
    const { deps, commits } = setup(kst(10, 0), body);
    await expect(runCollectorTick(deps)).resolves.toEqual(['ok']);
    const buckets = commits[0].filter((w) => w.collection === 'realtimeArrivals');
    expect(buckets).toHaveLength(64);
    expect(buckets.find((w) => w.id === 'b08')?.data.stations).toEqual({
      강남: [{ statnNm: '강남', subwayId: '1002', barvlDt: '60' }],
    });
    expect(JSON.stringify(buckets.map((w) => w.data))).not.toContain('[0,0');
  });

  it('normal fixture → bucket rows keep every consumer field, drop non-contract fields', async () => {
    const full: Record<string, unknown> = Object.fromEntries(CONSUMER_ROW_FIELDS.map((f) => [f, f === 'statnNm' ? '강남' : 'v']));
    const body = {
      errorMessage: { status: 200, code: 'INFO-000', message: 'ok' },
      realtimeArrivalList: [{ ...full, totalCount: 1, rowNum: 1, injected: 'y'.repeat(10) }],
    };
    const { deps, commits } = setup(kst(10, 0), body);
    await expect(runCollectorTick(deps)).resolves.toEqual(['ok']);
    const b08 = commits[0].find((w) => w.id === 'b08');
    expect(b08?.data.stations).toEqual({ 강남: [full] });
  });
});
