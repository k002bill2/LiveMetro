/**
 * kricStationCodes.json — 앱 station_cd → KRIC 역 코드 매핑 번들 검증.
 * 생성: scripts/build-kric-station-codes.mjs (KRIC 역 코드표 2026.11.01판)
 */
import kricStationCodes from '@/data/kricStationCodes.json';
import seoulStationsData from '@/data/seoulStations.json';

interface Code {
  readonly railOprIsttCd: string;
  readonly lnCd: string;
  readonly stinCd: string;
  readonly seq: number;
}

const STATIONS = (kricStationCodes as { stations: Record<string, Code> }).stations;
const APP = (seoulStationsData as {
  DATA: readonly { line_num: string; station_cd: string; station_nm: string; fr_code?: string }[];
}).DATA;

const PHASE1_LINES = [
  'GTX-A', '경강선', '공항철도', '김포도시철도', '서해선', '신림선',
  '신분당선', '용인경전철', '우이신설경전철', '의정부경전철', '인천2호선', '인천선',
];

/** 지선 그래프 방향 모델로 추가된 노선(feat-kric-branch-lines) */
const BRANCH_LINES = ['경의선', '경춘선'];

describe('kricStationCodes.json', () => {
  it.each([
    ['4304', '신분당 신사', 'DX', 'D1', 'D004'],
    ['4707', '우이신설 삼양사거리', 'UI', 'UI', 'S116'],
    ['4604', '의정부 경전철의정부', 'UL', 'U1', '0113'],
    ['3134', '인천1 테크노파크', 'IC', 'I1', '134'],
    ['4809', '서해선 시흥시청', 'SW', 'WS', 'S22'],
    ['103C', '서해선 대곡', 'KR', 'WS', 'S11'],
    ['0011', 'GTX-A 동탄', 'SR', 'A', 'X111'],
    ['9002', 'GTX-A 대곡', 'GX', 'A', 'X103'],
    ['3210', '인천2 서구청(KRIC 서해구청)', 'IC', 'I2', '210'],
    ['4517', '용인 전대.에버랜드(fr_code Y126)', 'EV', 'E1', 'Y124'],
    ['4703', '우이신설 4·19민주묘지(KRIC 4.19)', 'UI', 'UI', 'S112'],
    ['4920', '김포 양촌', 'GM', 'G1', 'G100'],
  ])('%s (%s) → %s/%s/%s', (stationCd, _label, opr, ln, stin) => {
    expect(STATIONS[stationCd]).toEqual(
      expect.objectContaining({ railOprIsttCd: opr, lnCd: ln, stinCd: stin })
    );
  });

  it.each([
    ['1014', '경의중앙 청량리(앱 fr K117)', 'KR', 'K4', 'K209'],
    ['1013', '경의중앙 왕십리(앱 fr K116)', 'KR', 'K4', 'K210'],
    ['1261', '경의중앙 효창공원앞(앱 fr K826)', 'KR', 'K4', 'K311'],
    ['1252', '경의중앙 신촌(앱 fr P312)', 'KR', 'K4', 'P314'],
    ['1251', '경의중앙 서울역', 'KR', 'K4', 'P313'],
    ['1306', '경춘 청량리(앱 fr P117)', 'KR', 'K2', 'K117'],
    ['1305', '경춘 광운대(앱 fr P116)', 'KR', 'K2', '119'],
    ['1310', '경춘 망우(앱 fr P121)', 'KR', 'K2', 'K121'],
  ])('%s (%s) → %s/%s/%s', (stationCd, _label, opr, ln, stin) => {
    expect(STATIONS[stationCd]).toEqual(
      expect.objectContaining({ railOprIsttCd: opr, lnCd: ln, stinCd: stin })
    );
  });

  it.each([...PHASE1_LINES, ...BRANCH_LINES])('%s: 앱 역 전부 매핑됨', (line) => {
    const appRows = APP.filter((r) => r.line_num === line);
    expect(appRows.length).toBeGreaterThan(0);
    const missing = appRows.filter((r) => !STATIONS[r.station_cd]).map((r) => r.station_nm);
    expect(missing).toEqual([]);
  });

  it('1~9호선·수인분당선 역은 포함하지 않는다', () => {
    const included = [...PHASE1_LINES, ...BRANCH_LINES];
    const excluded = APP.filter((r) => !included.includes(r.line_num));
    expect(excluded.filter((r) => STATIONS[r.station_cd])).toEqual([]);
  });

  it('노선(lnCd) 안에서 stinCd·seq가 유일하고, 다른 노선·수인분당선 fr_code와 stinCd가 겹치지 않는다 (1단계 12노선)', () => {
    const phase1Cds = new Set(
      APP.filter((r) => PHASE1_LINES.includes(r.line_num)).map((r) => r.station_cd)
    );
    const codes = Object.entries(STATIONS)
      .filter(([cd]) => phase1Cds.has(cd))
      .map(([, c]) => c);
    const stinKeys = new Set(codes.map((c) => c.stinCd));
    expect(stinKeys.size).toBe(codes.length);
    const byLn = new Map<string, number[]>();
    codes.forEach((c) => byLn.set(c.lnCd, [...(byLn.get(c.lnCd) ?? []), c.seq]));
    byLn.forEach((seqs) => expect(new Set(seqs).size).toBe(seqs.length));
    const suin = APP.filter((r) => r.line_num === '수인분당선').map((r) => r.fr_code);
    expect(suin.filter((code) => code && stinKeys.has(code))).toEqual([]);
  });

  it('경의중앙(K4)·경춘(K2): 노선 안 stinCd·개수 고정', () => {
    const byLn = (ln: string): string[] =>
      Object.values(STATIONS).filter((c) => c.lnCd === ln).map((c) => c.stinCd);
    const k4 = byLn('K4');
    const k2 = byLn('K2');
    expect(new Set(k4).size).toBe(k4.length);
    expect(new Set(k2).size).toBe(k2.length);
    expect(k4).toHaveLength(57);
    expect(k2).toHaveLength(25);
  });

  it('노선 간 stinCd 충돌은 알려진 것뿐 — 번들 전체 lnCd 쌍 + 수인분당 fr_code 전수 (캐시 키에 lnCd 필요한 이유)', () => {
    const byLn = new Map<string, Set<string>>();
    Object.values(STATIONS).forEach((c) => {
      byLn.set(c.lnCd, (byLn.get(c.lnCd) ?? new Set<string>()).add(c.stinCd));
    });
    const sources = new Map<string, Set<string>>(byLn);
    sources.set(
      '수인분당(fr_code)',
      new Set(
        APP.filter((r) => r.line_num === '수인분당선')
          .map((r) => r.fr_code)
          .filter((code): code is string => Boolean(code))
      )
    );
    const names = [...sources.keys()].sort();
    const collisions: string[] = [];
    names.forEach((x, i) => {
      names.slice(i + 1).forEach((y) => {
        const shared = [...sources.get(x)!].filter((cd) => sources.get(y)!.has(cd)).sort();
        if (shared.length > 0) collisions.push(`${x}∩${y}: ${shared.join(',')}`);
      });
    });
    expect(collisions.sort()).toEqual(
      [
        'K2∩K4: K118,K119,K120,K121',
        'K4∩수인분당(fr_code): K209,K210',
        'I1∩K2: 119',
      ].sort()
    );
  });

  it('seq는 노선 순서를 따른다 (신분당 신사 < 정자 < 광교, GTX-A 운정중앙 < 대곡 < 동탄)', () => {
    expect(STATIONS['4304']!.seq).toBeLessThan(STATIONS['4312']!.seq);
    expect(STATIONS['4312']!.seq).toBeLessThan(STATIONS['4319']!.seq);
    expect(STATIONS['9000']!.seq).toBeLessThan(STATIONS['9002']!.seq);
    expect(STATIONS['9002']!.seq).toBeLessThan(STATIONS['0011']!.seq);
    // 서해선: KR 구간(일산 S07) < SW 구간(원시 S28)
    expect(STATIONS['108C']!.seq).toBeLessThan(STATIONS['4815']!.seq);
  });
});
