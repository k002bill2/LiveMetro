/**
 * NotificationTimeline — 24-hour "평일 알림 활성 시간" bar (Wanted handoff).
 *
 * Visualizes, on a single horizontal 24h track:
 *   - 일반 (light)    — the active (non–quiet-hours) span
 *   - 출퇴근 (solid)  — commute alert windows, derived from departure times
 *   - 방해 금지 (hatch) — quiet hours, drawn as a diagonal-stripe overlay
 *
 * All bands derive from the same source values the editable controls use
 * (`morningTime`/`eveningTime` departure times + quiet start/end), so the
 * bar can never drift from the inputs below it. This component is purely
 * presentational — it persists nothing.
 */
import React, { useId, useMemo, useState } from 'react';
import { View, Text, StyleSheet, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, Pattern, Line, Rect } from 'react-native-svg';
import {
  WANTED_TOKENS,
  weightToFontFamily,
  type WantedSemanticTheme,
  MIN_FONT_SIZE,
} from '@/styles/modernTheme';
import { useSemanticTokens } from '@/services/theme';

interface NotificationTimelineProps {
  /** Morning departure "HH:MM" — anchors the 출근 window. */
  morningTime: string;
  /** Evening departure "HH:MM" — anchors the 퇴근 window. */
  eveningTime: string;
  /** Quiet-hours start "HH:MM". */
  quietStart: string;
  /** Quiet-hours end "HH:MM". */
  quietEnd: string;
  /** Whether quiet hours are active (controls the hatch overlay + legend). */
  quietEnabled: boolean;
  /**
   * Whether a usable morning commute exists. When false the 출근 block/label is
   * not drawn — the bar never visualizes a window for a commute that isn't set.
   * Defaults to true.
   */
  morningActive?: boolean;
  /** Whether a usable evening commute exists (gates the 퇴근 block/label). */
  eveningActive?: boolean;
}

/** Commute window lengths (hours) past the departure time. Display-only. */
const MORNING_WINDOW_H = 2;
const EVENING_WINDOW_H = 3;

const TRACK_HEIGHT = 36;
const HATCH_TILE = 6;

/** "HH:MM" → decimal hours (e.g. "08:30" → 8.5). 0 on parse failure. */
export const parseTime = (t: string): number => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return 0;
  return parseInt(m[1]!, 10) + parseInt(m[2]!, 10) / 60;
};

interface Band {
  readonly left: number;
  readonly width: number;
}

/**
 * Quiet hours frequently cross midnight (e.g. 23:00 → 07:00). Returns one
 * band normally, or two when the range wraps. Empty when disabled or zero-width.
 */
export const computeQuietBands = (
  startH: number,
  endH: number,
  enabled: boolean
): readonly Band[] => {
  if (!enabled) return [];
  if (startH > endH) {
    return [
      { left: startH, width: 24 - startH },
      { left: 0, width: endH },
    ];
  }
  const width = Math.max(0, endH - startH);
  return width > 0 ? [{ left: startH, width }] : [];
};

/** Two 15px Hangul glyphs (출근/퇴근) plus 4dp on each side — narrower bands clip the label. */
export const TIMELINE_LABEL_MIN_WIDTH = 2 * 15 + 2 * 4;

export type TimelineLabelPlacement = 'inside' | 'outside';

/**
 * A commute label stays inside its band only when the band is at least the label's min width;
 * otherwise it moves below the track. Before the track is measured (width 0) it stays inside.
 */
export const timelineLabelPlacement = (
  bandWidthPx: number,
  trackWidthPx: number
): TimelineLabelPlacement =>
  trackWidthPx > 0 && bandWidthPx < TIMELINE_LABEL_MIN_WIDTH ? 'outside' : 'inside';

/** Left (px) of an outside label box centred on the band, clamped to the track. */
export const outsideLabelLeft = (bandCenterPx: number, trackWidthPx: number): number =>
  Math.min(
    Math.max(0, bandCenterPx - TIMELINE_LABEL_MIN_WIDTH / 2),
    Math.max(0, trackWidthPx - TIMELINE_LABEL_MIN_WIDTH)
  );

/** Minimum horizontal gap (dp) kept between two outside labels on the same row. */
export const OUTSIDE_LABEL_GAP = 4;
const OUTSIDE_LABEL_LINE_HEIGHT = 20;

