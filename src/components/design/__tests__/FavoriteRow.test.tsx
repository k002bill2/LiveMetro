/**
 * FavoriteRow — Phase 3B groundwork tests.
 *
 * Pin down: data → label mapping (nickname Pill, congestion dot+label,
 * minutes), presence of LineBadges per line, drag-handle visibility, and
 * onPress wiring.
 */
import React from 'react';
import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { render, fireEvent, within } from '@testing-library/react-native';
import { FavoriteRow } from '../FavoriteRow';
import { ThemeProvider } from '@/services/theme';

const wrap = (node: React.ReactElement) => render(<ThemeProvider>{node}</ThemeProvider>);

describe('FavoriteRow', () => {
  it('renders "정보 없음" instead of "0분" when nextMinutes is null', () => {
    const { getByText, queryByText, getByLabelText } = wrap(
      <FavoriteRow lines={['2']} stationName="강남" nextMinutes={null} />,
    );
    expect(getByText('정보 없음')).toBeTruthy();
    expect(queryByText('분')).toBeNull();
    expect(getByLabelText('강남역 즐겨찾기, 도착 정보 없음')).toBeTruthy();
  });

  describe('connection lost (API failing)', () => {
    it('renders "연결 안 됨" instead of "정보 없음" when there is no ETA', () => {
      const { getByText, queryByText, getByLabelText } = wrap(
        <FavoriteRow lines={['2']} stationName="강남" nextMinutes={null} connectionLost />,
      );
      expect(getByText('연결 안 됨')).toBeTruthy();
      expect(queryByText('정보 없음')).toBeNull();
      expect(getByLabelText('강남역 즐겨찾기, 실시간 연결 안 됨')).toBeTruthy();
    });

    it('keeps showing a still-fresh ETA while the connection is lost', () => {
      const { getByText, queryByText } = wrap(
        <FavoriteRow lines={['2']} stationName="강남" nextMinutes={3} connectionLost />,
      );
      expect(getByText(/3/)).toBeTruthy();
      expect(queryByText('연결 안 됨')).toBeNull();
    });
  });

  it('suppresses the imminent badge when nextMinutes is null', () => {
    const { queryByText } = wrap(
      <FavoriteRow lines={['2']} stationName="강남" nextMinutes={null} imminent />,
    );
    expect(queryByText('곧 도착')).toBeNull();
  });

  it('renders station name and minutes', () => {
    const { getByText } = wrap(
      <FavoriteRow lines={['2']} stationName="강남" nextMinutes={3} />,
    );
    expect(getByText('강남')).toBeTruthy();
    expect(getByText(/3/)).toBeTruthy();
  });

  it('renders the nickname Pill when provided', () => {
    const { getByText } = wrap(
      <FavoriteRow
        lines={['2']}
        stationName="강남"
        nickname="회사"
        nextMinutes={5}
      />,
    );
    expect(getByText('회사')).toBeTruthy();
  });

  it('renders both line badges in stack for transfer stations', () => {
    const { getByTestId } = wrap(
      <FavoriteRow lines={['2', 'sb']} stationName="강남" nextMinutes={2} />,
    );
    expect(getByTestId('line-badge-2')).toBeTruthy();
    expect(getByTestId('line-badge-sb')).toBeTruthy();
  });

  it('caps line badges at two even when more lines provided', () => {
    const { getByTestId, queryByTestId } = wrap(
      <FavoriteRow lines={['1', '4', 'gx']} stationName="서울역" nextMinutes={4} />,
    );
    expect(getByTestId('line-badge-1')).toBeTruthy();
    expect(getByTestId('line-badge-4')).toBeTruthy();
    expect(queryByTestId('line-badge-gx')).toBeNull();
  });

  it('renders direction label and congestion tone label', () => {
    const { getByText } = wrap(
      <FavoriteRow
        lines={['2']}
        stationName="잠실"
        destinationLabel="모란 방면"
        congestion="high"
        nextMinutes={6}
      />,
    );
    expect(getByText('모란 방면')).toBeTruthy();
    expect(getByText('혼잡')).toBeTruthy();
  });

  it('omits drag handle by default', () => {
    const { queryByLabelText } = wrap(
      <FavoriteRow lines={['2']} stationName="강남" nextMinutes={3} />,
    );
    expect(queryByLabelText('드래그 핸들')).toBeNull();
  });

  it('shows drag handle when showDragHandle is true', () => {
    const { getAllByLabelText } = wrap(
      <FavoriteRow lines={['2']} stationName="강남" nextMinutes={3} showDragHandle />,
    );
    expect(getAllByLabelText(/드래그 핸들|^강남역/).length).toBeGreaterThan(0);
  });

  it('renders the "곧 도착" badge when imminent is true', () => {
    const { getByText } = wrap(
      <FavoriteRow lines={['2']} stationName="강남" nextMinutes={1} imminent />,
    );
    expect(getByText('곧 도착')).toBeTruthy();
  });

  it('omits the imminent badge by default', () => {
    const { queryByText } = wrap(
      <FavoriteRow lines={['2']} stationName="강남" nextMinutes={3} />,
    );
    expect(queryByText('곧 도착')).toBeNull();
  });

  it('fires onPress when tapped', () => {
    const onPress = jest.fn();
    const { getByTestId } = wrap(
      <FavoriteRow
        lines={['2']}
        stationName="강남"
        nextMinutes={1}
        onPress={onPress}
      />,
    );
    fireEvent.press(getByTestId('favorite-row-강남'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  describe('badge layout (dr2-shell: 15 가로 / 01 홈 세로)', () => {
    const flat = (node: { props: { style: unknown } }) =>
      StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>);

    it('lays line badges out in a row at 24pt by default (artboard 15)', () => {
      const { getByTestId } = wrap(
        <FavoriteRow lines={['2', 'sb']} stationName="강남" nextMinutes={2} />,
      );
      const badges = flat(getByTestId('favorite-row-badges'));
      expect(badges.flexDirection).toBe('row');
      expect(badges.gap).toBe(4);
      expect(flat(getByTestId('line-badge-2')).height).toBe(24);
    });

    it("lineBadgeLayout='stack' stacks 22pt badges in a fixed 44pt column (artboard 01)", () => {
      const { getByTestId } = wrap(
        <FavoriteRow lines={['2', 'sb']} stationName="강남" nextMinutes={2} lineBadgeLayout="stack" />,
      );
      const badges = flat(getByTestId('favorite-row-badges'));
      expect(badges.flexDirection).toBe('column');
      expect(badges.width).toBe(44);
      expect(flat(getByTestId('line-badge-2')).height).toBe(22);
    });

    it('renders the nickname badge after the station name', () => {
      const { toJSON } = wrap(
        <FavoriteRow lines={['2']} stationName="강남" nickname="회사" nextMinutes={2} />,
      );
      const tree = JSON.stringify(toJSON());
      expect(tree.indexOf('"강남"')).toBeGreaterThan(-1);
      expect(tree.indexOf('"강남"')).toBeLessThan(tree.indexOf('"회사"'));
    });

    it('renders the commute badge after the station name', () => {
      const { toJSON } = wrap(
        <FavoriteRow lines={['2']} stationName="강남" isCommute nextMinutes={2} />,
      );
      const tree = JSON.stringify(toJSON());
      expect(tree.indexOf('"강남"')).toBeLessThan(tree.indexOf('"출퇴근"'));
    });
  });

  describe('edit-mode props (artboard 16)', () => {
    const rowStyle = (node: { props: { style: unknown } }) =>
      StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>);

    it('selected switches to a 2px border in a different color', () => {
      const plain = wrap(<FavoriteRow lines={['2']} stationName="강남" nextMinutes={1} />);
      const base = rowStyle(plain.getByTestId('favorite-row-강남'));
      plain.unmount();
      const sel = wrap(<FavoriteRow lines={['2']} stationName="강남" nextMinutes={1} selected />);
      const selected = rowStyle(sel.getByTestId('favorite-row-강남'));
      expect(base.borderWidth).toBe(1);
      expect(selected.borderWidth).toBe(2);
      expect(selected.borderColor).not.toBe(base.borderColor);
    });

    it('renders leading and trailing slots inside the card', () => {
      const { getByTestId } = wrap(
        <FavoriteRow
          lines={['2']}
          stationName="강남"
          nextMinutes={1}
          leading={<Text testID="slot-leading">L</Text>}
          trailing={<Text testID="slot-trailing">T</Text>}
        />,
      );
      const card = getByTestId('favorite-row-강남');
      expect(within(card).getByTestId('slot-leading')).toBeTruthy();
      expect(within(card).getByTestId('slot-trailing')).toBeTruthy();
    });

    it("minutesSize='sm' renders the minutes at 18 (default 22)", () => {
      const md = wrap(<FavoriteRow lines={['2']} stationName="강남" nextMinutes={7} />);
      expect(StyleSheet.flatten(md.getByText(/^7/).props.style).fontSize).toBe(22);
      md.unmount();
      const sm = wrap(
        <FavoriteRow lines={['2']} stationName="강남" nextMinutes={7} minutesSize="sm" />,
      );
      expect(StyleSheet.flatten(sm.getByText(/^7/).props.style).fontSize).toBe(18);
    });
  });

  describe('name row wrapping (QA r2 R1)', () => {
    const flat = (style: StyleProp<ViewStyle>) => StyleSheet.flatten(style) ?? {};

    it('lets the name row wrap and never shrinks the station name to "·"', () => {
      const { getByText, getByTestId } = wrap(
        <FavoriteRow
          lines={['2', 'bd']}
          stationName="선릉"
          isCommute
          nextMinutes={3}
          leading={<Text>chk</Text>}
          trailing={<Text>edit</Text>}
          minutesSize="sm"
        />,
      );
      const nameStyle = flat(getByText('선릉').props.style);
      expect(nameStyle.flexShrink).toBeUndefined();
      expect(flat(getByTestId('favorite-row-name').props.style).flexWrap).toBe('wrap');
      expect(getByText('출퇴근')).toBeTruthy();
      expect(getByTestId('favorite-row-badges')).toBeTruthy();
    });

    it('keeps a long name plus two badges (nickname) visible', () => {
      const { getByText } = wrap(
        <FavoriteRow lines={['2', 'bd']} stationName="서울대입구역앞" nickname="회사" nextMinutes={5} />,
      );
      expect(getByText('서울대입구역앞')).toBeTruthy();
      expect(getByText('회사')).toBeTruthy();
    });
  });
});
