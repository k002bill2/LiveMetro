/**
 * KRIC provider 확장(1단계 12노선) — 실응답 fixture(2026-12-02, 평일 dayCd=8) 발췌로
 * 방향 분류·종착역명·역별 운영기관 코드를 검증한다. 네트워크 호출 없음.
 */
import {
  buildKricTimetableUrl,
  findKricStationCode,
  parseKricTimetable,
  KricDirection,
} from '@/services/api/kricTimetableApi';
import { getKricTimetableLine } from '@/utils/timetableCoverage';
import linesFixture from '@/services/api/__tests__/fixtures/kricLinesTimetable.json';
import senuengFull from '@/services/api/__tests__/fixtures/kricStationTimetable-K215-weekday-full.json';

interface FixtureEntry {
  readonly line: string;
  readonly source: string;
  readonly railOprIsttCd: string;
  readonly lnCd: string;
  readonly stinCd: string;
  readonly body: readonly Record<string, string | null>[];
}

const FIXTURES = linesFixture as readonly FixtureEntry[];

const lineOf = (name: string) => {
  const line = getKricTimetableLine(name);
  if (!line) throw new Error(`no KRIC line: ${name}`);
  return line;
};

const fixtureOf = (line: string, stinCd: string): FixtureEntry => {
  const hit = FIXTURES.find((f) => f.line === line && f.stinCd === stinCd);
  if (!hit) throw new Error(`no fixture: ${line} ${stinCd}`);
  return hit;
};

const terminals = (f: FixtureEntry, direction: KricDirection): string[] => {
  const rows = parseKricTimetable({ body: f.body }, f.stinCd, lineOf(f.line), direction);
  return [...new Set(rows.map((r) => r.destinationName))].sort();
};

beforeEach(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('방향 분류 — 노선별 실응답 fixture (기본 seq 감소=상행; 공항철도·우이신설·김포도시철도는 반전)', () => {
  it.each([
    ['GTX-A', 'X103', ['운정중앙'], ['서울']],
    ['GTX-A', 'X111', ['수서'], []],
    ['경강선', 'K414', ['판교'], ['부발', '여주']],
    ['공항철도', 'A03', ['검암', '인천공항2터미널'], ['서울역']],
    ['김포도시철도', 'G108', ['김포공항'], ['구래', '양촌']],
    ['서해선', 'S22', ['대곡', '일산'], ['원시']],
    ['서해선', 'S11', ['일산'], ['원시']],
    ['신림선', 'S404', ['샛강'], ['관악산']],
    ['신분당선', 'D012', ['신사'], ['광교']],
    ['용인경전철', 'Y120', ['기흥'], ['전대.에버랜드']],
    ['우이신설경전철', 'S116', ['신설동'], ['북한산우이']],
    ['의정부경전철', '0113', ['발곡'], ['탑석']],
    ['인천2호선', '213', ['검단오류'], ['운연']],
    ['인천선', '134', ['검단호수공원', '계양', '박촌', '신연수'], ['국제업무지구', '송도달빛축제공원']],
  ])('%s %s: 상행 %p / 하행 %p', (line, stinCd, up, down) => {
    const f = fixtureOf(line, stinCd);
    expect(terminals(f, '1')).toEqual([...up].sort());
    expect(terminals(f, '2')).toEqual([...down].sort());
  });

  it('조회역 종착 행(탑승 불가)은 양방향 모두 제외한다 (신분당 정자 D012)', () => {
    const f = fixtureOf('신분당선', 'D012');
    const all = [
      ...parseKricTimetable({ body: f.body }, f.stinCd, lineOf(f.line), '1'),
      ...parseKricTimetable({ body: f.body }, f.stinCd, lineOf(f.line), '2'),
    ];
    const selfTerminal = f.body.filter((r) => r.tmnStinCd === 'D012').length;
    expect(selfTerminal).toBeGreaterThan(0);
    expect(all).toHaveLength(f.body.length - selfTerminal);
  });

  it('매핑에 없는 종착 코드는 제외하고 warn 1회', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const rows = parseKricTimetable(
      { body: [{ trnNo: 'X', arvTm: null, dptTm: '060000', orgStinCd: 'D004', tmnStinCd: 'D999' }] },
      'D012',
      lineOf('신분당선'),
      '1'
    );
    expect(rows).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('시각 정규화', () => {
  it('김포(초 단위 053638)와 신림(분 단위 000400)을 HH:MM:SS로', () => {
    const gimpo = parseKricTimetable({ body: fixtureOf('김포도시철도', 'G108').body }, 'G108', lineOf('김포도시철도'), '2');
    expect(gimpo[0]?.departureTime).toBe('05:36:38');
    const sillim = parseKricTimetable({ body: fixtureOf('신림선', 'S404').body }, 'S404', lineOf('신림선'), '1');
    expect(sillim[0]?.departureTime).toBe('00:04:00');
  });
});

describe('역 코드·운영기관 코드', () => {
  it.each([
    ['신사', '신분당선', 'D004'],
    ['삼양사거리', '우이신설경전철', 'S116'],
    ['경전철의정부', '의정부경전철', '0113'],
    ['테크노파크', '인천선', '134'],
    ['서구청', '인천2호선', '210'],
    ['서구청', '인천2', '210'],
    ['전대.에버랜드', '용인경전철', 'Y124'],
    ['고촌', '김포골드라인', 'G108'],
    ['동탄', 'GTX-A', 'X111'],
    ['대곡역', '서해선', 'S11'],
  ])('%s (%s) → %s', (name, line, code) => {
    expect(findKricStationCode(name, lineOf(line))).toBe(code);
  });

  it('없는 역명은 null', () => {
    expect(findKricStationCode('없는역', lineOf('신분당선'))).toBeNull();
  });

  it.each([
    ['GTX-A', 'X103', 'GX'],
    ['GTX-A', 'X111', 'SR'],
    ['서해선', 'S22', 'SW'],
    ['서해선', 'S11', 'KR'],
    ['신분당선', 'D004', 'DX'],
  ])('%s %s URL railOprIsttCd=%s, lnCd는 노선 값', (line, stinCd, opr) => {
    const url = new URL(buildKricTimetableUrl('k', lineOf(line), stinCd, '8'));
    expect(url.searchParams.get('railOprIsttCd')).toBe(opr);
    expect(url.searchParams.get('lnCd')).toBe(lineOf(line).lnCd);
    expect(url.searchParams.get('stinCd')).toBe(stinCd);
  });
});

describe('수인분당선 회귀 — 선릉 K215 평일 전체 응답', () => {
  it('상행 168 / 하행 168, 종착역명 유지', () => {
    const suin = lineOf('수인분당선');
    const up = parseKricTimetable(senuengFull, 'K215', suin, '1');
    const down = parseKricTimetable(senuengFull, 'K215', suin, '2');
    expect(up).toHaveLength(168);
    expect(down).toHaveLength(168);
    expect(up.every((r) => r.direction === '1')).toBe(true);
    expect(up.some((r) => r.destinationName === '청량리')).toBe(true);
  });
});