export interface OutsideLabelInput {
  readonly key: string;
  readonly centerPx: number;
}

export interface OutsideLabelLayout {
  readonly key: string;
  readonly left: number;
  readonly row: number;
}

/** Label box width after system font scaling (never below the 1x minimum). */
export const outsideLabelBoxWidth = (fontScale: number): number =>
  TIMELINE_LABEL_MIN_WIDTH * Math.max(1, fontScale);

/** Row height (dp) of one outside-label line after system font scaling. */
export const outsideLabelRowHeight = (fontScale: number): number =>
  Math.ceil(OUTSIDE_LABEL_LINE_HEIGHT * Math.max(1, fontScale));

/**
 * Places outside labels (input order = priority). Each is centred on its band and clamped to
 * the track; a label that would sit closer than OUTSIDE_LABEL_GAP to one already on row 0
 * drops to row 1 instead of being pushed sideways (which can re-collide at the track ends).
 */
export const layoutOutsideLabels = (
  labels: readonly OutsideLabelInput[],
  trackWidthPx: number,
  fontScale: number
): readonly OutsideLabelLayout[] => {
  const boxWidth = outsideLabelBoxWidth(fontScale);
  const placed: OutsideLabelLayout[] = [];
  for (const l of labels) {
    const left = Math.min(
      Math.max(0, l.centerPx - boxWidth / 2),
      Math.max(0, trackWidthPx - boxWidth)
    );
    const collides = placed.some(
      (p) => p.row === 0 && Math.abs(p.left - left) < boxWidth + OUTSIDE_LABEL_GAP
    );
    placed.push({ key: l.key, left, row: collides ? 1 : 0 });
  }
  return placed;
};

