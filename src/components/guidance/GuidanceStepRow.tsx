/**
 * GuidanceStepRow — one row of the 전체 경로 timeline (claude.ai/design
 * handoff: 28px node + absolute top/bottom rail halves, done=green check,
 * active=blue glow, upcoming=outline, destination=flag).
 */
import React, { memo, useMemo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { StyleSheet, Text, View } from 'react-native';
import { Check, Flag, Footprints, MoveRight, TrainFront } from 'lucide-react-native';

import { WANTED_TOKENS, weightToFontFamily, type WantedSemanticTheme, MIN_FONT_SIZE } from '@/styles/modernTheme';
import { LineBadge, type LineId } from '@/components/design/LineBadge';
import { getSubwayLineColor } from '@/utils/colorUtils';
import type { GuidanceStep } from '@/models/guidance';

export type GuidanceStepStatus = 'done' | 'active' | 'upcoming';

interface GuidanceStepRowProps {
  step: GuidanceStep;
  status: GuidanceStepStatus;
  isFirst: boolean;
  isLast: boolean;
  /**
   * 'guidance' (default) = timeline rail look on the guidance screen.
   * 'prediction' = artboard 02 segment list: circular icon left, minutes
   * right-aligned, divider between rows (no rail).
   */
  variant?: 'guidance' | 'prediction';
}

interface RowContent {
  readonly title: string;
  readonly sub: string;
  readonly lineId: string | null;
}

const contentFor = (step: GuidanceStep): RowContent => {
  switch (step.kind) {
    case 'board':
      return {
        title: `${step.stationName}에서 ${step.lineName} 탑승`,
        sub: step.direction ? `${step.direction} 방면` : '승강장에서 열차를 기다리세요',
        lineId: step.lineId,
      };
    case 'ride':
      return {
        title: `${step.fromStationName} → ${step.toStationName}`,
        sub: `${step.hops.length}개 역 · 약 ${Math.max(1, Math.round(step.durationMinutes))}분`,
        lineId: step.lineId,
      };
    case 'transfer':
      return {
        title: `${step.stationName} 환승`,
        sub: `도보 약 ${Math.max(1, Math.ceil(step.durationMinutes))}분 → ${step.toLineName}${step.direction ? ` ${step.direction} 방면` : ''}`,
        lineId: step.toLineId,
      };
    case 'alight':
      return {
        title: `${step.stationName} 하차`,
        sub: '목적지',
        lineId: null,
      };
  }
};

const META_LABEL: Record<GuidanceStepStatus, string> = {
  done: '완료',
  active: '진행 중',
  upcoming: '',
};

const StepIcon: React.FC<{
  step: GuidanceStep;
  status: GuidanceStepStatus;
  color: string;
  size?: number;
}> = ({ step, status, color, size = 15 }) => {
  if (status === 'done') return <Check size={size} color={color} strokeWidth={3} />;
  switch (step.kind) {
    case 'board':
      return <TrainFront size={size} color={color} strokeWidth={2.2} />;
    case 'ride':
      return <MoveRight size={size} color={color} strokeWidth={2.2} />;
    case 'transfer':
      return <Footprints size={size} color={color} strokeWidth={2.2} />;
    case 'alight':
      return <Flag size={size} color={color} strokeWidth={2.2} />;
  }
};

/** Same rounding as contentFor's sub text; null when the step has no duration. */
const minutesFor = (step: GuidanceStep): number | null => {
  if (!(step.durationMinutes > 0)) return null;
  if (step.kind === 'ride') return Math.max(1, Math.round(step.durationMinutes));
  if (step.kind === 'transfer') return Math.max(1, Math.ceil(step.durationMinutes));
  return null;
};

const accessibilityLabelFor = (content: RowContent, status: GuidanceStepStatus): string =>
  `${content.title}, ${content.sub}${META_LABEL[status] ? `, ${META_LABEL[status]}` : ''}`;

type PredictionRowProps = Omit<GuidanceStepRowProps, 'variant' | 'isLast'>;

const PredictionStepRow: React.FC<PredictionRowProps> = ({ step, status, isFirst }) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createPredictionStyles(semantic), [semantic]);
  const content = contentFor(step);
  const minutes = minutesFor(step);
  // Design 02: the 승차(board) row's icon circle is filled with the line
  // colour (brand-colour exception, same source as LineBadge) and the glyph
  // sits on it in labelOnColor; every other row keeps the neutral circle.
  const isBoard = step.kind === 'board';
  const iconCircleFill = isBoard ? { backgroundColor: getSubwayLineColor(step.lineId) } : null;
  const iconColor = isBoard ? semantic.labelOnColor : semantic.labelNeutral;

  return (
    <View
      style={[styles.row, !isFirst && styles.rowDivider]}
      testID={`guidance-step-${step.id}`}
      accessibilityLabel={accessibilityLabelFor(content, status)}
    >
      <View style={[styles.iconCircle, iconCircleFill]} testID={`guidance-step-icon-${step.id}`}>
        <StepIcon step={step} status={status} color={iconColor} size={18} />
      </View>
      <View style={styles.content}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {content.title}
          </Text>
          {content.lineId !== null && <LineBadge line={content.lineId as LineId} size={18} />}
        </View>
        <Text style={styles.sub} numberOfLines={1}>
          {content.sub}
        </Text>
      </View>
      {minutes !== null && (
        <View style={styles.minutes} testID={`guidance-step-minutes-${step.id}`}>
          <Text style={styles.minutesValue}>{minutes}</Text>
          <Text style={styles.minutesUnit}>분</Text>
        </View>
      )}
    </View>
  );
};

