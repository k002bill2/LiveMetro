/**
 * Phase 2 design components — hero card, top bar, quick actions.
 *
 * These are presentational, so the tests pin down: data → label mapping,
 * accessibility labels, and structural rendering.
 */
import React from 'react';
import { Search, Map, Megaphone, FileText, Bell } from 'lucide-react-native';
import { Pressable, StyleSheet, Text } from 'react-native';
import { render, fireEvent, renderHook } from '@testing-library/react-native';
import { MLHeroCard, MLHeroCardPlaceholder } from '../MLHeroCard';
import { HomeTopBar } from '../HomeTopBar';
import { QuickActionsGrid } from '../QuickActionsGrid';
import { ThemeProvider, useSemanticTokens } from '@/services/theme';

// expo-linear-gradient → simple View in tests
jest.mock('expo-linear-gradient', () => {
  const ReactRef = require('react');
  const { View } = require('react-native');
  const MockGradient = (props: { children?: unknown; style?: unknown; testID?: string }) =>
    ReactRef.createElement(View, props, props.children as React.ReactNode);
  return { LinearGradient: MockGradient };
});

const wrap = (node: React.ReactElement) => render(<ThemeProvider>{node}</ThemeProvider>);

describe('MLHeroCard', () => {
  it('renders predicted minutes and route line', () => {
    const { getByText } = wrap(
      <MLHeroCard origin="홍대입구" destination="강남" predictedMinutes={28} />,
    );
    expect(getByText('28')).toBeTruthy();
    expect(getByText('홍대입구 → 강남')).toBeTruthy();
  });

  it('truncates float-noisy predictedMinutes for display (75.7999… → 75)', () => {
    // 회귀 가드: ML 예측 평균/합산의 부동소수점 꼬리가 UI에 그대로 노출되던
    // 버그(2026-06-01 홈 스크린샷). 표시는 절삭(버림)된 정수여야 한다.
    const { getByText, queryByText } = wrap(
      <MLHeroCard predictedMinutes={75.7999999999997} />,
    );
    expect(getByText('75')).toBeTruthy();
    expect(queryByText('75.7999999999997')).toBeNull();
  });

  it('shows "N분 빠름" trend pill when delta is negative (artboard 01)', () => {
    const { getByText } = wrap(<MLHeroCard predictedMinutes={28} deltaMinutes={-3} />);
    expect(getByText('평소보다 3분 빠름')).toBeTruthy();
  });

  it('shows "N분 느림" trend pill when delta is positive', () => {
    const { getByText } = wrap(<MLHeroCard predictedMinutes={32} deltaMinutes={2} />);
    expect(getByText('평소보다 2분 느림')).toBeTruthy();
  });

  it('keeps the "평소와 비슷" label when delta is 0', () => {
    const { getByText } = wrap(<MLHeroCard predictedMinutes={28} deltaMinutes={0} />);
    expect(getByText('평소와 비슷')).toBeTruthy();
  });

  it('omits trend pill when delta is undefined', () => {
    const { queryByText } = wrap(<MLHeroCard predictedMinutes={28} />);
    expect(queryByText(/평소/)).toBeNull();
  });

  it('renders confidence in the tag row, apart from the arrival subtext (artboard 01)', () => {
    const { getByText, getByTestId } = wrap(
      <MLHeroCard
        predictedMinutes={28}
        confidence={0.87}
        arrivalTime="9:00"
        departureTime="8:32"
      />,
    );
    expect(getByText('8:32 출발 시 9:00 도착')).toBeTruthy();
    expect(getByTestId('ml-hero-confidence')).toHaveTextContent('신뢰도 87%');
  });

  it('omits the confidence label when confidence is not provided', () => {
    const { queryByTestId } = wrap(<MLHeroCard predictedMinutes={28} arrivalTime="9:00" />);
    expect(queryByTestId('ml-hero-confidence')).toBeNull();
  });

  it('says "도착 예정" (never "지금 출발하면") when no departure is known', () => {
    const { getByText, queryByText } = wrap(
      <MLHeroCard predictedMinutes={28} confidence={0.87} arrivalTime="9:00" />,
    );
    expect(getByText('9:00 도착 예정')).toBeTruthy();
    expect(queryByText(/지금 출발하면/)).toBeNull();
  });

  it('renders the footer inside the card below a divider (artboard 01)', () => {
    const { getByTestId } = wrap(
      <MLHeroCard predictedMinutes={28} footer={<Text testID="hero-footer-child">버튼</Text>} />,
    );
    const footer = getByTestId('ml-hero-footer');
    expect(footer).toContainElement(getByTestId('hero-footer-child'));
    expect(getByTestId('ml-hero-card-surface')).toContainElement(footer);
    expect(footer).toHaveStyle({ borderTopWidth: 1 });
  });

  it('keeps footer buttons pressable on their own, without firing the card onPress', () => {
    const onCard = jest.fn();
    const onFooter = jest.fn();
    const { getByTestId } = wrap(
      <MLHeroCard
        predictedMinutes={28}
        onPress={onCard}
        footer={<Pressable testID="hero-footer-btn" accessibilityRole="button" accessibilityLabel="x" onPress={onFooter} />}
      />,
    );
    fireEvent.press(getByTestId('hero-footer-btn'));
    expect(onFooter).toHaveBeenCalledTimes(1);
    expect(onCard).not.toHaveBeenCalled();
  });

  it('renders no footer container when the footer prop is absent', () => {
    const { queryByTestId } = wrap(<MLHeroCard predictedMinutes={28} />);
    expect(queryByTestId('ml-hero-footer')).toBeNull();
  });

  it('labels the card and placeholder without claiming ML', () => {
    const card = wrap(<MLHeroCard predictedMinutes={28} />);
    expect(card.getByText('출퇴근 예측')).toBeTruthy();
    expect(card.getByLabelText('출퇴근 예측 28분')).toBeTruthy();

    const placeholder = wrap(<MLHeroCardPlaceholder />);
    expect(placeholder.getByText('출퇴근 예측')).toBeTruthy();
    expect(placeholder.getByText('경로를 설정하면 예상 소요 시간과 도착 시각을 알려드려요')).toBeTruthy();
  });

  it('uses the tagLabel prop for both the tag and the accessibility label', () => {
    const card = wrap(<MLHeroCard predictedMinutes={28} tagLabel="경로 기준 예상" />);
    expect(card.getByText('경로 기준 예상')).toBeTruthy();
    expect(card.getByLabelText('경로 기준 예상 28분')).toBeTruthy();
    expect(card.queryByText('출퇴근 예측')).toBeNull();
  });

  it('fires onPress when tapped', () => {
    const onPress = jest.fn();
    const { getByTestId } = wrap(<MLHeroCard predictedMinutes={28} onPress={onPress} />);
    fireEvent.press(getByTestId('ml-hero-card'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  describe('route area (디자인 01·D안)', () => {
    const direct = {
      legs: [{ lineId: '2', fromStationName: '홍대입구', toStationName: '강남', stationCount: 8, minutes: 18 }],
      transferCount: 0,
      stationCount: 8,
      fareKrw: 1500,
    };
    const transfer = {
      legs: [
        { lineId: '2', fromStationName: '홍대입구', toStationName: '교대', stationCount: 12, minutes: 24 },
        { lineId: '3', fromStationName: '교대', toStationName: '양재', stationCount: 1, minutes: 2 },
      ],
      transferCount: 1,
      stationCount: 13,
      fareKrw: 1900,
    };

    it('renders the node-style row (not JourneyStrip) for a 0-transfer route', () => {
      const { getByTestId, queryByTestId, queryByText, getAllByText, getByText } = wrap(
        <MLHeroCard origin="홍대입구" destination="강남" predictedMinutes={28} route={direct} />,
      );
      expect(getByTestId('route-direct')).toBeTruthy();
      expect(getAllByText('홍대입구').length).toBeGreaterThan(0);
      expect(getByText('2호선')).toBeTruthy();
      expect(getByText('환승 없음')).toBeTruthy();
      expect(getByText('8개 역 ・ 18분')).toBeTruthy();
      expect(queryByTestId('ml-hero-journey-strip')).toBeNull();
      expect(queryByTestId('route-summary')).toBeNull();
      expect(queryByText('홍대입구 → 강남')).toBeNull();
    });

    it('falls back to JourneyStrip for a direct route without endpoint names', () => {
      const { getByTestId, queryByTestId } = wrap(<MLHeroCard predictedMinutes={28} route={direct} />);
      expect(getByTestId('ml-hero-journey-strip')).toBeTruthy();
      expect(queryByTestId('route-direct')).toBeNull();
    });

    it('「경로 변경」 link calls onPressEditRoute only when a route area renders', () => {
      const onEdit = jest.fn();
      const { getByTestId, queryByTestId, rerender } = wrap(
        <MLHeroCard origin="홍대입구" destination="강남" predictedMinutes={28} route={direct} onPressEditRoute={onEdit} />,
      );
      const link = getByTestId('ml-hero-edit-route');
      expect(link.props.accessibilityRole).toBe('link');
      expect(link.props.accessibilityLabel).toBe('경로 변경');
      fireEvent.press(link);
      expect(onEdit).toHaveBeenCalledTimes(1);
      rerender(<ThemeProvider><MLHeroCard predictedMinutes={28} onPressEditRoute={onEdit} /></ThemeProvider>);
      expect(queryByTestId('ml-hero-edit-route')).toBeNull();
    });

    it('reserves the inline 「경로 변경」 width on the subtext so they never overlap', () => {
      const props = {
        origin: '홍대입구',
        destination: '강남',
        predictedMinutes: 28,
        route: direct,
        departureTime: '18:30',
        arrivalTime: '19:53',
      };
      const { getByTestId, getByText } = wrap(<MLHeroCard {...props} onPressEditRoute={jest.fn()} />);
      fireEvent(getByTestId('ml-hero-edit-route'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 80, height: 24 } },
      });
      const style = StyleSheet.flatten(getByText(/18:30 출발 시 19:53 도착/).props.style);
      expect(style.paddingRight).toBeGreaterThanOrEqual(80);
      expect(style.fontSize).toBeGreaterThanOrEqual(13);
    });

    it('leaves the subtext untouched when there is no edit link', () => {
      const { getByText } = wrap(
        <MLHeroCard predictedMinutes={28} route={direct} departureTime="18:30" arrivalTime="19:53" />,
      );
      const style = StyleSheet.flatten(getByText(/18:30 출발 시 19:53 도착/).props.style);
      expect(style.paddingRight).toBeUndefined();
    });

    it('renders the D summary + transfer bar for a route with transfers', () => {
      const { getByTestId, queryByTestId, queryByText } = wrap(
        <MLHeroCard origin="홍대입구" destination="양재" predictedMinutes={30} route={transfer} />,
      );
      expect(getByTestId('route-summary')).toBeTruthy();
      expect(getByTestId('route-summary-toggle')).toHaveTextContent(/환승 1회 ・ 교대/);
      expect(queryByTestId('ml-hero-journey-strip')).toBeNull();
      expect(queryByText('홍대입구 → 양재')).toBeNull();
    });

    it('renders the 3 stats inside the card', () => {
      const { getByTestId } = wrap(<MLHeroCard predictedMinutes={30} route={transfer} />);
      const stats = getByTestId('ml-hero-stats');
      expect(stats).toHaveTextContent(/1회환승/);
      expect(stats).toHaveTextContent(/13개 역이동/);
      expect(stats).toHaveTextContent(/1,900원요금/);
      expect(getByTestId('ml-hero-card-surface')).toContainElement(stats);
    });

    it('pressing the transfer bar toggles the timeline without firing the card onPress', () => {
      const onCard = jest.fn();
      const { getByTestId, queryByTestId } = wrap(
        <MLHeroCard origin="홍대입구" destination="양재" predictedMinutes={30} route={transfer} onPress={onCard} />,
      );
      fireEvent.press(getByTestId('route-summary-toggle'));
      expect(getByTestId('route-timeline')).toBeTruthy();
      expect(onCard).not.toHaveBeenCalled();
      fireEvent.press(getByTestId('route-summary-toggle'));
      expect(queryByTestId('route-timeline')).toBeNull();
    });

    it('moves the divider from the footer to the stats when stats render', () => {
      const { getByTestId } = wrap(
        <MLHeroCard predictedMinutes={30} route={transfer} footer={<Text>버튼</Text>} />,
      );
      expect(getByTestId('ml-hero-stats')).toHaveStyle({ borderTopWidth: 1 });
      expect(getByTestId('ml-hero-footer')).not.toHaveStyle({ borderTopWidth: 1 });
    });

    it('renders no route area or stats when route is absent', () => {
      const { queryByTestId } = wrap(<MLHeroCard predictedMinutes={30} />);
      expect(queryByTestId('route-summary')).toBeNull();
      expect(queryByTestId('ml-hero-journey-strip')).toBeNull();
      expect(queryByTestId('ml-hero-stats')).toBeNull();
    });
  });
});

describe('HomeTopBar', () => {
  it('renders greeting with user name', () => {
    const { getByText } = wrap(<HomeTopBar userName="지수" dateTime="오전 8:32" />);
    expect(getByText('안녕하세요, 지수님')).toBeTruthy();
    expect(getByText('오전 8:32')).toBeTruthy();
  });

  it('falls back to anonymous greeting when no name', () => {
    const { getByText } = wrap(<HomeTopBar />);
    expect(getByText('안녕하세요')).toBeTruthy();
  });

  it('shows unread dot when hasUnread is true', () => {
    const { getByTestId } = wrap(<HomeTopBar hasUnread />);
    expect(getByTestId('home-top-bar-unread-dot')).toBeTruthy();
  });

  it('hides unread dot by default', () => {
    const { queryByTestId } = wrap(<HomeTopBar />);
    expect(queryByTestId('home-top-bar-unread-dot')).toBeNull();
  });

  it('fires onBellPress when bell tapped', () => {
    const onBellPress = jest.fn();
    const { getByTestId } = wrap(<HomeTopBar onBellPress={onBellPress} />);
    fireEvent.press(getByTestId('home-top-bar-bell'));
    expect(onBellPress).toHaveBeenCalledTimes(1);
  });

  describe('bell button (no circular chrome)', () => {
    const bellStyle = (getByTestId: (id: string) => { props: { style: unknown } }): Record<string, unknown> => {
      const style = getByTestId('home-top-bar-bell').props.style as
        | ((s: { pressed: boolean }) => unknown)
        | unknown;
      const resolved = typeof style === 'function' ? style({ pressed: false }) : style;
      return StyleSheet.flatten(resolved as never) as Record<string, unknown>;
    };

    it('has no background / border, keeps 44x44 touch area', () => {
      const { getByTestId } = wrap(<HomeTopBar />);
      const s = bellStyle(getByTestId);
      expect(s.backgroundColor).toBeUndefined();
      expect(s.borderWidth).toBeUndefined();
      expect(s.borderColor).toBeUndefined();
      expect(s.width).toBe(44);
      expect(s.height).toBe(44);
    });

    it('renders a 24pt / stroke 2 bell icon', () => {
      const { UNSAFE_getByType } = wrap(<HomeTopBar />);
      const icon = UNSAFE_getByType(Bell);
      expect(icon.props.size).toBe(24);
      expect(icon.props.strokeWidth).toBe(2);
    });

    it('unread dot border matches the page background token', () => {
      const { result } = renderHook(() => useSemanticTokens(), { wrapper: ThemeProvider });
      const { getByTestId } = wrap(<HomeTopBar hasUnread />);
      const dot = StyleSheet.flatten(getByTestId('home-top-bar-unread-dot').props.style) as Record<string, unknown>;
      expect(dot.borderColor).toBe(result.current.bgSubtlePage);
    });
  });
});

describe('QuickActionsGrid', () => {
  const actions = [
    { id: 'route',  Icon: Search,    label: '경로검색' },
    { id: 'map',    Icon: Map,       label: '노선도' },
    { id: 'report', Icon: Megaphone, label: '제보' },
    { id: 'cert',   Icon: FileText,  label: '증명서' },
  ];

  it('renders all 4 action labels', () => {
    const { getByText } = wrap(<QuickActionsGrid actions={actions} />);
    expect(getByText('경로검색')).toBeTruthy();
    expect(getByText('노선도')).toBeTruthy();
    expect(getByText('제보')).toBeTruthy();
    expect(getByText('증명서')).toBeTruthy();
  });

  it('fires onPress for the tapped action only', () => {
    const handlers = actions.map(() => jest.fn());
    const wired = actions.map((a, i) => ({ ...a, onPress: handlers[i] }));
    const { getByTestId } = wrap(<QuickActionsGrid actions={wired} />);
    fireEvent.press(getByTestId('quick-action-map'));
    expect(handlers[1]).toHaveBeenCalledTimes(1);
    expect(handlers[0]).not.toHaveBeenCalled();
    expect(handlers[2]).not.toHaveBeenCalled();
  });
});
