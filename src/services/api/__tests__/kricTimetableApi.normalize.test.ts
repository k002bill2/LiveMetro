/**
 * findKricStationCode 정규화 규칙 — 앱 데이터에 없는 충돌 케이스를 모의 역 목록으로 검증한다.
 * 정확 일치 우선, 정규화 일치는 노선 안에서 유일할 때만.
 */
import type { KricTimetableLine } from '@/utils/timetableCoverage';

type Finder = (stationName: string, line: KricTimetableLine) => string | null;

const LINE: KricTimetableLine = { canonicalLineId: '수인분당선', railOprIsttCd: 'KR', lnCd: 'K1' };

const loadFinder = (rows: readonly { station_nm: string; fr_code: string }[]): Finder => {
  let finder: Finder | null = null;
  jest.isolateModules(() => {
    jest.doMock('@/data/seoulStations.json', () => ({
      DATA: rows.map((r, i) => ({ line_num: '수인분당선', station_cd: `T${i}`, ...r })),
    }));
    jest.doMock('@/data/kricStationCodes.json', () => ({ stations: {} }));
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    finder = (require('@/services/api/kricTimetableApi') as { findKricStationCode: Finder })
      .findKricStationCode;
  });
  if (!finder) throw new Error('findKricStationCode not loaded');
  return finder;
};

describe('findKricStationCode — 정규화 일치 유일성', () => {
  afterEach(() => {
    jest.dontMock('@/data/seoulStations.json');
    jest.dontMock('@/data/kricStationCodes.json');
  });

  it('정규화 이름이 같은 역이 둘이면 null, 정확 일치는 그대로 반환', () => {
    const find = loadFinder([
      { station_nm: '테스트(가)', fr_code: 'K901' },
      { station_nm: '테스트(나)', fr_code: 'K902' },
    ]);
    expect(find('테스트', LINE)).toBeNull();
    expect(find('테스트(가)', LINE)).toBe('K901');
    expect(find('테스트(나)', LINE)).toBe('K902');
  });

  it('정확 일치가 정규화 일치보다 우선한다 (서울 / 서울역)', () => {
    const find = loadFinder([
      { station_nm: '서울', fr_code: 'K903' },
      { station_nm: '서울역', fr_code: 'K904' },
    ]);
    expect(find('서울역', LINE)).toBe('K904');
    expect(find('서울', LINE)).toBe('K903');
    expect(find('서울 역', LINE)).toBeNull(); // 정규화하면 둘 다 '서울' → 모호
  });

  it('유일한 정규화 일치는 반환한다', () => {
    const find = loadFinder([{ station_nm: '양원(서울시북부병원)', fr_code: 'K905' }]);
    expect(find('양원', LINE)).toBe('K905');
    expect(find('양원 역', LINE)).toBe('K905');
  });
});
