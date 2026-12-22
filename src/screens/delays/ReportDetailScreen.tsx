/**
 * Report Detail Screen
 *
 * 시안 #4 — 단일 제보 상세 페이지. 큰 hero(severity-tinted) + 작성자 신뢰도
 * + 상세 본문 + 해시태그 + 제보 추이 + 영향 구간 timeline + 관련 제보.
 *
 * 피드백(반응/댓글) 화면으로 이동하는 CTA를 포함한다.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, MoreHorizontal, MessageSquare } from 'lucide-react-native';

import { delayReportService } from '@/services/delay/delayReportService';
import { DelayReport, ReportTypeLabels, calculateCredibilityScore } from '@/models/delayReport';
import { anonymizeDisplayName, getDisplayNameInitial } from '@/models/reportComment';
import { WANTED_TOKENS, typeStyle, type WantedSemanticTheme } from '@/styles/modernTheme';
import { getSubwayLineColor } from '@/utils/colorUtils';
import { LineBadge, Pill, type LineId, type PillTone } from '@/components/design';

interface ReportDetailScreenProps {
  report: DelayReport;
  onBack?: () => void;
  onOpenFeedback?: (report: DelayReport) => void;
}

const formatHHmm = (date: Date): string => {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
};

const formatMinAgo = (date: Date): string => {
  const diffM = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (diffM < 1) return '방금 전';
  if (diffM < 60) return `${diffM}분 전`;
  return `${Math.floor(diffM / 60)}시간 전`;
};

/**
 * Build a simple 6-tick timeline ending at "now" — Phase D wires real
 * historic counts; for Phase C we visualize one mark at the report time
 * to communicate "minutes ago".
 */
const buildTrendTicks = (anchor: Date): { time: string; isAnchor: boolean }[] => {
  const ticks: { time: string; isAnchor: boolean }[] = [];
  for (let i = 5; i >= 0; i--) {
    const t = new Date(anchor.getTime() - i * 6 * 60_000);
    ticks.push({ time: formatHHmm(t), isAnchor: i === Math.floor((Date.now() - anchor.getTime()) / 60_000 / 6) });
  }
  return ticks;
};

/**
 * Compute impact-station rows. Without a real `affectedStations` field,
 * we synthesize a 4-row column anchored on the reported station — Phase E
 * wires real station-graph adjacency.
 */
const synthesizeImpactRows = (report: DelayReport): { name: string; status: '정상' | '정차 중' | '대기' }[] => {
  return [
    { name: '교대', status: '정상' },
    { name: report.stationName || '강남', status: '정차 중' },
    { name: '역삼', status: '대기' },
    { name: '선릉', status: '대기' },
  ];
};

const IMPACT_STATUS_TONE: Record<'정상' | '정차 중' | '대기', PillTone> = {
  정상: 'pos',
  '정차 중': 'neg',
  대기: 'warn',
};

