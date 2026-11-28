/**
 * Delay Statistics Chart
 * Displays delay minutes by day of week as a bar chart
 */

import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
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

interface DelayStatsChartProps {
  data: readonly ChartDataPoint[];
}

// ============================================================================
// Component
// ============================================================================

const DelayStatsChart: React.FC<DelayStatsChartProps> = ({ data }) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  if (data.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyText}>데이터가 부족합니다</Text>
      </View>
    );
  }

  const maxValue = Math.max(...data.map(d => d.y), 1);
  const chartHeight = 120;

  const getBarHeight = (value: number): number => {
    if (maxValue === 0) return 0;
    return (value / maxValue) * chartHeight;
  };

  const getBarColor = (value: number): string => {
    if (value === 0) return semantic.bgSubtle;
    if (value <= 3) return semantic.statusPositive;
    if (value <= 7) return semantic.statusCautionary;
    return semantic.statusNegative;
  };

  return (
    <View style={styles.container}>
      {/* Chart Area */}
      <View style={[styles.chartArea, { height: chartHeight }]}>
        {data.map((point, index) => (
          <View key={index} style={styles.barColumn}>
            <View style={styles.barWrapper}>
              {point.y > 0 && (
                <Text style={styles.barValue}>{point.y.toFixed(1)}</Text>
              )}
              <View
                style={[
                  styles.bar,
                  {
                    height: Math.max(getBarHeight(point.y), 4),
                    backgroundColor: getBarColor(point.y),
                  },
                ]}
              />
            </View>
            <Text style={styles.dayLabel}>{String(point.x)}</Text>
          </View>
        ))}
      </View>

      {/* Summary */}
      <View style={styles.summary}>
        <Text style={styles.summaryText}>
          평균: {(data.reduce((sum, d) => sum + d.y, 0) / data.length).toFixed(1)}분
        </Text>
        <Text style={styles.summaryText}>
          최대: {maxValue.toFixed(1)}분
        </Text>
      </View>

      {/* Legend */}
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: semantic.statusPositive }]} />
          <Text style={styles.legendText}>0-3분</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: semantic.statusCautionary }]} />
          <Text style={styles.legendText}>4-7분</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: semantic.statusNegative }]} />
          <Text style={styles.legendText}>7분+</Text>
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
      height: 120,
      justifyContent: 'center',
      alignItems: 'center',
    },
    emptyText: {
      ...typeStyle('label2', '500'),
      color: semantic.labelAlt,
    },
    chartArea: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      alignItems: 'flex-end',
      gap: WANTED_TOKENS.spacing.s3,
    },
    barColumn: {
      alignItems: 'center',
      flex: 1,
    },
    barWrapper: {
      alignItems: 'stretch',
      alignSelf: 'stretch',
      justifyContent: 'flex-end',
      flex: 1,
    },
    bar: {
      borderRadius: 6,
      minHeight: 4,
    },
    barValue: {
      ...typeStyle('caption1'),
      color: semantic.labelAlt,
      marginBottom: WANTED_TOKENS.spacing.s1,
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
    dayLabel: {
      ...typeStyle('caption1'),
      color: semantic.labelAlt,
      marginTop: 6,
    },
    summary: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: WANTED_TOKENS.spacing.s6,
      marginTop: WANTED_TOKENS.spacing.s4,
      paddingTop: WANTED_TOKENS.spacing.s3,
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
    summaryText: {
      ...typeStyle('caption1'),
      color: semantic.labelNeutral,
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

export default DelayStatsChart;
