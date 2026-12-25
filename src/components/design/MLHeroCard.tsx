/**
 * MLHeroCard — hero card teasing the ML commute prediction.
 *
 * Mirrors the design handoff's HomeScreen ML hero (main.jsx lines 36–69):
 * a deep-blue gradient surface with a sparkles label, origin→destination
 * route, large minutes number, trend pill, and confidence subtext.
 *
 * Purely presentational — caller wires `useMLPrediction()` data to props.
 */
import React, { memo, useCallback, useState, type ReactNode } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { ArrowRight, ChevronRight, Sparkles, TrendingDown, TrendingUp } from 'lucide-react-native';
import { useSemanticTokens, useTheme } from '@/services/theme';
import { WANTED_TOKENS, typeStyle, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';
import { Pill } from './Pill';
import { JourneyStrip, type JourneyStripLeg } from './JourneyStrip';
import { RouteSummary } from './RouteSummary';
import { RouteDirect } from './RouteDirect';
import type { RouteDisplayLeg } from './RouteTimeline';
import { truncateMinutes } from '@/utils/dateUtils';

/**
 * Route facts shown inside the hero (디자인 01·D안). Structurally a subset of
 * `CommuteRouteSummary`, so callers can pass the hook result as-is.
 */
export interface MLHeroRoute {
  /** Per-line legs, origin → destination. */
  legs?: readonly RouteDisplayLeg[];
  transferCount?: number;
  stationCount?: number;
  fareKrw?: number;
}

interface MLHeroCardProps {
  /** 태그 문구 겸 접근성 라벨 머리말 — defaults to "출퇴근 예측" */
  tagLabel?: string;
  /** "홍대입구" → 출발역 표시명 */
  origin?: string;
  /** "강남" → 도착역 표시명 */
  destination?: string;
  /** Predicted commute minutes (display number) */
  predictedMinutes: number;
  /** Difference vs personal baseline (negative = faster than usual) */
  deltaMinutes?: number;
  /** Predicted arrival HH:mm — shown in subtext */
  arrivalTime?: string;
  /** Departure HH:mm the arrival is computed from — shown in subtext */
  departureTime?: string;
  /** Confidence 0–1 */
  confidence?: number;
  /** Tap handler — typically navigates to WeeklyPrediction */
  onPress?: () => void;
  /**
   * Optional action row rendered inside the card, below a lineSubtle divider
   * (artboard 01). Rendered outside the card's Pressable so its buttons stay
   * separate touch/accessibility targets. Absent → card renders as before.
   */
  footer?: ReactNode;
  /**
   * 「경로 변경 ›」 link shown above the route area (the home card is hidden
   * while the hero shows the route, so this keeps the entry point). Absent →
   * no link.
   */
  onPressEditRoute?: () => void;
  /**
   * Optional route facts. With legs: 환승 0회 → JourneyStrip, 환승 1회+ →
   * D안 요약 행 + 펼치기. With any of transfer/station/fare: 통계 3칸.
   * Absent → card renders as before.
   */
  route?: MLHeroRoute;
  style?: ViewStyle;
  testID?: string;
}

interface MLHeroCardPlaceholderProps {
  /** Heading text — defaults to "출퇴근 경로 설정" */
  title?: string;
  /** Body copy explaining what tapping does */
  message?: string;
  /** CTA button label — defaults to "지금 설정하기" */
  ctaLabel?: string;
  /** Tap handler — typically navigates to Onboarding */
  onPress?: () => void;
  style?: ViewStyle;
  testID?: string;
}

const formatDelta = (delta: number | undefined): { label: string; isFaster: boolean } | null => {
  if (typeof delta !== 'number' || Number.isNaN(delta)) return null;
  if (delta === 0) return { label: '평소와 비슷', isFaster: false };
  const isFaster = delta < 0;
  const abs = Math.abs(truncateMinutes(delta));
  return {
    label: isFaster ? `평소보다 ${abs}분 빠름` : `평소보다 ${abs}분 느림`,
    isFaster,
  };
};

/**
 * Theme-aware text colors for the in-card Pills. Pill backgrounds are fixed
 * tints, so each foreground is picked per theme to keep >= 4.5:1 for the 12pt
 * labels (measured: tag 7.3/6.2, faster 10.4/6.0, neutral 10.4/12.2).
 */
const usePillInk = (): { tagBg: string; tagFg: string; fasterFg: string; fasterIcon: string; neutralFg: string } => {
  const semantic = useSemanticTokens();
  const { isDark } = useTheme();
  return {
    tagBg: semantic.primaryBg,
    tagFg: isDark ? WANTED_TOKENS.blue[300] : WANTED_TOKENS.blue[700],
    fasterFg: isDark ? WANTED_TOKENS.status.green500 : semantic.labelNeutral,
    fasterIcon: isDark ? WANTED_TOKENS.status.green500 : WANTED_TOKENS.status.green700,
    neutralFg: semantic.labelNeutral,
  };
};

const MLHeroCardImpl: React.FC<MLHeroCardProps> = ({
  tagLabel = '출퇴근 예측',
  origin,
  destination,
  predictedMinutes,
  deltaMinutes,
  arrivalTime,
  departureTime,
  confidence,
  onPress,
  footer,
  onPressEditRoute,
  route,
  style,
  testID,
}) => {
  const delta = formatDelta(deltaMinutes);
  const legs = route?.legs ?? [];
  const transferCount = route?.transferCount;
  const showTransferSummary =
    !!origin && !!destination && (transferCount ?? 0) >= 1 && legs.length >= 2;
  const showDirect = !showTransferSummary && !!origin && !!destination && legs.length === 1;
  const showStrip = !showTransferSummary && !showDirect && legs.length > 0;
  const showStats =
    route !== undefined &&
    (route.transferCount !== undefined ||
      route.stationCount !== undefined ||
      route.fareKrw !== undefined);
  // 절삭(버림) — ML 예측의 부동소수점 꼬리("75.7999…")가 UI에 노출되지 않도록.
  const displayMinutes = truncateMinutes(predictedMinutes);
  const confidencePct = typeof confidence === 'number' ? Math.round(confidence * 100) : null;
  // The D안 summary row already names both endpoints — drop the text line then.
  const routeLabel =
    origin && destination && !showTransferSummary && !showDirect
      ? `${origin} → ${destination}`
      : null;

  const subtext = (() => {
    const parts: string[] = [];
    // The arrival is computed from the predicted/registered departure, not
    // from "now" — at 01:00 a "지금 출발하면" claim was simply false.
    if (arrivalTime) {
      parts.push(
        departureTime
          ? `${departureTime} 출발 시 ${arrivalTime} 도착`
          : `${arrivalTime} 도착 예정`,
      );
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  })();

  // The inline 「경로 변경」 link floats over the subtext line's right edge; its
  // measured width (font-scale aware) is reserved on the subtext so the two
  // wrap apart instead of overprinting.
  const [editLinkWidth, setEditLinkWidth] = useState(0);
  const onEditLinkLayout = useCallback((e: LayoutChangeEvent): void => {
    setEditLinkWidth(Math.ceil(e.nativeEvent.layout.width));
  }, []);
  const editLinkInline = !!(
    (showTransferSummary || showDirect || showStrip) &&
    onPressEditRoute &&
    subtext
  );

  const semantic = useSemanticTokens();
  const ink = usePillInk();
  const surface = {
    backgroundColor: semantic.bgBase,
    borderColor: semantic.lineSubtle,
  };

  const content = (
    <>
      {/* Tag row: ML pill left, confidence right (artboard 01, space-between). */}
      <View style={styles.tagRow}>
        <Pill tone="primary" size="md" style={{ backgroundColor: ink.tagBg }}>
          <Sparkles size={12} color={ink.tagFg} strokeWidth={2.4} />
          <Text style={[styles.tagText, { color: ink.tagFg }]}>{tagLabel}</Text>
        </Pill>
        {confidencePct !== null && (
          <Text
            testID="ml-hero-confidence"
            style={[styles.confidenceText, { color: semantic.labelAlt }]}
          >
            {`신뢰도 ${confidencePct}%`}
          </Text>
        )}
      </View>

      <View style={styles.summary}>
        {routeLabel && (
          <Text style={[styles.routeText, { color: semantic.labelNeutral }]}>{routeLabel}</Text>
        )}

        <View style={styles.numberRow}>
          <View style={styles.numberGroup}>
            <Text
              style={[styles.numberText, { color: semantic.labelStrong }]}
              accessibilityRole="text"
            >
              {displayMinutes}
            </Text>
            <Text style={[styles.numberUnit, { color: semantic.labelNeutral }]}>분</Text>
          </View>
          {delta && (
            <Pill tone={delta.isFaster ? 'pos' : 'neutral'} size="md" style={styles.deltaPill}>
              {delta.isFaster ? (
                <TrendingDown size={12} color={ink.fasterIcon} strokeWidth={2.4} />
              ) : (
                <TrendingUp size={12} color={ink.neutralFg} strokeWidth={2.4} />
              )}
              <Text
                style={[
                  styles.deltaText,
                  {
                    color: delta.isFaster ? ink.fasterFg : ink.neutralFg,
                  },
                ]}
              >
                {delta.label}
              </Text>
            </Pill>
          )}
        </View>

        {subtext && (
          <Text
            style={[
              styles.subtext,
              { color: semantic.labelAlt },
              editLinkInline && editLinkWidth > 0
                ? { paddingRight: editLinkWidth + WANTED_TOKENS.spacing.s2 }
                : null,
            ]}
          >
            {subtext}
          </Text>
        )}
      </View>
    </>
  );

  const routeArea = showTransferSummary ? (
    <RouteSummary
      origin={origin as string}
      destination={destination as string}
      departureTime={departureTime}
      arrivalTime={arrivalTime}
      legs={legs}
      transferCount={transferCount ?? legs.length - 1}
    />
  ) : showDirect ? (
    <RouteDirect
      origin={origin as string}
      destination={destination as string}
      departureTime={departureTime}
      arrivalTime={arrivalTime}
      leg={legs[0] as RouteDisplayLeg}
    />
  ) : showStrip ? (
    <JourneyStrip testID="ml-hero-journey-strip" legs={toStripLegs(legs)} />
  ) : null;

  const stats = showStats ? (
    <View testID="ml-hero-stats" style={[styles.stats, { borderTopColor: semantic.lineSubtle }]}>
      <StatCell
        value={route?.transferCount !== undefined ? `${route.transferCount}회` : '—'}
        label="환승"
      />
      <StatCell
        value={route?.stationCount !== undefined ? `${route.stationCount}개 역` : '—'}
        label="이동"
        divider={semantic.lineSubtle}
      />
      <StatCell
        value={route?.fareKrw !== undefined ? `${route.fareKrw.toLocaleString('ko-KR')}원` : '—'}
        label="요금"
        divider={semantic.lineSubtle}
      />
    </View>
  ) : null;

  const pressableProps = {
    testID: testID ?? 'ml-hero-card',
    onPress,
    accessibilityRole: onPress ? ('button' as const) : undefined,
    accessibilityLabel: `${tagLabel} ${displayMinutes}분`,
  };

  if (!footer && !routeArea && !stats) {
    return (
      <Pressable
        {...pressableProps}
        style={({ pressed }) => [styles.card, surface, { opacity: pressed ? 0.9 : 1 }, style]}
      >
        {content}
      </Pressable>
    );
  }

  // With a footer the card surface moves to a wrapping View: the prediction
  // body stays one pressable/a11y element and the footer buttons stay their
  // own targets (a nested button inside an accessible Pressable is hidden
  // from VoiceOver).
  return (
    <View testID="ml-hero-card-surface" style={[styles.card, surface, style]}>
      <Pressable
        {...pressableProps}
        style={({ pressed }) => [styles.cardBody, { opacity: pressed ? 0.9 : 1 }]}
      >
        {content}
      </Pressable>
      {routeArea && onPressEditRoute ? (
        <Pressable
          testID="ml-hero-edit-route"
          onPress={onPressEditRoute}
          accessibilityRole="link"
          accessibilityLabel="경로 변경"
          hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
          onLayout={subtext ? onEditLinkLayout : undefined}
          style={subtext ? styles.editLinkInline : styles.editLink}
        >
          <Text style={[styles.editText, { color: semantic.accentText }]}>경로 변경</Text>
          <ChevronRight size={12} color={semantic.accentText} strokeWidth={2.4} />
        </Pressable>
      ) : null}
      {routeArea}
      {stats}
      {footer ? (
        <View
          testID="ml-hero-footer"
          // With 통계 3칸 the divider sits above the stats (design 01·D).
          style={stats ? undefined : [styles.footer, { borderTopColor: semantic.lineSubtle }]}
        >
          {footer}
        </View>
      ) : null}
    </View>
  );
};

const toStripLegs = (legs: readonly RouteDisplayLeg[]): JourneyStripLeg[] =>
  legs.flatMap<JourneyStripLeg>((leg, i) => [
    ...(i > 0 ? [{ type: 'transfer' as const }] : []),
    { type: 'train', lineId: leg.lineId, minutes: leg.minutes, weight: leg.stationCount },
  ]);

interface StatCellProps {
  value: string;
  label: string;
  /** Left divider colour — omitted for the first cell. */
  divider?: string;
}

const StatCell: React.FC<StatCellProps> = ({ value, label, divider }) => {
  const semantic = useSemanticTokens();
  return (
    <View style={[styles.statCell, divider ? [styles.statCellDivided, { borderLeftColor: divider }] : null]}>
      <Text style={[styles.statValue, { color: semantic.labelStrong }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[styles.statLabel, { color: semantic.labelAlt }]}>{label}</Text>
    </View>
  );
};

export const MLHeroCard = memo(MLHeroCardImpl);
MLHeroCard.displayName = 'MLHeroCard';

/**
 * Placeholder variant — shown when the user hasn't set up a commute route yet.
 * Same card surface as MLHeroCard for visual continuity, but with CTA copy
 * instead of prediction numbers. Tapping should navigate to Onboarding.
 */
const MLHeroCardPlaceholderImpl: React.FC<MLHeroCardPlaceholderProps> = ({
  title = '출퇴근 경로 설정',
  message = '경로를 설정하면 예상 소요 시간과 도착 시각을 알려드려요',
  ctaLabel = '지금 설정하기',
  onPress,
  style,
  testID,
}) => {
  const semantic = useSemanticTokens();
  const ink = usePillInk();
  return (
    <Pressable
      testID={testID ?? 'ml-hero-card-placeholder'}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${title}. ${message}`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: semantic.bgBase, borderColor: semantic.lineSubtle, opacity: pressed ? 0.9 : 1 },
        style,
      ]}
    >
      <Pill tone="primary" size="md" style={{ backgroundColor: ink.tagBg }}>
        <Sparkles size={12} color={ink.tagFg} strokeWidth={2.4} />
        <Text style={[styles.tagText, { color: ink.tagFg }]}>출퇴근 예측</Text>
      </Pill>

      <View style={styles.summary}>
        <Text style={[styles.placeholderTitle, { color: semantic.labelStrong }]}>{title}</Text>
        <Text style={[styles.placeholderMessage, { color: semantic.labelAlt }]}>{message}</Text>
      </View>

      {onPress && (
        <View style={[styles.ctaRow, { backgroundColor: semantic.primaryNormal }]}>
          <Text style={[styles.ctaText, { color: semantic.labelOnColor }]}>{ctaLabel}</Text>
          <ArrowRight size={16} color={semantic.labelOnColor} strokeWidth={2.4} />
        </View>
      )}
    </Pressable>
  );
};

export const MLHeroCardPlaceholder = memo(MLHeroCardPlaceholderImpl);
MLHeroCardPlaceholder.displayName = 'MLHeroCardPlaceholder';

const styles = StyleSheet.create({
  // Design (01 홈): bg-base card, 1px line-subtle border, radius 20, padding 20, gap 16.
  card: {
    borderRadius: WANTED_TOKENS.radius.r10,
    borderWidth: 1,
    padding: WANTED_TOKENS.spacing.s5,
    rowGap: WANTED_TOKENS.spacing.s4,
  },
  // Footer variant: the Pressable body keeps the card's inner rhythm.
  cardBody: {
    rowGap: WANTED_TOKENS.spacing.s4,
  },
  // Design 01: border-top 1px line-subtle, then the button row.
  footer: {
    borderTopWidth: 1,
    paddingTop: WANTED_TOKENS.spacing.s4,
  },
  summary: {
    rowGap: WANTED_TOKENS.spacing.s1,
  },
  // Design .st3: 3 columns, padding-top 14, border-top line-subtle.
  stats: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 14,
  },
  // 「경로 변경 ›」 — right-aligned, 44pt touch height, small accent text.
  editLink: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    marginBottom: -WANTED_TOKENS.spacing.s4,
  },
  // Same line as the subtext (24pt = label1 line height), right edge: pull the
  // link up over that line and give back the row gap so the route area sits
  // 12pt below it. Touch area (44pt) comes from hitSlop; no layout height added.
  editLinkInline: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 24,
    marginTop: -(WANTED_TOKENS.spacing.s4 + 24),
    marginBottom: -WANTED_TOKENS.spacing.s1,
  },
  editText: {
    ...typeStyle('caption1', '700'),
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    rowGap: 2,
  },
  statCellDivided: {
    borderLeftWidth: 1,
  },
  // Design .st3 b 17/24 800 tabular.
  statValue: {
    fontSize: 17,
    lineHeight: 24,
    fontFamily: weightToFontFamily('800'),
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    ...typeStyle('caption1', '600'),
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: WANTED_TOKENS.spacing.s2,
  },
  tagText: {
    ...typeStyle('caption1', '700'),
  },
  // Design 13/18 600 label-alt (no 13pt step in modernTheme — local px).
  confidenceText: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontWeight: '600',
    fontFamily: weightToFontFamily('600'),
  },
  routeText: {
    ...typeStyle('body2', '600'),
  },
  numberRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    columnGap: WANTED_TOKENS.spacing.s2,
  },
  numberGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    columnGap: WANTED_TOKENS.spacing.s1,
  },
  numberText: {
    fontSize: 64,
    lineHeight: 68,
    fontFamily: weightToFontFamily('800'),
    letterSpacing: -2.5,
    fontVariant: ['tabular-nums'],
  },
  numberUnit: {
    ...typeStyle('heading1', '700'),
  },
  deltaPill: {
    marginBottom: WANTED_TOKENS.spacing.s2,
  },
  deltaText: {
    ...typeStyle('caption1', '700'),
  },
  subtext: {
    ...typeStyle('label1', '600'),
  },
  placeholderTitle: {
    ...typeStyle('heading2', '700'),
  },
  placeholderMessage: {
    ...typeStyle('label1', '500'),
  },
  ctaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: WANTED_TOKENS.spacing.s1,
    minHeight: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    paddingHorizontal: WANTED_TOKENS.spacing.s3,
  },
  ctaText: {
    ...typeStyle('body1', '600'),
  },
});