const GuidanceStepRowImpl: React.FC<GuidanceStepRowProps> = ({
  step,
  status,
  isFirst,
  isLast,
  variant = 'guidance',
}) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  if (variant === 'prediction') {
    return <PredictionStepRow step={step} status={status} isFirst={isFirst} />;
  }

  const content = contentFor(step);
  const isDest = step.kind === 'alight';

  const nodeBg =
    status === 'done'
      ? semantic.positiveText
      : status === 'active'
        ? semantic.primaryNormal
        : isDest
          ? semantic.labelStrong
          : semantic.bgBase;
  const iconColor =
    status === 'upcoming' && !isDest ? semantic.labelAlt : semantic.bgBase;
  const railTopColor =
    status === 'done' || status === 'active' ? semantic.positiveText : semantic.lineNormal;
  const railBotColor = status === 'done' ? semantic.positiveText : semantic.lineNormal;

  return (
    <View
      style={styles.row}
      testID={`guidance-step-${step.id}`}
      accessibilityLabel={accessibilityLabelFor(content, status)}
    >
      <View style={styles.railColumn}>
        {!isFirst && <View style={[styles.railTop, { backgroundColor: railTopColor }]} />}
        {!isLast && <View style={[styles.railBottom, { backgroundColor: railBotColor }]} />}
        <View
          style={[
            styles.node,
            { backgroundColor: nodeBg },
            status === 'upcoming' && !isDest && styles.nodeOutline,
            status === 'active' && styles.nodeActiveGlow,
          ]}
        >
          <StepIcon step={step} status={status} color={iconColor} />
        </View>
      </View>

      <View style={[styles.content, isLast && styles.contentLast]}>
        <View style={styles.titleRow}>
          {content.lineId !== null && <LineBadge line={content.lineId as LineId} size={18} />}
          <Text
            style={[styles.title, status === 'done' && styles.titleDone]}
            numberOfLines={1}
          >
            {content.title}
          </Text>
          {META_LABEL[status] !== '' && (
            <Text
              style={[styles.meta, status === 'active' ? styles.metaActive : styles.metaDone]}
            >
              {META_LABEL[status]}
            </Text>
          )}
        </View>
        <Text style={[styles.sub, status === 'done' && styles.titleDone]} numberOfLines={1}>
          {content.sub}
        </Text>
      </View>
    </View>
  );
};

export const GuidanceStepRow = memo(GuidanceStepRowImpl);
GuidanceStepRow.displayName = 'GuidanceStepRow';

const createStyles = (semantic: WantedSemanticTheme): ReturnType<typeof StyleSheet.create> =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: WANTED_TOKENS.spacing.s3,
      minHeight: 70,
    },
    railColumn: {
      width: 28,
      alignItems: 'center',
    },
    railTop: {
      position: 'absolute',
      top: 0,
      height: 1,
      width: 2,
    },
    railBottom: {
      position: 'absolute',
      top: 1,
      bottom: 0,
      width: 2,
    },
    node: {
      width: 28,
      height: 28,
      borderRadius: WANTED_TOKENS.radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
      zIndex: 1,
    },
    nodeOutline: {
      borderWidth: 2,
      borderColor: semantic.lineNormal,
    },
    nodeActiveGlow: {
      borderWidth: 4,
      borderColor: semantic.primaryBg,
      width: 36,
      height: 36,
      marginTop: -3,
    },
    content: {
      flex: 1,
      paddingBottom: WANTED_TOKENS.spacing.s5,
    },
    contentLast: {
      paddingBottom: 0,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 28,
    },
    title: {
      flexShrink: 1,
      fontSize: MIN_FONT_SIZE,
      lineHeight: 22,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    titleDone: {
      color: semantic.labelStrong,
    },
    meta: {
      marginLeft: 'auto',
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('700'),
    },
    metaActive: {
      color: semantic.primaryNormal,
    },
    metaDone: {
      color: semantic.positiveText,
    },
    sub: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      marginTop: 2,
    },
  });

const createPredictionStyles = (
  semantic: WantedSemanticTheme,
): ReturnType<typeof StyleSheet.create> =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s3,
      paddingVertical: WANTED_TOKENS.spacing.s3,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      minHeight: 64,
    },
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
    iconCircle: {
      width: 40,
      height: 40,
      borderRadius: WANTED_TOKENS.radius.pill,
      backgroundColor: semantic.bgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    content: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    title: {
      flexShrink: 1,
      fontSize: MIN_FONT_SIZE,
      lineHeight: 22,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    sub: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
    },
    minutes: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 1,
    },
    minutesValue: {
      fontSize: 16,
      lineHeight: 22,
      fontFamily: weightToFontFamily('800'),
      color: semantic.labelStrong,
      fontVariant: ['tabular-nums'],
    },
    minutesUnit: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelAlt,
    },
  });
