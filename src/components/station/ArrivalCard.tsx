/**
 * ArrivalCard — single arrival entry (Wanted Design System).
 *
 * Mirrors the design handoff:
 *   ┌─[LineBadge] 잠실 방면 ━━━━━━━━━━ 2분 30초 ┐
 *   │             정시 운행                [곧 도착] │
 *   │ - - - - - - - - - - - - - - - - - - - - - - │  ← isFirst only
 *   │ 칸별 혼잡도            ← 전 / 후 →            │
 *   │ ▮▮▮▮▮▮▮▮▮▮  (10 bar columns)                │
 *   └─────────────────────────────────────────────┘
 *
 * The first arrival in a list is rendered with a primary border + glow shadow
 * via the `isFirst` prop. Per-car congestion is optional.
 */
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Text, TouchableOpacity, View, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { WANTED_TOKENS, typeStyle, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';

import { LineBadge, Pill, congFromPct, CONG_TONE, type LineId } from '@/components/design';
import {
  carBarA11yLabel,
  carBarValueText,
  CAR_VALUE_TEXT_SCALE_CAP,
  type CarBar,
  type CongestionSourceCaption,
} from '@/utils/congestionDisplay';

/** Tooltip auto-dismiss delay (ms). Long enough to read, short enough not
 *  to block subsequent interactions. */
const TOOLTIP_DISMISS_MS = 2500;

/** "곧 도착" threshold — same 60s cut as dateUtils / guidance ETA labels. */
const IMMINENT_THRESHOLD_SEC = 60;

export interface ArrivalCardProps {
  line: LineId;
  destination: string;
  /** Minutes portion of the remaining time. */
  minutes: number;
  /** Seconds portion (0–59). Padded to 2 digits in the UI. */
  seconds: number;
  /** Highlights this card as the next-to-arrive (primary border + shadow). */
  isFirst?: boolean;
  /**
   * false → the train's ETA is unknown (arrivalTime null, e.g. arvlCd 99).
   * Renders "운행 중" instead of a countdown — 0 minutes would read as
   * "곧 도착". Same honesty rule as SelectableTrainCard. Defaults to true.
   */
  hasEta?: boolean;
  /** Optional minute-level delay shown as subtitle. */
  delayMinutes?: number;
  /** Per-car congestion percentages (0–100). Length = car count. */
  carCongestion?: readonly number[];
  /** Per-car bars (measured rate + grade tone, null = 정보 없음). Wins over carCongestion. */
  carBars?: readonly CarBar[];
  /** Source/observation caption rendered under the bars. */
  congestionCaption?: CongestionSourceCaption | null;
  /**
   * Phase 55: when true, render a friendly empty-state row instead of
   * wholesale-hiding the congestion section when `carCongestion` is
   * absent. Defaults to false to preserve existing call-sites that
   * intentionally suppress the strip (e.g., non-first arrivals).
   */
  showEmptyCongestion?: boolean;
  testID?: string;
}

const ArrivalCardImpl: React.FC<ArrivalCardProps> = ({
  line,
  destination,
  minutes,
  seconds,
  isFirst = false,
  hasEta = true,
  delayMinutes = 0,
  carCongestion,
  carBars,
  congestionCaption = null,
  showEmptyCongestion = false,
  testID,
}) => {
  const semantic = useSemanticTokens();

  const bars = useMemo<readonly CarBar[]>(
    () =>
      carBars ??
      (carCongestion ?? []).map((pct, idx) => ({
        carNumber: idx + 1,
        percent: pct,
        tone: congFromPct(pct),
      })),
    [carBars, carCongestion]
  );
  const hasBars = bars.length > 0;

  const totalSeconds = Math.max(0, Math.floor(minutes) * 60 + Math.max(0, Math.floor(seconds)));
  const showImminentOnly = hasEta && totalSeconds === 0;
  // Being first only highlights the card; the badge must reflect the actual ETA.
  const showImminentBadge = hasEta && isFirst && totalSeconds < IMMINENT_THRESHOLD_SEC;
  // Above 60s the parent's display clock wakes only on minute boundaries, so a
  // seconds digit would go stale — show "N분" only (timer-adaptive).
  const showSeconds = totalSeconds <= IMMINENT_THRESHOLD_SEC;

  // Phase 53b: long-press tooltip on each car bar. Surfaces the level
  // name + percentage (data ArrivalCard already has) without needing the
  // parent to wire reportCount/reliability through. Auto-dismisses on a
  // timer; cleaned up on unmount + on every re-trigger so the timer
  // never leaks.
  const [tooltipIdx, setTooltipIdx] = useState<number | null>(null);
  const tooltipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTooltip = (idx: number): void => {
    if (tooltipTimerRef.current) clearTimeout(tooltipTimerRef.current);
    setTooltipIdx(idx);
    tooltipTimerRef.current = setTimeout(() => {
      setTooltipIdx(null);
      tooltipTimerRef.current = null;
    }, TOOLTIP_DISMISS_MS);
  };
  useEffect(() => {
    return () => {
      if (tooltipTimerRef.current) clearTimeout(tooltipTimerRef.current);
    };
  }, []);

  const tooltipContent = useMemo(() => {
    if (tooltipIdx === null) return null;
    const bar = bars[tooltipIdx];
    if (!bar) return null;
    if (bar.percent === null || bar.tone === null) return `${bar.carNumber}호차 · 정보 없음`;
    if (bar.reportedLevelName) return `${bar.carNumber}호차 · ${bar.reportedLevelName} · 이용자 제보`;
    return `${bar.carNumber}호차 · ${CONG_TONE[bar.tone].label} · ${Math.round(bar.percent)}%`;
  }, [tooltipIdx, bars]);

  const cardStyle = useMemo<ViewStyle>(() => {
    const base: ViewStyle = {
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r8,
      padding: WANTED_TOKENS.spacing.s4,
    };
    if (isFirst) {
      return {
        ...base,
        // 2px 테두리만큼 padding 을 1 줄여 비강조 카드와 내용 위치를 맞춘다(디자인 15px).
        padding: WANTED_TOKENS.spacing.s4 - 1,
        borderWidth: 2,
        borderColor: semantic.primaryNormal,
      };
    }
    return {
      ...base,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
    };
  }, [isFirst, semantic]);

  const destinationStyle: TextStyle = {
    ...typeStyle('body2', '700'),
    color: semantic.labelStrong,
  };

  const subtitleStyle: TextStyle = {
    marginTop: 2,
    ...typeStyle('caption1', '500'),
    color: delayMinutes > 0 ? WANTED_TOKENS.status.red500 : semantic.labelAlt,
  };

  const minutesNumStyle: TextStyle = {
    fontSize: 28,
    fontFamily: weightToFontFamily('800'),
    color: isFirst ? semantic.primaryNormal : semantic.labelStrong,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.84,
  };

  const minutesUnitStyle: TextStyle = {
    ...typeStyle('caption1', '700'),
    color: isFirst ? semantic.primaryNormal : semantic.labelNeutral,
    marginLeft: 1,
  };

  const secondsStyle: TextStyle = {
    ...typeStyle('caption1', '700'),
    color: isFirst ? semantic.primaryNormal : semantic.labelAlt,
    marginLeft: 3,
    fontVariant: ['tabular-nums'],
  };

  return (
    <View testID={testID} style={cardStyle}>
      <View style={styles.headerRow}>
        <LineBadge line={line} size={28} />
        <View style={styles.destBlock}>
          <View style={styles.destRow}>
            <Text style={[destinationStyle, styles.destText]} numberOfLines={1}>
              {`${destination} 방면`}
            </Text>
            {/* 0초(showImminentOnly)일 땐 시간 자리의 "곧 도착"만 노출 — 기존 동작 유지. */}
            {showImminentBadge && !showImminentOnly ? (
              <Pill tone="primary" size="sm">
                곧 도착
              </Pill>
            ) : null}
          </View>
          <Text style={subtitleStyle} numberOfLines={1}>
            {delayMinutes > 0 ? `지연 ${delayMinutes}분` : '정시 운행'}
          </Text>
        </View>
        <View style={styles.timeBlock}>
          {!hasEta ? (
            <Pill tone="neutral" size="sm" testID={testID ? `${testID}-running` : undefined}>
              운행 중
            </Pill>
          ) : showImminentOnly ? (
            <Pill tone="primary" size="sm" testID={testID ? `${testID}-imminent` : undefined}>
              곧 도착
            </Pill>
          ) : (
            <View style={styles.timeRow}>
              <Text style={minutesNumStyle}>{minutes}</Text>
              <Text style={minutesUnitStyle}>분</Text>
              {showSeconds ? (
                <Text style={secondsStyle}>{`${String(seconds).padStart(2, '0')}초`}</Text>
              ) : null}
            </View>
          )}
        </View>
      </View>

      {/* Phase 55: empty state when caller explicitly opts in
          (`showEmptyCongestion`) and no per-car data is available.
          Renders a small placeholder row so users see clear messaging
          instead of a mysteriously empty card. */}
      {!hasBars && showEmptyCongestion ? (
        <View
          testID={testID ? `${testID}-congestion-empty` : undefined}
          style={[styles.congestionWrap, { borderTopColor: semantic.lineSubtle }]}
          accessible
          accessibilityRole="text"
          accessibilityLabel="실시간 혼잡도 없음. 이 열차의 칸별 정보가 아직 없어요."
        >
          <View style={styles.emptyRow}>
            {/* Primary message uses labelNeutral, hint uses muted labelAlt
                — clear visual hierarchy between the headline and the
                secondary explanation. */}
            <Text style={[styles.emptyText, { color: semantic.labelNeutral }]}>
              실시간 혼잡도 없음
            </Text>
            <Text style={[styles.emptyHint, { color: semantic.labelAlt }]}>
              이 열차의 칸별 정보가 아직 없어요
            </Text>
          </View>
        </View>
      ) : null}

      {hasBars ? (
        <View
          testID={testID ? `${testID}-congestion` : undefined}
          style={[styles.congestionWrap, { borderTopColor: semantic.lineSubtle }]}
        >
          {/* Header row: swaps to tooltip when a bar is long-pressed.
              Avoids absolute positioning + overlap/clipping risk that an
              overlay above the bars would have. */}
          <View style={styles.congestionHeader}>
            {tooltipContent ? (
              <Text
                testID={testID ? `${testID}-car-tooltip` : undefined}
                style={[styles.tooltipText, { color: semantic.primaryNormal }]}
                numberOfLines={1}
              >
                {tooltipContent}
              </Text>
            ) : (
              <>
                <Text style={[styles.congestionLabel, { color: semantic.labelAlt }]}>
                  칸별 혼잡도
                </Text>
                <Text style={[styles.congestionAxis, { color: semantic.labelAlt }]}>
                  ← 전 / 후 →
                </Text>
              </>
            )}
          </View>
          <View style={styles.barRow}>
            {bars.map((bar, idx) => {
              const color = bar.tone ? CONG_TONE[bar.tone].color : semantic.lineNormal;
              const clamped =
                bar.percent === null ? 0 : Math.max(0, Math.min(100, bar.percent));
              return (
                <TouchableOpacity
                  // Stable identity by car position — pct changes every
                  // 30s polling cycle and a pct-keyed remount would
                  // interrupt an in-flight longPress (Gemini review).
                  key={idx}
                  testID={testID ? `${testID}-car-bar-${bar.carNumber}` : undefined}
                  style={styles.barColumn}
                  onLongPress={() => showTooltip(idx)}
                  delayLongPress={350}
                  activeOpacity={0.7}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={carBarA11yLabel(bar)}
                  accessibilityHint="길게 눌러 상세 정보 보기"
                >
                  <View style={[styles.barTrack, { backgroundColor: semantic.bgSubtle }]}>
                    <View
                      style={[
                        styles.barFill,
                        { backgroundColor: color, height: `${clamped}%` },
                        bar.percent !== null && bar.percent > 0 && styles.barFillMin,
                      ]}
                    />
                  </View>
                  <Text style={[styles.barNum, { color: semantic.labelAlt }]}>
                    {bar.carNumber}
                  </Text>
                  <Text
                    style={[styles.barValue, { color: semantic.labelNeutral }]}
                    numberOfLines={bar.reportedLevelName ? 2 : 1}
                    maxFontSizeMultiplier={CAR_VALUE_TEXT_SCALE_CAP}
                  >
                    {carBarValueText(bar)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {congestionCaption ? (
            <Text
              testID={testID ? `${testID}-congestion-source` : undefined}
              style={[styles.sourceCaption, { color: semantic.labelAlt }]}
              numberOfLines={1}
              accessibilityLabel={congestionCaption.accessibilityLabel}
            >
              {congestionCaption.text}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s3,
  },
  destBlock: {
    flex: 1,
  },
  timeBlock: {
    alignItems: 'flex-end',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'flex-end',
  },
  destRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  destText: {
    flexShrink: 1,
  },
  congestionWrap: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  congestionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  congestionLabel: {
    fontSize: MIN_FONT_SIZE,
    fontFamily: weightToFontFamily('700'),
  },
  congestionAxis: {
    fontSize: MIN_FONT_SIZE,
    fontFamily: weightToFontFamily('600'),
  },
  barRow: {
    flexDirection: 'row',
    gap: 2,
    alignItems: 'flex-end',
  },
  /* Phase 53b: tooltip text rendered IN the header row when active —
     no absolute positioning, no overlap/clipping risk. */
  tooltipText: {
    fontSize: MIN_FONT_SIZE,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
    flex: 1,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  barTrack: {
    width: '100%',
    height: 28,
    borderRadius: 4,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  barFill: {
    width: '100%',
  },
  barFillMin: {
    minHeight: 4,
  },
  barNum: {
    fontSize: MIN_FONT_SIZE,
    fontFamily: weightToFontFamily('700'),
  },
  barValue: {
    fontSize: MIN_FONT_SIZE,
    fontFamily: weightToFontFamily('500'),
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  sourceCaption: {
    ...typeStyle('caption1', '500'),
    marginTop: WANTED_TOKENS.spacing.s3,
  },
  /* Phase 55: empty state row */
  emptyRow: {
    paddingVertical: 4,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: MIN_FONT_SIZE,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
  },
  emptyHint: {
    fontSize: MIN_FONT_SIZE,
    fontWeight: '500',
    fontFamily: weightToFontFamily('500'),
    marginTop: 2,
  },
});

export const ArrivalCard = memo(ArrivalCardImpl);
ArrivalCard.displayName = 'ArrivalCard';
