import { getLineName } from '@/models/route';
import { LINE_STATIONS } from '@/utils/subwayMapData';

describe('getLineName', () => {
  it.each(['1', '2', '3', '4', '5', '6', '7', '8', '9'])('%s호선 표기를 유지한다', (id) => {
    expect(getLineName(id)).toBe(`${id}호선`);
  });

  it.each([
    ['bundang', '수인분당선'],
    ['sinbundang', '신분당선'],
    ['airport', '공항철도'],
  ])('%s → %s', (id, name) => {
    expect(getLineName(id)).toBe(name);
  });

  it('경로 그래프의 어떤 노선도 내부 id로 보이지 않는다', () => {
    const leaked = Object.keys(LINE_STATIONS).filter((id) => /[a-z]/.test(getLineName(id)));
    expect(leaked).toEqual([]);
  });

  it('모르는 id는 호선을 붙이지 않고 그대로 돌려준다', () => {
    expect(getLineName('unknown')).toBe('unknown');
  });
});
