/**
 * 번들 역 데이터(seoulStations.json)가 내보내는 모든 노선 id에 LineBadge 라벨이 있어야 한다.
 * 라벨이 없으면 StationDetail 환승 탭에서 해당 노선이 빠지고 빈 배지가 남는다.
 */
import seoulStationsData from '@/data/seoulStations.json';
import { hasLineBadge } from '../LineBadge';

// stationsDataService.convertLineNumToLineId 와 동일한 변환
const toLineId = (lineNum: string): string => {
  const match = lineNum.match(/^0?(\d+)호선$/);
  if (match?.[1]) return match[1];
  return lineNum.replace('호선', '');
};

const bundleLineIds = Array.from(
  new Set(
    (seoulStationsData as { DATA: { line_num: string }[] }).DATA.map((r) => toLineId(r.line_num)),
  ),
);

describe('LineBadge covers every bundled line id', () => {
  it('enumerates bundle line ids', () => {
    expect(bundleLineIds.length).toBeGreaterThan(20);
  });

  it.each(bundleLineIds)('hasLineBadge(%s) is true', (id) => {
    expect(hasLineBadge(id)).toBe(true);
  });
});
