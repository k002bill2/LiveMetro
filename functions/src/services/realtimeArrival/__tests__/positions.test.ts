import { derivePositions, estimateDocBytes, MAX_POSITIONS_DOC_BYTES } from '../positions';

/** ALL row shape as measured (realtimeStationArrival/ALL, 2026-11-30). */
const row = (o: Record<string, unknown>): Record<string, unknown> => ({
  beginRow: null, endRow: null, curPage: null, pageRow: null, totalCount: 2959, rowNum: 1, selectedCount: 2959,
  subwayId: '1007', updnLine: '상행', trainLineNm: '장암행 - 수락산방면', statnFid: '1007000710',
  statnTid: '1007000712', statnId: '1007000711', statnNm: '노원', trnsitCo: '2', ordkey: '01000장암0',
  subwayList: '1004,1007', statnList: '1004000411,1007000711', btrainSttus: '일반', barvlDt: '0',
  btrainNo: '7016', bstatnId: '1007000709', bstatnNm: '장암', recptnDt: '2026-11-30 23:54:10',
  arvlMsg2: '노원 도착', arvlMsg3: '노원', arvlCd: '1', lstcarAt: '0',
  ...o,
});

describe('derivePositions', () => {
  it('excludes prototype-like subwayIds while preserving valid lines', () => {
    const out = derivePositions([
      row({}),
      ...['constructor', '__proto__', 'toString'].map((subwayId) => row({ subwayId })),
    ]);
    expect(Object.keys(out)).toEqual(['1007']);
    expect(out['1007']).toHaveLength(1);
    for (const key of ['constructor', '__proto__', 'toString']) {
      expect(Object.prototype.hasOwnProperty.call(out, key)).toBe(false);
    }
  });

  it.each(['123', '12345', '10a7', '１００７', '', undefined, 1007])(
    'excludes subwayId outside the four ASCII digit format: %s', (subwayId) => {
      expect(derivePositions([row({ subwayId })])).toEqual({});
    },
  );

  it('accepts every measured subwayId', () => {
    const ids = [
      '1001', '1002', '1003', '1004', '1005', '1006', '1007', '1008', '1009',
      '1032', '1061', '1063', '1065', '1067', '1071', '1075', '1077', '1081', '1092', '1093', '1094',
    ];
    const out = derivePositions(ids.map((subwayId) => row({ subwayId })));
    expect(Object.keys(out).sort()).toEqual(ids);
    expect(Object.values(out).every((trains) => trains.length === 1)).toBe(true);
  });

  it('keeps prototype-like train numbers as independent Map keys', () => {
    const trainNos = ['__proto__', 'constructor', 'toString'];
    const out = derivePositions(trainNos.map((btrainNo) => row({ btrainNo })));
    expect(out['1007'].map((train) => train.trainNo)).toEqual(trainNos);
  });

  it('reports only the count of rejected subwayIds', () => {
    const report = jest.fn();
    derivePositions([row({}), row({ subwayId: 'constructor' }), row({ subwayId: '__proto__' })], report);
    expect(report.mock.calls).toEqual([[2]]);
  });

  it('collapses rows of the same train across stations into one row', () => {
    const out = derivePositions([
      row({ statnNm: '노원', arvlMsg3: '노원', arvlCd: '1' }),
      row({ statnNm: '중계', arvlMsg3: '노원', arvlCd: '99', barvlDt: '120' }),
      row({ statnNm: '하계', arvlMsg3: '노원', arvlCd: '99', barvlDt: '240' }),
    ]);
    expect(Object.keys(out)).toEqual(['1007']);
    expect(out['1007']).toEqual([
      {
        subwayId: '1007', subwayNm: '', trainNo: '7016', statnNm: '노원', statnTnm: '장암',
        updnLine: '0', trainSttus: '1', directAt: '0', lstcarAt: '0', recptnDt: '2026-11-30 23:54:10',
      },
    ]);
  });

  it('groups by (subwayId, btrainNo): same number on two lines → two trains', () => {
    const out = derivePositions([row({ subwayId: '1007' }), row({ subwayId: '1002', statnNm: '강남', arvlMsg3: '강남' })]);
    expect(out['1007']).toHaveLength(1);
    expect(out['1002']).toHaveLength(1);
  });

  it('priority (a) arvlMsg3 === statnNm beats (b) arvlCd 3/4/5 beats (c) other', () => {
    const c = row({ statnNm: 'C역', arvlMsg3: '태릉입구', arvlCd: '99', recptnDt: '2026-11-30 23:59:59' });
    const b = row({ statnNm: 'B역', arvlMsg3: '먹골', arvlCd: '3', recptnDt: '2026-11-30 23:58:00' });
    const a = row({ statnNm: '중화', arvlMsg3: '중화', arvlCd: '2', recptnDt: '2026-11-30 23:50:00' });
    expect(derivePositions([c, b, a])['1007'][0]).toMatchObject({ statnNm: '중화', trainSttus: '2' });
    expect(derivePositions([c, b])['1007'][0]).toMatchObject({ statnNm: '먹골', trainSttus: '2' });
    expect(derivePositions([c])['1007'][0]).toMatchObject({ statnNm: '태릉입구', trainSttus: '3' });
  });

  it('ties: latest recptnDt first, then smaller barvlDt', () => {
    const older = row({ statnNm: 'X', arvlMsg3: '먹골', arvlCd: '99', recptnDt: '2026-11-30 23:50:00', barvlDt: '0' });
    const newer = row({ statnNm: 'Y', arvlMsg3: '중화', arvlCd: '99', recptnDt: '2026-11-30 23:51:00', barvlDt: '500' });
    expect(derivePositions([older, newer])['1007'][0].statnNm).toBe('중화');
    const far = row({ statnNm: 'X', arvlMsg3: '먹골', arvlCd: '99', barvlDt: '300' });
    const near = row({ statnNm: 'Y', arvlMsg3: '중화', arvlCd: '99', barvlDt: '60' });
    expect(derivePositions([far, near])['1007'][0].statnNm).toBe('중화');
  });

  it.each([
    ['a', '0', '0'], ['a', '1', '1'], ['a', '2', '2'],
    ['b', '3', '2'], ['b', '4', '0'], ['b', '5', '1'], ['c', '99', '3'],
  ])('rank %s arvlCd %s → trainSttus %s', (rank, arvlCd, expected) => {
    const r = rank === 'a'
      ? row({ statnNm: '노원', arvlMsg3: '노원', arvlCd })
      : row({ statnNm: '중계', arvlMsg3: '노원', arvlCd });
    expect(derivePositions([r])['1007'][0].trainSttus).toBe(expected);
  });

  it('prototype-like arvlCd (e.g. "constructor") is rank c / trainSttus 3', () => {
    const r = row({ statnNm: '중계', arvlMsg3: '노원', arvlCd: 'constructor' });
    expect(derivePositions([r])['1007'][0].trainSttus).toBe('3');
  });

  it.each([['상행', '0'], ['내선', '0'], ['하행', '1'], ['외선', '1']])('updnLine %s → %s', (updn, code) => {
    expect(derivePositions([row({ updnLine: updn })])['1007'][0].updnLine).toBe(code);
  });

  it('unknown updnLine → train excluded', () => {
    expect(derivePositions([row({ updnLine: '?' })])).toEqual({});
  });

  it.each([['일반', '0'], ['급행', '1'], ['특급', '1'], ['ITX', '1']])('btrainSttus %s → directAt %s', (s, d) => {
    expect(derivePositions([row({ btrainSttus: s })])['1007'][0].directAt).toBe(d);
  });

  it('lstcarAt kept, missing → "0"; subwayNm kept when present', () => {
    expect(derivePositions([row({ lstcarAt: '1' })])['1007'][0].lstcarAt).toBe('1');
    expect(derivePositions([row({ lstcarAt: undefined })])['1007'][0].lstcarAt).toBe('0');
    expect(derivePositions([row({ subwayNm: '7호선' })])['1007'][0].subwayNm).toBe('7호선');
  });

  it('representative row with empty arvlMsg3 → train excluded', () => {
    expect(derivePositions([row({ arvlMsg3: '' })])).toEqual({});
    expect(derivePositions([row({ arvlMsg3: '  ' })])).toEqual({});
  });

  it('rows without btrainNo or subwayId, and non-objects, are ignored', () => {
    expect(derivePositions([row({ btrainNo: '' }), row({ btrainNo: undefined }), row({ subwayId: '' }), null, 'x', []]))
      .toEqual({});
  });

  it('keeps arvlMsg3 / bstatnNm text as-is (no normalization)', () => {
    const out = derivePositions([row({ statnNm: '천호(풍납토성)', arvlMsg3: '천호(풍납토성)', bstatnNm: '마천행' })]);
    expect(out['1007'][0]).toMatchObject({ statnNm: '천호(풍납토성)', statnTnm: '마천행' });
  });

  it('sorts trains by trainNo ascending per line', () => {
    const out = derivePositions([row({ btrainNo: '7030' }), row({ btrainNo: '7002' }), row({ btrainNo: '7016' })]);
    expect(out['1007'].map((p) => p.trainNo)).toEqual(['7002', '7016', '7030']);
  });

  it('INFO-200 (no rows) → {}', () => {
    expect(derivePositions([])).toEqual({});
  });
});

describe('estimateDocBytes', () => {
  it('counts UTF-8 bytes of the JSON form (Korean = 3 bytes/char)', () => {
    expect(estimateDocBytes({ a: '노원' })).toBe(Buffer.byteLength('{"a":"노원"}', 'utf8'));
  });
  it('limit is 900KB', () => {
    expect(MAX_POSITIONS_DOC_BYTES).toBe(900 * 1024);
  });
});
