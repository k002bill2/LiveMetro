/**
 * Weekly Statistics Chart
 * Displays weekly on-time rate trend using a line chart
 */

import React, { useMemo } from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import { ChartDataPoint } from '@/services/statistics/statisticsService';
import { useSemanticTokens } from '@/services/theme';
import {
  WANTED_TOKENS,
  typeStyle,
  type WantedSemanticTheme,
} from '@/styles/modernTheme';

// ============================================================================
// Types
// ============================================================================

interface WeeklyStatsChartProps {
  data: readonly ChartDataPoint[];
}

// ============================================================================
// Component
// ============================================================================

const WeeklyStatsChart: React.FC<WeeklyStatsChartProps> = ({ data }) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  if (data.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyText}>데이터가 부족합니다</Text>
      </View>
    );
  }

  const maxValue = Math.max(...data.map(d => d.y), 100);
  const minValue = Math.min(...data.map(d => d.y), 0);
  const range = maxValue - minValue;
  const chartHeight = 150;
  const chartWidth = Dimensions.get('window').width - 80;
  const barWidth = chartWidth / data.length - 8;

  const getBarHeight = (value: number): number => {
    if (range === 0) return chartHeight / 2;
    return ((value - minValue) / range) * chartHeight;
  };

  const getBarColor = (value: number): string => {
    if (value >= 90) return semantic.statusPositive;
    if (value >= 70) return semantic.statusCautionary;
    return semantic.statusNegative;
  };

  return (
    <View style={styles.container}>
      {/* Y-Axis Labels */}
      <View style={styles.yAxis}>
        <Text style={styles.yAxisLabel}>100%</Text>
        <Text style={styles.yAxisLabel}>50%</Text>
        <Text style={styles.yAxisLabel}>0%</Text>
      </View>

      {/* Chart Area */}
      <View style={styles.chartArea}>
        {/* Grid Lines */}
        <View style={[styles.gridLine, { top: 0 }]} />
        <View style={[styles.gridLine, { top: chartHeight / 2 }]} />
        <View style={[styles.gridLine, { top: chartHeight }]} />

        {/* Bars */}
        <View style={[styles.barsContainer, { height: chartHeight }]}>
          {data.map((point, index) => (
            <View key={index} style={styles.barWrapper}>
              <View
                style={[
                  styles.bar,
                  {
                    height: getBarHeight(point.y),
                    backgroundColor: getBarColor(point.y),
                    width: barWidth,
                  },
                ]}
              >
                <Text style={styles.barValue}>{point.y.toFixed(0)}%</Text>
              </View>
            </View>
          ))}
        </View>

        {/* X-Axis Labels */}
        <View style={styles.xAxis}>
          {data.map((point, index) => (
            <View key={index} style={[styles.xLabelWrapper, { width: barWidth + 8 }]}>
              <Text style={styles.xAxisLabel}>{String(point.x)}</Text>
              {point.label && (
                <Text style={styles.xAxisSubLabel}>{point.label}</Text>
              )}
            </View>
          ))}
        </View>
      </View>

      {/* Legend */}
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: semantic.statusPositive }]} />
          <Text style={styles.legendText}>90%+</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: semantic.statusCautionary }]} />
          <Text style={styles.legendText}>70-89%</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: semantic.statusNegative }]} />
          <Text style={styles.legendText}>70%↓</Text>
        </View>
      </View>
    </View>
  );
};

// ============================================================================
// Styles
// ============================================================================

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    container: {
      paddingTop: WANTED_TOKENS.spacing.s2,
    },
    emptyContainer: {
      height: 150,
      justifyContent: 'center',
      alignItems: 'center',
    },
    emptyText: {
      ...typeStyle('label2', '500'),
      color: semantic.labelAlt,
    },
    yAxis: {
      position: 'absolute',
      left: 0,
      top: 8,
      height: 150,
      justifyContent: 'space-between',
      width: 40,
    },
    yAxisLabel: {
      ...typeStyle('caption1'),
      color: semantic.labelAlt,
      textAlign: 'right',
      fontVariant: ['tabular-nums'],
    },
    chartArea: {
      marginLeft: 45,
      marginRight: 8,
    },
    gridLine: {
      position: 'absolute',
      left: 0,
      right: 0,
      height: 1,
      backgroundColor: semantic.lineSubtle,
    },
    barsContainer: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-around',
    },
    barWrapper: {
      alignItems: 'center',
    },
    bar: {
      borderTopLeftRadius: 6,
      borderTopRightRadius: 6,
      justifyContent: 'flex-start',
      alignItems: 'center',
      paddingTop: WANTED_TOKENS.spacing.s1,
      minHeight: 24,
    },
    barValue: {
      ...typeStyle('caption2', '700'),
      // Status fills are mode-invariant; a constant dark label keeps
      // 4.5:1+ on green/yellow/red (white fell to ~1.8:1 on yellow).
      color: WANTED_TOKENS.neutral[900],
      fontVariant: ['tabular-nums'],
    },
    xAxis: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      marginTop: WANTED_TOKENS.spacing.s2,
      paddingTop: WANTED_TOKENS.spacing.s1,
      borderTopWidth: 1,
      borderTopColor: semantic.lineNormal,
    },
    xLabelWrapper: {
      alignItems: 'center',
    },
    xAxisLabel: {
      ...typeStyle('caption2'),
      color: semantic.labelAlt,
    },
    xAxisSubLabel: {
      ...typeStyle('caption2', '500'),
      color: semantic.labelAlt,
      marginTop: 2,
    },
    legend: {
      flexDirection: 'row',
      justifyContent: 'flex-start',
      marginTop: WANTED_TOKENS.spacing.s3,
      gap: WANTED_TOKENS.spacing.s4,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s1,
    },
    legendDot: {
      width: 10,
      height: 10,
      borderRadius: 3,
    },
    legendText: {
      ...typeStyle('caption1'),
      color: semantic.labelAlt,
    },
  });

export default WeeklyStatsChart;
