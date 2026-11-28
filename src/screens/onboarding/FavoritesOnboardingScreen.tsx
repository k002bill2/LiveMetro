/**
 * FavoritesOnboardingScreen — onboarding step 4/4 (즐겨찾기).
 *
 * Final step of the redefined onboarding wizard. Collects favorite stations
 * and commits the configured route + alert toggles + favorites in a single
 * sequential await chain before signaling completion.
 *
 * Layout:
 *  - OnbHeader (step 4, back + skip)
 *  - Title + subtitle
 *  - Search bar — taps open the app-wide StationSearchModal (full station
 *    DB, line filters). Picked stations are appended to the list, pre-
 *    selected, and persisted alongside the recommendations on complete.
 *  - Recommended stations: 홍대입구 / 강남 / 잠실 / 서울역 / 신촌 / 합정.
 *    Departure + arrival from the previous step are pre-selected and
 *    annotated with their reason ("출발역" / "도착역") so the user sees
 *    why they're already toggled on.
 *  - "완료 ({n})" CTA — disabled when n=0. Tap →
 *      saveCommuteRoutes(uid, morning, reverseCommuteRoute(morning))
 *                                            // evening = reversed morning leg
 *      addFavorites(selection)               // single bulk write via
 *                                            // FavoritesContext (SSOT)
 *      onComplete()
 */
import React, { useCallback, useMemo, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
// core RN SafeAreaView는 Android no-op — 헤더가 상태바에 깔림 (WelcomeOnboardingScreen 참조)
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowRight, Check, Search, Star } from 'lucide-react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import { WANTED_TOKENS, typeStyle, weightToFontFamily } from '@/styles/modernTheme';

import { useAuth } from '@/services/auth/AuthContext';
import { OnbHeader } from '@/components/onboarding/OnbHeader';
import { LineBadge } from '@/components/design/LineBadge';
import { Pill } from '@/components/design/Pill';
import { useOnboardingCallbacks } from '@/navigation/onboardingCallbacks';
import { OnboardingStackParamList } from '@/navigation/types';
import { saveCommuteRoutes } from '@/services/commute/commuteService';
import { useFavorites } from '@/hooks/useFavorites';
import { StationSearchModal } from '@/components/commute/StationSearchModal';
import {
  CommuteRoute,
  StationSelection,
  reverseCommuteRoute,
  DEFAULT_EVENING_DEPARTURE_TIME,
} from '@/models/commute';
import type { OnboardingRouteData } from '@/navigation/types';
import { Station } from '@/models/train';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'FavoritesOnboarding'>;

interface RecommendedStation {
  id: string;
  name: string;
  nameEn: string;
  lineIds: string[];
  reason?: string; // "출발역", "도착역", or topical reason
}

// Wanted handoff captions: each non-route station carries a short
// signal-rich reason ("주변 역", "환승 빈도 높음", "KTX/공항"). Route
// stations are annotated dynamically below with "집 근처 · 출발역" and
// "회사 근처 · 도착역".
const RECOMMENDATIONS: readonly RecommendedStation[] = [
  { id: 'stn-sadang',   name: '사당',   nameEn: 'Sadang',   lineIds: ['2', '4'],          reason: '환승 빈도 높음' },
  { id: 'stn-seoul',    name: '서울역', nameEn: 'Seoul Station', lineIds: ['1', '4', '경의선'], reason: 'KTX/공항' },
  { id: 'stn-yongsan',  name: '용산',   nameEn: 'Yongsan',  lineIds: ['1'],               reason: '주변 역' },
  { id: 'stn-jamsil',   name: '잠실',   nameEn: 'Jamsil',   lineIds: ['2', '8'],          reason: '주변 역' },
  { id: 'stn-hongik',   name: '홍대입구', nameEn: 'Hongik Univ.', lineIds: ['2', '6', '경의선'], reason: '주변 역' },
  { id: 'stn-gangnam',  name: '강남',   nameEn: 'Gangnam',  lineIds: ['2', '신분당선'],   reason: '주변 역' },
];

// Materialises the morning (출근) leg from the collected OnboardingRouteData.
// The evening (퇴근) leg is derived separately by reversing this morning leg
// (reverseCommuteRoute), so this helper only ever emits the forward direction.
const toCommuteRoute = (
  data: OnboardingRouteData,
  notifications: CommuteRoute['notifications'],
): CommuteRoute => ({
  departureTime: data.departureTime,
  departureStationId: data.departureStation.stationId,
  departureStationName: data.departureStation.stationName,
  departureLineId: data.departureStation.lineId,
  arrivalStationId: data.arrivalStation.stationId,
  arrivalStationName: data.arrivalStation.stationName,
  arrivalLineId: data.arrivalStation.lineId,
  transferStations: data.transferStations,
  notifications,
  bufferMinutes: 5,
  ...(data.routePreference === 'direct' && { routePreference: 'direct' as const }),
});

