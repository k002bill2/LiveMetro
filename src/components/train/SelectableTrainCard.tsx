/**
 * SelectableTrainCard — a radio-selectable upcoming-train row for the
 * "탑승 열차 선택" screen (Wanted Design System).
 *
 * Mirrors the design handoff:
 *   ┌ (○) [2] 잠실 방면 [일반]              1분 47초 ┐
 *   │       정시 운행 · 10량 · 혼잡        추천 7번 칸 │
 *   │ ─ when selected ─────────────────────────────── │
 *   │ 탈 칸을 선택하세요        ← 잠실 진행 방향 →       │
 *   │ ▮▮▮▮▮▮▮★▮▮  (tap a bar to choose your car)       │
 *   │ ✨ 7번 칸이 가장 여유로워요 (탭해서 선택)          │
 *   └──────────────────────────────────────────────────┘
 *
 * Presentational only: all data (ETA, congestion %, recommended car) is
 * computed by the parent screen and passed in. The congestion strip renders
 * ONLY when `selected` — the screen subscribes to congestion for the selected
 * train alone to avoid N concurrent Firestore subscriptions.
 */
import React, { memo, useMemo, useCallback } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Text, TouchableOpacity, View, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { Info, Star } from 'lucide-react-native';
import { WANTED_TOKENS, typeStyle, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';

import { LineBadge, Pill, congFromPct, CONG_TONE, type LineId } from '@/components/design';
import type { TrainType } from '@/models/train';
import {
  carBarA11yLabel,
  carBarValueText,
  CAR_VALUE_TEXT_SCALE_CAP,
  recommendedCarA11yLabel,
  type CarBar,
  type CongestionSourceCaption,
} from '@/utils/congestionDisplay';

export interface SelectableTrainCardProps {
  line: LineId;
  /** Final destination, rendered as "{destination} 방면". */
  destination: string;
  /** Minutes portion of the remaining time. */
  minutes: number;
  /** Seconds portion (0–59), padded to 2 digits. */
  seconds: number;
  /**
   * Whether a precise arrival ETA is known. false → the train is running but
   * the API gave no countdown (Seoul arvlCd '99' 운행중 → arrivalTime null), so
   * we show "운행 중" instead of conflating it with "곧 도착" (코드리뷰 #8 honesty).
   */
  hasEta?: boolean;
  /** Whether this train is the chosen boarding train (radio on + congestion strip). */
  selected: boolean;
  /** Selection handler (whole card is the touch target). */
  onSelect: () => void;
  /** Service tier — always shown as a small label (일반/급행/특급). */
  trainType?: TrainType;
  /** Minute-level delay; >0 swaps the subtitle to "지연 N분". */
  delayMinutes?: number;
  /** Per-car congestion percentages (0–100). Strip renders only when `selected`. */
  carCongestion?: readonly number[];
  /** Per-car bars (measured rate + grade tone, null = 정보 없음). Wins over carCongestion. */
  carBars?: readonly CarBar[];
  /** Source/observation caption rendered under the bars. */
  congestionCaption?: CongestionSourceCaption | null;
  /**
   * Show the "실시간 혼잡도 없음" row when selected without data. false on
   * unsupported lines / while loading (SPEC §5 a·c). Defaults to true.
   */
  showEmptyCongestion?: boolean;
  /** 1-based least-congested car to highlight with a ★, or null when unknown. */
  recommendedCar?: number | null;
  /** 1-based car the user tapped (distinct highlight from the recommendation). */
  selectedCar?: number | null;
  /** Car-tap handler (1-based car number). */
  onSelectCar?: (carNumber: number) => void;
  /** Overall congestion label (e.g. '혼잡'), appended to the status row when known. */
  congestionLabel?: string | null;
  testID?: string;
}

const TIER_LABEL: Record<TrainType, string> = {
  normal: '일반',
  express: '급행',
  rapid: '특급',
};

const SelectableTrainCardImpl: React.FC<SelectableTrainCardProps> = ({
  line,
  destination,
  minutes,
  seconds,
  hasEta = true,
  selected,
  onSelect,
  trainType = 'normal',
  delayMinutes = 0,
  carCongestion,
  carBars,
  congestionCaption = null,
  showEmptyCongestion = true,
  recommendedCar = null,
  selectedCar = null,
  onSelectCar,
  congestionLabel = null,
  testID,
}) => {
  const semantic = useSemanticTokens();

  const totalSeconds = Math.max(
    0,
    Math.floor(minutes) * 60 + Math.max(0, Math.floor(seconds))
  );
  const showImminentOnly = totalSeconds === 0;
  // Above 60s the parent's display clock wakes only on minute boundaries, so a
  // seconds digit would go stale — show "N분" only (timer-adaptive).
  const showSeconds = totalSeconds <= 60;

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
  const hasCongestion = bars.length > 0;
  const carCount = bars.length;

  const handleSelectCar = useCallback(
    (carNumber: number) => () => onSelectCar?.(carNumber),
    [onSelectCar]
  );

  const cardStyle = useMemo<ViewStyle>(() => {
    const base: ViewStyle = {
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r8,
      padding: WANTED_TOKENS.spacing.s4,
    };
    return selected
      ? { ...base, borderWidth: 2, borderColor: semantic.primaryNormal }
      : { ...base, borderWidth: 1, borderColor: semantic.lineSubtle };
  }, [selected, semantic]);

  const destinationStyle: TextStyle = {
    ...typeStyle('body2', '700'),
    color: semantic.labelStrong,
  };
  const subtitleStyle: TextStyle = {
    marginTop: 2,
    ...typeStyle('caption1', '500'),
    color: delayMinutes > 0 ? WANTED_TOKENS.status.red500 : semantic.labelAlt,
  };
  const countdownColor = selected ? semantic.primaryNormal : semantic.labelStrong;
  const minutesNumStyle: TextStyle = {
    fontSize: 28,
    lineHeight: 32,
    fontFamily: weightToFontFamily('800'),
    color: countdownColor,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.84,
  };
  const minutesUnitStyle: TextStyle = {
    ...typeStyle('caption2', '700'),
    color: countdownColor,
    marginLeft: 1,
  };
  const secondsStyle: TextStyle = {
    ...typeStyle('caption1', '700'),
    color: countdownColor,
    marginLeft: 3,
    fontVariant: ['tabular-nums'],
  };

  const recommendationText =
    recommendedCar != null ? `${recommendedCar}번 칸이 가장 여유로워요` : null;

  return (
    <TouchableOpacity
      testID={testID}
      style={cardStyle}
      onPress={onSelect}
      activeOpacity={0.85}
      accessible
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${line}호선 ${destination} 방면, ${
        !hasEta
          ? '운행 중'
          : showImminentOnly
            ? '곧 도착'
            : showSeconds
              ? `${minutes}분 ${seconds}초 후`
              : `${minutes}분 후`
      }`}
    >
      <View style={styles.headerRow}>
        <View
          testID={testID ? `${testID}-radio` : undefined}
          style={[
            styles.radio,
            {
              backgroundColor: semantic.bgBase,
              borderColor: selected ? semantic.primaryNormal : semantic.lineNormal,
              borderWidth: selected ? 6 : 2,
            },
          ]}
          accessibilityRole="radio"
          accessibilityState={{ selected }}
        />

        <LineBadge line={line} size={28} />

        <View style={styles.destBlock}>
          <View style={styles.destLine}>
            <Text style={destinationStyle} numberOfLines={1}>
              {`${destination} 방면`}
            </Text>
            <View style={[styles.tierBadge, { backgroundColor: semantic.bgSubtle }]}>
              <Text style={[styles.tierText, { color: semantic.labelNeutral }]}>
                {TIER_LABEL[trainType]}
              </Text>
            </View>
          </View>
          <Text style={subtitleStyle} numberOfLines={1}>
            {/* 04: status derived from the same hasEta/imminent judgement as the
                right-hand countdown (no new threshold). Delay keeps priority. */}
            {delayMinutes > 0
              ? `지연 ${delayMinutes}분`
              : hasEta && showImminentOnly
                ? '곧 도착'
                : '운행 중'}
            {selected && hasCongestion ? ` · ${carCount}량` : ''}
            {selected && congestionLabel ? ` · ${congestionLabel}` : ''}
          </Text>
        </View>

        <View style={styles.timeBlock}>
          {!hasEta ? (
            <Pill tone="neutral" size="sm" testID={testID ? `${testID}-no-eta` : undefined}>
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
          {selected && recommendedCar != null ? (
            <Text style={[styles.recoHint, { color: semantic.primaryNormal }]}>
              {`추천 ${recommendedCar}번 칸`}
            </Text>
          ) : null}
        </View>
      </View>

      {selected ? (
        hasCongestion ? (
          <View
            testID={testID ? `${testID}-congestion` : undefined}
            style={[styles.congestionWrap, { borderTopColor: semantic.lineSubtle }]}
          >
            <View style={styles.congestionHeader}>
              <Text style={[styles.congestionLabel, { color: semantic.labelStrong }]}>
                탈 칸을 선택하세요
              </Text>
              <Text style={[styles.congestionAxis, { color: semantic.labelAlt }]}>
                {`← ${destination} 진행 방향 →`}
              </Text>
            </View>

            <View style={styles.barRow}>
              {bars.map((bar) => {
                const carNumber = bar.carNumber;
                const color = bar.tone ? CONG_TONE[bar.tone].color : semantic.lineNormal;
                const clamped =
                  bar.percent === null ? 0 : Math.max(0, Math.min(100, bar.percent));
                const isRecommended = recommendedCar === carNumber;
                const isPicked = selectedCar === carNumber;
                return (
                  <TouchableOpacity
                    key={carNumber}
                    testID={testID ? `${testID}-car-${carNumber}` : undefined}
                    style={styles.barColumn}
                    onPress={handleSelectCar(carNumber)}
                    activeOpacity={0.7}
                    accessible
                    accessibilityRole="button"
                    accessibilityState={{ selected: isPicked }}
                    accessibilityLabel={
                      isRecommended && bar.tone && bar.percent !== null
                        ? recommendedCarA11yLabel(bar)
                        : carBarA11yLabel(bar)
                    }
                  >
                    <View style={styles.starSlot}>
                      {isRecommended ? (
                        <Star size={10} color={semantic.primaryNormal} fill={semantic.primaryNormal} />
                      ) : null}
                    </View>
                    <View
                      style={[
                        styles.barTrack,
                        { backgroundColor: semantic.bgSubtle },
                        isRecommended && !isPicked && {
                          borderWidth: 2,
                          borderColor: semantic.statusPositive,
                        },
                        isPicked && {
                          borderWidth: 3,
                          borderColor: semantic.primaryNormal,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.barFill,
                          { backgroundColor: color, height: `${clamped}%` },
                          bar.percent !== null && bar.percent > 0 && styles.barFillMin,
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        styles.barNum,
                        { color: isPicked ? semantic.primaryNormal : isRecommended ? semantic.labelStrong : semantic.labelAlt },
                        (isPicked || isRecommended) && styles.barNumStrong,
                      ]}
                    >
                      {carNumber}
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

            {recommendationText ? (
              <View
                testID={testID ? `${testID}-recommendation` : undefined}
                style={[styles.recoBanner, { backgroundColor: semantic.positiveBg }]}
              >
                <Text style={styles.recoEmoji}>✨</Text>
                <Text style={[styles.recoText, { color: semantic.labelNeutral }]}>
                  {recommendationText}
                </Text>
                <Text style={[styles.recoHintText, { color: semantic.labelAlt }]}>
                  (탭해서 선택)
                </Text>
              </View>
            ) : null}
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
        ) : showEmptyCongestion ? (
          <View
            testID={testID ? `${testID}-congestion-empty` : undefined}
            style={[styles.congestionWrap, { borderTopColor: semantic.lineSubtle }]}
            accessible
            accessibilityRole="text"
            accessibilityLabel="실시간 혼잡도 없음. 이 열차의 칸별 정보가 아직 없어요."
          >
            <View style={styles.emptyRow}>
              <Info size={16} color={semantic.labelAlt} strokeWidth={2} />
              <View style={styles.emptyTextWrap}>
                <Text style={[styles.emptyText, { color: semantic.labelNeutral }]}>
                  실시간 혼잡도 없음
                </Text>
                <Text style={[styles.emptyHint, { color: semantic.labelAlt }]}>
                  이 열차의 칸별 정보가 아직 없어요
                </Text>
              </View>
            </View>
          </View>
        ) : null
      ) : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s3,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  destBlock: {
    flex: 1,
  },
  destLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tierBadge: {
    minHeight: 22,
    paddingHorizontal: 6,
    borderRadius: 6,
    justifyContent: 'center',
  },
  tierText: {
    ...typeStyle('caption2', '700'),
  },
  timeBlock: {
    alignItems: 'flex-end',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'flex-end',
  },
  recoHint: {
    marginTop: 2,
    fontSize: MIN_FONT_SIZE,
    fontFamily: weightToFontFamily('700'),
  },
  congestionWrap: {
    marginTop: WANTED_TOKENS.spacing.s4,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  congestionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: WANTED_TOKENS.spacing.s3,
  },
  congestionLabel: {
    ...typeStyle('caption1', '700'),
  },
  congestionAxis: {
    ...typeStyle('caption2', '600'),
  },
  barRow: {
    flexDirection: 'row',
    gap: 2,
    alignItems: 'flex-end',
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s1,
  },
  starSlot: {
    height: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barTrack: {
    width: '100%',
    height: 36,
    borderRadius: 6,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  barFill: {
    width: '100%',
  },
  barFillMin: {
    minHeight: 4,
  },
  barValue: {
    ...typeStyle('caption2', '500'),
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  sourceCaption: {
    ...typeStyle('caption1', '500'),
    marginTop: WANTED_TOKENS.spacing.s3,
  },
  barNum: {
    ...typeStyle('caption2', '600'),
    fontVariant: ['tabular-nums'],
  },
  barNumStrong: {
    fontFamily: weightToFontFamily('800'),
  },
  recoEmoji: {
    fontSize: MIN_FONT_SIZE,
  },
  recoBanner: {
    marginTop: WANTED_TOKENS.spacing.s3,
    paddingVertical: 10,
    paddingHorizontal: WANTED_TOKENS.spacing.s3,
    borderRadius: WANTED_TOKENS.radius.r6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s1,
  },
  recoText: {
    ...typeStyle('caption1', '600'),
  },
  recoHintText: {
    ...typeStyle('caption2', '500'),
  },
  emptyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: WANTED_TOKENS.spacing.s2,
  },
  emptyTextWrap: {
    flex: 1,
    gap: 2,
  },
  emptyText: {
    ...typeStyle('caption1', '600'),
  },
  emptyHint: {
    ...typeStyle('caption2', '500'),
  },
});

export const SelectableTrainCard = memo(SelectableTrainCardImpl);
SelectableTrainCard.displayName = 'SelectableTrainCard';
