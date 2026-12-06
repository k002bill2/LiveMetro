/**
 * Onboarding Station Picker Screen — Phase 52
 *
 * Full-screen drill-in from CommuteRouteScreen for selecting departure /
 * transfer / arrival stations. Replaces the legacy StationSearchModal
 * pattern with the Wanted handoff design's in-screen flow:
 *
 *   - Visual route slot summary (3 slots, active one highlighted)
 *   - Slot-aware search bar
 *   - Recommended list (favorites for from/to, simple list for transfer)
 *   - browseMode toggle → 노선 탭 + 노선별 가나다순 역 목록 (manual selection)
 *
 * Returns the selection to CommuteRouteScreen via
 * `navigation.navigate('CommuteRoute', { pickedStation }, { merge: true, pop: true })`.
 * The payload is JSON-serializable so React Navigation does not warn.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { View, Text, TouchableOpacity, TextInput, ScrollView, FlatList, StyleSheet } from 'react-native';
// core RN SafeAreaView는 Android no-op — 헤더가 상태바에 깔림 (WelcomeOnboardingScreen 참조)
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, ChevronRight, Check, Home, Building2, ArrowLeftRight, Search, Sparkles, List, X as XIcon } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';

import { WANTED_TOKENS, weightToFontFamily, type WantedSemanticTheme, MIN_FONT_SIZE } from '@/styles/modernTheme';

import { getSubwayLineColor } from '@/utils/colorUtils';
import { getLocalStation, getLocalStationsByLine } from '@/services/data/stationsDataService';
import { useFavorites } from '@/hooks/useFavorites';
import type {
  OnboardingStackParamList,
  SettingsStackParamList,
  PickedStationPayload,
} from '@/navigation/types';
import type { StationSelection } from '@/models/commute';
import { getLineShortLabel } from '@/components/design/LineBadge';

// Picker serves two stacks (onboarding + settings/edit). Branch on
// route.name to pick which screen receives the merged-param handoff.
type Props =
  | NativeStackScreenProps<OnboardingStackParamList, 'OnboardingStationPicker'>
  | NativeStackScreenProps<SettingsStackParamList, 'EditCommuteStationPicker'>;

const LINE_IDS_BROWSE = [
  '1', '2', '3', '4', '5', '6', '7', '8', '9',
  '신분당선', '경의선', '수인분당선',
] as const;

const LINE_NAMES_BROWSE: Record<string, string> = {
  '1': '1호선', '2': '2호선', '3': '3호선',
  '4': '4호선', '5': '5호선', '6': '6호선',
  '7': '7호선', '8': '8호선', '9': '9호선',
  '신분당선': '신분당',
  '경의선': '경의중앙',
  '수인분당선': '수인분당',
};

// 노선 탭·목록 머리 표시용 라벨. LINE_NAMES_BROWSE는 선택 결과 lineName(저장 값)
// 으로도 쓰이므로 그대로 두고, 표시만 디자인 짧은 라벨(LineBadge 소스)로 바꾼다.
const LINE_TAB_LABELS: Record<string, string> = {
  ...LINE_NAMES_BROWSE,
  '수인분당선': getLineShortLabel('수인분당선') ?? '분당',
};

interface SlotMeta {
  label: string;
  Icon: LucideIcon;
  hint: string;
  browseHint: string;
}

const SLOT_META: Record<'departure' | 'transfer' | 'arrival', SlotMeta> = {
  departure: {
    label: '승차역',
    Icon: Home,
    hint: '집 근처 역을 선택해주세요',
    browseHint: '노선을 선택하고 역을 골라주세요',
  },
  transfer: {
    label: '환승역',
    Icon: ArrowLeftRight,
    hint: '환승역을 선택해주세요',
    browseHint: '노선을 선택하고 역을 골라주세요',
  },
  arrival: {
    label: '도착역',
    Icon: Building2,
    hint: '회사 근처 역을 선택해주세요',
    browseHint: '노선을 선택하고 역을 골라주세요',
  },
};

/**
 * 리스트 행 — browse(노선별 역)와 recommend(즐겨찾기 파생)는 원본 타입이
 * 다르므로 하나의 FlatList에 태우기 위한 판별 유니온.
 */