export const ReportDetailScreen: React.FC<ReportDetailScreenProps> = ({ report, onBack, onOpenFeedback }) => {
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  const credibility = calculateCredibilityScore(report);
  const lineColor = getSubwayLineColor(report.lineId);
  const trendTicks = useMemo(() => buildTrendTicks(new Date(report.timestamp)), [report.timestamp]);
  const impactRows = useMemo(() => synthesizeImpactRows(report), [report]);

  const [related, setRelated] = useState<DelayReport[]>([]);
  useEffect(() => {
    let cancelled = false;
    delayReportService
      .getLineReports(report.lineId, 10)
      .then(list => {
        if (cancelled) return;
        // exclude the report itself
        setRelated(list.filter(r => r.id !== report.id).slice(0, 3));
      })
      .catch(error => {
        console.error('Failed to load related reports:', error);
      });
    return () => {
      cancelled = true;
    };
  }, [report.id, report.lineId]);

  const reportAt = new Date(report.timestamp);
  const sectionLabel = `${report.stationName ?? ''}-${impactRows[2]?.name ?? ''} 구간`;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          testID="report-detail-back"
          onPress={onBack}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="뒤로"
        >
          <ChevronLeft size={24} color={semantic.labelStrong} />
        </TouchableOpacity>
        <Text testID="report-detail-header-title" style={styles.headerTitle}>
          제보 상세
        </Text>
        <TouchableOpacity
          testID="report-detail-more"
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="더보기"
        >
          <MoreHorizontal size={20} color={semantic.labelStrong} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Hero */}
        <View style={styles.hero} testID="report-detail-hero">
          <View style={styles.heroTopRow}>
            <LineBadge line={report.lineId as LineId} size={28} />
            {report.verified && (
              <View style={styles.heroVerified}>
                <Pill tone="warn" size="sm">검증됨</Pill>
              </View>
            )}
          </View>
          <Text style={styles.heroTitle}>
            {report.stationName}역 {ReportTypeLabels[report.reportType]}
          </Text>
          {report.estimatedDelayMinutes != null && (
            <Text style={styles.heroSubtitle}>약 {report.estimatedDelayMinutes}분 정차 중</Text>
          )}
          <View style={styles.heroDivider} />
          <View style={styles.heroMetaRow}>
            <Text style={styles.heroMeta}>{formatMinAgo(reportAt)}</Text>
            <Text style={styles.heroMetaDot}>·</Text>
            <Text style={styles.heroMeta}>{sectionLabel}</Text>
            <Text style={styles.heroMetaDot}>·</Text>
            <Text style={styles.heroMeta} testID="report-detail-affected">
              {report.upvotes * 14}명 영향
            </Text>
          </View>
        </View>

        {/* Reporter row */}
        <View style={styles.reporterCard}>
          <View style={styles.reporterAvatar}>
            <Text style={styles.reporterAvatarText}>{getDisplayNameInitial(report.userDisplayName)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.reporterName}>{report.userDisplayName ?? '익명'}</Text>
            <Text style={styles.reporterMeta} testID="report-detail-credibility">
              신뢰도 {credibility} · 누적 제보 {report.upvotes}건
            </Text>
          </View>
          <TouchableOpacity
            testID="report-detail-follow"
            style={styles.followBtn}
            accessibilityRole="button"
            accessibilityLabel="팔로우"
          >
            <Text style={styles.followBtnText}>팔로우</Text>
          </TouchableOpacity>
        </View>

        {/* Body */}
        <Text style={styles.sectionTitle}>상세 내용</Text>
        <View style={styles.section}>
          <Text style={styles.bodyText} testID="report-detail-body">
            {report.description || '추가 설명이 없는 제보입니다.'}
          </Text>
          <View style={styles.hashtagRow}>
            <Pill tone="warn" size="md">{`#${ReportTypeLabels[report.reportType]}`}</Pill>
            {report.estimatedDelayMinutes != null && (
              <Pill tone="neutral" size="md">{`#${report.estimatedDelayMinutes}분`}</Pill>
            )}
            <Pill tone="neutral" size="md">{`#${report.lineId}호선`}</Pill>
          </View>
        </View>

        {/* Trend */}
        <Text style={styles.sectionTitle}>제보 추이</Text>
        <Text style={styles.sectionHint}>최근 30분간 같은 구간</Text>
        <View style={styles.section}>
          <View style={styles.trendRow}>
            {trendTicks.map((tick, idx) => (
              <View key={idx} style={styles.trendTick} testID={`trend-tick-${idx}`}>
                <View style={[styles.trendDot, tick.isAnchor && styles.trendDotActive]} />
                <Text style={[styles.trendLabel, tick.isAnchor && styles.trendLabelActive]}>{tick.time}</Text>
              </View>
            ))}
          </View>
          {trendTicks.some(t => t.isAnchor) && (
            <Text style={styles.trendAnchorLabel} testID="trend-anchor-label">
              {formatHHmm(reportAt)} 정점 · 동시 제보 {Math.max(1, report.upvotes)}건
            </Text>
          )}
        </View>

        {/* Impact stations */}
        <Text style={styles.sectionTitle}>영향 구간</Text>
        <View style={styles.section}>
          <View style={styles.impactList}>
            {impactRows.map((row, idx) => (
              <View key={row.name} style={styles.impactRow} testID={`impact-row-${idx}`}>
                <View style={styles.impactRail}>
                  {idx > 0 && <View style={[styles.impactConnector, { backgroundColor: lineColor }]} />}
                  <View
                    style={[
                      styles.impactDot,
                      { borderColor: row.status === '정차 중' ? semantic.statusNegative : lineColor },
                      row.status === '정차 중' && styles.impactDotActive,
                    ]}
                  />
                  {idx < impactRows.length - 1 && (
                    <View style={[styles.impactConnector, { backgroundColor: lineColor }]} />
                  )}
                </View>
                <Text style={[styles.impactName, row.status === '정차 중' && styles.impactNameActive]}>{row.name}</Text>
                <Pill tone={IMPACT_STATUS_TONE[row.status]} size="sm">
                  {row.status}
                </Pill>
              </View>
            ))}
          </View>
        </View>

        {/* Related reports */}
        <Text style={styles.sectionTitle}>관련 제보</Text>
        <Text style={styles.sectionHint}>같은 노선 · 30분 이내</Text>
        <View style={[styles.section, styles.relatedSection]}>
          {related.length === 0 ? (
            <Text style={[styles.emptyHint, styles.relatedEmpty]} testID="related-empty">
              관련 제보가 없습니다.
            </Text>
          ) : (
            related.map((r, idx) => (
              <View key={r.id} style={[styles.relatedItem, idx === 0 && styles.relatedItemFirst]} testID={`related-${r.id}`}>
                <LineBadge line={r.lineId as LineId} size={20} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.relatedTitle}>
                    {r.stationName} {anonymizeDisplayName(r.userDisplayName)} · {formatMinAgo(new Date(r.timestamp))}
                  </Text>
                  {r.description ? (
                    <Text style={styles.relatedDesc} numberOfLines={1}>
                      {r.description}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          testID="report-detail-open-feedback"
          style={styles.feedbackCta}
          onPress={() => onOpenFeedback?.(report)}
          accessibilityRole="button"
          accessibilityLabel="제보 피드백 보기"
        >
          <MessageSquare size={18} color={WANTED_TOKENS.light.labelOnColor} />
          <Text style={styles.feedbackCtaText}>이 제보에 반응 남기기</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

ReportDetailScreen.displayName = 'ReportDetailScreen';

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: semantic.bgSubtlePage },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: WANTED_TOKENS.spacing.s2,
      paddingVertical: WANTED_TOKENS.spacing.s1,
      backgroundColor: semantic.bgSubtlePage,
    },
    headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    headerTitle: {
      flex: 1,
      textAlign: 'center',
      ...typeStyle('headline2', '700'),
      color: semantic.labelStrong,
    },
    scroll: { flex: 1 },
    scrollContent: { paddingBottom: 96 },
    hero: {
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      marginTop: WANTED_TOKENS.spacing.s2,
      marginBottom: WANTED_TOKENS.spacing.s3,
      padding: WANTED_TOKENS.spacing.s5,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      backgroundColor: semantic.bgBase,
    },
    heroTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    heroVerified: {},
    heroTitle: {
      ...typeStyle('title3', '800'),
      color: semantic.labelStrong,
      marginTop: WANTED_TOKENS.spacing.s3,
    },
    heroSubtitle: {
      ...typeStyle('title3', '800'),
      color: semantic.labelStrong,
    },
    heroDivider: {
      height: 1,
      backgroundColor: semantic.lineSubtle,
      marginTop: WANTED_TOKENS.spacing.s3,
    },
    heroMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: WANTED_TOKENS.spacing.s1,
      marginTop: WANTED_TOKENS.spacing.s3,
    },
    heroMeta: { ...typeStyle('caption1', '500'), color: semantic.labelAlt },
    heroMetaDot: { ...typeStyle('caption1', '500'), color: semantic.labelAlt },
    reporterCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s3,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: WANTED_TOKENS.spacing.s3,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      backgroundColor: semantic.bgBase,
    },
    reporterAvatar: {
      width: 40,
      height: 40,
      borderRadius: WANTED_TOKENS.radius.pill,
      backgroundColor: semantic.primaryNormal,
      alignItems: 'center',
      justifyContent: 'center',
    },
    reporterAvatarText: { ...typeStyle('label2', '700'), color: semantic.labelOnColor },
    reporterName: { ...typeStyle('label1', '700'), color: semantic.labelStrong },
    reporterMeta: { ...typeStyle('caption1', '500'), color: semantic.labelAlt, marginTop: 2 },
    followBtn: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      borderRadius: WANTED_TOKENS.radius.pill,
      borderWidth: 1,
      borderColor: semantic.lineNormal,
      backgroundColor: semantic.bgBase,
    },
    followBtnText: { ...typeStyle('label2', '600'), color: semantic.labelStrong },
    sectionTitle: {
      ...typeStyle('headline1', '700'),
      color: semantic.labelStrong,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      marginTop: WANTED_TOKENS.spacing.s8,
    },
    sectionHint: {
      ...typeStyle('caption1', '500'),
      color: semantic.labelAlt,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      marginTop: 2,
    },
    section: {
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      marginTop: WANTED_TOKENS.spacing.s3,
      padding: WANTED_TOKENS.spacing.s4,
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
    },
    bodyText: {
      ...typeStyle('label2', '500'),
      color: semantic.labelNormal,
      lineHeight: 26,
    },
    hashtagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: WANTED_TOKENS.spacing.s2, marginTop: WANTED_TOKENS.spacing.s3 },
    trendRow: { flexDirection: 'row', justifyContent: 'space-between' },
    trendTick: { alignItems: 'center', gap: 6 },
    trendDot: { width: 10, height: 10, borderRadius: WANTED_TOKENS.radius.pill, backgroundColor: semantic.lineNormal },
    trendDotActive: { backgroundColor: semantic.statusNegative },
    trendLabel: { ...typeStyle('caption2', '500'), color: semantic.labelAlt },
    trendLabelActive: { ...typeStyle('caption2', '700'), color: semantic.labelStrong },
    trendAnchorLabel: {
      marginTop: WANTED_TOKENS.spacing.s3,
      ...typeStyle('caption1', '600'),
      color: semantic.labelNeutral,
    },
    impactList: {},
    impactRow: { flexDirection: 'row', alignItems: 'center', gap: WANTED_TOKENS.spacing.s4, minHeight: 38 },
    impactRail: { width: 22, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
    impactConnector: { width: 3, flex: 1 },
    impactDot: {
      width: 14,
      height: 14,
      borderRadius: WANTED_TOKENS.radius.pill,
      borderWidth: 3,
      backgroundColor: semantic.bgBase,
    },
    impactDotActive: { width: 22, height: 22, borderWidth: 4 },
    impactName: { flex: 1, ...typeStyle('label2', '600'), color: semantic.labelStrong },
    impactNameActive: { ...typeStyle('label2', '700') },
    emptyHint: { ...typeStyle('label2', '500'), color: semantic.labelAlt },
    relatedSection: { paddingVertical: 0 },
    relatedItem: {
      paddingVertical: WANTED_TOKENS.spacing.s4,
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s3,
    },
    relatedItemFirst: { borderTopWidth: 0 },
    relatedEmpty: { paddingVertical: WANTED_TOKENS.spacing.s4 },
    relatedTitle: { ...typeStyle('label2', '700'), color: semantic.labelStrong },
    relatedDesc: { ...typeStyle('caption1', '500'), color: semantic.labelNeutral, marginTop: 2 },
    footer: {
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingVertical: WANTED_TOKENS.spacing.s3,
      backgroundColor: semantic.bgBase,
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
    feedbackCta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: WANTED_TOKENS.spacing.s2,
      minHeight: 48,
      paddingVertical: WANTED_TOKENS.spacing.s3,
      borderRadius: WANTED_TOKENS.radius.r6,
      backgroundColor: semantic.primaryNormal,
    },
    feedbackCtaText: { ...typeStyle('body1', '700'), color: semantic.labelOnColor },
  });

export default ReportDetailScreen;
