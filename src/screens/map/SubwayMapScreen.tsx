/**
 * Subway Map Screen Component
 * Interactive Seoul subway line map with station selection
 */

import React, { useState, useMemo, useCallback } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Modal, Alert } from 'react-native';
import { ChevronRight, Heart, Train, X } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getSubwayLineColor } from '@utils/colorUtils';
import { LINE_NAMES } from '@utils/transferLabel';
import { getLocalStationsByLine } from '@services/data/stationsDataService';
import { LineFavoritePicker } from '@components/map/LineFavoritePicker';
import { resolveLineFavorites, type FavoriteDiff } from './lineFavoriteResolver';
import { useFavorites } from '@hooks/useFavorites';

import {
  WANTED_TOKENS,
  typeStyle,
  weightToFontFamily,
  type WantedSemanticTheme,
} from '@/styles/modernTheme';
import { LineBadge, type LineId } from '@/components/design';
import type { Station } from '@models/train';
import type { AppStackParamList } from '@/navigation/types';

interface StationDisplay {
  readonly id: string;
  readonly name: string;
  readonly nameEn: string;
  readonly isTransfer: boolean;
  readonly transferLines: readonly string[];
  readonly originalStation: Station;
}

interface SubwayLineData {
  readonly id: string;
  readonly name: string;
  readonly stations: readonly StationDisplay[];
}

/** All supported subway line IDs (mapped from seoulStations.json line_num) */
const LINE_IDS = [
  '1', '2', '3', '4', '5', '6', '7', '8', '9',
  '공항철도', '경의선', '경춘선', '수인분당선', '신분당선',
  '경강선', '서해선', '인천선', '인천2', '용인경전철',
  '의정부경전철', '우이신설경전철', '김포도시철도', '신림선', 'GTX-A',
] as const;

/**
 * Build transfer map: station name → set of lineIds it appears on
 */
const buildTransferMap = (): Map<string, Set<string>> => {
  const transferMap = new Map<string, Set<string>>();

  for (const lineId of LINE_IDS) {
    const stations = getLocalStationsByLine(lineId);
    for (const station of stations) {
      if (!transferMap.has(station.name)) {
        transferMap.set(station.name, new Set());
      }
      transferMap.get(station.name)!.add(lineId);
    }
  }

  return transferMap;
};

/**
 * Build all subway line data from stationsDataService
 */
const buildSubwayLines = (): SubwayLineData[] => {
  const transferMap = buildTransferMap();

  return LINE_IDS.map((lineId) => {
    const stations = getLocalStationsByLine(lineId);
    const displayStations: StationDisplay[] = stations.map((station) => {
      const lineSet = transferMap.get(station.name);
      const otherLines = lineSet
        ? [...lineSet].filter((l) => l !== lineId)
        : [];

      return {
        id: station.id,
        name: station.name,
        nameEn: station.nameEn,
        isTransfer: otherLines.length > 0,
        transferLines: otherLines,
        originalStation: station,
      };
    });

    return {
      id: lineId,
      name: LINE_NAMES[lineId] ?? `${lineId}호선`,
      stations: displayStations,
    };
  });
};

type NavigationProp = NativeStackNavigationProp<AppStackParamList>;

/** 36pt chips + 4pt vertical slop keep the touch target at 44pt. */
const LINE_CHIP_HIT_SLOP = { top: 4, bottom: 4, left: 0, right: 0 } as const;

