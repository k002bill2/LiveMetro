/**
 * Draggable Favorite Item Component
 * Wraps StationCard with edit and drag functionality
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { AlertCircle, Trash2, Bell, BellOff, CheckCircle2, Circle, Pencil, MoreHorizontal } from 'lucide-react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { SPACING, RADIUS, TYPOGRAPHY, WantedSemanticTheme, weightToFontFamily, MIN_FONT_SIZE } from '../../styles/modernTheme';
import { useTheme, ThemeColors } from '../../services/theme';
import { FavoriteWithDetails } from '../../hooks/useFavorites';
import { useRealtimeTrains } from '../../hooks/useRealtimeTrains';
import { FavoriteEditForm } from './FavoriteEditForm';
import { FavoriteRow, type LineId } from '../design';
import { isEtaFresh } from '@/utils/arrivalFreshness';

interface DraggableFavoriteItemProps {
  favorite: FavoriteWithDetails;
  index: number;
  isEditing: boolean;
  onEditToggle: () => void;
  onRemove: () => void;
  onPress: () => void;
  onSetStart?: () => void;
  onSetEnd?: () => void;
  onSaveEdit: (updates: {
    alias?: string | null;
    direction?: 'up' | 'down' | 'both';
    isCommuteStation?: boolean;
  }) => Promise<void>;
  /**
   * Phase B placeholder: invoked when the user taps the swipe-out
   * "알림 끄기" action. Phase C will wire this to a per-favorite
   * notificationEnabled field; for now it can be any side-effect (e.g.
   * an Alert) supplied by the caller.
   */
  onMuteToggle?: () => void;
  /**
   * Phase D drag-and-drop reorder. Provided by react-native-draggable-flatlist's
   * `renderItem`. When defined, long-pressing the ⋮⋮ handle area starts
   * the drag gesture. Undefined when reorder is disabled (search/filter
   * active) so the row falls back to a static card.
   */
  drag?: () => void;
  /** Whether this card is currently being dragged (drives elevation/opacity). */
  isActive?: boolean;
  isDragEnabled?: boolean; // legacy — kept for callers that still pass it
  /**
   * Forwarded to StationCard so favorites stop polling Seoul API when the
   * Favorites screen is unfocused (e.g. user navigates to SubwayMap).
   * Pass `useIsFocused()` from the parent screen.
   */
  arrivalsEnabled?: boolean;
  /** Global edit mode active — shows the select checkbox + ✎ button. */
  isSelectMode?: boolean;
  /** Whether this row is currently selected (drives the checkbox state). */
  isSelected?: boolean;
  /** Checkbox / row tap in select mode → toggle this row's selection. */
  onSelectToggle?: () => void;
  /** ✎ button → open this favorite's edit form. */
  onEditPress?: () => void;
}

/**
 * Map favorite.direction to a human-friendly destination label that fits
 * the FavoriteRow layout. Returns undefined for unknown values so the row
 * gracefully omits the line.
 */
const directionToLabel = (
  direction?: 'up' | 'down' | 'both'
): string | undefined => {
  if (direction === 'up') return '상행 방면';
  if (direction === 'down') return '하행 방면';
  if (direction === 'both') return '양방향';
  return undefined;
};

