/**
 * Line Usage Pie Chart
 * Displays subway line usage distribution
 */

import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { LineUsageData } from '@/services/statistics/statisticsService';
import { useSemanticTokens } from '@/services/theme';
import {
  WANTED_TOKENS,
  typeStyle,
  type WantedSemanticTheme,
} from '@/styles/modernTheme';

// ============================================================================
// Types
// ============================================================================

interface LineUsagePieChartProps {
  data: readonly LineUsageData[];
}

// ============================================================================
// Component
// ============================================================================

const LineUsagePieChart: React.FC<LineUsagePieChartProps> = ({ data }) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  if (data.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyText}>데이터가 없습니다</Text>
      </View>
    );
  }

  // Calculate cumulative percentages for pie segments
  let cumulativePercentage = 0;
  const segments = data.map(item => {
    const startAngle = cumulativePercentage * 3.6; // 360 / 100
    cumulativePercentage += item.percentage;
    const endAngle = cumulativePercentage * 3.6;
    return { ...item, startAngle, endAngle };
  });

  // Simple pie visualization using bars (for compatibility)
  const totalTrips = data.reduce((sum, d) => sum + d.tripCount, 0);

  return (
    <View style={styles.container}>
      {/* Visual Representation */}
      <View style={styles.visualContainer}>
        {/* Circular Progress Indicator */}
        <View style={styles.circleContainer}>
          <View style={styles.outerCircle}>
            {segments.map((segment, index) => (
              <View
                key={index}
                style={[
                  styles.segment,
                  {
                    backgroundColor: segment.color,
                    transform: [{ rotate: `${segment.startAngle}deg` }],
                    opacity: 0.9 - index * 0.1,
                  },
                ]}
              />
            ))}
            <View style={styles.innerCircle}>
              <Text style={styles.totalLabel}>총</Text>
              <Text style={styles.totalValue}>{totalTrips}</Text>
              <Text style={styles.totalUnit}>회</Text>
            </View>
          </View>
        </View>

        {/* Horizontal Bar Chart as Alternative to Pie */}
        <View style={styles.barChart}>
          {data.slice(0, 5).map((item, index) => (
            <View key={index} style={styles.barRow}>
              <View style={styles.barLabel}>
                <View
                  style={[styles.colorIndicator, { backgroundColor: item.color }]}
                />
                <Text style={styles.lineName}>{item.lineName}</Text>
              </View>
              <View style={styles.barContainer}>
                <View
                  style={[
                    styles.barFill,
                    {
                      width: `${item.percentage}%`,
                      backgroundColor: item.color,
                    },
                  ]}
                />
              </View>
              <Text style={styles.percentage}>{item.percentage}%</Text>
            </View>
          ))}
        </View>
      </View>

      {/* Legend */}
      <View style={styles.legend}>
        {data.map((item, index) => (
          <View key={index} style={styles.legendItem}>
            <View
              style={[styles.legendDot, { backgroundColor: item.color }]}
            />
            <Text style={styles.legendText}>
              {item.lineName}: {item.tripCount}회
            </Text>
          </View>
        ))}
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
      paddingTop: 0,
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
    visualContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s5,
      marginBottom: WANTED_TOKENS.spacing.s4,
    },
    barChart: {
      flex: 1,
      gap: 10,
    },
    barRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    barLabel: {
      width: 70,
      flexDirection: 'row',
      alignItems: 'center',
    },
    colorIndicator: {
      width: 12,
      height: 12,
      borderRadius: WANTED_TOKENS.radius.pill,
      marginRight: 6,
    },
    lineName: {
      ...typeStyle('caption2'),
      color: semantic.labelNeutral,
    },
    barContainer: {
      flex: 1,
      height: 8,
      backgroundColor: semantic.bgSubtle,
      borderRadius: WANTED_TOKENS.radius.r2,
      overflow: 'hidden',
      marginHorizontal: WANTED_TOKENS.spacing.s2,
    },
    barFill: {
      height: '100%',
      borderRadius: WANTED_TOKENS.radius.r2,
    },
    percentage: {
      width: 40,
      ...typeStyle('caption1', '800'),
      color: semantic.labelStrong,
      textAlign: 'right',
      fontVariant: ['tabular-nums'],
    },
    circleContainer: {
      width: 110,
      height: 110,
      alignItems: 'center',
      justifyContent: 'center',
    },
    outerCircle: {
      width: 110,
      height: 110,
      borderRadius: 55,
      backgroundColor: semantic.bgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    segment: {
      position: 'absolute',
      width: 55,
      height: 110,
      left: 55,
      transformOrigin: 'left center',
    },
    innerCircle: {
      width: 80,
      height: 80,
      borderRadius: 40,
      backgroundColor: semantic.bgBase,
      alignItems: 'center',
      justifyContent: 'center',
    },
    totalLabel: {
      ...typeStyle('caption1'),
      color: semantic.labelAlt,
    },
    totalValue: {
      ...typeStyle('headline1', '800'),
      color: semantic.labelStrong,
      fontVariant: ['tabular-nums'],
    },
    totalUnit: {
      ...typeStyle('caption1'),
      color: semantic.labelAlt,
    },
    legend: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'flex-start',
      gap: WANTED_TOKENS.spacing.s3,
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

export default LineUsagePieChart;
