/**
 * TrainSelectionScreen — "탑승 열차 선택" (Wanted Design System).
 *
 * Lets the user pick which upcoming train they intend to board. The chosen
 * train drives:
 *   1. the live arrival countdown shown in the bottom CTA bar, and
 *   2. the per-car congestion + recommended car strip on the selected card.
 *
 * On "이 열차로 탑승 시작" the choice is recorded in `boardingSelectionStore`
 * (keyed by station + line + direction + destination, NOT the volatile train
 * id) and the screen pops back to StationDetail, which then surfaces the chosen
 * train's arrival time as the primary one.
 *
 * Orchestrator only — visual cards live in `SelectableTrainCard`; direction
 * control in `DirectionSegment`.
 */
import React, { useMemo, useState, useCallback, useRef } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { RouteProp, useRoute, useNavigation, useIsFocused } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertCircle, BellRing, Moon, TrainFront } from 'lucide-react-native';

import { AppStackParamList } from '../../navigation/types';
import { WANTED_TOKENS, typeStyle, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';

import { useRealtimeTrains } from '@/hooks/useRealtimeTrains';
import { useAdaptiveNow } from '@/hooks/useAdaptiveNow';
import { useCongestion } from '@/hooks/useCongestion';
import { DirectionSegment } from '@/components/station/DirectionSegment';
import { SelectableTrainCard } from '@/components/train/SelectableTrainCard';
import { LineBadge, type LineId } from '@/components/design';
import { recommendCar } from '@/utils/carRecommendation';
import { formatCongestionSource, toCarBars } from '@/utils/congestionDisplay';
import { getCongestionLevelName } from '@/models/congestion';
import { isRealtimeCongestionAvailable } from '@/services/congestion/realtimeCongestionService';
import { setBoardingSelection } from '@/services/train/boardingSelectionStore';
import { scheduleBoardingAlert } from '@/services/notification/boardingAlertService';
import { notificationService } from '@/services/notification/notificationService';
import type { Train } from '@/models/train';
import { directionToDisplay } from '@/models/route';
import { normalizeSeoulLineId } from '@/utils/formatUtils';
import { getLocalStationsByLine } from '@/services/data/stationsDataService';

type TrainSelectionRouteProp = RouteProp<AppStackParamList, 'TrainSelection'>;
type TrainSelectionNavProp = NativeStackNavigationProp<AppStackParamList>;

const REFETCH_INTERVAL_MS = 30_000;

interface Eta {
  minutes: number;
  seconds: number;
  total: number;
  /** false → arrivalTime null(운행중, no countdown) → show "운행 중" not "곧 도착". */
  hasEta: boolean;
}

const etaOf = (train: Train, now: number): Eta => {
  // 명시적 null 체크 — arrivalTime은 Date|null이며 null은 ETA 미상(운행중)을 의미.
  if (train.arrivalTime === null) {
    return { minutes: 0, seconds: 0, total: 0, hasEta: false };
  }
  const total = Math.max(0, Math.floor((train.arrivalTime.getTime() - now) / 1000));
  return { minutes: Math.floor(total / 60), seconds: total % 60, total, hasEta: true };
};

const TrainSelectionScreen: React.FC = () => {
  const route = useRoute<TrainSelectionRouteProp>();
  const navigation = useNavigation<TrainSelectionNavProp>();
  const semantic = useSemanticTokens();
  // Android edge-to-edge (targetSdk 36): the screen draws behind the system
  // navigation bar, so the bottom CTA / list end must clear the bottom inset.
  const { bottom: bottomInset } = useSafeAreaInsets();

  const { stationId = '', stationName = '강남', lineId = '2' } = route.params || {};
  // 04 hero meta: numeric lines only ("7호선") — mirrors StationDetailScreen's
  // lineLabel rule so non-numeric ids never render as "bundang호선". Station
  // code omitted: stationId's domain (cd vs slug) varies by entry path.
  const normalizedHeroLine = normalizeSeoulLineId(lineId);
  const heroLineLabel = /^[1-9]$/.test(normalizedHeroLine) ? `${normalizedHeroLine}호선` : null;
  // Station code from the bundled local station data (same lookup as
  // StationDetail's header meta — by line, so transfer stations don't pick
  // another line's row). No network; absent → line label only.
  const heroStationCode = useMemo(
    () =>
      getLocalStationsByLine(normalizedHeroLine).find((s) => s.name === stationName)
        ?.stationCode ?? null,
    [normalizedHeroLine, stationName],
  );
  const heroLineMeta =
    [heroLineLabel, heroStationCode].filter((v): v is string => Boolean(v)).join(' ・ ') || null;

  const [direction, setDirection] = useState<'up' | 'down'>('up');
  const [selectedTrainId, setSelectedTrainId] = useState<string | null>(null);
  const [selectedCar, setSelectedCar] = useState<number | null>(null);
  const [alertEnabled, setAlertEnabled] = useState<boolean>(true);

  const isFocused = useIsFocused();

  const {
    trains,
    loading: trainsLoading,
    error: trainsError,
    refetch: refetchTrains,
  } = useRealtimeTrains(stationName, {
    enabled: isFocused,
    refetchInterval: REFETCH_INTERVAL_MS,
    retryAttempts: 3,
  });

  // Transfer-station line filtering — mirrors StationDetailScreen.
  const lineFilteredTrains = useMemo<Train[]>(() => {
    const all = trains ?? [];
    const normalizedLineId = normalizeSeoulLineId(lineId);
    return all.filter((t) => normalizeSeoulLineId(t.lineId) === normalizedLineId);
  }, [trains, lineId]);

  const trainsByDirection = useMemo(() => {
    const up: Train[] = [];
    const down: Train[] = [];
    for (const t of lineFilteredTrains) {
      (t.direction === 'down' ? down : up).push(t);
    }
    return { up, down };
  }, [lineFilteredTrains]);

  const directionTrains = direction === 'up' ? trainsByDirection.up : trainsByDirection.down;

  // Resolve the selected train — falls back to the first train of the active
  // direction when the explicit pick is absent (direction switch) or its id has
  // churned out of the list (30s polling regenerates Train.id).
  const selectedTrain = useMemo<Train | undefined>(() => {
    if (directionTrains.length === 0) return undefined;
    return directionTrains.find((t) => t.id === selectedTrainId) ?? directionTrains[0];
  }, [directionTrains, selectedTrainId]);

  // 선택 카드 1건만 구독 — 지원 노선(2·4·5·7)+키 설정 시에만 켠다(SPEC §2 ★A·§5).
  const congestionEnabled = isRealtimeCongestionAvailable(lineId);
  const { trainCongestion: subscribedCongestion, realtimeStatus } = useCongestion({
    lineId,
    trainId: selectedTrain?.id,
    direction,
    autoSubscribe: congestionEnabled && !!selectedTrain,
    includeRealtime: isFocused,
  });
  const trainCongestion = congestionEnabled ? subscribedCongestion : null;

  // `?? []` produces a fresh array each render when congestion is absent;
  // memoize so the bar/recommendation memos below don't re-run every tick.
  const cars = useMemo(() => trainCongestion?.cars ?? [], [trainCongestion]);
  const carBars = useMemo(() => toCarBars(cars), [cars]);
  const isRealtimeSource = trainCongestion?.source === 'realtime';
  const recommendedCar = useMemo(
    () => recommendCar(cars, { realtime: isRealtimeSource })?.carNumber ?? null,
    [cars, isRealtimeSource]
  );
  const congestionCaption = useMemo(
    () => (trainCongestion ? formatCongestionSource(trainCongestion) : null),
    [trainCongestion]
  );
  const congestionLabel = trainCongestion
    ? getCongestionLevelName(trainCongestion.overallLevel)
    : null;

  // The car shown in the CTA summary: explicit tap wins, else the recommendation.
  const effectiveCar = selectedCar ?? recommendedCar;

  // Direction labels: prefer the raw API label carried on the train (handles
  // Line 2 circular 내선순환/외선순환 vs its 상행/하행 branch services), fall
  // back to the line-level mapping when no train is present.
  const upLabel = useMemo(
    () =>
      `${trainsByDirection.up[0]?.directionLabel ?? directionToDisplay('up', lineId)}${
        trainsByDirection.up[0] ? ` ・ ${trainsByDirection.up[0].finalDestination}` : ''
      }`,
    [trainsByDirection.up, lineId]
  );
  const downLabel = useMemo(
    () =>
      `${trainsByDirection.down[0]?.directionLabel ?? directionToDisplay('down', lineId)}${
        trainsByDirection.down[0] ? ` ・ ${trainsByDirection.down[0].finalDestination}` : ''
      }`,
    [trainsByDirection.down, lineId]
  );

  const handleDirectionChange = useCallback((next: 'up' | 'down') => {
    setDirection(next);
    setSelectedTrainId(null);
    setSelectedCar(null);
  }, []);

  const handleSelectTrain = useCallback((id: string) => {
    setSelectedTrainId(id);
    setSelectedCar(null);
  }, []);

  const handleSelectCar = useCallback((carNumber: number) => {
    setSelectedCar(carNumber);
  }, []);

  // 알림 토글 ON 시점에 권한 요청 (스킬 권고 "right time"). 거부돼도 토글은
  // 유지되며 탑승 시 예약이 조용히 skip된다. fire-and-forget — 권한 대화상자가
  // 이 화면 위에 뜨도록 await하지 않는다.
  const handleAlertToggle = useCallback((next: boolean) => {
    setAlertEnabled(next);
    if (next) {
      void notificationService.requestPermissions().catch(() => undefined);
    }
  }, []);

  // 중복 탭 가드 — handleBoard는 fire-and-forget로 알림을 예약하고 즉시 goBack한다.
  // unmount 전 빠른 더블탭이 예약을 두 번 돌려 알림이 중복/orphan되는 레이스를
  // 차단한다 (코드리뷰 #4). 한 번 탑승하면 재진입 불가.
  const boardedRef = useRef(false);
  const handleBoard = useCallback(() => {
    if (!selectedTrain || boardedRef.current) return;
    boardedRef.current = true;
    setBoardingSelection({
      stationId,
      stationName,
      lineId,
      direction,
      finalDestination: selectedTrain.finalDestination,
      selectedCar: effectiveCar,
    });
    // 도착 30초 전 로컬 알림 예약. fire-and-forget — boardingAlertService가 권한
    // 게이트·임박 처리·재탑승 dedup을 모두 소유하고 절대 throw하지 않는다. 화면은
    // 즉시 복귀하므로 ref/unmount-cleanup를 두지 않는다(방금 예약한 알림을 취소하는
    // 함정 회피).
    if (alertEnabled) {
      void scheduleBoardingAlert({
        // 세션 무관 단독 알림 — kind 마커 없음(길안내 고아 sweep 비대상).
        context: 'standalone',
        stationName,
        finalDestination: selectedTrain.finalDestination,
        arrivalTime: selectedTrain.arrivalTime,
      });
    }
    if (navigation.canGoBack()) navigation.goBack();
  }, [selectedTrain, stationId, stationName, lineId, direction, effectiveCar, alertEnabled, navigation]);

  // Display clock (useAdaptiveNow): 1Hz only while a listed train (the selected
  // one is always listed) is within 60s, otherwise one wake per minute boundary
  // — a ≤1s repeating timer keeps iOS RCTTiming's display link awake every frame
  // (#498). Gated on focus and AppState. nowMs is display-only: confirm/alert
  // logic reads selectedTrain.arrivalTime, never nowMs.
  const etaTargetsMs = directionTrains.flatMap((t) =>
    t.arrivalTime !== null ? [t.arrivalTime.getTime()] : []
  );
  const nowMs = useAdaptiveNow({ enabled: isFocused, countdownTargetsMs: etaTargetsMs });

  const selEta = selectedTrain ? etaOf(selectedTrain, nowMs) : null;
  const ctaEtaText = !selEta
    ? ''
    : !selEta.hasEta
      ? '운행 중'
      : selEta.total === 0
        ? '곧 도착'
        : selEta.total > 60
          ? `${selEta.minutes}분 후` // seconds would go stale between minute wakes
          : `${selEta.minutes}분 ${String(selEta.seconds).padStart(2, '0')}초 후`;

  const renderList = (): React.ReactNode => {
    if (trainsLoading) {
      return (
        <View style={styles.statePanel} testID="train-selection-loading">
          <ActivityIndicator size="large" color={semantic.primaryNormal} />
          <Text style={[styles.stateText, { color: semantic.labelNeutral }]}>
            열차 정보를 불러오는 중...
          </Text>
        </View>
      );
    }
    if (trainsError) {
      return (
        <View style={styles.statePanel} testID="train-selection-error">
          <AlertCircle size={48} color={WANTED_TOKENS.status.red500} />
          <Text style={[styles.stateText, { color: semantic.labelNeutral }]}>{trainsError}</Text>
          <Text
            accessible
            accessibilityRole="button"
            accessibilityLabel="열차 정보 다시 불러오기"
            onPress={refetchTrains}
            style={[styles.retryText, { color: semantic.primaryNormal }]}
            testID="train-selection-retry"
          >
            다시 시도
          </Text>
        </View>
      );
    }
    if (directionTrains.length === 0) {
      return (
        <View style={styles.statePanel} testID="train-selection-empty">
          <Moon size={48} color={semantic.labelAlt} />
          <Text style={[styles.stateText, { color: semantic.labelNeutral }]}>
            이 방향으로 운행 중인 열차가 없습니다
          </Text>
          <Text
            accessible
            accessibilityRole="button"
            accessibilityLabel="열차 정보 다시 불러오기"
            onPress={refetchTrains}
            style={[styles.retryText, { color: semantic.primaryNormal }]}
            testID="train-selection-empty-retry"
          >
            다시 시도
          </Text>
        </View>
      );
    }
    return directionTrains.map((t, idx) => {
      const eta = etaOf(t, nowMs);
      const isSel = t.id === selectedTrain?.id;
      return (
        <SelectableTrainCard
          key={t.id}
          testID={`train-selection-card-${idx}`}
          line={t.lineId as LineId}
          destination={t.finalDestination}
          minutes={eta.minutes}
          seconds={eta.seconds}
          hasEta={eta.hasEta}
          trainType={t.trainType}
          delayMinutes={t.delayMinutes}
          selected={isSel}
          onSelect={() => handleSelectTrain(t.id)}
          carBars={isSel ? carBars : undefined}
          congestionCaption={isSel ? congestionCaption : null}
          showEmptyCongestion={congestionEnabled && realtimeStatus === 'notMeasured'}
          recommendedCar={isSel ? recommendedCar : null}
          selectedCar={isSel ? selectedCar : null}
          onSelectCar={handleSelectCar}
          congestionLabel={isSel ? congestionLabel : null}
        />
      );
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: semantic.bgSubtlePage }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          !selectedTrain && { paddingBottom: WANTED_TOKENS.spacing.s8 + bottomInset },
        ]}
      >
        <View style={styles.hero}>
          <View style={styles.heroRow}>
            <LineBadge line={lineId as LineId} size={28} />
            <Text style={[styles.heroName, { color: semantic.labelStrong }]} numberOfLines={1}>
              {stationName}
            </Text>
            {heroLineMeta ? (
              <Text
                testID="train-selection-hero-meta"
                style={[styles.heroMeta, { color: semantic.labelAlt }]}
                numberOfLines={1}
              >
                {heroLineMeta}
              </Text>
            ) : null}
            <View
              testID="train-selection-live"
              style={[styles.liveBadge, { backgroundColor: semantic.positiveBg }]}
              accessibilityRole="text"
              accessibilityLabel="실시간"
            >
              <View style={[styles.liveDot, { backgroundColor: semantic.statusPositive }]} />
              <Text style={[styles.liveText, { color: semantic.positiveText }]}>실시간</Text>
            </View>
          </View>
          {/* 칸별 혼잡도는 지원 노선에서만 약속한다 — 비지원 노선은 실제 제공 항목만
              (코드리뷰 #5, honesty). */}
          <Text
            style={[styles.heroSubtitle, { color: semantic.labelAlt }]}
            lineBreakStrategyIOS="hangul-word"
          >
            {congestionEnabled
              ? '탑승할 열차를 선택하면 칸별 혼잡도를 안내해 드려요'
              : '탑승할 열차를 선택하면 도착 시간과 30초 전 알림을 안내해 드려요'}
          </Text>
        </View>

        <View style={styles.segmentWrap}>
          <DirectionSegment
            value={direction}
            upLabel={upLabel}
            downLabel={downLabel}
            onChange={handleDirectionChange}
            testID="train-selection-direction"
          />
        </View>

        <View style={styles.listWrap}>{renderList()}</View>

        {selectedTrain ? (
          <View style={[styles.alertRow, { backgroundColor: semantic.bgBase, borderColor: semantic.lineSubtle }]}>
            <View style={[styles.alertIcon, { backgroundColor: semantic.primaryBg }]}>
              <BellRing size={18} color={semantic.primaryNormal} strokeWidth={2} />
            </View>
            <View style={styles.alertTextWrap}>
              <Text style={[styles.alertTitle, { color: semantic.labelStrong }]}>
                도착 30초 전 알림
              </Text>
              <Text style={[styles.alertSub, { color: semantic.labelAlt }]}>
                승강장으로 이동할 시간을 알려드려요
              </Text>
            </View>
            <Switch
              testID="train-selection-alert-toggle"
              value={alertEnabled}
              onValueChange={handleAlertToggle}
              trackColor={{ true: semantic.primaryNormal, false: semantic.lineNormal }}
              accessibilityLabel="도착 30초 전 알림"
            />
          </View>
        ) : null}
      </ScrollView>

      {selectedTrain ? (
        <View
          testID="train-selection-cta"
          style={[
            styles.ctaBar,
            {
              backgroundColor: semantic.bgBase,
              borderTopColor: semantic.lineSubtle,
              paddingBottom: WANTED_TOKENS.spacing.s5 + bottomInset,
            },
          ]}
        >
          <View style={styles.ctaInfo}>
            <LineBadge line={lineId as LineId} size={22} />
            <Text style={[styles.ctaDest, { color: semantic.labelStrong }]} numberOfLines={1}>
              {`${selectedTrain.finalDestination} 방면${effectiveCar != null ? ` · 추천 ${effectiveCar}번 칸` : ''}`}
            </Text>
            <Text
              testID="train-selection-cta-eta"
              style={[styles.ctaEta, { color: semantic.primaryNormal }]}
            >
              {/* 04: digits ≈15/800, units (분·초 후) at caption size. Pure
                  presentation split of the same string. */}
              {ctaEtaText.split(/(\d+)/).filter(Boolean).map((part, idx) => (
                <Text
                  key={`${idx}-${part}`}
                  style={
                    /^\d+$/.test(part) || !/\d/.test(ctaEtaText)
                      ? styles.ctaEtaNum
                      : styles.ctaEtaUnit
                  }
                >
                  {part}
                </Text>
              ))}
            </Text>
          </View>
          <TouchableOpacity
            testID="train-selection-cta-button"
            style={[styles.ctaButton, { backgroundColor: semantic.primaryNormal }]}
            onPress={handleBoard}
            accessible
            accessibilityRole="button"
            accessibilityLabel={`${selectedTrain.finalDestination} 방면 열차로 탑승 시작`}
          >
            <TrainFront size={18} color={semantic.labelOnColor} strokeWidth={2.2} />
            <Text style={[styles.ctaButtonText, { color: semantic.labelOnColor }]}>이 열차로 탑승 시작</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: WANTED_TOKENS.spacing.s8,
  },
  hero: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingTop: WANTED_TOKENS.spacing.s2,
    paddingBottom: WANTED_TOKENS.spacing.s4,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s2,
  },
  heroName: {
    flexShrink: 1,
    ...typeStyle('title3'),
  },
  heroMeta: {
    flexShrink: 1,
    ...typeStyle('caption1', '600'),
  },
  liveBadge: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: WANTED_TOKENS.radius.r4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  liveText: {
    fontSize: MIN_FONT_SIZE,
    fontFamily: weightToFontFamily('700'),
  },
  heroSubtitle: {
    marginTop: WANTED_TOKENS.spacing.s1,
    ...typeStyle('caption1', '500'),
  },
  segmentWrap: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingBottom: WANTED_TOKENS.spacing.s3,
  },
  listWrap: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    gap: WANTED_TOKENS.spacing.s2,
  },
  statePanel: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: WANTED_TOKENS.spacing.s8,
    gap: WANTED_TOKENS.spacing.s3,
  },
  stateText: {
    fontSize: WANTED_TOKENS.type.body2.size,
    lineHeight: WANTED_TOKENS.type.body2.lh,
    fontFamily: weightToFontFamily('600'),
    textAlign: 'center',
  },
  retryText: {
    fontSize: WANTED_TOKENS.type.label1.size,
    lineHeight: WANTED_TOKENS.type.label1.lh,
    fontFamily: weightToFontFamily('700'),
  },
  alertRow: {
    marginTop: WANTED_TOKENS.spacing.s3,
    marginHorizontal: WANTED_TOKENS.spacing.s5,
    paddingHorizontal: WANTED_TOKENS.spacing.s4,
    paddingVertical: 14,
    borderRadius: WANTED_TOKENS.radius.r8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s3,
  },
  alertIcon: {
    width: 36,
    height: 36,
    borderRadius: WANTED_TOKENS.radius.r5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertTextWrap: {
    flex: 1,
    gap: 2,
  },
  alertTitle: {
    ...typeStyle('caption1', '700'),
  },
  alertSub: {
    ...typeStyle('caption2', '500'),
  },
  ctaBar: {
    flexDirection: 'column',
    gap: WANTED_TOKENS.spacing.s3,
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingTop: WANTED_TOKENS.spacing.s3,
    paddingBottom: WANTED_TOKENS.spacing.s5,
    borderTopWidth: 1,
  },
  ctaInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s2,
  },
  ctaDest: {
    flex: 1,
    ...typeStyle('caption1', '700'),
  },
  ctaEta: {
    ...typeStyle('caption2', '700'),
    fontVariant: ['tabular-nums'],
  },
  ctaEtaNum: {
    ...typeStyle('body2', '800'),
  },
  ctaEtaUnit: {
    ...typeStyle('caption2', '700'),
  },
  ctaButton: {
    width: '100%',
    minHeight: 48,
    paddingHorizontal: WANTED_TOKENS.spacing.s6,
    borderRadius: WANTED_TOKENS.radius.r6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: WANTED_TOKENS.spacing.s2,
  },
  ctaButtonText: {
    ...typeStyle('body2', '700'),
  },
});

export default React.memo(TrainSelectionScreen);
