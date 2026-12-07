import { trainReachesAlight } from '@/services/route/trainReach';
import { LINE_STATIONS, STATIONS } from '@/utils/subwayMapData';

const idOf = (lineId: string, name: string): string => {
  for (const seg of LINE_STATIONS[lineId] ?? []) {
    const id = seg.find(s => STATIONS[s]?.name === name);
    if (id) return id;
  }
  throw new Error(`no ${name} on ${lineId}`);
};
const leg = (lineId: string, from: string, to: string) => ({
  lineId,
  boardStationId: idOf(lineId, from),
  alightStationId: idOf(lineId, to),
});

describe('trainReachesAlight', () => {
  const bundang = () => leg('bundang', '강남구청', '선릉');
  // 노선 데이터상 강남구청→선릉은 인천 방면(subarray 끝)이다.
  it('수인분당 강남구청→선릉: 인천행(방면명)과 단축 운행 수원·죽전행은 하차역을 지난다', () => {
    expect(trainReachesAlight(bundang(), '인천')).toBe(true);
    expect(trainReachesAlight(bundang(), '수원')).toBe(true);
    expect(trainReachesAlight(bundang(), '죽전')).toBe(true);
  });
  it('수인분당 강남구청→선릉: 반대 방향 왕십리·청량리행은 제외', () => {
    expect(trainReachesAlight(bundang(), '왕십리')).toBe(false);
    expect(trainReachesAlight(bundang(), '청량리')).toBe(false);
  });
  it('수인분당 선릉→강남구청(반대 여정): 왕십리 단축행·청량리행 유효, 인천행 제외', () => {
    const l = leg('bundang', '선릉', '강남구청');
    expect(trainReachesAlight(l, '왕십리')).toBe(true);
    expect(trainReachesAlight(l, '청량리')).toBe(true);
    expect(trainReachesAlight(l, '인천')).toBe(false);
  });
  it('하차역 자체가 종착인 열차는 유효', () => {
    expect(trainReachesAlight(bundang(), '선릉')).toBe(true);
  });
  it('7호선 단축 운행: 하차역 너머 종착은 유효, 하차역 전 종착은 제외', () => {
    const l = leg('7', '산곡', '강남구청');
    expect(trainReachesAlight(l, '장암')).toBe(true);
    expect(trainReachesAlight(l, '도봉산')).toBe(true);
    expect(trainReachesAlight(l, '온수')).toBe(false);
    expect(trainReachesAlight(l, '석남')).toBe(false);
  });
  it('경의중앙 분기: 하차역이 없는 다른 갈래 종착은 제외', () => {
    const segs = LINE_STATIONS.gyeongui ?? [];
    expect(segs.length).toBeGreaterThan(1);
    // 문산 쪽 갈래 하차 — 지평(다른 갈래 끝)행은 제외, 문산행은 유효.
    const l = leg('gyeongui', '공덕', '문산');
    expect(trainReachesAlight(l, '문산')).toBe(true);
    expect(trainReachesAlight(l, '지평')).toBe(false);
  });
  it('모르는 행선지·빈 문자열·모르는 노선은 제외(fail-closed)', () => {
    expect(trainReachesAlight(bundang(), '알수없음')).toBe(false);
    expect(trainReachesAlight(bundang(), '')).toBe(false);
    expect(trainReachesAlight({ lineId: 'nope', boardStationId: 'a', alightStationId: 'b' }, '왕십리')).toBe(false);
  });
});