type PickerRow =
  | {
      readonly kind: 'browse';
      readonly key: string;
      readonly stationId: string;
      readonly stationName: string;
    }
  | {
      readonly kind: 'recommend';
      readonly key: string;
      readonly selection: StationSelection & { readonly lineName: string };
    };

export const OnboardingStationPickerScreen: React.FC<Props> = ({
  navigation,
  route,
}) => {
  const { selectionType, excludeStationIds, currentName } = route.params;
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);
  const { favoritesWithDetails } = useFavorites();

  const [query, setQuery] = useState('');
  // For transfer slot, default to browseMode (no GPS-style recommendation
  // exists for transfer pairs in this MVP). For from/to, default to
  // recommend mode (favorites first).
  const [browseMode, setBrowseMode] = useState(selectionType === 'transfer');
  const [selectedLineId, setSelectedLineId] = useState<string>('2');

  const meta = SLOT_META[selectionType];
  const SlotIcon = meta.Icon;

  /** Commit selection back to the host CommuteRoute screen via merged
   *  params. Returns to 'EditCommuteRoute' when invoked from the settings
   *  stack, otherwise the onboarding 'CommuteRoute'.
   */
  const returnRouteName =
    route.name === 'EditCommuteStationPicker' ? 'EditCommuteRoute' : 'CommuteRoute';
  const handlePick = useCallback(
    (station: StationSelection): void => {
      const payload: PickedStationPayload = {
        selectionType,
        station,
      };
      // 7.x navigate pushes instead of returning to an existing route;
      // pop: true restores the 6.x "go back to the host" behavior.
      (navigation as unknown as NavigationProp<ParamListBase>).navigate(
        returnRouteName,
        { pickedStation: payload },
        { merge: true, pop: true },
      );
    },
    [navigation, selectionType, returnRouteName],
  );

  /** Recommended list: commute favorites filtered by exclusion + query. */
  const recommended = useMemo(() => {
    const list = favoritesWithDetails
      .filter(
        (fav) =>
          fav.isCommuteStation &&
          fav.station &&
          !excludeStationIds.includes(fav.stationId),
      )
      .map((fav) => ({
        stationId: fav.stationId,
        stationName: fav.station!.name,
        lineId: fav.station!.lineId,
        lineName: LINE_NAMES_BROWSE[fav.station!.lineId] ?? `${fav.station!.lineId}호선`,
      }));
    if (!query) return list;
    return list.filter((s) => s.stationName.includes(query));
  }, [favoritesWithDetails, excludeStationIds, query]);

  // 환승역은 노선별로 stationId가 다른 row를 가진다(seoulStations.json).
  // exclude를 id만으로 비교하면 다른 노선 탭의 같은 물리적 역이 그대로
  // 노출돼 중복 선택을 허용한다. name으로도 비교해 같은 역을 모두 제외.
  const excludeNames = useMemo(
    () =>
      excludeStationIds
        .map((id) => getLocalStation(id)?.name)
        .filter((n): n is string => Boolean(n)),
    [excludeStationIds],
  );

  /** Browse mode: stations on the selected line, filtered by query, excluded. */
  const browseStations = useMemo(() => {
    const list = getLocalStationsByLine(selectedLineId).filter(
      (s) => !excludeStationIds.includes(s.id) && !excludeNames.includes(s.name),
    );
    if (!query) return list;
    return list.filter((s) => s.name.includes(query));
  }, [selectedLineId, excludeStationIds, excludeNames, query]);

  // 두 모드의 행 타입이 달라(Station vs 즐겨찾기 파생) 하나의 FlatList에
  // 태우려면 공통 형태로 정규화해야 한다. 2호선 브라우즈가 ~50행이라
  // ScrollView + map은 화면 밖 행까지 전부 렌더했다.
  const rows = useMemo<readonly PickerRow[]>(
    () =>
      browseMode
        ? browseStations.map((s, idx) => ({
            kind: 'browse' as const,
            // 같은 노선에 동일 id가 중복될 수 있어 index를 키에 섞는다
            // (기존 map 구현의 `${s.id}-${idx}` 키와 동일한 이유).
            key: `${s.id}-${idx}`,
            stationId: s.id,
            stationName: s.name,
          }))
        : recommended.map((s) => ({
            kind: 'recommend' as const,
            key: s.stationId,
            selection: s,
          })),
    [browseMode, browseStations, recommended],
  );

  const rowCount = rows.length;

  const renderRow = useCallback(
    ({ item, index }: { item: PickerRow; index: number }): React.ReactElement => {
      if (item.kind === 'recommend') {
        const s = item.selection;
        return (
          <TouchableOpacity
            onPress={() => handlePick(s)}
            style={styles.recommendRow}
            accessible
            accessibilityRole="button"
            accessibilityLabel={`${s.stationName}역 선택`}
          >
            <View
              style={[
                styles.recommendBadge,
                { backgroundColor: getSubwayLineColor(s.lineId) },
              ]}
            >
              <Text style={styles.recommendBadgeText}>{s.lineId}</Text>
            </View>
            <View style={styles.recommendInfo}>
              <Text style={styles.recommendName}>{s.stationName}</Text>
              <Text style={styles.recommendLine}>{s.lineName}</Text>
            </View>
            <ChevronRight size={18} color={semantic.labelAlt} strokeWidth={2} />
          </TouchableOpacity>
        );
      }

      const isSelected = item.stationName === currentName;
      return (
        <TouchableOpacity
          onPress={() =>
            handlePick({
              stationId: item.stationId,
              stationName: item.stationName,
              lineId: selectedLineId,
              lineName:
                LINE_NAMES_BROWSE[selectedLineId] ?? `${selectedLineId}호선`,
            })
          }
          style={[
            styles.browseRow,
            // 카드가 FlatList 바깥이 아니라 header/row/footer로 분해되므로
            // 좌우 테두리는 행이 직접 그린다.
            styles.browseRowInCard,
            index === 0 && styles.browseRowFirst,
            index === rowCount - 1 && styles.browseRowLast,
            isSelected && styles.browseRowSelected,
          ]}
          accessible
          accessibilityRole="button"
          accessibilityLabel={`${item.stationName}역 선택`}
        >
          <View
            style={[
              styles.browseDot,
              {
                borderColor: getSubwayLineColor(selectedLineId),
                backgroundColor: isSelected
                  ? getSubwayLineColor(selectedLineId)
                  : semantic.bgBase,
              },
            ]}
          />
          <Text
            style={[
              styles.browseRowName,
              isSelected && styles.browseRowNameSelected,
            ]}
          >
            {item.stationName}
          </Text>
          {isSelected ? (
            <Check size={18} color={semantic.primaryNormal} strokeWidth={2.6} />
          ) : (
            <ChevronRight size={18} color={semantic.labelAlt} strokeWidth={2} />
          )}
        </TouchableOpacity>
      );
    },
    [handlePick, styles, semantic, currentName, selectedLineId, rowCount],
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* Header — back + slot label + (placeholder for symmetry) */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.headerButton}
          accessible
          accessibilityRole="button"
          accessibilityLabel="뒤로"
        >
          <ArrowLeft size={24} color={semantic.labelStrong} strokeWidth={2} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{meta.label} 선택</Text>
        <View style={styles.headerButton} />
      </View>

      <FlatList
        data={rows}
        keyExtractor={(item) => item.key}
        renderItem={renderRow}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        // 인라인 *함수*(`() => <Header/>`)로 넘기면 렌더마다 새 컴포넌트 타입이
        // 되어 헤더가 리마운트되고 검색 TextInput이 포커스를 잃는다.
        // element로 넘기면 React가 재조정만 한다.
        ListHeaderComponent={
          <>
        {/* Active slot summary */}
        <View style={styles.slotSummary}>
          <View style={styles.slotIconWrap}>
            <SlotIcon size={20} color={semantic.primaryNormal} strokeWidth={2.2} />
          </View>
          <View style={styles.slotTextWrap}>
            <Text style={styles.slotLabel}>{meta.label}</Text>
            <Text style={styles.slotValue}>
              {currentName ?? '역을 선택해주세요'}
            </Text>
          </View>
        </View>

        {/* Mode toggle (browse vs recommend) — hidden for transfer (browse-only MVP) */}
        {selectionType !== 'transfer' && (
          <View style={styles.modeRow}>
            <Text style={styles.modeHint}>
              {browseMode ? meta.browseHint : meta.hint}
            </Text>
            <TouchableOpacity
              onPress={() => {
                setBrowseMode((b) => !b);
                setQuery('');
              }}
              style={[
                styles.modeChip,
                browseMode ? styles.modeChipActive : styles.modeChipInactive,
              ]}
              accessible
              accessibilityRole="button"
              accessibilityLabel={browseMode ? '추천 보기로 전환' : '직접 선택으로 전환'}
              hitSlop={CHIP_HIT_SLOP}
            >
              {browseMode ? (
                <Sparkles size={14} color={semantic.primaryNormal} strokeWidth={2.4} />
              ) : (
                <List size={14} color={semantic.labelNormal} strokeWidth={2.4} />
              )}
              <Text
                style={[
                  styles.modeChipText,
                  browseMode
                    ? styles.modeChipTextActive
                    : styles.modeChipTextInactive,
                ]}
              >
                {browseMode ? '추천 보기' : '직접 선택'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Search bar */}
        <View style={styles.searchBar}>
          <Search size={18} color={semantic.labelAlt} strokeWidth={2} />
          <TextInput
            style={styles.searchInput}
            placeholder={`${meta.label} 이름으로 검색`}
            placeholderTextColor={semantic.labelAlt}
            value={query}
            onChangeText={setQuery}
            accessibilityLabel={`${meta.label} 검색`}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity
              onPress={() => setQuery('')}
              style={styles.searchClear}
              accessible
              accessibilityRole="button"
              accessibilityLabel="검색어 지우기"
            >
              <XIcon size={11} color={semantic.labelOnColor} strokeWidth={3} />
            </TouchableOpacity>
          )}
        </View>

        {/* Browse-mode line tabs */}
        {browseMode && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.lineTabsRow}
          >
            {LINE_IDS_BROWSE.map((lid) => {
              const lineColor = getSubwayLineColor(lid);
              const isActive = selectedLineId === lid;
              return (
                <TouchableOpacity
                  key={lid}
                  onPress={() => setSelectedLineId(lid)}
                  style={[styles.lineTab, isActive && styles.lineTabActive]}
                  accessible
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  accessibilityLabel={`${LINE_TAB_LABELS[lid]} 선택`}
                  hitSlop={CHIP_HIT_SLOP}
                >
                  <View style={[styles.lineTabDot, { backgroundColor: lineColor }]} />
                  <Text
                    style={[
                      styles.lineTabText,
                      isActive && styles.lineTabTextActive,
                    ]}
                  >
                    {LINE_TAB_LABELS[lid]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* 목록 위 섹션 헤더. 행 자체는 renderRow가 그린다 —
            카드 테두리는 top(여기) / 좌우(행) / bottom(footer)으로 분해된다. */}
        {browseMode ? (
          <View style={styles.browseHeader}>
            <Text style={styles.browseHeaderText}>
              {LINE_TAB_LABELS[selectedLineId] ?? selectedLineId} · 총{' '}
              {browseStations.length}개역
            </Text>
          </View>
        ) : (
          <View style={styles.recommendSection}>
            <Text style={styles.recommendLabel}>
              {query ? '검색 결과' : '추천'}
            </Text>
          </View>
        )}
          </>
        }
        ListEmptyComponent={
          browseMode ? (
            <View style={[styles.emptyCardStandalone, styles.emptyState]}>
              <Text style={styles.emptyText}>
                {query
                  ? `"${query}"와 일치하는 역이 없어요`
                  : '역 목록이 없어요'}
              </Text>
            </View>
          ) : (
            <View style={styles.emptyCardStandalone}>
              <Text style={styles.emptyText}>
                {query
                  ? `"${query}"와 일치하는 즐겨찾기가 없어요`
                  : '추천할 역이 없어요. 직접 선택을 눌러 노선별 역 목록에서 골라주세요.'}
              </Text>
            </View>
          )
        }
        // 카드 하단 모서리. 행이 없으면 ListEmptyComponent가 그 역할을 겸한다.
        ListFooterComponent={
          browseMode && rowCount > 0 ? (
            <View style={styles.browseCardBottom} />
          ) : null
        }
      />
    </SafeAreaView>
  );
};

/** 36pt 칩을 44pt 터치 영역으로 확장 */
const CHIP_HIT_SLOP = { top: 4, bottom: 4, left: 0, right: 0 } as const;

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      // Design .lm page background (gray page, white cards).
      backgroundColor: semantic.bgSubtlePage,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: WANTED_TOKENS.spacing.s2,
      paddingVertical: WANTED_TOKENS.spacing.s2,
      minHeight: 60,
      backgroundColor: semantic.bgSubtlePage,
    },
    headerButton: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: {
      flex: 1,
      textAlign: 'center',
      fontSize: WANTED_TOKENS.type.headline2.size,
      lineHeight: WANTED_TOKENS.type.headline2.lh,
      fontWeight: '700',
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    scroll: {
      paddingBottom: WANTED_TOKENS.spacing.s10,
    },
    /* Slot summary — 디자인의 활성 슬롯(.slot.on) */
    slotSummary: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: semantic.primaryBg,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      marginTop: WANTED_TOKENS.spacing.s2,
      paddingHorizontal: WANTED_TOKENS.spacing.s3,
      paddingVertical: WANTED_TOKENS.spacing.s3,
      borderRadius: WANTED_TOKENS.radius.r6,
      borderWidth: 1,
      borderColor: semantic.primaryNormal,
    },
    slotIconWrap: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: semantic.bgBase,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    slotTextWrap: {
      flex: 1,
    },
    slotLabel: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontWeight: '600',
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelAlt,
    },
    slotValue: {
      fontSize: WANTED_TOKENS.type.body2.size,
      lineHeight: WANTED_TOKENS.type.body2.lh,
      fontWeight: '700',
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
      marginTop: 2,
    },
    /* Mode toggle row — 디자인 .sec (힌트 + 칩) */
    modeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingTop: WANTED_TOKENS.spacing.s6,
      gap: WANTED_TOKENS.spacing.s2,
    },
    modeHint: {
      flex: 1,
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontWeight: '500',
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
    },
    modeChip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 36,
      paddingHorizontal: WANTED_TOKENS.spacing.s3,
      borderRadius: WANTED_TOKENS.radius.pill,
      borderWidth: 1,
    },
    modeChipActive: {
      backgroundColor: semantic.primaryBg,
      borderColor: semantic.primaryNormal,
    },
    modeChipInactive: {
      backgroundColor: semantic.bgBase,
      borderColor: semantic.lineNormal,
    },
    modeChipText: {
      fontSize: MIN_FONT_SIZE,
      fontWeight: '600',
      fontFamily: weightToFontFamily('600'),
      marginLeft: 6,
    },
    modeChipTextActive: {
      fontWeight: '700',
      fontFamily: weightToFontFamily('700'),
      color: semantic.primaryNormal,
    },
    modeChipTextInactive: {
      color: semantic.labelNormal,
    },
    /* Search bar — 디자인 .inp */
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r6,
      borderWidth: 1,
      borderColor: semantic.lineNormal,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      marginTop: WANTED_TOKENS.spacing.s3,
      paddingHorizontal: WANTED_TOKENS.spacing.s3,
      height: 48,
    },
    searchInput: {
      flex: 1,
      marginLeft: WANTED_TOKENS.spacing.s2,
      fontSize: MIN_FONT_SIZE,
      color: semantic.labelNormal,
      fontFamily: weightToFontFamily('500'),
    },
    searchClear: {
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: 'rgba(112,115,124,0.30)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    /* Line tabs (browse mode) — 디자인 .chip.dk */
    lineTabsRow: {
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingTop: WANTED_TOKENS.spacing.s4,
      paddingBottom: WANTED_TOKENS.spacing.s1,
    },
    lineTab: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 36,
      paddingLeft: WANTED_TOKENS.spacing.s3,
      paddingRight: WANTED_TOKENS.spacing.s3,
      borderRadius: WANTED_TOKENS.radius.pill,
      borderWidth: 1,
      borderColor: semantic.lineNormal,
      backgroundColor: semantic.bgBase,
      marginRight: WANTED_TOKENS.spacing.s2,
    },
    lineTabActive: {
      backgroundColor: semantic.labelStrong,
      borderColor: semantic.labelStrong,
    },
    lineTabDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      marginRight: 6,
    },
    lineTabText: {
      fontSize: MIN_FONT_SIZE,
      fontWeight: '600',
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelNormal,
    },
    lineTabTextActive: {
      fontWeight: '700',
      fontFamily: weightToFontFamily('700'),
      color: semantic.bgBase,
    },
    /* Browse list */
    // FlatList는 최상위 스크롤러여야 해서(중첩 VirtualizedList 금지) 행들을
    // 감싸는 카드 View를 둘 수 없다. 카드 테두리를 첫 행(상단)/행(좌우)/
    // 마지막 행(하단)으로 쪼개 각각 자기 몫을 그린다.
    browseRowInCard: {
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      backgroundColor: semantic.bgBase,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderLeftColor: semantic.lineSubtle,
      borderRightColor: semantic.lineSubtle,
    },
    browseRowFirst: {
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
      borderTopLeftRadius: WANTED_TOKENS.radius.r8,
      borderTopRightRadius: WANTED_TOKENS.radius.r8,
    },
    // 하단 모서리는 마지막 행(browseRowLast)이 그린다. footer는 여백만.
    browseCardBottom: {
      height: WANTED_TOKENS.spacing.s1,
    },
    /* 목록 위 그룹 라벨 — 디자인 .gl h2 */
    browseHeader: {
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingTop: WANTED_TOKENS.spacing.s4,
      paddingBottom: WANTED_TOKENS.spacing.s2,
    },
    browseHeaderText: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontWeight: '700',
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelAlt,
    },
    browseRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 48,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: WANTED_TOKENS.spacing.s2,
      borderBottomWidth: 1,
      borderBottomColor: semantic.lineSubtle,
    },
    browseRowLast: {
      borderBottomWidth: 1,
      borderBottomColor: semantic.lineSubtle,
      borderBottomLeftRadius: WANTED_TOKENS.radius.r8,
      borderBottomRightRadius: WANTED_TOKENS.radius.r8,
    },
    browseRowSelected: {
      backgroundColor: semantic.primaryBg,
    },
    browseDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      borderWidth: 3,
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    browseRowName: {
      flex: 1,
      fontSize: MIN_FONT_SIZE,
      lineHeight: 22,
      fontWeight: '700',
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    browseRowNameSelected: {
      color: semantic.primaryNormal,
    },
    /* Recommend list */
    recommendSection: {
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingTop: WANTED_TOKENS.spacing.s4,
      paddingBottom: WANTED_TOKENS.spacing.s2,
    },
    recommendLabel: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontWeight: '700',
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelAlt,
    },
    /* 디자인 .opt.row */
    recommendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: WANTED_TOKENS.spacing.s3,
      marginBottom: WANTED_TOKENS.spacing.s2,
      // 이전에는 recommendSection(paddingHorizontal)이 여백을 줬지만
      // 이제 행이 FlatList 직속이라 스스로 들여쓴다.
      marginHorizontal: WANTED_TOKENS.spacing.s5,
    },
    recommendBadge: {
      width: 22,
      minHeight: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    recommendBadgeText: {
      fontSize: MIN_FONT_SIZE,
      fontWeight: '700',
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelOnColor,
    },
    recommendInfo: {
      flex: 1,
    },
    recommendName: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 22,
      fontWeight: '700',
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    recommendLine: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontWeight: '500',
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      marginTop: 2,
    },
    /* Empty states */
    emptyState: {
      paddingVertical: WANTED_TOKENS.spacing.s6,
      alignItems: 'center',
    },
    emptyCardStandalone: {
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      padding: WANTED_TOKENS.spacing.s5,
      alignItems: 'center',
      // recommendSection 밖으로 나왔으므로 좌우 여백을 직접 갖는다.
      marginHorizontal: WANTED_TOKENS.spacing.s5,
    },
    emptyText: {
      fontSize: MIN_FONT_SIZE,
      fontWeight: '500',
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      textAlign: 'center',
      lineHeight: 20,
    },
  });

export default OnboardingStationPickerScreen;
