/**
 * Report Feedback Screen
 *
 * 시안 #5 — 단일 제보의 반응 분포(4-bucket bar) + 댓글 list + 댓글 작성.
 * 상세 화면(`ReportDetailScreen`)에서 진입.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, Bell, Send } from 'lucide-react-native';

import { useAuth } from '@/services/auth/AuthContext';

import { delayReportService } from '@/services/delay/delayReportService';
import { reportCommentService } from '@/services/delay/reportCommentService';
import { DelayReport, ReportTypeLabels, REACTION_KINDS, ReactionKind, ReactionLabels, ReactionCounts, emptyReactionCounts, totalReactions } from '@/models/delayReport';
import { CommentSortMode, CommentSortLabels, ReportComment, anonymizeDisplayName, getDisplayNameInitial } from '@/models/reportComment';
import { LineBadge, Pill, type LineId } from '@/components/design';
import { WANTED_TOKENS, typeStyle, type WantedSemanticTheme } from '@/styles/modernTheme';

interface ReportFeedbackScreenProps {
  report: DelayReport;
  onBack?: () => void;
}

const REACTION_BAR_COLORS: Record<ReactionKind, string> = {
  helped: '#1D4ED8',
  same: '#16A34A',
  recovered: '#9333EA',
  differ: '#DC2626',
};

interface ReactionState {
  reactions: ReactionCounts;
  myReaction: ReactionKind | null;
}

/** Apply one user's reaction transition (prev → next) to the counts. */
const applyReactionChange = (
  counts: ReactionCounts,
  prev: ReactionKind | null,
  next: ReactionKind | null,
): ReactionCounts => {
  const updated = { ...counts };
  if (prev) updated[prev] = Math.max(0, (updated[prev] ?? 0) - 1);
  if (next) updated[next] = (updated[next] ?? 0) + 1;
  return updated;
};

const formatMinAgo = (date: Date): string => {
  const diffM = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (diffM < 1) return '방금 전';
  if (diffM < 60) return `${diffM}분 전`;
  return `${Math.floor(diffM / 60)}시간 전`;
};

