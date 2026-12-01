/**
 * buildStationHeaderLines — 환승 노선 목록 (번들 우선, mapCache 메타 폴백).
 */
import { buildStationHeaderLines, canonicalLineId } from '@/screens/station/stationHeaderLines';
import { getLocalLineIdsByStationName } from '@/services/data/stationsDataService';

describe('canonicalLineId', () => {
  it('maps header short keys and realtime ids to the app line name', () => {
    expect(canonicalLineId('분당')).toBe('수인분당선');
    expect(canonicalLineId('1075')).toBe('수인분당선');
    expect(canonicalLineId('sb')).toBe('신분당선');
    expect(canonicalLineId('line-2')).toBe('2');
  });
});

describe('buildStationHeaderLines', () => {
  it('선릉 (bundle) → 2호선 + 수인분당선', () => {
    expect(buildStationHeaderLines('2', getLocalLineIdsByStationName('선릉'), [])).toEqual(['2', '수인분당선']);
  });

  it('강남 (bundle) → 2호선 + 신분당선, even when mapCache meta only knows 2호선', () => {
    expect(buildStationHeaderLines('2', getLocalLineIdsByStationName('강남'), ['2'])).toEqual(['2', '신분당선']);
  });

  it('single-line station yields one line', () => {
    expect(buildStationHeaderLines('2', getLocalLineIdsByStationName('역삼'), [])).toEqual(['2']);
  });

  it('puts the route line first, then bundle order', () => {
    expect(buildStationHeaderLines('수인분당선', ['2', '수인분당선'], [])).toEqual(['수인분당선', '2']);
    expect(buildStationHeaderLines('1075', ['2', '수인분당선'], [])).toEqual(['수인분당선', '2']);
  });

  it('dedupes after normalization', () => {
    expect(buildStationHeaderLines('2', ['2', '수인분당선', '분당', '02호선'], [])).toEqual(['2', '수인분당선']);
  });

  it('falls back to mapCache meta only when the bundle has no match', () => {
    expect(buildStationHeaderLines('2', [], ['2', '분당'])).toEqual(['2', '수인분당선']);
    expect(buildStationHeaderLines('2', ['2'], ['2', '분당'])).toEqual(['2']);
  });

  it('keeps the route line when neither source knows the station', () => {
    expect(buildStationHeaderLines('7', [], [])).toEqual(['7']);
  });

  // K2: LineBadge가 그리지 못하는 노선 id(라벨 미등록)는 빈 탭이 되므로 제외한다.
  it('drops lines LineBadge cannot label, but always keeps the route line', () => {
    expect(buildStationHeaderLines('2', ['2', '미등록선'], [])).toEqual(['2']);
    expect(buildStationHeaderLines('미등록선', ['2', '미등록선'], [])).toEqual(['미등록선', '2']);
  });
});