export const NotificationTimeline: React.FC<NotificationTimelineProps> = ({
  morningTime,
  eveningTime,
  quietStart,
  quietEnd,
  quietEnabled,
  morningActive = true,
  eveningActive = true,
}) => {
  const semantic = useSemanticTokens();
  const { fontScale } = useWindowDimensions();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  // Unique, stable per-instance suffix for SVG pattern ids — avoids url(#id)
  // collisions if multiple timelines mount in one document (web/list/modal).
  const rawId = useId();
  const hatchId = `ntHatch-${rawId.replace(/:/g, '')}`;

  // Measured track width (px). The hatch overlay uses pixel coordinates rather
  // than SVG percentages: react-native-svg won't reliably resolve percentage
  // Rect coords without a viewBox, so we draw against the real measured width
  // (RN View percentages, used by the solid/light bands below, are fine).
  const [trackWidth, setTrackWidth] = useState(0);
  const handleTrackLayout = (e: LayoutChangeEvent): void => {
    setTrackWidth(e.nativeEvent.layout.width);
  };

  const morningH = parseTime(morningTime);
  const eveningH = parseTime(eveningTime);
  const quietStartH = parseTime(quietStart);
  const quietEndH = parseTime(quietEnd);

  const morningStart = Math.min(24, morningH);
  const morningEnd = Math.min(24, morningH + MORNING_WINDOW_H);
  const eveningStart = Math.min(24, eveningH);
  const eveningEnd = Math.min(24, eveningH + EVENING_WINDOW_H);

  const quietBands = computeQuietBands(quietStartH, quietEndH, quietEnabled);

  // The "일반" (general active) band spans the non-quiet portion of the day.
  // When quiet hours wrap midnight (start > end) the active span is the
  // middle [quietEnd, quietStart]; otherwise the full day reads as active.
  const generalBand: Band =
    quietEnabled && quietStartH > quietEndH
      ? { left: quietEndH, width: Math.max(0, quietStartH - quietEndH) }
      : { left: 0, width: 24 };

  // 시안 29: 구간 사이 gap 2. 밴드는 겹쳐 그리는 absolute 레이어라 flex gap을
  // 쓸 수 없어, 각 구간 경계(0·24 제외)에 카드 배경색 2pt 구분선을 얹는다.
  const segmentEdges = Array.from(
    new Set([
      ...(morningActive ? [morningStart, morningEnd] : []),
      ...(eveningActive ? [eveningStart, eveningEnd] : []),
      ...quietBands.flatMap((b) => [b.left, b.left + b.width]),
    ])
  ).filter((h) => h > 0 && h < 24);

  const pct = (n: number): `${number}%` => `${(n / 24) * 100}%`;
  /** hours [0..24] → pixel x against the measured track width. */
  const px = (hours: number): number => (hours / 24) * trackWidth;

  const commuteLabels = [
    { key: 'morning', text: '출근', active: morningActive, start: morningStart, end: morningEnd },
    { key: 'evening', text: '퇴근', active: eveningActive, start: eveningStart, end: eveningEnd },
  ].map((c) => ({
    ...c,
    placement: timelineLabelPlacement(px(c.end - c.start), trackWidth),
  }));
  const outsideLabels = commuteLabels.filter((c) => c.active && c.placement === 'outside');
  const outsideLayout = layoutOutsideLabels(
    outsideLabels.map((c) => ({ key: c.key, centerPx: px((c.start + c.end) / 2) })),
    trackWidth,
    fontScale
  );
  const outsideRows = outsideLayout.reduce((m, l) => Math.max(m, l.row + 1), 0);
  const rowHeight = outsideLabelRowHeight(fontScale);
  const isInside = (key: string): boolean =>
    commuteLabels.some((c) => c.key === key && c.placement === 'inside');

  return (
    <View style={styles.card} testID="notification-timeline">
      <Text style={styles.eyebrow}>24시간 알림</Text>
      <Text style={styles.title}>평일 알림 활성 시간</Text>

      <View style={styles.track} testID="timeline-track" onLayout={handleTrackLayout}>
        {/* General active (light) band */}
        {generalBand.width > 0 && (
          <View
            style={[
              styles.band,
              styles.bandLight,
              { left: pct(generalBand.left), width: pct(generalBand.width) },
            ]}
          />
        )}
        {/* Commute solid blocks — only when the commute is usable, so the bar
            never labels a phantom window. Label sits inside the block (시안 29). */}
        {morningActive && (
          <View
            style={[
              styles.band,
              styles.bandSolid,
              styles.bandLabeled,
              { left: pct(morningStart), width: pct(morningEnd - morningStart) },
            ]}
          >
            {isInside('morning') && (
              <Text style={styles.label} numberOfLines={1}>
                출근
              </Text>
            )}
          </View>
        )}
        {eveningActive && (
          <View
            style={[
              styles.band,
              styles.bandSolid,
              styles.bandLabeled,
              { left: pct(eveningStart), width: pct(eveningEnd - eveningStart) },
            ]}
          >
            {isInside('evening') && (
              <Text style={styles.label} numberOfLines={1}>
                퇴근
              </Text>
            )}
          </View>
        )}
        {/* Quiet hours diagonal-hatch overlay (drawn last so it sits on top).
            Pixel coordinates from the measured track width — see trackWidth. */}
        {quietBands.length > 0 && trackWidth > 0 && (
          <Svg
            width={trackWidth}
            height={TRACK_HEIGHT}
            style={styles.hatchOverlay}
            testID="timeline-hatch"
          >
            <Defs>
              <Pattern
                id={hatchId}
                patternUnits="userSpaceOnUse"
                width={HATCH_TILE}
                height={HATCH_TILE}
              >
                <Line
                  x1={0}
                  y1={HATCH_TILE}
                  x2={HATCH_TILE}
                  y2={0}
                  stroke={semantic.lineNormal}
                  strokeWidth={1}
                />
              </Pattern>
            </Defs>
            {quietBands.map((b, i) => (
              <React.Fragment key={`quiet-${i}`}>
                <Rect
                  x={px(b.left)}
                  y={0}
                  width={px(b.width)}
                  height={TRACK_HEIGHT}
                  fill={semantic.lineNormal}
                />
                <Rect
                  x={px(b.left)}
                  y={0}
                  width={px(b.width)}
                  height={TRACK_HEIGHT}
                  fill={`url(#${hatchId})`}
                />
              </React.Fragment>
            ))}
          </Svg>
        )}
        {segmentEdges.map((h) => (
          <View key={`gap-${h}`} style={[styles.segmentGap, { left: pct(h) }]} />
        ))}
      </View>

      {/* Labels of bands too narrow to hold them, centred below their band. */}
      {outsideLabels.length > 0 && (
        <View style={[styles.outsideLabelRow, { minHeight: outsideRows * rowHeight }]}>
          {outsideLabels.map((c) => {
            const slot = outsideLayout.find((l) => l.key === c.key);
            return (
              <View
                key={c.key}
                testID={`timeline-label-${c.key}-outside`}
                style={[
                  styles.outsideLabelBox,
                  { left: slot?.left ?? 0, top: (slot?.row ?? 0) * rowHeight, minHeight: rowHeight },
                ]}
              >
                <Text style={[styles.label, styles.outsideLabel]} numberOfLines={1}>
                  {c.text}
                </Text>
              </View>
            );
          })}
        </View>
      )}

      {/* Hour ticks */}
      <View style={styles.tickRow}>
        {[0, 6, 12, 18, 24].map((h) => (
          <Text key={h} style={styles.tick}>
            {String(h).padStart(2, '0')}
          </Text>
        ))}
      </View>

      {/* Legend */}
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.bandSolid]} />
          <Text style={styles.legendText}>출퇴근 (강조)</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.bandLight]} />
          <Text style={styles.legendText}>일반</Text>
        </View>
        {quietEnabled && (
          <View style={styles.legendItem}>
            <Svg
              width={10}
              height={10}
              style={styles.legendSwatch}
              testID="legend-hatch"
            >
              <Defs>
                <Pattern
                  id={`${hatchId}-legend`}
                  patternUnits="userSpaceOnUse"
                  width={HATCH_TILE}
                  height={HATCH_TILE}
                >
                  <Line
                    x1={0}
                    y1={HATCH_TILE}
                    x2={HATCH_TILE}
                    y2={0}
                    stroke={semantic.lineNormal}
                    strokeWidth={1}
                  />
                </Pattern>
              </Defs>
              <Rect x={0} y={0} width={10} height={10} fill={semantic.lineNormal} />
              <Rect x={0} y={0} width={10} height={10} fill={`url(#${hatchId}-legend)`} />
            </Svg>
            <Text style={styles.legendText}>방해 금지</Text>
          </View>
        )}
      </View>
    </View>
  );
};

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    // 시안 29: .card.p (padding 20, radius 16), 섹션 간 gap 16
    card: {
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      padding: WANTED_TOKENS.spacing.s5,
      marginHorizontal: WANTED_TOKENS.spacing.s4,
      marginTop: WANTED_TOKENS.spacing.s2,
      marginBottom: WANTED_TOKENS.spacing.s2,
    },
    eyebrow: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelAlt,
    },
    title: {
      fontSize: 18,
      lineHeight: 26,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
      marginTop: 2,
    },
    label: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelOnColor,
    },
    track: {
      position: 'relative',
      height: TRACK_HEIGHT,
      marginTop: WANTED_TOKENS.spacing.s4,
      borderRadius: WANTED_TOKENS.radius.r5,
      backgroundColor: semantic.lineNormal,
      overflow: 'hidden',
    },
    band: {
      position: 'absolute',
      top: 0,
      bottom: 0,
    },
    bandLabeled: {
      justifyContent: 'center',
      alignItems: 'center',
      overflow: 'hidden',
    },
    outsideLabelRow: {
      position: 'relative',
      marginTop: WANTED_TOKENS.spacing.s1,
    },
    outsideLabelBox: {
      position: 'absolute',
      minWidth: TIMELINE_LABEL_MIN_WIDTH,
      alignItems: 'center',
    },
    outsideLabel: {
      color: semantic.primaryNormal,
    },
    hatchOverlay: {
      position: 'absolute',
      left: 0,
      top: 0,
    },
    bandSolid: {
      backgroundColor: semantic.primaryNormal,
    },
    // 시안 29 「일반」 = --blue-100(라이트·다크 동일 #D4E3FE). 다크 primaryBg는
    // 어두운 반투명이라 대비가 사라져 팔레트 blue[100]을 쓴다(semantic 별칭 없음).
    bandLight: {
      backgroundColor: WANTED_TOKENS.blue[100],
    },
    segmentGap: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      width: 2,
      marginLeft: -1,
      backgroundColor: semantic.bgBase,
    },
    tickRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 6,
    },
    tick: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelAlt,
    },
    legendRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginTop: WANTED_TOKENS.spacing.s3,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      marginRight: 14,
      marginTop: WANTED_TOKENS.spacing.s1,
    },
    legendSwatch: {
      width: 10,
      height: 10,
      borderRadius: 3,
      marginRight: WANTED_TOKENS.spacing.s1,
    },
    legendText: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelAlt,
    },
  });

export default NotificationTimeline;
