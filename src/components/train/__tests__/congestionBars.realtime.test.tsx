/**
 * ArrivalCard · SelectableTrainCard — realtime per-car bars (SPEC §4·§6·§8).
 * Bars come from the S7388 fixture (7호선, 8량, 6·8호차 rate 0).
 */
import React from 'react';
import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { ArrivalCard } from '@/components/station/ArrivalCard';
import { SelectableTrainCard } from '@/components/train/SelectableTrainCard';
import { toCarBars, formatCongestionSource, carBarValueText, CAR_VALUE_TEXT_SCALE_CAP } from '@/utils/congestionDisplay';
import { recommendCar } from '@/utils/carRecommendation';
import { parseCongestionResponse } from '@/services/api/seoulMetroCongestionApi';
import { toTrainCongestionSummary } from '@/services/congestion/realtimeCongestionService';
import line7 from '@/services/api/__tests__/__fixtures__/congestion/line7.json';
import { CongestionLevel } from '@/models/congestion';

jest.mock('@/services/theme/themeContext', () => ({
  useTheme: jest.fn(() => ({ isDark: false })),
}));

jest.mock('@/components/design', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    LineBadge: ({ line }: { line: string }) => <Text>{`line-${line}`}</Text>,
    Pill: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>,
    congFromPct: (pct: number): string =>
      pct < 45 ? 'low' : pct < 70 ? 'mid' : pct < 88 ? 'high' : 'vhigh',
    CONG_TONE: {
      low: { color: '#00BF40', label: '여유' },
      mid: { color: '#FFB400', label: '보통' },
      high: { color: '#FF7A1A', label: '혼잡' },
      vhigh: { color: '#FF4242', label: '매우혼잡' },
    },
  };
});

const summary = (() => {
  const train = (parseCongestionResponse(line7, '7') ?? []).find((t) => t.trainNo === '7388');
  const s = train ? toTrainCongestionSummary(train, 'up') : null;
  if (!s) throw new Error('fixture S7388 missing');
  return { ...s, lastUpdated: new Date('2026-12-18T15:18:40.000Z') };
})();
const bars = toCarBars(summary.cars);
const caption = formatCongestionSource(summary);

type StyledNode = { props: { style?: StyleProp<ViewStyle> } };
type Searchable = { findAll: (p: (n: StyledNode) => boolean) => StyledNode[] };
/** Fill views stretched to the whole track (the old 정보 없음 look). */
const fullFills = (column: Searchable): StyledNode[] =>
  column.findAll((n: StyledNode) => StyleSheet.flatten(n.props.style)?.height === '100%');

const tenCarBars = toCarBars(
  Array.from({ length: 10 }, (_, i) => ({
    carNumber: i + 1,
    congestionLevel: i === 3 ? CongestionLevel.CROWDED : CongestionLevel.LOW,
    reportCount: 0,
    lastUpdated: new Date('2026-12-18T15:18:40.000Z'),
    rate: i === 3 ? 145 : 12,
  }))
);

describe('ArrivalCard — realtime bars', () => {
  const renderCard = () =>
    render(
      <ArrivalCard
        line="7"
        destination="장암"
        minutes={2}
        seconds={0}
        isFirst
        carBars={bars}
        congestionCaption={caption}
        testID="a"
      />
    );

  it('7호선 → 8 bars, no 9·10호차 (SPEC §8-1)', () => {
    const { getAllByRole, queryByTestId } = renderCard();
    expect(getAllByRole('button')).toHaveLength(8);
    expect(queryByTestId('a-car-bar-9')).toBeNull();
  });

  it('labels bars "{n}호차 {등급} {rate}%" and unknown cars 정보 없음 (SPEC §6·§8-7)', () => {
    const { getByLabelText } = renderCard();
    expect(getByLabelText('4호차 여유 48%')).toBeTruthy();
    expect(getByLabelText('6호차 혼잡도 정보 없음')).toBeTruthy();
    expect(getByLabelText('8호차 혼잡도 정보 없음')).toBeTruthy();
  });

  it('colors by API grade: 47.78% · 등급1 → 여유 tone (SPEC §8-3)', () => {
    const { getByTestId } = renderCard();
    const fill = getByTestId('a-car-bar-4').findAll(
      (n: { props: { style?: StyleProp<ViewStyle> } }) =>
        StyleSheet.flatten(n.props.style)?.backgroundColor === '#00BF40'
    );
    expect(fill.length).toBeGreaterThan(0);
  });

  it('shows measured values as bare numbers and "–" under bars (SPEC §11 ①, D1)', () => {
    const { getByText, getAllByText, queryByText } = renderCard();
    expect(getByText('48')).toBeTruthy();
    expect(queryByText('48%')).toBeNull();
    expect(getAllByText('–')).toHaveLength(2);
  });

  it('renders 정보 없음 cars as an empty track, not a full grey fill (D6)', () => {
    const { getByTestId } = renderCard();
    expect(fullFills(getByTestId('a-car-bar-6'))).toHaveLength(0);
  });

  it('renders the source caption in KST', () => {
    const { getByTestId } = renderCard();
    expect(getByTestId('a-congestion-source')).toHaveTextContent(
      '00:18 기준 · 서울교통공사 실시간 · 단위 %'
    );
  });
});

