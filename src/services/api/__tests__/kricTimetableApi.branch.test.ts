/**
 * 경의중앙선(K4)·경춘선(K2) 지선 그래프 방향 모델 — KRIC 실응답(2026-12-02, 평일 d8·휴일 d9)
 * 전체 파일로 방향 분류를 고정한다. 방향 정의는 서울 실시간 updnLine 실측(2026-12-02):
 * 경의중앙 상행=문산 방면·하행=용문/덕소 방면·서울역 지선행=하행, 경춘 상행=서울 방면·하행=춘천 방면.
 * 네트워크 호출 없음.
 */
import {
  findKricStationCode,
  parseKricTimetable,
  KricDirection,
  KricTimetableRow,
} from '@/services/api/kricTimetableApi';
import { getKricTimetableLine, KricTimetableLine } from '@/utils/timetableCoverage';
import branchFixture from '@/services/api/__tests__/fixtures/kricBranchLinesTimetable.json';

interface BranchFixture {
  readonly lnCd: 'K2' | 'K4';
  readonly stinCd: string;
  readonly dayCd: string;
  readonly body: readonly Record<string, string | null>[];
}

const FIXTURES = branchFixture as readonly BranchFixture[];

const lineOf = (name: string): KricTimetableLine => {
  const line = getKricTimetableLine(name);
  if (!line) throw new Error(`no KRIC line: ${name}`);
  return line;
};

const LINE_BY_LN: Record<'K2' | 'K4', KricTimetableLine> = {
  K4: lineOf('경의중앙선'),
  K2: lineOf('경춘선'),
};

const parse = (f: BranchFixture, direction: KricDirection): KricTimetableRow[] =>
  parseKricTimetable({ body: f.body }, f.stinCd, LINE_BY_LN[f.lnCd], direction);

const names = (rows: readonly KricTimetableRow[]): string[] =>
  [...new Set(rows.map((r) => r.destinationName))].sort();

const fixtureOf = (lnCd: 'K2' | 'K4', stinCd: string, dayCd: string): BranchFixture => {
  const hit = FIXTURES.find((f) => f.lnCd === lnCd && f.stinCd === stinCd && f.dayCd === dayCd);
  if (!hit) throw new Error(`no fixture: ${lnCd} ${stinCd} ${dayCd}`);
  return hit;
};

