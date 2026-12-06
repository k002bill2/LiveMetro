/**
 * Statistics Dashboard Screen
 * Displays user commute statistics with charts and insights
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { View, Text, StyleSheet, ScrollView, RefreshControl, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BarChart3 } from 'lucide-react-native';
import { useAuth } from '@/services/auth/AuthContext';

import { WANTED_TOKENS, typeStyle, weightToFontFamily, type WantedSemanticTheme, MIN_FONT_SIZE } from '@/styles/modernTheme';
import { statisticsService, StatsSummary, WeeklyStats } from '@/services/statistics/statisticsService';
import { commuteLogService } from '@/services/pattern';
import { CommuteLog } from '@/models/pattern';
import WeeklyStatsChart from '@/components/statistics/WeeklyStatsChart';
import DelayStatsChart from '@/components/statistics/DelayStatsChart';
import LineUsagePieChart from '@/components/statistics/LineUsagePieChart';

// ============================================================================
// Types
// ============================================================================

// Time range type - exported for future use
export type TimeRange = 'week' | 'month' | 'all';

// ============================================================================
// Component
// ============================================================================

const StatisticsDashboardScreen: React.FC = () => {
  const { user } = useAuth();
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [logs, setLogs] = useState<readonly CommuteLog[]>([]);
  const [summary, setSummary] = useState<StatsSummary | null>(null);
  const [weeklyStats, setWeeklyStats] = useState<WeeklyStats | null>(null);
  // Time range filter - to be implemented
  // const [timeRange, setTimeRange] = useState<TimeRange>('month');

  const loadData = useCallback(async () => {
    if (!user?.id) return;

    try {
      // Load commute logs
      const allLogs = await commuteLogService.getCommuteLogs(user.id);
      setLogs(allLogs);

      // Calculate summary
      const summaryData = await statisticsService.calculateSummary(allLogs);
      setSummary(summaryData);

      // Get current week stats
      const today = new Date();
      const weekStart = new Date(today);
      weekStart.setDate(weekStart.getDate() - weekStart.getDay() + 1);
      weekStart.setHours(0, 0, 0, 0);

      const weekData = statisticsService.getWeeklyStats(allLogs, weekStart);
      setWeeklyStats(weekData);
    } catch (error) {
      console.error('Failed to load statistics:', error);
    }
  }, [user?.id]);

  useEffect(() => {
    const initData = async (): Promise<void> => {
      setLoading(true);
      await loadData();
      setLoading(false);
    };

    initData();
  }, [loadData]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={semantic.primaryNormal} />
          <Text style={styles.loadingText}>통계 로딩 중...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!summary || logs.length === 0) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.emptyContainer}>
          <View
            style={styles.emptyIcon}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <BarChart3 size={48} color={semantic.labelAlt} strokeWidth={1.6} />
          </View>
          <Text style={styles.emptyTitle}>통계 데이터가 없습니다</Text>
          <Text style={styles.emptyDescription}>
            출퇴근 기록이 쌓이면 통계를 확인할 수 있어요
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const lineUsageData = statisticsService.getLineUsageData(logs);
  const delayDistribution = statisticsService.getDelayDistribution(logs);
  const weeklyTrendData = statisticsService.getWeeklyTrendData(logs);
  const delayByDayData = statisticsService.getDelayByDayData(logs);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Header — design handoff (rest.jsx 215-223): "나의 통계" title +
            period subtitle ("YYYY년 M월 · 이번 주"). The Korean date is
            built locally (Intl narrow locale isn't guaranteed on Android). */}
        <View style={styles.header}>
          <Text style={styles.title}>나의 통계</Text>
          <Text style={styles.periodSubtitle}>
            {(() => {
              const now = new Date();
              return `${now.getFullYear()}년 ${now.getMonth() + 1}월 · 이번 주`;
            })()}
          </Text>
        </View>

        {/* KPI grid — 2×2 cards (rest.jsx 226-245). Replaces the previous
            StatsSummaryCard: same data, denser layout that matches the
            Wanted handoff. Tone-driven color emphasizes good (green) vs
            problem (red) signals. */}
        <View style={styles.kpiGrid}>
          {[
            {
              label: '정시 운행률',
              value: Math.round(summary.onTimeRate),
              unit: '%',
              tone: 'pos' as const,
            },
            {
              label: '평균 지연',
              value: Number(summary.avgDelayMinutes.toFixed(1)),
              unit: '분',
              tone: 'neutral' as const,
            },
            {
              label: '이용 횟수',
              value: weeklyStats?.totalTrips ?? summary.totalTrips,
              unit: '회',
              tone: 'neutral' as const,
            },
            {
              label: '총 지연',
              value: Math.round(summary.totalDelayMinutes),
              unit: '분',
              tone: summary.totalDelayMinutes > 0 ? ('neg' as const) : ('neutral' as const),
            },
          ].map((kpi) => {
            const valueColor =
              kpi.tone === 'pos'
                ? semantic.statusPositive
                : kpi.tone === 'neg'
                ? semantic.statusNegative
                : semantic.labelStrong;
            return (
              <View key={kpi.label} style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>{kpi.label}</Text>
                <View style={styles.kpiValueRow}>
                  <Text style={[styles.kpiValue, { color: valueColor }]}>
                    {kpi.value}
                  </Text>
                  <Text style={[styles.kpiUnit, { color: valueColor }]}>{kpi.unit}</Text>
                </View>
              </View>
            );
          })}
        </View>

        {/* Weekly On-Time Rate Chart — section title sits above the card */}
        <Text style={[styles.sectionTitle, styles.sectionTitleWithHint]}>주간 정시율 추이</Text>
        <Text style={styles.sectionHint}>최근 8주</Text>
        <View style={styles.chartSection}>
          <WeeklyStatsChart data={weeklyTrendData} />
        </View>

        {/* Line Usage Pie Chart */}
        {lineUsageData.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>노선별 이용</Text>
            <View style={styles.chartSection}>
                <LineUsagePieChart data={lineUsageData} />
              </View>
            </>
          )}
  
          {/* Delay by Day Chart */}
          <Text style={styles.sectionTitle}>요일별 평균 지연</Text>
          <View style={styles.chartSection}>
            <DelayStatsChart data={delayByDayData} />
          </View>
  
          {/* Delay Distribution */}
          <Text style={styles.sectionTitle}>지연 시간 분포</Text>
          <View style={styles.chartSection}>
            <View style={styles.distributionContainer}>
              {delayDistribution.map((item, index) => (
                <View key={index} style={styles.distributionItem}>
                  <View style={styles.distributionBar}>
                    <View
                      style={[
                        styles.distributionFill,
                        { width: `${Math.min(item.percentage * 2, 100)}%` },
                      ]}
                    />
                  </View>
                  <Text style={styles.distributionLabel}>{item.range}</Text>
                  <Text style={styles.distributionValue}>
                    {item.count}회 ({item.percentage}%)
                  </Text>
                </View>
              ))}
            </View>
          </View>
  
          {/* This Week Summary */}
          {weeklyStats && (
            <>
              <Text style={styles.sectionTitle}>이번 주 요약</Text>
              <View style={styles.chartSection}>
              <View style={styles.weekSummary}>
                <View style={styles.weekSummaryItem}>
                  <Text style={styles.weekSummaryValue}>
                    {weeklyStats.totalTrips}
                  </Text>
                  <Text style={styles.weekSummaryLabel}>총 이동</Text>
                </View>
                <View style={styles.weekSummaryItem}>
                  <Text style={styles.weekSummaryValue}>
                    {weeklyStats.delayedTrips}
                  </Text>
                  <Text style={styles.weekSummaryLabel}>지연 횟수</Text>
                </View>
                <View style={styles.weekSummaryItem}>
                  <Text style={styles.weekSummaryValue}>
                    {weeklyStats.onTimeRate.toFixed(0)}%
                  </Text>
                  <Text style={styles.weekSummaryLabel}>정시율</Text>
                </View>
              </View>
            </View>
          </>
        )}

        {/* Insights */}
        <Text style={styles.sectionTitle}>인사이트</Text>
        <View style={styles.insightsSection}>
          <View style={styles.insightCard}>
            {summary.mostUsedLine && (
              <Text style={styles.insightText}>
                • 가장 많이 이용한 노선: {summary.mostUsedLine}
              </Text>
            )}
            {summary.mostDelayedLine && (
              <Text style={styles.insightText}>
                • 지연이 잦은 노선: {summary.mostDelayedLine}
              </Text>
            )}
            {summary.streakDays > 0 && (
              <Text style={styles.insightText}>
                • 연속 기록: {summary.streakDays}일 🔥
              </Text>
            )}
            {summary.avgDelayMinutes > 0 && (
              <Text style={styles.insightText}>
                • 평균 지연 시간: {summary.avgDelayMinutes.toFixed(1)}분
              </Text>
            )}
          </View>
        </View>

        <View style={styles.footer} />
      </ScrollView>
    </SafeAreaView>
  );
};

