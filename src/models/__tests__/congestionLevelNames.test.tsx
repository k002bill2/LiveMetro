/**
 * 혼잡 4단계 명칭 SSOT — 서울교통공사 기준(여유/보통/주의/혼잡).
 * 모든 표시 지점이 getCongestionLevelName 결과와 일치해야 한다.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { CongestionLevel, getCongestionLevelName } from '@/models/congestion';
import { WANTED_TOKENS } from '@/styles/modernTheme';
import { heatmapService } from '@/services/congestion/heatmapService';
import { HourlyCongestionChart } from '@/components/prediction/HourlyCongestionChart';
import { NearbyStationCard } from '@/components/design/NearbyStationCard';
import { carBarA11yLabel, recommendedCarA11yLabel, toCarBars } from '@/utils/congestionDisplay';

jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
  useTheme: () => ({ isDark: false }),
}));
jest.mock('react-native-svg', () => {
  const V = require('react-native').View;
  return { __esModule: true, default: V, Svg: V, Circle: V, Rect: V, Path: V, G: V, Text: V, Defs: V, LinearGradient: V, Stop: V };
});
jest.mock('lucide-react-native', () => {
  const V = require('react-native').View;
  const R = require('react');
  return new Proxy({}, { get: () => (p: Record<string, unknown>) => R.createElement(V, p) });
});

const LEVELS = [
  [CongestionLevel.LOW, 'low', '여유'],
  [CongestionLevel.MODERATE, 'mid', '보통'],
  [CongestionLevel.HIGH, 'high', '주의'],
  [CongestionLevel.CROWDED, 'vhigh', '혼잡'],
] as const;

describe('혼잡 4단계 명칭 통일', () => {
  it.each(LEVELS)('getCongestionLevelName(%s) = %s → %s', (level, _tone, name) => {
    expect(getCongestionLevelName(level)).toBe(name);
  });

  it.each(LEVELS)('modernTheme/heatmap 이 같은 명칭 (%s)', (level, tone) => {
    const name = getCongestionLevelName(level);
    expect(WANTED_TOKENS.congestion[tone].label).toBe(name);
    expect(heatmapService.getLevelText(level)).toBe(name);
  });

  it('HourlyCongestionChart 범례가 4단계 명칭과 일치', () => {
    const { getByText, queryByText } = render(
      <HourlyCongestionChart lineId="2" direction="잠실" currentTime={new Date('2026-05-12T08:30:00+09:00')} slots={LEVELS.map(([level], i) => ({ slotTime: `08:${String(i * 15).padStart(2, '0')}`, congestionPercent: 50, level }))} />
    );
    for (const [level] of LEVELS) expect(getByText(getCongestionLevelName(level))).toBeTruthy();
    expect(queryByText('매우혼잡')).toBeNull();
  });

  it.each(LEVELS)('NearbyStationCard 라벨 (%s)', (level, tone) => {
    const { getByText } = render(
      <NearbyStationCard
        stationName="강남"
        lineIds={['2']}
        distanceM={100}
        congestion={tone}
        nextArrival={{ lineId: '2', destination: '잠실', minutes: 2 }}
      />
    );
    expect(getByText(getCongestionLevelName(level))).toBeTruthy();
  });

  it('a11y 라벨이 새 명칭으로 나온다', () => {
    const bar = toCarBars([{ carNumber: 8, congestionLevel: CongestionLevel.MODERATE, rate: 105 } as never]).at(-1);
    expect(carBarA11yLabel(bar!)).toBe('8호차 보통 105%');
    const hi = toCarBars([{ carNumber: 3, congestionLevel: CongestionLevel.HIGH, rate: 140 } as never]).at(-1);
    expect(carBarA11yLabel(hi!)).toBe('3호차 주의 140%');
    const cr = toCarBars([{ carNumber: 4, congestionLevel: CongestionLevel.CROWDED, rate: 160 } as never]).at(-1);
    expect(recommendedCarA11yLabel(cr!)).toBe('4호차, 추천 칸, 혼잡 160%, 선택하려면 두 번 탭');
  });
});