const dedupeByKey = (
  body: readonly Record<string, string | null>[]
): Record<string, string | null>[] => {
  const seen = new Set<string>();
  return body.filter((r) => {
    const key = [r.trnNo, r.arvTm, r.dptTm].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/**
 * 한 방향에 섞이면 안 되는 양 끝 종착역명 (조회역 9+5개가 모두 이 끝들 사이에 있다:
 * 경의중앙 조회역은 전부 문산과 팔당 사이, 경춘 조회역은 전부 상봉·청량리·광운대와 춘천 사이)
 */
const ENDS: Record<'K2' | 'K4', { up: readonly string[]; down: readonly string[] }> = {
  K4: { up: ['문산'], down: ['용문', '지평', '덕소', '팔당', '서울역'] },
  K2: { up: ['청량리', '상봉', '광운대'], down: ['춘천'] },
};

describe('지선 노선 provider', () => {
  it.each([
    ['경의선', 'K4'],
    ['경의중앙선', 'K4'],
    ['경춘선', 'K2'],
  ])('%s → KR/%s', (name, lnCd) => {
    expect(getKricTimetableLine(name)).toEqual(
      expect.objectContaining({ railOprIsttCd: 'KR', lnCd })
    );
  });
});

describe('경춘선 평일 완전 중복 행 제거 (FIX1 P2)', () => {
  it.each(['119', 'K120', 'K121', 'P130'])(
    'K2 %s 평일: 원시 응답에 K8301·K8303이 2행씩 있어도 하행에는 각 1회만',
    (stinCd) => {
      const f = fixtureOf('K2', stinCd, '8');
      const raw = f.body.filter((r) => r.trnNo === 'K8301' || r.trnNo === 'K8303');
      expect(raw.length).toBeGreaterThan(2); // fixture가 중복을 포함한다
      const down = parse(f, '2');
      expect(down.filter((r) => r.trainNo === 'K8301')).toHaveLength(1);
      expect(down.filter((r) => r.trainNo === 'K8303')).toHaveLength(1);
    }
  );

  it('광운대(119) 평일 하행 = 2편(K8301·K8303)', () => {
    const down = parse(fixtureOf('K2', '119', '8'), '2');
    expect(down.map((r) => r.trainNo)).toEqual(['K8301', 'K8303']);
  });

  it('(trnNo, 도착, 출발)이 같은 행만 합치고 첫 행·순서를 보존한다', () => {
    const line = LINE_BY_LN.K2;
    const mk = (trnNo: string, arvTm: string, dptTm: string) => ({
      trnNo, arvTm, dptTm, orgStinCd: '119', tmnStinCd: 'P140',
    });
    const body = [
      mk('A', '090100', '090130'),
      mk('B', '090200', '090230'),
      mk('A', '090100', '090130'),
      mk('A', '091100', '091130'),
    ];
    const rows = parseKricTimetable({ body }, 'K120', line, '2');
    expect(rows.map((r) => [r.trainNo, r.arrivalTime])).toEqual([
      ['A', '09:01:00'], ['B', '09:02:00'], ['A', '09:11:00'],
    ]);
  });
});

describe('지선 그래프 방향 — 입력 K4·K2 전 파일', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => warn.mockRestore());

  it('fixture는 K4 9역·K2 5역 × 평일/휴일 = 28개 파일', () => {
    expect(FIXTURES).toHaveLength(28);
  });

  it.each(FIXTURES.map((f) => [`${f.lnCd} ${f.stinCd} d${f.dayCd}`, f] as const))(
    '%s: 모든 행이 상행/하행/조회역 종착 중 하나로 판정되고 양 끝이 섞이지 않는다',
    (_label, f) => {
      const up = parse(f, '1');
      const down = parse(f, '2');
      // 완전 중복 행((trnNo, arvTm, dptTm) 동일)은 열차 1편 — 고유 행 기준으로 센다
      const uniqueBody = dedupeByKey(f.body);
      const selfTerminating = uniqueBody.filter((r) => r.tmnStinCd === f.stinCd).length;

      expect(up.length + down.length + selfTerminating).toBe(uniqueBody.length);
      expect(warn).not.toHaveBeenCalled();

      const upNames = names(up);
      const downNames = names(down);
      expect(upNames.filter((n) => downNames.includes(n))).toEqual([]);
      expect(upNames.filter((n) => ENDS[f.lnCd].down.includes(n))).toEqual([]);
      expect(downNames.filter((n) => ENDS[f.lnCd].up.includes(n))).toEqual([]);
      expect(up.every((r) => r.direction === '1')).toBe(true);
      expect(down.every((r) => r.direction === '2')).toBe(true);
    }
  );
});

describe('서울 실시간 updnLine 실측 대조 (2026-12-02)', () => {
  // [lnCd, stinCd, 역, 실시간 상행 종착(이 노선 KRIC 코드에 있고 조회역이 아닌 것), 실시간 하행 종착]
  it.each([
    ['K4', 'K314', '홍대입구', ['문산'], ['덕소', '용문']],
    ['K4', 'K110', '용산', ['문산'], ['덕소', '용문']],
    ['K4', 'K118', '회기', ['문산', '수색'], ['용문', '팔당']],
    ['K4', 'K315', '가좌', ['문산'], ['덕소', '용문', '서울역']],
    ['K2', 'K120', '상봉', [], ['춘천']],
    ['K2', 'K117', '청량리', [], []],
    ['K2', 'P130', '마석', ['상봉'], ['춘천']],
  ] as const)('%s %s(%s): 실시간 상행/하행 종착이 같은 방향으로 분류된다', (lnCd, stinCd, _nm, liveUp, liveDown) => {
    for (const dayCd of ['8', '9']) {
      const f = fixtureOf(lnCd, stinCd, dayCd);
      const all = new Set(f.body.map((r) => r.tmnStinCd));
      const upNames = names(parse(f, '1'));
      const downNames = names(parse(f, '2'));
      // 실시간 종착이 그 날 KRIC 시간표에 있으면 같은 방향이어야 하고, 반대 방향에 있으면 안 된다
      liveUp.forEach((n) => expect(downNames).not.toContain(n));
      liveDown.forEach((n) => expect(upNames).not.toContain(n));
      if (dayCd === '8') {
        liveUp.forEach((n) => expect(upNames).toContain(n));
        liveDown.forEach((n) => expect(downNames).toContain(n));
      }
      expect(all.size).toBeGreaterThan(0);
    }
  });

  it.each([
    ['K4', 'K314', '홍대입구', ['능곡', '문산', '수색', '일산'], ['덕소', '용문', '용산', '지평', '청량리', '팔당']],
    ['K4', 'K110', '용산', ['능곡', '문산', '수색', '일산'], ['덕소', '용문', '지평', '청량리', '팔당']],
    ['K4', 'K118', '회기', ['능곡', '문산', '수색', '용산', '일산'], ['덕소', '용문', '지평', '팔당']],
    ['K4', 'K315', '가좌', ['능곡', '대곡', '문산', '수색', '일산'], ['덕소', '서울역', '용문', '용산', '지평', '청량리', '팔당']],
    ['K2', 'K120', '상봉', ['광운대', '청량리'], ['마석', '춘천', '평내호평']],
    ['K2', 'K117', '청량리', [], ['마석', '춘천', '평내호평']],
    ['K2', 'P130', '마석', ['광운대', '상봉', '청량리', '평내호평'], ['춘천']],
  ] as const)('%s %s(%s): 평일+휴일 상행/하행 종착 집합 고정', (lnCd, stinCd, _nm, expUp, expDown) => {
    const both = ['8', '9'].map((d) => fixtureOf(lnCd, stinCd, d));
    const upNames = [...new Set(both.flatMap((f) => names(parse(f, '1'))))].sort();
    const downNames = [...new Set(both.flatMap((f) => names(parse(f, '2'))))].sort();
    expect(upNames).toEqual([...expUp].sort());
    expect(downNames).toEqual([...expDown].sort());
  });

  it('서울역(P313)·신촌(P314) 지선: 문산·대곡행은 상행, 서울역행은 하행', () => {
    const sinchon = fixtureOf('K4', 'P314', '9');
    expect(names(parse(sinchon, '1'))).toEqual(['대곡', '문산']);
    expect(names(parse(sinchon, '2'))).toEqual(['서울역']);
    const seoul = fixtureOf('K4', 'P313', '8');
    expect(names(parse(seoul, '1'))).toEqual(['문산']);
    expect(parse(seoul, '2')).toEqual([]);
  });

  it('같은 경로에 없는 종착(홍대입구 → 서울역)은 판정 불가로 제외하고 warn 1회', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const body = [
      { trnNo: 'X1', arvTm: '080000', dptTm: '080030', orgStinCd: 'K137', tmnStinCd: 'P313' },
      { trnNo: 'X2', arvTm: '081000', dptTm: '081030', orgStinCd: 'K137', tmnStinCd: 'P313' },
      { trnNo: 'X3', arvTm: '082000', dptTm: '082030', orgStinCd: 'K137', tmnStinCd: 'K335' },
    ];
    const line = LINE_BY_LN.K4;
    expect(parseKricTimetable({ body }, 'K314', line, '2')).toEqual([]);
    expect(parseKricTimetable({ body }, 'K314', line, '1').map((r) => r.trainNo)).toEqual(['X3']);
    expect(warn).toHaveBeenCalledTimes(2); // 방향별 호출마다 1회
    expect(warn.mock.calls[0]?.[0]).toContain('2건');
    warn.mockRestore();
  });
});

