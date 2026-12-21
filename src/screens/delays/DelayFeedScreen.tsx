/**
 * Delay Feed Screen
 * 실시간 지연 제보 피드 화면
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSemanticTokens, useTheme } from '@/services/theme';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, Modal, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MessageSquare, Megaphone } from 'lucide-react-native';

import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { ROOT_STACK_ID } from '@/navigation/types';
import { useAuth } from '@/services/auth/AuthContext';

import { useFavorites } from '@/hooks/useFavorites';
import { delayReportService } from '@/services/delay/delayReportService';
import { stashReport } from '@/services/delay/reportNavCache';
import { DelayReport } from '@/models/delayReport';
import { DelayReportForm } from '@/components/delays/DelayReportForm';
import { ReportCard } from '@/components/delays/ReportCard';
import { ReportCardSkeleton } from '@/components/delays/ReportCardSkeleton';
import { ReportFilterBar, type FilterCategory } from '@/components/delays/ReportFilterBar';
import { WANTED_TOKENS, typeStyle, weightToFontFamily, type WantedSemanticTheme, MIN_FONT_SIZE } from '@/styles/modernTheme';
import { ScreenTitle } from '@/components/common/ScreenTitle';

export const DelayFeedScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const semantic = useSemanticTokens();
  const { isDark } = useTheme();
  // Memoize styles — feed re-renders on report stream updates (cross-review).
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  const { favorites } = useFavorites();
  const myLineIds = useMemo(
    () => new Set(favorites.map(f => f.lineId)),
    [favorites],
  );

  const [reports, setReports] = useState<DelayReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [category, setCategory] = useState<FilterCategory>('all');
  const [onlyMyLines, setOnlyMyLines] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const openReportModal = useCallback(() => setShowReportModal(true), []);

  // Pushed on the root stack (e.g. from Settings) the native header shows the
  // title + back button, so the in-screen title row collapses to the subtitle,
  // the add button moves to headerRight, and the top inset is skipped (the
  // header already clears the status bar).
  const isPushedOnRootStack = navigation.getId?.() === ROOT_STACK_ID;
  const navigationRef = useRef(navigation);
  navigationRef.current = navigation;

  const addButton = (
    <TouchableOpacity
      style={[styles.addButton, isPushedOnRootStack && styles.addButtonPushed]}
      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      accessibilityRole="button"
      accessibilityLabel="제보하기"
      testID="delay-feed-add-button"
      onPress={openReportModal}
    >
      <Megaphone size={16} color={semantic.primaryNormal} strokeWidth={2.2} />
      <Text style={styles.addButtonText}>제보하기</Text>
    </TouchableOpacity>
  );
  const addButtonRef = useRef(addButton);
  addButtonRef.current = addButton;

  // Registered on focus, not mount: setOptions during a cross-stack mount
  // transition can trigger a remount loop.
  useFocusEffect(
    useCallback(() => {
      if (!isPushedOnRootStack) return;
      navigationRef.current.setOptions({ headerRight: () => addButtonRef.current });
    }, [isPushedOnRootStack]),
  );

  const loadReports = useCallback(async () => {
    try {
      const data = await delayReportService.getActiveReports(50);
      setReports(data);
    } catch (error) {
      console.error('Failed to load reports:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Subscribe to real-time updates
  useEffect(() => {
    const unsubscribe = delayReportService.subscribeToActiveReports(
      newReports => {
        setReports(newReports);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadReports();
  }, [loadReports]);

  const handleUpvote = async (report: DelayReport) => {
    if (!user) return;

    const hasUpvoted = report.upvotedBy.includes(user.id);

    try {
      if (hasUpvoted) {
        await delayReportService.removeUpvote(report.id, user.id);
      } else {
        await delayReportService.upvoteReport(report.id, user.id);
      }
    } catch (error) {
      console.error('Failed to toggle upvote:', error);
    }
  };

  const filteredReports = useMemo(
    () =>
      reports
        .filter(r => category === 'all' || r.reportType === category)
        .filter(r => !onlyMyLines || myLineIds.has(r.lineId)),
    [reports, category, onlyMyLines, myLineIds],
  );

  const handleOpenDetail = useCallback(
    (report: DelayReport) => {
      stashReport(report);
      navigation.navigate('ReportDetail', { reportId: report.id });
    },
    [navigation],
  );

  const renderReportItem = ({ item: report }: { item: DelayReport }) => (
    <ReportCard
      report={report}
      currentUserId={user?.id}
      onUpvote={handleUpvote}
      onOpen={handleOpenDetail}
    />
  );

  const renderEmptyState = () => {
    const hasFilter = category !== 'all' || onlyMyLines;
    return (
      <View style={styles.emptyState}>
        <MessageSquare size={64} color={semantic.labelAlt} />
        <Text style={styles.emptyTitle}>제보가 없습니다</Text>
        <Text style={styles.emptySubtitle}>
          {hasFilter
            ? '선택한 필터에 해당하는 제보가 없습니다.'
            : '현재 활성화된 지연 제보가 없습니다.\n지연이 발생하면 제보해주세요!'}
        </Text>
      </View>
    );
  };

  return (
    <SafeAreaView
      style={styles.container}
      edges={isPushedOnRootStack ? ['left', 'right'] : ['top']}
    >
      {/* Header — Phase 4 redesign: ScreenTitle + round add button */}
      <View style={[styles.header, isPushedOnRootStack && styles.headerCompact]}>
        <View style={styles.headerTitleWrap}>
          {!isPushedOnRootStack && (
            <ScreenTitle testID="delay-feed-header-title" style={styles.screenTitle}>실시간 제보</ScreenTitle>
          )}
          <Text style={styles.headerSubtitle} testID="delay-feed-header-subtitle">
            지난 4시간 ・ 실시간 제보 {filteredReports.length}건
          </Text>
        </View>
        {!isPushedOnRootStack && addButton}
      </View>

      {/* Category + my-lines filter */}
      <ReportFilterBar
        selectedCategory={category}
        onSelectCategory={setCategory}
        onlyMyLines={onlyMyLines}
        onToggleMyLines={() => setOnlyMyLines(prev => !prev)}
        myLinesAvailable={myLineIds.size > 0}
      />

      {/* Report List — show skeleton placeholders on first load */}
      {loading && reports.length === 0 ? (
        <View style={styles.listContent} testID="delay-feed-skeleton-list">
          <ReportCardSkeleton />
          <ReportCardSkeleton />
          <ReportCardSkeleton />
        </View>
      ) : (
        <FlatList
          data={filteredReports}
          keyExtractor={item => item.id}
          renderItem={renderReportItem}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={renderEmptyState}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={semantic.labelStrong}
            />
          }
        />
      )}

      {/* Report Modal */}
      <Modal
        visible={showReportModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowReportModal(false)}
      >
        {/* iOS pageSheet 뒤 배경은 항상 검정 → 밝은 글자. Android는 전체 화면 모달이라 테마를 따른다 */}
        <StatusBar style={Platform.OS === 'ios' || isDark ? 'light' : 'dark'} />
        <DelayReportForm
          onSubmitSuccess={() => setShowReportModal(false)}
          onCancel={() => setShowReportModal(false)}
        />
      </Modal>
    </SafeAreaView>
  );
};

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: semantic.bgSubtlePage,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingTop: WANTED_TOKENS.spacing.s4,
      paddingBottom: WANTED_TOKENS.spacing.s3,
    },
    headerCompact: {
      paddingTop: 12,
      paddingBottom: 8,
    },
    headerTitleWrap: {
      flex: 1,
    },
    // 18: large title ≈28/700 → title2 token.
    screenTitle: {
      ...typeStyle('title2', '700'),
    },
    headerSubtitle: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      color: semantic.labelAlt,
      fontWeight: '500',
      fontFamily: weightToFontFamily('500'),
      marginTop: WANTED_TOKENS.spacing.s1,
    },
    // 텍스트 링크형 — 채움·pill 없음, primaryNormal 아이콘+15/700 라벨(gap 6), minHeight 44 + hitSlop 12.
    addButton: {
      flexDirection: 'row',
      minHeight: 44,
      gap: 6,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // pushed 헤더 우측: 「저장」(HeaderSaveLabel)과 같은 화면 끝 여백(네이티브 ≈16.7 + s1).
    addButtonPushed: {
      paddingRight: WANTED_TOKENS.spacing.s1,
    },
    addButtonText: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontWeight: '700',
      fontFamily: weightToFontFamily('700'),
      color: semantic.primaryNormal,
    },
    listContent: {
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingTop: 0,
      paddingBottom: WANTED_TOKENS.spacing.s5,
    },
    emptyState: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: WANTED_TOKENS.spacing.s12,
    },
    emptyTitle: {
      fontSize: WANTED_TOKENS.type.heading2.size,
      fontWeight: '600',
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelStrong,
      marginTop: WANTED_TOKENS.spacing.s4,
    },
    emptySubtitle: {
      fontSize: WANTED_TOKENS.type.label2.size,
      color: semantic.labelAlt,
      textAlign: 'center',
      marginTop: WANTED_TOKENS.spacing.s2,
      lineHeight: 20,
    },
  });

export default DelayFeedScreen;