export const ReportFeedbackScreen: React.FC<ReportFeedbackScreenProps> = ({ report, onBack }) => {
  const { user } = useAuth();
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  const initialReactions: ReactionCounts = report.reactions ?? emptyReactionCounts();
  const initialMyReaction: ReactionKind | null =
    user && report.reactedBy ? (report.reactedBy[user.id] ?? null) : null;
  const [reactions, setReactions] = useState<ReactionCounts>(initialReactions);
  const [myReaction, setMyReaction] = useState<ReactionKind | null>(initialMyReaction);
  // Last state the server is known to hold (entry prop, then each successful
  // write). A failed write must roll back here, not to the entry prop —
  // otherwise the next write sends a stale previousKind and the rules reject it.
  const lastConfirmedRef = useRef<ReactionState>({ reactions: initialReactions, myReaction: initialMyReaction });
  // One reaction write (including its failure re-sync) at a time, so a late
  // re-sync can never overwrite a newer tap's state.
  const reactionInFlightRef = useRef<boolean>(false);
  const [sort, setSort] = useState<CommentSortMode>('newest');
  const [comments, setComments] = useState<ReportComment[]>([]);
  const [loadingComments, setLoadingComments] = useState<boolean>(true);
  const [draft, setDraft] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    setLoadingComments(true);
    reportCommentService
      .listComments(report.id, sort)
      .then(list => {
        if (cancelled) return;
        setComments(list);
        setLoadingComments(false);
      })
      .catch(error => {
        if (cancelled) return;
        console.error('Failed to load comments:', error);
        setLoadingComments(false);
      });
    return () => {
      cancelled = true;
    };
  }, [report.id, sort]);

  const total = totalReactions(reactions);
  const totalParticipants = total === 0 ? 0 : total;

  const applyReactionState = useCallback((next: ReactionState) => {
    lastConfirmedRef.current = next;
    setReactions(next.reactions);
    setMyReaction(next.myReaction);
  }, []);

  const handleReaction = useCallback(
    async (kind: ReactionKind) => {
      if (!user) {
        Alert.alert('알림', '로그인 후 반응을 남길 수 있어요.');
        return;
      }
      if (reactionInFlightRef.current) return;
      reactionInFlightRef.current = true;
      const previousKind = myReaction;
      const nextKind = myReaction === kind ? null : kind;
      try {
        // Optimistic update
        setReactions(prev => applyReactionChange(prev, previousKind, nextKind));
        setMyReaction(nextKind);
        if (nextKind === null) {
          await delayReportService.clearReaction(report.id, user.id, kind);
        } else {
          await delayReportService.setReaction(report.id, user.id, previousKind, kind);
        }
        const confirmed = lastConfirmedRef.current;
        lastConfirmedRef.current = {
          reactions: applyReactionChange(confirmed.reactions, confirmed.myReaction, nextKind),
          myReaction: nextKind,
        };
      } catch (error) {
        console.error('Failed to toggle reaction:', error);
        // Re-sync with the server; fall back to the last confirmed state.
        const fresh = await delayReportService.getReport(report.id);
        applyReactionState(
          fresh
            ? { reactions: fresh.reactions ?? emptyReactionCounts(), myReaction: fresh.reactedBy?.[user.id] ?? null }
            : lastConfirmedRef.current,
        );
        Alert.alert('오류', '반응을 저장하지 못했습니다.');
      } finally {
        reactionInFlightRef.current = false;
      }
    },
    [user, myReaction, report.id, applyReactionState],
  );

  const handleSubmitComment = useCallback(async () => {
    if (!user || draft.trim().length === 0) return;
    setSubmitting(true);
    try {
      const newId = await reportCommentService.addComment({
        reportId: report.id,
        userId: user.id,
        userDisplayName: anonymizeDisplayName(user.displayName),
        text: draft,
      });
      const newComment: ReportComment = {
        id: newId,
        reportId: report.id,
        userId: user.id,
        userDisplayName: anonymizeDisplayName(user.displayName),
        text: draft.trim(),
        createdAt: new Date(),
        likes: 0,
        likedBy: [],
        replyCount: 0,
      };
      setComments(prev => [newComment, ...prev]);
      setDraft('');
    } catch (error) {
      console.error('Failed to add comment:', error);
      Alert.alert('오류', '댓글을 저장하지 못했습니다.');
    } finally {
      setSubmitting(false);
    }
  }, [user, draft, report.id]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          testID="feedback-back"
          onPress={onBack}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="뒤로"
        >
          <ChevronLeft size={24} color={semantic.labelStrong} />
        </TouchableOpacity>
        <Text testID="feedback-header-title" style={styles.headerTitle}>
          제보 피드백
        </Text>
        <TouchableOpacity
          testID="feedback-bell"
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="알림"
        >
          <Bell size={20} color={semantic.labelStrong} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Hero summary */}
        <View style={styles.summary} testID="feedback-summary">
          <View style={styles.summaryHeaderRow}>
            <LineBadge line={report.lineId as LineId} size={22} />
            <Text style={styles.summaryStation}>{report.stationName}</Text>
            <Pill tone="warn" size="sm">{`#${ReportTypeLabels[report.reportType]}`}</Pill>
            <View style={{ flex: 1 }} />
            <Text style={styles.summaryTime}>{formatMinAgo(new Date(report.timestamp))}</Text>
          </View>
          <Text style={styles.summaryHeadline}>
            {report.stationName}역 사이 {ReportTypeLabels[report.reportType]}로 {report.estimatedDelayMinutes ?? 5}분 정차 중
          </Text>
        </View>

        {/* Reactions */}
        <Text style={styles.sectionTitle}>이 제보에 대한 반응</Text>
        <Text style={styles.sectionHint} testID="feedback-total-participants">
          총 {totalParticipants}명 참여
        </Text>
        <View style={styles.section}>
          <View style={styles.reactionBarRow}>
            {REACTION_KINDS.map(kind => {
              const count = reactions[kind] ?? 0;
              const pct = total === 0 ? 0 : (count / total) * 100;
              return (
                <View key={kind} style={styles.reactionBarSegmentWrap} testID={`reaction-bar-${kind}`}>
                  <View style={[styles.reactionBarSegment, { backgroundColor: REACTION_BAR_COLORS[kind], width: `${Math.max(pct, total === 0 ? 25 : 4)}%` }]} />
                </View>
              );
            })}
          </View>
          <View style={styles.reactionTileGrid}>
            {REACTION_KINDS.map(kind => {
              const selected = myReaction === kind;
              const count = reactions[kind] ?? 0;
              return (
                <TouchableOpacity
                  key={kind}
                  testID={`reaction-tile-${kind}`}
                  onPress={() => handleReaction(kind)}
                  style={[styles.reactionTile, selected && styles.reactionTileSelected]}
                  accessibilityRole="button"
                  accessibilityLabel={ReactionLabels[kind]}
                  accessibilityState={{ selected }}
                >
                  <View style={styles.reactionTileIconBox}>
                    <View style={[styles.reactionTileDot, { backgroundColor: REACTION_BAR_COLORS[kind] }]} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.reactionTileLabel}>{ReactionLabels[kind]}</Text>
                    <Text style={styles.reactionTileCount}>{count}명</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Comments */}
        <View style={styles.commentsHeaderRow}>
            <Text style={styles.commentsTitle}>
              댓글 <Text style={styles.commentsCount}>{comments.length}</Text>
            </Text>
            <View style={styles.sortRow}>
              {(['newest', 'popular'] as CommentSortMode[]).map(mode => (
                <TouchableOpacity
                  key={mode}
                  testID={`comments-sort-${mode}`}
                  onPress={() => setSort(mode)}
                  style={[styles.sortChip, sort === mode && styles.sortChipSelected]}
                  accessibilityRole="button"
                  accessibilityLabel={CommentSortLabels[mode]}
                  accessibilityState={{ selected: sort === mode }}
                >
                  <Text style={[styles.sortText, sort === mode && styles.sortTextSelected]}>
                    {CommentSortLabels[mode]}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
        </View>

        <View style={[styles.section, styles.commentsSection]}>
          {loadingComments ? (
            <ActivityIndicator color={semantic.labelAlt} style={{ marginVertical: WANTED_TOKENS.spacing.s4 }} />
          ) : comments.length === 0 ? (
            <Text style={styles.emptyHint} testID="comments-empty">
              아직 댓글이 없어요. 첫 댓글을 남겨보세요.
            </Text>
          ) : (
            comments.map((c, idx) => (
              <View key={c.id} style={[styles.commentItem, idx === 0 && styles.commentItemFirst]} testID={`comment-${c.id}`}>
                <View style={styles.commentAvatar}>
                  <Text style={styles.commentAvatarText}>{getDisplayNameInitial(c.userDisplayName)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.commentHeader}>
                    <Text style={styles.commentName}>{c.userDisplayName}</Text>
                    {c.badge ? <Pill tone="warn" size="sm">{c.badge}</Pill> : null}
                    <Text style={styles.commentTime}>{formatMinAgo(c.createdAt)}</Text>
                  </View>
                  <Text style={styles.commentText}>{c.text}</Text>
                  <View style={styles.commentActions}>
                    <Text style={styles.commentAction}>좋아요 {c.likes}</Text>
                    <Text style={styles.commentAction}>답글 {c.replyCount}</Text>
                  </View>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <TextInput
          testID="comment-input"
          style={styles.commentInput}
          placeholder="댓글을 입력하세요"
          placeholderTextColor={semantic.labelAlt}
          value={draft}
          onChangeText={setDraft}
          maxLength={200}
        />
        <TouchableOpacity
          testID="comment-submit"
          style={[styles.commentSubmit, (draft.trim().length === 0 || submitting) && styles.commentSubmitDisabled]}
          onPress={handleSubmitComment}
          disabled={draft.trim().length === 0 || submitting}
          accessibilityRole="button"
          accessibilityLabel="댓글 등록"
        >
          {submitting ? (
            <ActivityIndicator color={WANTED_TOKENS.light.labelOnColor} />
          ) : (
            <Send size={18} color={WANTED_TOKENS.light.labelOnColor} />
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

ReportFeedbackScreen.displayName = 'ReportFeedbackScreen';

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
    summary: {
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      marginTop: WANTED_TOKENS.spacing.s2,
      padding: WANTED_TOKENS.spacing.s4,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      backgroundColor: semantic.bgBase,
      gap: WANTED_TOKENS.spacing.s3,
    },
    summaryHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: WANTED_TOKENS.spacing.s2 },
    summaryStation: { ...typeStyle('label2', '700'), color: semantic.labelStrong },
    summaryTime: { ...typeStyle('caption1', '500'), color: semantic.labelAlt },
    summaryHeadline: { ...typeStyle('caption1', '500'), color: semantic.labelNeutral },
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
    reactionBarRow: {
      flexDirection: 'row',
      gap: 3,
      height: 6,
      overflow: 'hidden',
      borderRadius: WANTED_TOKENS.radius.pill,
    },
    reactionBarSegmentWrap: {
      flex: 1,
      height: '100%',
      borderRadius: WANTED_TOKENS.radius.pill,
      backgroundColor: semantic.bgSubtle,
      overflow: 'hidden',
    },
    reactionBarSegment: { height: '100%', borderRadius: WANTED_TOKENS.radius.pill },
    reactionTileGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: WANTED_TOKENS.spacing.s2,
      marginTop: WANTED_TOKENS.spacing.s4,
    },
    reactionTile: {
      width: '48.5%',
      minHeight: 60,
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s3,
      padding: WANTED_TOKENS.spacing.s3,
      borderRadius: WANTED_TOKENS.radius.r6,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      backgroundColor: semantic.bgBase,
    },
    reactionTileSelected: { borderColor: semantic.primaryNormal, borderWidth: 2, padding: WANTED_TOKENS.spacing.s3 - 1 },
    reactionTileIconBox: {
      width: 36,
      height: 36,
      borderRadius: WANTED_TOKENS.radius.r4,
      backgroundColor: semantic.bgSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    reactionTileDot: { width: 12, height: 12, borderRadius: WANTED_TOKENS.radius.r2 },
    reactionTileLabel: { ...typeStyle('label2', '700'), color: semantic.labelStrong },
    reactionTileCount: { marginTop: 2, ...typeStyle('caption2', '500'), color: semantic.labelAlt },
    commentsHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      marginTop: WANTED_TOKENS.spacing.s8,
    },
    commentsTitle: { ...typeStyle('headline1', '700'), color: semantic.labelStrong },
    commentsCount: { ...typeStyle('headline1', '700'), color: semantic.primaryNormal },
    sortRow: { flexDirection: 'row', gap: WANTED_TOKENS.spacing.s1 },
    sortChip: {
      minHeight: 36,
      justifyContent: 'center',
      paddingHorizontal: WANTED_TOKENS.spacing.s3,
      borderRadius: WANTED_TOKENS.radius.pill,
      borderWidth: 1,
      borderColor: semantic.lineNormal,
      backgroundColor: semantic.bgBase,
    },
    sortChipSelected: { backgroundColor: semantic.labelStrong, borderColor: semantic.labelStrong },
    sortText: { ...typeStyle('caption1', '600'), color: semantic.labelStrong },
    sortTextSelected: { color: semantic.bgBase },
    commentsSection: { paddingVertical: 0 },
    emptyHint: {
      paddingVertical: WANTED_TOKENS.spacing.s5,
      ...typeStyle('label2', '500'),
      color: semantic.labelAlt,
      textAlign: 'center',
    },
    commentItem: {
      flexDirection: 'row',
      gap: WANTED_TOKENS.spacing.s3,
      paddingVertical: WANTED_TOKENS.spacing.s4,
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
    commentItemFirst: { borderTopWidth: 0 },
    commentAvatar: {
      width: 32,
      height: 32,
      borderRadius: WANTED_TOKENS.radius.pill,
      backgroundColor: semantic.primaryNormal,
      alignItems: 'center',
      justifyContent: 'center',
    },
    commentAvatarText: { ...typeStyle('caption1', '700'), color: semantic.labelOnColor },
    commentHeader: { flexDirection: 'row', alignItems: 'center', gap: WANTED_TOKENS.spacing.s2 },
    commentName: { ...typeStyle('caption1', '700'), color: semantic.labelStrong },
    commentTime: { ...typeStyle('caption2', '500'), color: semantic.labelAlt, marginLeft: 'auto' },
    commentText: { marginTop: WANTED_TOKENS.spacing.s1, ...typeStyle('caption1', '500'), color: semantic.labelNormal, lineHeight: 22 },
    commentActions: { flexDirection: 'row', gap: WANTED_TOKENS.spacing.s4, marginTop: WANTED_TOKENS.spacing.s3 },
    commentAction: { ...typeStyle('caption2', '500'), color: semantic.labelAlt },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s2,
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingVertical: WANTED_TOKENS.spacing.s3,
      backgroundColor: semantic.bgBase,
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
    commentInput: {
      flex: 1,
      minHeight: 44,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: WANTED_TOKENS.spacing.s2,
      backgroundColor: semantic.bgBase,
      borderWidth: 1,
      borderColor: semantic.lineNormal,
      borderRadius: WANTED_TOKENS.radius.pill,
      ...typeStyle('label2', '500'),
      color: semantic.labelStrong,
    },
    commentSubmit: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: WANTED_TOKENS.radius.pill,
      backgroundColor: semantic.primaryNormal,
    },
    commentSubmitDisabled: { backgroundColor: semantic.lineNormal },
  });

export default ReportFeedbackScreen;