describe('지선 노선 역 코드 (앱 fr_code와 다른 KRIC 코드)', () => {
  it.each([
    ['청량리', '경의중앙선', 'K209'],
    ['왕십리', '경의선', 'K210'],
    ['효창공원앞', '경의선', 'K311'],
    ['신촌', '경의선', 'P314'],
    ['서울역', '경의선', 'P313'],
    ['양원', '경의선', 'K122'],
    ['청량리', '경춘선', 'K117'],
    ['광운대', '경춘선', '119'],
    ['별내', '경춘선', 'P124'],
  ])('%s (%s) → %s', (name, line, code) => {
    expect(findKricStationCode(name, lineOf(line))).toBe(code);
  });
});

describe('역명 정규화 (findKricStationCode)', () => {
  it.each([
    ['서울', '공항철도', 'A01'], // 앱 공항철도 역명 '서울역'
    ['서울역', 'GTX-A', 'X106'], // 앱 GTX-A 역명 '서울'
    ['양원(서울시북부병원)', '경의선', 'K122'],
    ['홍대 입구', '경의선', 'K314'],
    [' 춘천역 ', '경춘선', 'P140'],
  ])('%p (%s) → %s', (name, line, code) => {
    expect(findKricStationCode(name, lineOf(line))).toBe(code);
  });

  it('정확 일치가 정규화 일치보다 우선한다 (수인분당선 fr_code 경로도 동일)', () => {
    expect(findKricStationCode('선릉', lineOf('수인분당선'))).toBe('K215');
    expect(findKricStationCode('선릉역', lineOf('수인분당선'))).toBe('K215');
  });

  it('정규화해도 없는 역명은 null', () => {
    expect(findKricStationCode('(없는역)', lineOf('경의선'))).toBeNull();
  });
});