export const DraggableFavoriteItem: React.FC<DraggableFavoriteItemProps> = ({
  favorite,
  index: _index,
  isEditing,
  onEditToggle,
  onRemove,
  onPress,
  onSetStart: _onSetStart,
  onSetEnd: _onSetEnd,
  onSaveEdit,
  onMuteToggle,
  drag,
  isActive = false,
  isDragEnabled: _isDragEnabled = false,
  arrivalsEnabled = true,
  isSelectMode = false,
  isSelected = false,
  onSelectToggle,
  onEditPress,
}) => {
  // Imperatively close the swipe drawer after an action so the row snaps
  // back to its resting position once the user has decided.
  const swipeableRef = useRef<Swipeable>(null);

  const handleMute = useCallback(() => {
    swipeableRef.current?.close();
    onMuteToggle?.();
  }, [onMuteToggle]);

  // Design 15: 「⋯」 exposes the same right-side swipe actions (mute/delete).
  const handleMorePress = useCallback(() => {
    swipeableRef.current?.openRight();
  }, []);

  const handleDelete = useCallback(() => {
    swipeableRef.current?.close();
    onRemove();
  }, [onRemove]);

  // Entering selection mode must also retract an already-open swipe drawer:
  // `enabled={false}` only blocks future pan gestures, it does not reset the
  // current translation, so mute/delete would stay exposed and tappable.
  useEffect(() => {
    if (isSelectMode) {
      swipeableRef.current?.close();
    }
  }, [isSelectMode]);

  const { colors } = useTheme();
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(colors, semantic), [colors, semantic]);
  const { station } = favorite;

  // Per-row arrival fetch — replaces StationCard's internal polling.
  // Gated by `arrivalsEnabled` (parent uses useIsFocused) and disabled
  // when editing (no need to refresh during a non-visible card).
  const shouldFetchArrivals = !!station && arrivalsEnabled && !isEditing;
  const { trains, error } = useRealtimeTrains(station?.name ?? '', {
    enabled: shouldFetchArrivals,
    refetchInterval: 30_000,
  });

  // Pick the next train matching the favorite's direction (or the soonest
  // overall when 'both' / unknown). Returns minutes-until-arrival for the
  // FavoriteRow primary signal, or null when no train has a known ETA
  // (null renders "정보 없음"; 0 would read as a train arriving now).
  // Not memoized on [trains]: while the API is failing the hook keeps the same
  // cached array, and staleness depends on the clock, not on trains (#360).
  // A 30s tick re-renders even when no data callback arrives (quota exhausted).
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!shouldFetchArrivals) return;
    const id = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, [shouldFetchArrivals]);
  const nextMinutes = ((): number | null => {
    if (!trains?.length) return null;
    const now = Date.now();
    const filtered = trains.filter((t) => {
      // Unknown or stale-cached ETA (#360) must not read as "0분".
      if (!isEtaFresh(t.arrivalTime, now)) return false;
      if (favorite.direction === 'both' || !favorite.direction) return true;
      return t.direction === favorite.direction;
    });
    if (filtered.length === 0) return null;
    const earliest = filtered.reduce((min, t) =>
      t.arrivalTime!.getTime() < min.arrivalTime!.getTime() ? t : min
    );
    const diffMin = Math.max(
      0,
      Math.ceil((earliest.arrivalTime!.getTime() - now) / 60_000)
    );
    return diffMin;
  })();

  // Lines passing through this station — bundle's FavoriteRow stacks up to 2
  // LineBadges (primary + first transfer).
  const linesForRow = useMemo<LineId[]>(() => {
    if (!station) return [];
    const all = [station.lineId, ...(station.transfers ?? [])];
    return all.slice(0, 2) as LineId[];
  }, [station]);

  // Phase C: notification flag drives whether the swipe action mutes or
  // unmutes. 모든 훅은 early return 위에서 호출돼야 React Hook 순서 invariant 유지.
  const isNotificationOn = favorite.notificationEnabled !== false;
  const muteLabel = isNotificationOn ? '알림 끄기' : '알림 켜기';
  const MuteIcon = isNotificationOn ? BellOff : Bell;
  const stationDisplayName = station?.name ?? '';

  // Phase B: right-side swipe drawer with [알림 끄기/켜기] [삭제].
  // useCallback로 안정화: Swipeable이 매 렌더마다 새 함수 reference로 인해
  // 내부 Animated 상태를 churn하면 좌측 스와이프 시 jank 발생.
  const renderRightActions = useCallback(() => (
    <View style={styles.swipeActions}>
      <TouchableOpacity
        activeOpacity={0.7}
        style={[styles.swipeAction, styles.swipeActionMute]}
        onPress={handleMute}
        accessibilityLabel={`${stationDisplayName}역 ${muteLabel}`}
        accessibilityRole="button"
        testID="favorite-swipe-mute"
      >
        <MuteIcon size={20} color={semantic.labelStrong} />
        <Text style={styles.swipeActionMuteLabel}>{muteLabel}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        activeOpacity={0.7}
        style={[styles.swipeAction, styles.swipeActionDelete]}
        onPress={handleDelete}
        accessibilityLabel={`${stationDisplayName}역 즐겨찾기 삭제`}
        accessibilityRole="button"
        testID="favorite-swipe-delete"
      >
        <Trash2 size={20} color={semantic.labelOnColor} />
        <Text style={styles.swipeActionDeleteLabel}>삭제</Text>
      </TouchableOpacity>
    </View>
  ), [styles, handleMute, handleDelete, stationDisplayName, muteLabel, MuteIcon, semantic.labelStrong, semantic.labelOnColor]);

  /**
   * Render error card if station data is missing.
   * Early return AFTER all hooks above to preserve hook call order.
   */
  if (!station) {
    return (
      <View style={styles.container}>
        <View style={styles.errorCard}>
          {isSelectMode && (
            <TouchableOpacity
              style={styles.selectCheckbox}
              onPress={onSelectToggle}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isSelected }}
              accessibilityLabel="역 정보를 불러올 수 없는 즐겨찾기 선택"
              testID="favorite-select-checkbox"
            >
              {isSelected ? (
                <CheckCircle2 size={24} color={semantic.primaryNormal} />
              ) : (
                <Circle size={24} color={semantic.labelAlt} />
              )}
            </TouchableOpacity>
          )}
          <View style={styles.errorContent}>
            <AlertCircle size={24} color={colors.textSecondary} />
            <View style={styles.errorTextContainer}>
              <Text style={styles.errorText}>역 정보를 불러올 수 없습니다</Text>
              <Text style={styles.errorSubtext}>
                역 ID: {favorite.stationId}
              </Text>
            </View>
          </View>
          {isSelectMode && (
            <TouchableOpacity
              style={styles.editPencil}
              onPress={onEditPress}
              accessibilityRole="button"
              accessibilityLabel="역 정보를 불러올 수 없는 즐겨찾기 편집"
              testID="favorite-edit-pencil"
            >
              <Pencil size={20} color={semantic.labelNeutral} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.deleteIconButton}
            onPress={onRemove}
          >
            <Trash2 size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Edit form is reachable even for a broken row: alias/direction/
            isCommuteStation are independent of the (missing) station data. */}
        {isEditing && (
          <FavoriteEditForm
            favorite={favorite}
            isExpanded={isEditing}
            onSave={onSaveEdit}
            onCancel={onEditToggle}
          />
        )}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        isSelectMode && styles.containerSelectMode,
        isActive && styles.containerDragActive,
      ]}
    >
      <Swipeable
        ref={swipeableRef}
        renderRightActions={renderRightActions}
        rightThreshold={40}
        friction={1}
        overshootRight={false}
        containerStyle={styles.swipeableContainer}
        // Disable swipe while a drag is in flight so the two gestures don't
        // fight over the same touch — users almost never want to mute and
        // reorder simultaneously. Also disabled in select mode so the swipe
        // drawer doesn't fight the checkbox tap.
        enabled={!isActive && !isSelectMode}
      >
        <View style={styles.cardInner}>
          {isSelectMode && (
            <TouchableOpacity
              style={styles.selectCheckbox}
              onPress={onSelectToggle}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isSelected }}
              accessibilityLabel={`${station.name}역 선택`}
              testID="favorite-select-checkbox"
            >
              {isSelected ? (
                <CheckCircle2 size={24} color={semantic.primaryNormal} />
              ) : (
                <Circle size={24} color={semantic.labelAlt} />
              )}
            </TouchableOpacity>
          )}
          <View style={styles.rowWrapper}>
            <FavoriteRow
              lines={linesForRow}
              stationName={station.name}
              nickname={favorite.alias ?? undefined}
              isCommute={favorite.isCommuteStation}
              destinationLabel={directionToLabel(favorite.direction)}
              nextMinutes={nextMinutes}
              connectionLost={error !== null && error !== undefined}
              showDragHandle
              onPress={isSelectMode ? onSelectToggle ?? onPress : onPress}
              selected={isEditing}
              minutesSize={isSelectMode ? 'sm' : 'md'}
              trailing={
                isSelectMode ? (
                  <TouchableOpacity
                    style={[styles.editPencil, styles.editPencilInCard]}
                    onPress={onEditPress}
                    accessibilityRole="button"
                    accessibilityLabel={`${station.name}역 편집`}
                    testID="favorite-edit-pencil"
                  >
                    <Pencil size={20} color={semantic.primaryNormal} />
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[styles.editPencil, styles.editPencilInCard]}
                    onPress={handleMorePress}
                    accessibilityRole="button"
                    accessibilityLabel={`${station.name}역 더보기`}
                    testID="favorite-more-button"
                  >
                    <MoreHorizontal size={20} color={semantic.labelAlt} />
                  </TouchableOpacity>
                )
              }
            />
            {drag && (
              <TouchableOpacity
                style={styles.dragHandleArea}
                onLongPress={drag}
                // Short tap on the handle area should still navigate the
                // user to StationDetail — without forwarding onPress here
                // the overlay would silently swallow taps on the card's
                // left edge (Gemini cross-review catch). In select mode the
                // short tap toggles selection instead of navigating.
                onPress={isSelectMode ? onSelectToggle ?? onPress : onPress}
                delayLongPress={150}
                accessibilityRole="button"
                accessibilityLabel={`${station.name}역 순서 이동 (꾹 누르고 드래그)`}
                testID="favorite-drag-handle"
              />
            )}
          </View>
        </View>
      </Swipeable>

      {/* Edit Form — entered via the global "편집" mode's per-row ✎ button
          (onEditPress → parent sets editingFavoriteId → isEditing). Mounted
          only while editing so a collapsed (maxHeight:0) form does not leave
          an invisible 8px-margin spacer between every card. */}
      {isEditing && (
        <FavoriteEditForm
          favorite={favorite}
          isExpanded={isEditing}
          onSave={onSaveEdit}
          onCancel={onEditToggle}
        />
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors, semantic: WantedSemanticTheme) => {
  return StyleSheet.create({
  container: {
    marginBottom: SPACING.sm,
  },
  // Design 16: edit-mode cards are spaced 12 apart (8 in the normal list).
  containerSelectMode: {
    marginBottom: SPACING.md,
  },
  containerDragActive: {
    // Lift the card while it's being reordered. Both shadow and elevation
    // are set so iOS and Android show consistent depth.
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 8,
    transform: [{ scale: 1.02 }],
  },
  cardInner: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowWrapper: {
    flex: 1,
    position: 'relative',
  },
  selectCheckbox: {
    width: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editPencil: {
    width: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editPencilInCard: {
    // Inside the card (artboard 16) the 44pt hit area would double the
    // card's 16px right padding; pull it back so the icon sits on the edge.
    marginRight: -10,
  },
  dragHandleArea: {
    // Invisible touch overlay sized to FavoriteRow's left padding (16) +
    // GripVertical icon (16) + a few pixels of breathing room. Lives
    // above the row so long-press triggers drag instead of card press.
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 40,
    backgroundColor: 'transparent',
    zIndex: 2,
  },
  aliasContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.xs,
    paddingHorizontal: SPACING.xs,
  },
  aliasText: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    fontWeight: TYPOGRAPHY.fontWeight.semibold,
    color: colors.textSecondary,
    marginLeft: SPACING.xs,
  },
  cardWrapper: {
    position: 'relative',
  },
  swipeableContainer: {
    // Match FavoriteRow's outer radius so swipe-revealed actions align
    // with the card's corners instead of bleeding past them.
    borderRadius: 16,
    overflow: 'hidden',
  },
  swipeActions: {
    flexDirection: 'row',
    height: '100%',
  },
  swipeAction: {
    width: 80,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  swipeActionMute: {
    backgroundColor: semantic.bgSubtle,
  },
  swipeActionMuteLabel: {
    fontSize: MIN_FONT_SIZE,
    color: semantic.labelStrong,
    fontFamily: weightToFontFamily('700'),
  },
  swipeActionDelete: {
    backgroundColor: semantic.statusNegative,
  },
  swipeActionDeleteLabel: {
    fontSize: MIN_FONT_SIZE,
    color: semantic.labelOnColor,
    fontFamily: weightToFontFamily('700'),
  },
  pillText: {
    fontSize: MIN_FONT_SIZE,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
    color: semantic.primaryPress,
  },
  dragHandle: {
    position: 'absolute',
    left: SPACING.sm,
    top: '50%',
    transform: [{ translateY: -12 }],
    backgroundColor: colors.borderLight,
    borderRadius: RADIUS.sm,
    padding: SPACING.xs,
  },
  metadataItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metadataText: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    color: colors.textSecondary,
  },
  commuteIndicator: {
    backgroundColor: colors.surface,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: colors.borderMedium,
  },
  aliasIndicator: {
    backgroundColor: colors.backgroundSecondary,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  commuteText: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    color: colors.textPrimary,
    fontWeight: TYPOGRAPHY.fontWeight.semibold,
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    padding: SPACING.lg,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: colors.borderMedium,
  },
  errorContent: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: SPACING.sm,
  },
  errorTextContainer: {
    flex: 1,
  },
  errorText: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    fontWeight: TYPOGRAPHY.fontWeight.semibold,
    color: colors.textSecondary,
    marginBottom: 2,
  },
  errorSubtext: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    color: colors.textTertiary,
  },
  deleteIconButton: {
    padding: SPACING.xs,
    marginLeft: SPACING.sm,
  },
  });
};