describe('칸 값 Text 글자 확대 상한 (P2-a)', () => {
  const valueNodes = (root: ReturnType<typeof render>, text: string) =>
    root.UNSAFE_getAllByType(Text).filter((n) => n.props.children === text);

  it('ArrivalCard 값 Text: maxFontSizeMultiplier = 공유 상수', () => {
    const r = render(
      <ArrivalCard line="7" destination="장암" minutes={2} seconds={0} isFirst carBars={bars} testID="a" />
    );
    const nodes = valueNodes(r, carBarValueText(bars[0] as never));
    expect(nodes.length).toBeGreaterThan(0);
    nodes.forEach((n) => expect(n.props.maxFontSizeMultiplier).toBe(CAR_VALUE_TEXT_SCALE_CAP));
  });

  it('SelectableTrainCard 값 Text: maxFontSizeMultiplier = 공유 상수', () => {
    const r = render(
      <SelectableTrainCard
        line="7"
        destination="장암"
        minutes={2}
        seconds={0}
        selected
        onSelect={jest.fn()}
        carBars={tenCarBars}
        testID="s"
      />
    );
    const nodes = valueNodes(r, carBarValueText(tenCarBars[3] as never));
    expect(nodes.length).toBeGreaterThan(0);
    nodes.forEach((n) => expect(n.props.maxFontSizeMultiplier).toBe(CAR_VALUE_TEXT_SCALE_CAP));
  });
});

describe('ArrivalCard — crowd fallback tooltip (D3)', () => {
  it('long-press tooltip shows the grade name without a fake %', () => {
    const crowdBars = toCarBars([
      { carNumber: 1, congestionLevel: CongestionLevel.LOW, reportCount: 3, lastUpdated: new Date() },
    ]);
    const { getByTestId } = render(
      <ArrivalCard line="3" destination="오금" minutes={2} seconds={0} isFirst carBars={crowdBars} testID="f" />
    );
    fireEvent(getByTestId('f-car-bar-1'), 'longPress');
    const tip = getByTestId('f-car-tooltip');
    expect(tip).toHaveTextContent('1호차 · 여유 · 이용자 제보');
    expect(tip).not.toHaveTextContent(/%/);
  });
});

describe('SelectableTrainCard — realtime bars', () => {
  it('recommends car 3 with ★ label, excludes 0% cars', () => {
    const rec = recommendCar(summary.cars, { realtime: true })?.carNumber ?? null;
    const { getByLabelText, getByText } = render(
      <SelectableTrainCard
        line="7"
        destination="장암"
        minutes={2}
        seconds={0}
        selected
        onSelect={jest.fn()}
        carBars={bars}
        recommendedCar={rec}
        congestionCaption={caption}
        testID="s"
      />
    );
    expect(rec).toBe(3);
    expect(getByText('3번 칸이 가장 여유로워요')).toBeTruthy();
    expect(getByLabelText('3호차, 추천 칸, 여유 11%, 선택하려면 두 번 탭')).toBeTruthy();
    expect(getByLabelText('6호차 혼잡도 정보 없음')).toBeTruthy();
  });

  it('10량: every car value is a bare number incl. 145, 정보 없음 = empty track (D1·D6)', () => {
    const { getByText, getAllByText, getByTestId } = render(
      <SelectableTrainCard
        line="2"
        destination="성수"
        minutes={2}
        seconds={0}
        selected
        onSelect={jest.fn()}
        carBars={[...tenCarBars.slice(0, 9), { carNumber: 10, percent: null, tone: null }]}
        testID="s"
      />
    );
    expect(getByText('145')).toBeTruthy();
    expect(getAllByText('12')).toHaveLength(8);
    expect(fullFills(getByTestId('s-car-10'))).toHaveLength(0);
  });

  it('D3: crowd fallback shows grade names, recommended label without %', () => {
    const crowdBars = toCarBars([
      { carNumber: 1, congestionLevel: CongestionLevel.CROWDED, reportCount: 3, lastUpdated: new Date() },
      { carNumber: 2, congestionLevel: CongestionLevel.LOW, reportCount: 3, lastUpdated: new Date() },
    ]);
    const { getByText, getByLabelText, queryByText } = render(
      <SelectableTrainCard
        line="3"
        destination="오금"
        minutes={2}
        seconds={0}
        selected
        onSelect={jest.fn()}
        carBars={crowdBars}
        recommendedCar={2}
        testID="s"
      />
    );
    expect(getByText('매우 혼잡')).toBeTruthy();
    expect(queryByText('95')).toBeNull();
    expect(getByLabelText('1호차 매우 혼잡(이용자 제보)')).toBeTruthy();
    expect(getByLabelText('2호차, 추천 칸, 여유(이용자 제보), 선택하려면 두 번 탭')).toBeTruthy();
  });

  it('hides the empty row when showEmptyCongestion is false (unsupported line / loading)', () => {
    const { queryByTestId } = render(
      <SelectableTrainCard
        line="8"
        destination="모란"
        minutes={2}
        seconds={0}
        selected
        onSelect={jest.fn()}
        showEmptyCongestion={false}
        testID="s"
      />
    );
    expect(queryByTestId('s-congestion-empty')).toBeNull();
    expect(queryByTestId('s-congestion')).toBeNull();
  });
});