const toStationModel = (rec: RecommendedStation | { stationId: string; stationName: string; lineId: string }): Station => {
  const id = 'id' in rec ? rec.id : rec.stationId;
  const name = 'name' in rec ? rec.name : rec.stationName;
  const nameEn = 'nameEn' in rec ? rec.nameEn : '';
  const lineId = 'lineIds' in rec ? (rec.lineIds[0] ?? '') : rec.lineId;
  return {
    id,
    name,
    nameEn,
    lineId,
    coordinates: { latitude: 0, longitude: 0 },
    transfers: [],
  };
};

export const FavoritesOnboardingScreen: React.FC<Props> = ({ navigation, route }) => {
  const semantic = useSemanticTokens();
  const { user } = useAuth();
  const { addFavorites } = useFavorites();
  const { onComplete, onSkip } = useOnboardingCallbacks();

  // Annotate recommendations with the user's route stations as pre-selections.
  const annotated = useMemo<RecommendedStation[]>(() => {
    const dep = route.params.route.departureStation;
    const arr = route.params.route.arrivalStation;
    const fromRoute: RecommendedStation[] = [
      { id: dep.stationId, name: dep.stationName, nameEn: '', lineIds: [dep.lineId], reason: '집 근처 · 출발역' },
      { id: arr.stationId, name: arr.stationName, nameEn: '', lineIds: [arr.lineId], reason: '회사 근처 · 도착역' },
    ];
    // Drop any recommendation that duplicates a route station, then prepend
    // the route stations.
    const filtered = RECOMMENDATIONS.filter(
      (r) => r.id !== dep.stationId && r.id !== arr.stationId,
    );
    return [...fromRoute, ...filtered];
  }, [route.params.route]);

  const [searchModalVisible, setSearchModalVisible] = useState(false);
  // Stations added via the full-DB search modal (station_cd ids). Kept
  // separate from the static recommendations so the save chain can persist
  // them too — the recommendation slugs and search station_cds share one
  // selection Set but distinct origin lists.
  const [searchAdded, setSearchAdded] = useState<RecommendedStation[]>([]);
  // Pre-select departure + arrival.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    return new Set([
      route.params.route.departureStation.stationId,
      route.params.route.arrivalStation.stationId,
    ]);
  });
  const [submitting, setSubmitting] = useState(false);

  // Recommendations (incl. route stations) + search-added stations. This is
  // the single pool the list renders and the save chain persists from.
  const pool = useMemo<RecommendedStation[]>(
    () => [...annotated, ...searchAdded],
    [annotated, searchAdded],
  );

  // Already-listed stations are hidden from the search modal. Names cover the
  // whole pool (recommendations use slug ids that an id-only exclude misses,
  // and one name can map to several sibling-line station_cds); ids add an
  // exact guard for search-added station_cds.
  const excludeIds = useMemo(() => Array.from(selectedIds), [selectedIds]);
  const excludeNames = useMemo(() => pool.map((s) => s.name), [pool]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  // Add a station picked from the full-DB search modal. Match against the
  // pool by BOTH id and name: recommendations use slug ids while the search
  // returns station_cd, so id alone misses cross-space collisions (mirrors
  // OnboardingStationPicker's name-based exclude). On a match we SELECT the
  // existing row rather than rejecting the pick — picking a station already
  // shown (an unselected recommendation, a sibling-line transfer code, or a
  // deselected search add) honors the user's intent without a duplicate row.
  const handleSearchSelect = useCallback(
    (selection: StationSelection) => {
      setSearchModalVisible(false);
      const match = pool.find(
        (s) => s.id === selection.stationId || s.name === selection.stationName,
      );
      if (match) {
        setSelectedIds((prev) => new Set(prev).add(match.id));
        return;
      }
      const added: RecommendedStation = {
        id: selection.stationId,
        name: selection.stationName,
        nameEn: '',
        lineIds: [selection.lineId],
        reason: '검색으로 추가',
      };
      setSearchAdded((prev) => [...prev, added]);
      setSelectedIds((prev) => new Set(prev).add(selection.stationId));
    },
    [pool],
  );

  const selectedCount = selectedIds.size;
  const canSubmit = selectedCount > 0 && !submitting;
  const depId = route.params.route.departureStation.stationId;
  const arrId = route.params.route.arrivalStation.stationId;
  const isRecommended = (id: string): boolean => id === depId || id === arrId;

  const handleComplete = useCallback(async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const uid = user?.id;
      if (!uid) {
        Alert.alert('오류', '사용자 인증이 필요합니다. 다시 로그인해주세요.');
        return;
      }

      // 1. Save commute route — the morning (출근) leg comes straight from the
      // collected route; the evening (퇴근) leg is its reverse
      // (reverseCommuteRoute): endpoints swapped and the transfer chain walked
      // backwards, carrying the evening departure time. eveningDepartureTime
      // falls back to DEFAULT_EVENING_DEPARTURE_TIME for legacy callers that
      // skipped the CommuteTime step.
      const morningRoute = toCommuteRoute(
        route.params.route,
        route.params.notifications,
      );
      const eveningRoute = reverseCommuteRoute(
        morningRoute,
        route.params.route.eveningDepartureTime ?? DEFAULT_EVENING_DEPARTURE_TIME,
      );
      const saveResult = await saveCommuteRoutes(uid, morningRoute, eveningRoute);
      if (!saveResult.success) {
        Alert.alert('저장 실패', saveResult.error ?? '경로 저장에 실패했습니다.');
        return;
      }

      // 2. Add every selected station as a favorite — through FavoritesContext,
      //    never favoritesService directly: the context only reloads on its
      //    own mutations, so a bypassed write leaves every screen showing an
      //    empty list until the next in-context mutation. One bulk call: the
      //    whole selection lands in a single Firestore write and triggers a
      //    single reload (no per-station round-trip, no reloads racing a not-
      //    yet-written sibling add). Failures are logged but don't block
      //    onComplete — partial favorites are recoverable from the Favorites
      //    screen.
      const selected = pool.filter((r) => selectedIds.has(r.id));
      try {
        await addFavorites(
          selected.map((s) => ({
            station: toStationModel(s),
            isCommuteStation:
              s.id === route.params.route.departureStation.stationId ||
              s.id === route.params.route.arrivalStation.stationId,
          })),
        );
      } catch (err) {
        console.error('Add favorites failed', err);
      }

      // 3. Signal onboarding completion → RootNavigator routes to Main.
      await onComplete();
    } catch (err) {
      console.error('Onboarding completion error:', err);
      Alert.alert('오류', '온보딩 완료 처리 중 문제가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  }, [
    canSubmit,
    user?.id,
    route.params.route,
    route.params.notifications,
    pool,
    selectedIds,
    addFavorites,
    onComplete,
  ]);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: semantic.bgSubtlePage }]}
      testID="favorites-onboarding"
    >
      <OnbHeader
        currentStep={5}
        totalSteps={5}
        onBack={() => navigation.canGoBack() && navigation.goBack()}
        onSkip={onSkip}
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Text
            style={[styles.stepEyebrow, { color: semantic.primaryNormal }]}
            testID="favorites-eyebrow"
            accessibilityRole="text"
          >
            STEP 5 / 5
          </Text>
          <Text
            style={[styles.title, { color: semantic.labelStrong }]}
            testID="favorites-title"
          >
            자주 가는 역을{'\n'}골라주세요
          </Text>
          <Text style={[styles.subtitle, { color: semantic.labelAlt }]}>
            홈 화면 상단에 빠르게 확인할 수 있어요.{'\n'}최소 1개 이상 선택해주세요.
          </Text>
        </View>

        <TouchableOpacity
          testID="favorites-search"
          onPress={() => setSearchModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="전체 역 검색"
          style={[
            styles.searchRow,
            { backgroundColor: semantic.bgBase, borderColor: semantic.lineNormal },
          ]}
        >
          <Search size={18} color={semantic.labelAlt} strokeWidth={2} />
          <Text style={[styles.searchInput, { color: semantic.labelAlt }]}>
            전체 역 검색
          </Text>
        </TouchableOpacity>

        <View style={styles.sectionRow}>
          <Text style={[styles.sectionLabel, { color: semantic.labelAlt }]}>
            추천
          </Text>
          <Text
            style={[styles.sectionCount, { color: semantic.primaryNormal }]}
            testID="favorites-selected-count"
          >
            {selectedCount}개 선택됨
          </Text>
        </View>

        <View style={styles.list} testID="favorites-list">
          {pool.map((s) => {
            const selected = selectedIds.has(s.id);
            const recommended = isRecommended(s.id);
            return (
              <TouchableOpacity
                key={s.id}
                testID={`favorite-row-${s.id}`}
                onPress={() => toggleSelect(s.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                style={[
                  styles.row,
                  selected ? styles.rowSelected : null,
                  {
                    backgroundColor: semantic.bgBase,
                    borderColor: selected ? semantic.primaryNormal : semantic.lineSubtle,
                  },
                ]}
              >
                <View
                  style={[
                    styles.starContainer,
                    { backgroundColor: selected ? semantic.primaryNormal : semantic.bgSubtle },
                  ]}
                >
                  <Star
                    size={18}
                    color={selected ? semantic.labelOnColor : semantic.labelNeutral}
                    strokeWidth={2}
                    fill={selected ? semantic.labelOnColor : 'transparent'}
                  />
                </View>

                <View style={styles.rowBody}>
                  <View style={styles.rowNameRow}>
                    <Text style={[styles.rowName, { color: semantic.labelStrong }]}>
                      {s.name}
                    </Text>
                    {recommended ? (
                      <Pill tone="primary" size="sm">
                        추천
                      </Pill>
                    ) : null}
                  </View>
                  <View style={styles.rowMetaRow}>
                    {s.lineIds.map((id) => (
                      <LineBadge key={id} line={id} size={20} />
                    ))}
                    {s.reason ? (
                      <Text style={[styles.rowReason, { color: semantic.labelAlt }]}>
                        {s.reason}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View
                  style={[
                    styles.checkbox,
                    selected
                      ? { backgroundColor: semantic.primaryNormal, borderColor: semantic.primaryNormal }
                      : { backgroundColor: semantic.bgBase, borderColor: semantic.lineNormal },
                  ]}
                >
                  {selected ? (
                    <Check size={14} color={semantic.labelOnColor} strokeWidth={3} />
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          testID="favorites-cta"
          style={[
            styles.primary,
            { backgroundColor: canSubmit ? semantic.primaryNormal : semantic.bgSubtle },
          ]}
          onPress={handleComplete}
          disabled={!canSubmit}
          accessibilityRole="button"
          accessibilityLabel="완료"
        >
          <Text
            style={[
              styles.primaryLabel,
              { color: canSubmit ? semantic.labelOnColor : semantic.labelDisabled },
            ]}
          >
            {submitting
              ? '저장 중…'
              : canSubmit
              ? `${selectedCount}개 추가하고 시작하기`
              : '역을 선택해주세요'}
          </Text>
          {canSubmit && !submitting ? (
            <ArrowRight size={18} color={semantic.labelOnColor} strokeWidth={2.4} />
          ) : null}
        </TouchableOpacity>
      </View>

      <StationSearchModal
        visible={searchModalVisible}
        onClose={() => setSearchModalVisible(false)}
        onSelect={handleSearchSelect}
        title="역 검색"
        placeholder="자주 가는 역을 검색하세요"
        excludeStationIds={excludeIds}
        excludeStationNames={excludeNames}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flex: 1 },
  body: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingTop: WANTED_TOKENS.spacing.s3,
    paddingBottom: WANTED_TOKENS.spacing.s4,
  },
  header: {
    gap: 6,
  },
  stepEyebrow: {
    ...typeStyle('caption2', '700'),
  },
  title: {
    ...typeStyle('title2'),
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 24,
    fontFamily: weightToFontFamily('500'),
  },
  searchRow: {
    marginTop: WANTED_TOKENS.spacing.s4,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    height: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    borderWidth: 1,
    gap: WANTED_TOKENS.spacing.s2,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontFamily: weightToFontFamily('500'),
  },
  sectionRow: {
    marginTop: WANTED_TOKENS.spacing.s6,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: WANTED_TOKENS.spacing.s2,
  },
  sectionLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: weightToFontFamily('700'),
  },
  sectionCount: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: weightToFontFamily('700'),
  },
  list: {
    gap: WANTED_TOKENS.spacing.s2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingVertical: 14,
    paddingHorizontal: WANTED_TOKENS.spacing.s4,
    borderRadius: WANTED_TOKENS.radius.r8,
    borderWidth: 1,
    gap: WANTED_TOKENS.spacing.s3,
  },
  // Design draws the selected ring as 1px border + 1px inset shadow; RN has
  // no inset shadow, so use a 2px border and trim padding by 1 to avoid a jump.
  rowSelected: {
    borderWidth: 2,
    paddingVertical: 13,
    paddingHorizontal: WANTED_TOKENS.spacing.s4 - 1,
  },
  starContainer: {
    width: 36,
    height: 36,
    borderRadius: WANTED_TOKENS.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    gap: WANTED_TOKENS.spacing.s1,
  },
  rowNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowName: {
    ...typeStyle('label2', '700'),
  },
  rowMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s1,
  },
  rowReason: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: weightToFontFamily('500'),
    marginLeft: WANTED_TOKENS.spacing.s1,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: WANTED_TOKENS.radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  footer: {
    paddingTop: WANTED_TOKENS.spacing.s4,
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingBottom: WANTED_TOKENS.spacing.s6,
  },
  primary: {
    height: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryLabel: {
    ...typeStyle('label2', '700'),
  },
});

export default FavoritesOnboardingScreen;