export const SubwayMapScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const { toggleFavorite, isFavorite, addFavorite, removeFavoriteByStationId } = useFavorites();
  const semantic = useSemanticTokens();
  // Android edge-to-edge: the list's last row must clear the system navigation bar.
  const { bottom: bottomInset } = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(semantic), [semantic]);
  const subwayLines = useMemo(() => buildSubwayLines(), []);
  const [selectedLine, setSelectedLine] = useState<string | null>('2');
  const [selectedStation, setSelectedStation] = useState<StationDisplay | null>(null);
  const [showStationModal, setShowStationModal] = useState(false);

  const handleLineSelect = (lineId: string): void => {
    setSelectedLine(lineId);
  };

  const handleStationPress = (station: StationDisplay): void => {
    setSelectedStation(station);
    setShowStationModal(true);
  };

  const handleViewArrival = useCallback((): void => {
    if (!selectedStation || !selectedLine) return;
    setShowStationModal(false);
    navigation.navigate('StationDetail', {
      stationId: selectedStation.id,
      stationName: selectedStation.name,
      lineId: selectedLine,
    });
  }, [selectedStation, selectedLine, navigation]);

  const handleToggleFavorite = useCallback(async (): Promise<void> => {
    if (!selectedStation) return;
    try {
      await toggleFavorite(selectedStation.originalStation);
      setShowStationModal(false);
    } catch (error) {
      Alert.alert(
        '알림',
        error instanceof Error ? error.message : '즐겨찾기 처리에 실패했습니다.'
      );
    }
  }, [selectedStation, toggleFavorite]);

  const lineOptions = useMemo(() => {
    if (!selectedStation || !selectedStation.isTransfer || !selectedLine) return [];
    const allLines = [selectedLine, ...selectedStation.transferLines];
    return resolveLineFavorites(selectedStation.name, allLines, isFavorite);
  }, [selectedStation, selectedLine, isFavorite]);

  const handleSaveLineFavorites = useCallback(
    async (diff: FavoriteDiff): Promise<void> => {
      if (!selectedStation) return;
      try {
        for (const { lineId, stationCd } of diff.toAdd) {
          await addFavorite({
            ...selectedStation.originalStation,
            id: stationCd,
            lineId,
          });
        }
        for (const cd of diff.toRemove) {
          await removeFavoriteByStationId(cd);
        }
        setShowStationModal(false);
      } catch (error) {
        Alert.alert(
          '알림',
          error instanceof Error ? error.message : '즐겨찾기 처리에 실패했습니다.'
        );
      }
    },
    [selectedStation, addFavorite, removeFavoriteByStationId]
  );

  const isStationFavorite = selectedStation ? isFavorite(selectedStation.id) : false;
  const selectedLineData = subwayLines.find(line => line.id === selectedLine);

  return (
    <View style={styles.container}>
      {/* Line Selector */}
      <View style={styles.lineSelector}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.lineSelectorContent}
        >
          {subwayLines.map((line) => {
            const isSelected = selectedLine === line.id;
            // Design artboard 24: numbered lines carry a round line badge
            // before the chip label; named lines show the label only.
            const showBadge = /^\d$/.test(line.id);

            return (
              <TouchableOpacity
                key={line.id}
                style={[
                  styles.lineButton,
                  showBadge && styles.lineButtonWithBadge,
                  isSelected && styles.lineButtonSelected,
                ]}
                onPress={() => handleLineSelect(line.id)}
                hitSlop={LINE_CHIP_HIT_SLOP}
                accessible
                accessibilityRole="button"
                accessibilityLabel={`${line.name} 선택`}
                accessibilityState={{ selected: isSelected }}
              >
                {showBadge && <LineBadge line={line.id as LineId} size={20} />}
                <Text
                  style={[
                    styles.lineButtonText,
                    isSelected && styles.lineButtonTextSelected,
                  ]}
                >
                  {line.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Station List */}
      {selectedLineData && (
        <ScrollView
          style={styles.stationList}
          contentContainerStyle={{ paddingBottom: bottomInset + WANTED_TOKENS.spacing.s6 }}
        >
          <View style={styles.stationListHeader}>
            <Text style={styles.stationListTitle}>
              {selectedLineData.name} 역 목록
            </Text>
            <Text style={styles.stationListSubtitle}>
              총 {selectedLineData.stations.length}개 역
            </Text>
          </View>

          {/* Vertical timeline — design artboard 24 (노선도): a 28px rail
              column hosts absolutely-positioned tracks (top half + bottom
              half) so the line color flows continuously between nodes.
              Nodes are outlined rings filled with the base surface —
              transfer 22px / 4px stroke, normal 14px / 3px stroke. */}
          <View style={styles.lineVisualization}>
            {selectedLineData.stations.map((station, index) => {
              const lineColor = getSubwayLineColor(selectedLineData.id);
              const isFirst = index === 0;
              const isLast = index === selectedLineData.stations.length - 1;

              return (
                <TouchableOpacity
                  key={station.id}
                  style={styles.stationItem}
                  onPress={() => handleStationPress(station)}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={`${station.name}${station.isTransfer ? ', 환승역' : ''}`}
                  activeOpacity={0.7}
                >
                  {/* Rail column — 28 wide, hosts both tracks + node */}
                  <View style={styles.railColumn}>
                    {!isFirst && (
                      <View
                        style={[styles.railTrackTop, { backgroundColor: lineColor }]}
                      />
                    )}
                    {!isLast && (
                      <View
                        style={[styles.railTrackBottom, { backgroundColor: lineColor }]}
                      />
                    )}
                    <View
                      style={[
                        station.isTransfer ? styles.nodeTransfer : styles.nodeNormal,
                        { borderColor: lineColor },
                      ]}
                    />
                  </View>

                  {/* Station info — flex 1 */}
                  <View style={styles.stationInfo}>
                    <Text style={styles.stationName}>{station.name}</Text>
                    <Text style={styles.stationNameEn}>{station.nameEn}</Text>
                    {station.isTransfer && station.transferLines.length > 0 && (
                      <View style={styles.transferBadges}>
                        {station.transferLines.map((transferLine) => (
                          <LineBadge
                            key={transferLine}
                            line={transferLine as LineId}
                            size={20}
                          />
                        ))}
                      </View>
                    )}
                  </View>

                  {/* Chevron — 20 wide */}
                  <View style={styles.chevronColumn}>
                    <ChevronRight size={18} color={semantic.labelAlt} strokeWidth={2} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      )}

      {/* Station Detail Modal */}
      <Modal
        visible={showStationModal}
        animationType="slide"
        transparent
        onRequestClose={() => setShowStationModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {selectedStation && (
              <>
                <View style={styles.modalHeader}>
                  <View>
                    <Text style={styles.modalStationName}>
                      {selectedStation.name}
                    </Text>
                    <Text style={styles.modalStationNameEn}>
                      {selectedStation.nameEn}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setShowStationModal(false)}
                    style={styles.modalCloseButton}
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel="닫기"
                  >
                    <X size={24} color={semantic.labelAlt} strokeWidth={2} />
                  </TouchableOpacity>
                </View>

                {selectedStation.isTransfer && lineOptions.length > 0 ? (
                  <View style={styles.modalSection}>
                    <Text style={styles.modalSectionTitle}>환승 노선</Text>
                    <LineFavoritePicker
                      key={selectedStation.id}
                      options={lineOptions}
                      lineLabel={(lineId) => subwayLines.find((l) => l.id === lineId)?.name || lineId}
                      lineColor={(lineId) => getSubwayLineColor(lineId)}
                      saveColor={semantic.primaryNormal}
                      onColor={semantic.labelOnColor}
                      onSave={handleSaveLineFavorites}
                    />
                  </View>
                ) : null}

                <View style={styles.modalSection}>
                  <Text style={styles.modalSectionTitle}>실시간 정보</Text>
                  <TouchableOpacity
                    style={styles.viewArrivalButton}
                    onPress={handleViewArrival}
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel="도착 정보 보기"
                  >
                    <Train size={20} color={semantic.primaryNormal} />
                    <Text style={styles.viewArrivalButtonText}>
                      도착 정보 보기
                    </Text>
                    <ChevronRight size={18} color={semantic.primaryNormal} strokeWidth={2} />
                  </TouchableOpacity>
                </View>

                {!selectedStation.isTransfer || lineOptions.length === 0 ? (
                  <TouchableOpacity
                    style={[styles.addFavoriteButton, isStationFavorite && styles.removeFavoriteButton]}
                    onPress={handleToggleFavorite}
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel={isStationFavorite ? '즐겨찾기 제거' : '즐겨찾기 추가'}
                  >
                    <Heart
                      size={20}
                      color="#ffffff"
                      fill={isStationFavorite ? '#ffffff' : 'transparent'}
                      strokeWidth={2}
                    />
                    <Text style={styles.addFavoriteButtonText}>
                      {isStationFavorite ? '즐겨찾기 제거' : '즐겨찾기 추가'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (semantic: WantedSemanticTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: semantic.bgSubtlePage,
  },
  // Artboard 24: chips sit directly on the page surface (no bar/shadow).
  lineSelector: {
    paddingTop: WANTED_TOKENS.spacing.s1,
    paddingBottom: WANTED_TOKENS.spacing.s2,
  },
  lineSelectorContent: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingVertical: WANTED_TOKENS.spacing.s1,
    gap: WANTED_TOKENS.spacing.s2,
  },
  lineButton: {
    flexDirection: 'row',
    height: 36,
    paddingHorizontal: 14,
    borderRadius: WANTED_TOKENS.radius.pill,
    borderWidth: 1,
    borderColor: semantic.lineNormal,
    backgroundColor: semantic.bgBase,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  lineButtonWithBadge: {
    paddingLeft: WANTED_TOKENS.spacing.s2,
  },
  lineButtonSelected: {
    borderColor: semantic.labelStrong,
    backgroundColor: semantic.labelStrong,
  },
  lineButtonText: {
    ...typeStyle('caption1'),
    color: semantic.labelNormal,
  },
  lineButtonTextSelected: {
    ...typeStyle('caption1', '700'),
    color: semantic.bgBase,
  },
  stationList: {
    flex: 1,
  },
  stationListHeader: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingTop: WANTED_TOKENS.spacing.s3,
    paddingBottom: WANTED_TOKENS.spacing.s4,
    gap: 6,
  },
  stationListTitle: {
    ...typeStyle('title3'),
    color: semantic.labelStrong,
  },
  stationListSubtitle: {
    ...typeStyle('caption1', '500'),
    color: semantic.labelAlt,
  },
  lineVisualization: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
  },
  // Grid 3-col equivalent: 28 rail | flex 1 info | 20 chevron, gap 12.
  // alignItems 'stretch' lets the rail tracks span the full row height
  // for continuous line coloring.
  stationItem: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 60,
    gap: WANTED_TOKENS.spacing.s3,
  },
  railColumn: {
    width: 28,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Top half of the rail line — drawn only when a station above exists.
  railTrackTop: {
    position: 'absolute',
    top: 0,
    bottom: '50%',
    left: '50%',
    width: 4,
    marginLeft: -2,
  },
  // Bottom half — drawn only when a station below exists.
  railTrackBottom: {
    position: 'absolute',
    top: '50%',
    bottom: 0,
    left: '50%',
    width: 4,
    marginLeft: -2,
  },
  nodeTransfer: {
    width: 22,
    height: 22,
    borderRadius: WANTED_TOKENS.radius.pill,
    borderWidth: 4,
    backgroundColor: semantic.bgBase,
    zIndex: 1,
  },
  nodeNormal: {
    width: 14,
    height: 14,
    borderRadius: WANTED_TOKENS.radius.pill,
    borderWidth: 3,
    backgroundColor: semantic.bgBase,
    zIndex: 1,
  },
  stationInfo: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: WANTED_TOKENS.spacing.s2,
    gap: 2,
    borderBottomWidth: 1,
    borderBottomColor: semantic.lineSubtle,
  },
  stationName: {
    ...typeStyle('body2', '700'),
    color: semantic.labelStrong,
  },
  stationNameEn: {
    ...typeStyle('caption2', '500'),
    color: semantic.labelAlt,
  },
  transferBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: WANTED_TOKENS.spacing.s1,
    marginTop: 2,
  },
  chevronColumn: {
    width: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: semantic.bgBase,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 24,
  },
  modalStationName: {
    fontSize: 28,
    fontWeight: 'bold',
    fontFamily: weightToFontFamily('bold'),
    color: semantic.labelStrong,
    marginBottom: 4,
  },
  modalStationNameEn: {
    fontSize: 16,
    color: semantic.labelAlt,
  },
  modalCloseButton: {
    padding: 4,
  },
  modalSection: {
    marginBottom: 24,
  },
  modalSectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    fontFamily: weightToFontFamily('600'),
    color: semantic.labelNormal,
    marginBottom: 12,
  },
  viewArrivalButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: semantic.primaryBg,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 12,
  },
  viewArrivalButtonText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    fontFamily: weightToFontFamily('600'),
    color: semantic.primaryNormal,
    marginLeft: 12,
  },
  addFavoriteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: semantic.primaryNormal,
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
  },
  addFavoriteButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    fontFamily: weightToFontFamily('bold'),
    color: semantic.labelOnColor,
  },
  removeFavoriteButton: {
    backgroundColor: semantic.statusNegative,
  },
});