// ============================================================================
// Styles
// ============================================================================

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: semantic.bgSubtlePage,
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    loadingText: {
      marginTop: WANTED_TOKENS.spacing.s3,
      ...typeStyle('body1', '500'),
      color: semantic.labelAlt,
    },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: WANTED_TOKENS.spacing.s10,
    },
    emptyIcon: {
      marginBottom: WANTED_TOKENS.spacing.s4,
    },
    emptyTitle: {
      ...typeStyle('heading2'),
      color: semantic.labelStrong,
      marginBottom: WANTED_TOKENS.spacing.s2,
    },
    emptyDescription: {
      ...typeStyle('label1', '500'),
      color: semantic.labelAlt,
      textAlign: 'center',
    },
    // Design top bar: centered 17/600 title in a 60pt-tall row, period
    // subtitle below it (label2 · labelAlt).
    header: {
      paddingBottom: WANTED_TOKENS.spacing.s3,
    },
    title: {
      ...typeStyle('headline2'),
      color: semantic.labelStrong,
      textAlign: 'center',
      paddingVertical: 18,
    },
    periodSubtitle: {
      ...typeStyle('label2', '500'),
      color: semantic.labelAlt,
    },
    kpiGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: WANTED_TOKENS.spacing.s2,
    },
    kpiCard: {
      // Two cards per row: 50% minus half the gap.
      flexBasis: '48%',
      flexGrow: 1,
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r8,
      padding: WANTED_TOKENS.spacing.s4,
      gap: WANTED_TOKENS.spacing.s1,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
    },
    kpiLabel: {
      ...typeStyle('caption1'),
      color: semantic.labelAlt,
    },
    kpiValueRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 2,
    },
    kpiValue: {
      fontSize: 32,
      lineHeight: 40,
      fontFamily: weightToFontFamily('800'),
      letterSpacing: -0.64,
      fontVariant: ['tabular-nums'],
    },
    kpiUnit: {
      ...typeStyle('body2', '700'),
      color: semantic.labelStrong,
    },
    chartSection: {
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r8,
      padding: WANTED_TOKENS.spacing.s4,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
    },
    // Section heading sits above its card (design .sec: 28 top / 12 bottom,
    // headline1 · 700 · labelStrong).
    sectionTitle: {
      ...typeStyle('headline1', '700'),
      color: semantic.labelStrong,
      paddingTop: 28,
      paddingBottom: WANTED_TOKENS.spacing.s3,
    },
    // 23: 제목 아래 hint(.rs 13/18 labelAlt) — 제목 아래 여백을 hint 뒤로 옮긴다.
    sectionTitleWithHint: {
      paddingBottom: WANTED_TOKENS.spacing.s1,
    },
    sectionHint: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontWeight: '500',
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      paddingBottom: WANTED_TOKENS.spacing.s3,
    },
    distributionContainer: {
      gap: WANTED_TOKENS.spacing.s3,
    },
    distributionItem: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    distributionBar: {
      flex: 1,
      height: WANTED_TOKENS.spacing.s3,
      backgroundColor: semantic.bgSubtle,
      borderRadius: WANTED_TOKENS.radius.r2,
      overflow: 'hidden',
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    distributionFill: {
      height: '100%',
      backgroundColor: semantic.primaryNormal,
      borderRadius: WANTED_TOKENS.radius.r2,
    },
    distributionLabel: {
      width: 60,
      ...typeStyle('caption1'),
      color: semantic.labelAlt,
    },
    distributionValue: {
      width: 80,
      ...typeStyle('caption1', '700'),
      color: semantic.labelStrong,
      textAlign: 'right',
      fontVariant: ['tabular-nums'],
    },
    weekSummary: {
      flexDirection: 'row',
      justifyContent: 'space-around',
    },
    weekSummaryItem: {
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s1,
    },
    weekSummaryValue: {
      ...typeStyle('title2', '800'),
      color: semantic.labelStrong,
      fontVariant: ['tabular-nums'],
    },
    weekSummaryLabel: {
      ...typeStyle('caption1'),
      color: semantic.labelAlt,
    },
    insightsSection: {
      marginBottom: WANTED_TOKENS.spacing.s4,
    },
    insightCard: {
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r8,
      padding: WANTED_TOKENS.spacing.s4,
      gap: WANTED_TOKENS.spacing.s2,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
    },
    insightText: {
      ...typeStyle('label1', '500'),
      color: semantic.labelNeutral,
    },
    footer: {
      height: WANTED_TOKENS.spacing.s6,
    },
  });

export default StatisticsDashboardScreen;
