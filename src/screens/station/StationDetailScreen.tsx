/**
 * StationDetailScreen — 역 상세 화면 (Wanted Design System).
 *
 * Phase 7 rewrite: orchestrator only. Visual presentation lives in
 *   - StationDetailHeader  (top bar + hero)
 *   - DirectionSegment     (상행/하행)
 *   - ArrivalCard          (single arrival, optional per-car congestion)
 *   - ExitInfoGrid         (출구 안내)
 *
 * Removed from the previous implementation per the Wanted handoff:
 *   - 4-tab control (출발/도착/시간표/즐겨찾기)
 *   - AccessibilitySection
 *   - WebView map preview
 *   - Adjacent station switcher
 *   - LiveClock + manual refresh + GPS chip in the header
 *   - 시간표 tab (TrainSchedule hook)
 */
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { ActivityIndicator, Alert, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RouteProp, useRoute, useNavigation, useIsFocused } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AlertCircle, Moon } from 'lucide-react-native';

import { AppStackParamList } from '../../navigation/types';
import { WANTED_TOKENS, typeStyle, weightToFontFamily } from '@/styles/modernTheme';

import { useRealtimeTrains } from '@/hooks/useRealtimeTrains';
import { useAdaptiveNow } from '@/hooks/useAdaptiveNow';
import { useCongestion } from '@/hooks/useCongestion';
import { useRealtimeLineCongestion } from '@/hooks/useRealtimeLineCongestion';
import { usePublicDataForStation } from '@/hooks/usePublicData';
import { useFavorites } from '@/hooks/useFavorites';
import { useAutoCommuteLog } from '@/hooks/useAutoCommuteLog';
import { useWeatherAlert } from '@/hooks/useWeatherAlert';
import { AlertBanner } from '@/components/common/AlertBanner';
import { StationDetailHeader } from '@/components/station/StationDetailHeader';
import { DirectionSegment } from '@/components/station/DirectionSegment';
import { ArrivalCard } from '@/components/station/ArrivalCard';
import { ExitInfoGrid } from '@/components/station/ExitInfoGrid';
import { StationTimetableSection } from '@/components/station/StationTimetableSection';
import {
  formatCongestionSource,
  toCarBars,
  type CarBar,
  type CongestionSourceCaption,
} from '@/utils/congestionDisplay';
import { isRealtimeCongestionAvailable } from '@/services/congestion/realtimeCongestionService';
import { getBoardingSelection, clearBoardingSelection, boardingSelectionMatches } from '@/services/train/boardingSelectionStore';
import type { Station, Train } from '@/models/train';
import { directionToDisplay } from '@/models/route';
import type { LineId } from '@/components/design';
import { mapCacheService, type CachedStation } from '@/services/map/mapCacheService';
import {
  findStationCdByNameAndLine,
  getLocalLineIdsNearStation,
  getLocalStationsByLine,
} from '@/services/data/stationsDataService';
import { buildStationHeaderLines, canonicalLineId } from '@/screens/station/stationHeaderLines';
import { normalizeSeoulLineId } from '@/utils/formatUtils';
import { isServiceEndWindow } from '@/utils/serviceEndWindow';
import { autoShrinkProps } from '@/utils/fontFloor';
import { getArrivalSource } from '@/services/arrival/arrivalSource';

/** 도착 카드 1장의 칸별 혼잡도 표시 입력. */
interface CardCongestion {
  readonly carBars: readonly CarBar[] | undefined;
  readonly caption: CongestionSourceCaption | null;
  readonly notMeasured: boolean;
}

const NO_CARD_CONGESTION: CardCongestion = Object.freeze({
  carBars: undefined,
  caption: null,
  notMeasured: false,
});

/** trainSelectText·trainPositionText 의 typeStyle('body2') 글자 크기 — 자동 축소 하한 계산 기준. */
const TRAIN_ACTION_FONT_SIZE = WANTED_TOKENS.type.body2.size;


/**
 * alerts-by-line 조회용 노선명 파생.
 *
 * 숫자 노선(1~9)만 "N호선"으로 결합한다. 비숫자 노선(경의선·공항철도·분당선
 * 등)의 lineId는 이미 완성된 노선명이므로 그대로 사용한다 — `${lineId}호선`
 * 단순 결합은 "경의선호선" 같은 malformed 문자열을 만들어 `getAlertsByLine`의
 * 부분 매칭(`alert.lineName.includes(lineName)`)을 깬다.
 */
const toAlertLineName = (lineId: string): string =>
  /^[1-9]$/.test(lineId) ? `${lineId}호선` : lineId;

/**
 * StationDetail can be reached from older surfaces that still carry legacy
 * numeric-line formats (`line-7`, `1007`, `07호선`) and graph slugs
 * (`airport`, `sinbundang`). Favorites are keyed by station_cd, so normalize
 * line aliases before resolving the station code. Do not extract digits from
 * names like `인천2`.
 */
const normalizeStationDetailLineId = normalizeSeoulLineId;

type StationDetailRouteProp = RouteProp<AppStackParamList, 'StationDetail'>;
type StationDetailNavProp = NativeStackNavigationProp<AppStackParamList>;

interface ArrivalView {
  id: string;
  line: LineId;
  destination: string;
  minutes: number;
  seconds: number;
  /** false when arrivalTime is null (ETA unknown, e.g. arvlCd 99). */
  hasEta: boolean;
  delayMinutes: number;
}

const REFETCH_INTERVAL_MS = 30_000;

/** 디자인 구분자 「 ・ 」 — 헤더 메타·방향 세그먼트 라벨 공용. */
const META_SEPARATOR = ' ・ ';

const trainToArrival = (train: Train, now: number): ArrivalView => {
  // null = ETA unknown — must not collapse to 0s, which ArrivalCard reads as "곧 도착".
  const hasEta = train.arrivalTime !== null;
  const total =
    train.arrivalTime !== null
      ? Math.max(0, Math.floor((train.arrivalTime.getTime() - now) / 1000))
      : 0;
  return {
    id: train.id,
    line: train.lineId as LineId,
    destination: train.finalDestination,
    minutes: Math.floor(total / 60),
    seconds: total % 60,
    hasEta,
    delayMinutes: train.delayMinutes ?? 0,
  };
};

const StationDetailScreen: React.FC = () => {
  const route = useRoute<StationDetailRouteProp>();
  const navigation = useNavigation<StationDetailNavProp>();
  const semantic = useSemanticTokens();

  const {
    stationId,
    stationName = '강남',
    lineId = '2',
    entrySource,
  } = route.params || {};

  // 환승역 노선 전환: 헤더 배지 탭으로 바뀌는 "현재 보고 있는 노선". 초기값은
  // route lineId, 다른 역으로 이동하면 새 route lineId로 리셋한다.
  const [selectedLineId, setSelectedLineId] = useState<string>(lineId);
  useEffect(() => {
    setSelectedLineId(lineId);
  }, [stationId, stationName, lineId]);

  const [direction, setDirection] = useState<'up' | 'down'>('up');
  const [directionManuallySelected, setDirectionManuallySelected] = useState(false);
  const [stationMeta, setStationMeta] = useState<CachedStation | null>(null);

  // Fetch station meta (nameEn, stationCode, transfer line ids) for the
  // header subtitle + multi-line badges. Reset when the station changes so
  // the previous station's badges don't briefly flash on navigation.
  useEffect(() => {
    let cancelled = false;
    setStationMeta(null);
    (async () => {
      try {
        const matches = await mapCacheService.searchStations(stationName);
        if (cancelled) return;
        const exact = matches.find((s) => s.name === stationName) ?? null;
        setStationMeta(exact);
      } catch {
        if (!cancelled) setStationMeta(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [stationName]);

  // A previous station's selected direction should not leak into the next
  // StationDetail route. Start from the nominal up direction, then let the
  // initial data-driven direction effect below switch once if only down trains
  // are currently available.
  useEffect(() => {
    setDirection('up');
    setDirectionManuallySelected(false);
  }, [stationId, stationName, selectedLineId]);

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

  const { exitInfo, alerts } = usePublicDataForStation(stationName, {
    lineName: toAlertLineName(selectedLineId),
  });

  const { isFavorite, toggleFavorite } = useFavorites();

  useAutoCommuteLog({
    stationId,
    stationName,
    // 노선 탭 전환은 "보기" 전환일 뿐 이동이 아니다 — route lineId로 고정해
    // 탭을 누를 때마다 출퇴근 자동 로깅이 재실행되지 않게 한다.
    lineId,
    // GPS로 찾은 역은 서버 이동 기록에 남기지 않는다.
    enabled: isFocused && entrySource !== 'nearby',
  });

  // 악천후(moderate/severe) 시 weather SubwayAlert을 생성하여 기존 alerts와 합침.
  // 호출자 화면별로 enabled 가드 — 비활성 화면에서 30분 interval 폴링 방지.
  const weatherAlert = useWeatherAlert({ enabled: isFocused });
  const combinedAlerts = useMemo(
    () => (weatherAlert ? [weatherAlert, ...alerts] : alerts),
    [weatherAlert, alerts],
  );

  // 환승역(예: 신설동 — 1·2·우이신설)에서 realtime API는 역에 도착하는 모든
  // 노선의 열차를 반환한다. 이 화면은 한 노선(lineId)의 상세이므로 해당 노선
  // 열차만 남겨 타 노선이 섞여 표시되는 것을 막는다.
  //
  // 환승역(예: 김포공항 — 5·9·공항·김포·서해)에서 다른 노선 열차가 섞이지
  // 않도록 route lineId와 realtime subwayId를 같은 표준값으로 정규화해 비교한다.
  const lineFilteredTrains = useMemo<Train[]>(() => {
    const all = trains ?? [];
    const normalizedLineId = canonicalLineId(selectedLineId);
    return all.filter((t) => canonicalLineId(t.lineId) === normalizedLineId);
  }, [trains, selectedLineId]);

  // Split trains by direction once and reuse across views.
  const trainsByDirection = useMemo(() => {
    const up: Train[] = [];
    const down: Train[] = [];
    for (const t of lineFilteredTrains) {
      (t.direction === 'down' ? down : up).push(t);
    }
    return { up, down };
  }, [lineFilteredTrains]);

  // Transfer/terminal-like stations can have realtime rows only in one
  // direction for the current snapshot. If the default direction is empty but
  // the opposite direction has trains, show the available train list on initial
  // load instead of presenting a misleading empty state.
  useEffect(() => {
    if (directionManuallySelected || trainsLoading) return;

    const currentHasTrains =
      direction === 'up'
        ? trainsByDirection.up.length > 0
        : trainsByDirection.down.length > 0;
    if (currentHasTrains) return;

    const nextDirection =
      trainsByDirection.up.length > 0
        ? 'up'
        : trainsByDirection.down.length > 0
          ? 'down'
          : null;

    if (nextDirection && nextDirection !== direction) {
      setDirection(nextDirection);
    }
  }, [
    direction,
    directionManuallySelected,
    trainsLoading,
    trainsByDirection.up.length,
    trainsByDirection.down.length,
  ]);

  const handleDirectionChange = useCallback((next: 'up' | 'down') => {
    setDirectionManuallySelected(true);
    setDirection(next);
  }, []);

  // 탑승 시작한 선택을 이 화면의 reactive state로 끌어올린다. 매칭되면 (1) 해당
  // 방향으로 전환하고 (2) store를 즉시 비운다(consume-on-read). 두 가지를 한다:
  //   - clear: module 싱글턴이 세션 내내 살아남아 이후 무관한 재방문 때 stale하게
  //     재적용되는 것을 막는다 (코드리뷰 #1).
  //   - state로 승격: 같은 방향(예: 상행→상행) 선택이라 setDirection이 no-op이어도
  //     boardingTarget 변경이 orderedTrains를 즉시 재계산시켜 reorder가 폴링을
  //     기다리지 않고 바로 반영된다 (코드리뷰 #2).
  const [boardingTarget, setBoardingTarget] = useState<{
    direction: 'up' | 'down';
    finalDestination: string;
  } | null>(null);
  // 노선/역이 바뀌면 이전 노선의 탑승 대상 강조를 버린다 (방향 리셋과 같은 규칙).
  // 아래 consume effect보다 먼저 선언해야 같은 커밋에서 소비된 선택이 살아남는다.
  useEffect(() => {
    setBoardingTarget(null);
  }, [stationId, stationName, selectedLineId]);
  useEffect(() => {
    if (!isFocused) return;
    const sel = getBoardingSelection();
    if (!boardingSelectionMatches(sel, { stationId, stationName, lineId: selectedLineId })) return;
    clearBoardingSelection();
    setDirectionManuallySelected(true);
    setBoardingTarget({ direction: sel.direction, finalDestination: sel.finalDestination });
    setDirection(sel.direction);
  }, [isFocused, stationId, stationName, selectedLineId]);

  // 선택된 boarding 열차를 최상단으로 끌어올린 방향별 리스트. boardingTarget(state)이
  // dep이라 reactive하게 재계산된다. 매칭/선택이 없으면 원래 순서 그대로 — 기존 동작
  // 보존. orderedTrains는 arrivalViews(+isFirst 강조)의 공통 SoT.
  const orderedTrains = useMemo<Train[]>(() => {
    const list = direction === 'up' ? trainsByDirection.up : trainsByDirection.down;
    if (!boardingTarget || boardingTarget.direction !== direction) return list;
    const idx = list.findIndex((t) => t.finalDestination === boardingTarget.finalDestination);
    const matched = idx > 0 ? list[idx] : undefined;
    if (!matched) return list;
    return [matched, ...list.slice(0, idx), ...list.slice(idx + 1)];
  }, [direction, trainsByDirection, boardingTarget]);

  // 칸별 혼잡도는 모든 카드 — 노선 응답 1회를 카드별 열차 번호로 매칭한다(coverage SPEC ★B).
  // 지원 노선(2·4·5·7)+키 설정 시에만 켠다. 이용자 제보(Firestore)는 첫 카드에서 실시간이 없을 때만.
  const focusedTrain: Train | undefined = orderedTrains[0];
  const congestionEnabled = isRealtimeCongestionAvailable(selectedLineId);
  const trainNos = useMemo(() => orderedTrains.map((t) => t.id), [orderedTrains]);
  const { matches: realtimeMatches } = useRealtimeLineCongestion(
    selectedLineId,
    trainNos,
    direction,
    isFocused && congestionEnabled && trainNos.length > 0
  );
  const { trainCongestion: crowdCongestion } = useCongestion({
    lineId: selectedLineId,
    trainId: focusedTrain?.id,
    direction,
    autoSubscribe: congestionEnabled && !!focusedTrain,
    includeRealtime: false,
  });

  const cardCongestion = useMemo<CardCongestion[]>(
    () =>
      orderedTrains.map((t, idx) => {
        if (!congestionEnabled) return NO_CARD_CONGESTION;
        const match = realtimeMatches.get(t.id);
        const summary =
          match?.status === 'measured' ? match.summary : idx === 0 ? crowdCongestion : null;
        return {
          carBars: summary?.cars?.length ? toCarBars(summary.cars) : undefined,
          caption: summary ? formatCongestionSource(summary) : null,
          // 응답 정상·매칭 없음만 캡션. 로딩·오류·stale(unavailable)은 숨김(SPEC §4).
          notMeasured: match?.status === 'notMeasured',
        };
      }),
    [orderedTrains, congestionEnabled, realtimeMatches, crowdCongestion]
  );

  // nowMs(적응형 표시 시계)를 deps에 포함 → 임박 구간에서는 매초 재계산된다.
  // orderedTrains를 소스로 사용 → boarding 선택 열차가 최상단(isFirst)에 온다.
  // 렌더마다 KST로 재판정(30초 refetch가 재렌더를 일으킨다).
  const serviceEnded = isServiceEndWindow(Date.now(), getArrivalSource());

  // 표시 시계(useAdaptiveNow) — 도착 60초 이내 열차가 있을 때만 1Hz로 "초"를
  // 흘리고, 그 밖에는 분 경계에 한 번만 깨어난다(ArrivalCard는 60초 초과 시 분만
  // 표시). ≤1초 반복 타이머가 있으면 iOS RCTTiming display link가 매 프레임
  // 깨어난다(#498). isFocused·AppState 게이트로 비활성/백그라운드에서는 0.
  // nowMs는 표시 전용 — 이 화면의 판정 로직은 nowMs를 읽지 않는다.
  const arrivalTargetsMs = orderedTrains.flatMap((t) =>
    t.arrivalTime !== null ? [t.arrivalTime.getTime()] : []
  );
  const nowMs = useAdaptiveNow({ enabled: isFocused, countdownTargetsMs: arrivalTargetsMs });

  const arrivalViews = useMemo<ArrivalView[]>(
    () => orderedTrains.map((t) => trainToArrival(t, nowMs)),
    [orderedTrains, nowMs]
  );

  // Header subtitle mirrors the design handoff (`Gangnam · 222 · ...`).
  // Cross-line station codes (e.g. "신분당 D07") aren't in CachedTransfer,
  // so this falls back to a 2-part `${nameEn} · ${stationCode}` form when
  // available.
  //
  // 1순위: 앱에 번들된 로컬 역 데이터(seoulStations.json — 영문명·fr_code).
  // 노선별 목록에서 찾아야 환승역(강남 2호선/신분당)의 다른 노선 행이 섞이지
  // 않는다. 로컬에 없으면 기존 mapCacheService 메타로 폴백.
  const localStation = useMemo(
    () =>
      getLocalStationsByLine(canonicalLineId(selectedLineId)).find(
        (s) => s.name === stationName,
      ) ?? null,
    [stationName, selectedLineId],
  );
  const headerSubtitle = useMemo<string | undefined>(() => {
    const nameEn = (localStation?.nameEn ?? stationMeta?.nameEn)?.trim();
    const code = (localStation?.stationCode ?? stationMeta?.id)?.trim();
    if (nameEn && code) return `${nameEn}${META_SEPARATOR}${code}`;
    return nameEn || code || undefined;
  }, [localStation, stationMeta]);

  // 환승 노선 목록은 번들 역 데이터(전 노선) 우선 — mapCacheService 메타는
  // 예시 역 일부만 담고 있어 번들에 역이 없을 때만 폴백으로 쓴다.
  // 동명이역(양평 5호선 vs 경의중앙선)은 route 노선 역 좌표 10km 밖이면 제외.
  const bundleLineIds = useMemo(
    () => getLocalLineIdsNearStation(stationName, canonicalLineId(lineId)),
    [stationName, lineId],
  );
  const headerLines = useMemo<readonly LineId[]>(
    () => buildStationHeaderLines(lineId, bundleLineIds, stationMeta?.lineIds ?? []),
    [lineId, bundleLineIds, stationMeta],
  );

  const selectedHeaderLine = useMemo<LineId>(() => {
    const target = canonicalLineId(selectedLineId);
    return headerLines.find((l) => canonicalLineId(l) === target) ?? (selectedLineId as LineId);
  }, [headerLines, selectedLineId]);

  const handleSelectLine = useCallback((line: LineId) => {
    // 이미 선택된 노선 재선택은 무동작 — 비정규 route id('분당')가 canonical로 바뀌면
    // 즐겨찾기 키·시간표·방향 상태가 리셋된다.
    setSelectedLineId((prev) =>
      canonicalLineId(line) === canonicalLineId(prev) ? prev : canonicalLineId(line),
    );
  }, []);

  const getHeaderLineName = useCallback(
    (line: LineId): string => toAlertLineName(canonicalLineId(line)),
    [],
  );

  // Direction labels: prefer the raw API label carried on the train (handles
  // Line 2 circular 내선순환/외선순환 vs its 상행/하행 branch services), fall
  // back to the line-level mapping when no train is present.
  const upLabel = useMemo(
    () =>
      `${trainsByDirection.up[0]?.directionLabel ?? directionToDisplay('up', selectedLineId)}${
        trainsByDirection.up[0] ? `${META_SEPARATOR}${trainsByDirection.up[0].finalDestination}` : ''
      }`,
    [trainsByDirection.up, selectedLineId]
  );
  const downLabel = useMemo(
    () =>
      `${trainsByDirection.down[0]?.directionLabel ?? directionToDisplay('down', selectedLineId)}${
        trainsByDirection.down[0] ? `${META_SEPARATOR}${trainsByDirection.down[0].finalDestination}` : ''
      }`,
    [trainsByDirection.down, selectedLineId]
  );

  // 즐겨찾기 키는 변경 전 계산(normalizeSeoulLineId)을 유지한다 — canonicalLineId는
  // '분당' 등을 '수인분당선'으로 바꿔 기존 사용자 즐겨찾기 키를 달라지게 만든다.
  const favoriteLineId = useMemo(() => normalizeStationDetailLineId(selectedLineId), [selectedLineId]);
  const favoriteStationId = useMemo(
    () =>
      findStationCdByNameAndLine(stationName, favoriteLineId)
      // route 노선 탭만 route stationId로 폴백 — 다른 노선 탭이 route 노선 즐겨찾기를 공유하지 않게.
      ?? (canonicalLineId(selectedLineId) === canonicalLineId(lineId) ? stationId : undefined)
      ?? `${stationName}-${favoriteLineId}`,
    [stationId, stationName, favoriteLineId, selectedLineId, lineId],
  );

  const stationLike: Station = useMemo(
    () => ({
      id: favoriteStationId,
      name: stationName,
      nameEn: '',
      lineId: favoriteLineId,
      coordinates: { latitude: 0, longitude: 0 },
      transfers: [],
    }),
    [favoriteStationId, stationName, favoriteLineId]
  );

  const isCurrentlyFavorite = isFavorite(stationLike.id);

  const handleBack = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
  }, [navigation]);

  const handleOpenTrainSelect = useCallback(() => {
    navigation.navigate('TrainSelection', {
      stationId: stationId ?? '',
      stationName,
      lineId: canonicalLineId(selectedLineId),
    });
  }, [navigation, stationId, stationName, selectedLineId]);

  const handleOpenTrainPosition = useCallback(() => {
    navigation.navigate('TrainPosition', {
      lineId: canonicalLineId(selectedLineId),
      focusStationId: stationId || undefined,
    });
  }, [navigation, stationId, selectedLineId]);

  const handleShare = useCallback(async () => {
    try {
      await Share.share({
        message: `${stationName}역 ${toAlertLineName(selectedLineId)} 실시간 도착 정보`,
      });
    } catch {
      // 사용자 취소 또는 공유 불가 — 조용히 실패
    }
  }, [stationName, selectedLineId]);

  const handleToggleFavorite = useCallback(async () => {
    if (isCurrentlyFavorite) {
      Alert.alert(
        '즐겨찾기 해제',
        `${stationName}역을 즐겨찾기에서 해제하시겠습니까?`,
        [
          { text: '취소', style: 'cancel' },
          {
            text: '해제',
            style: 'destructive',
            onPress: () => {
              void toggleFavorite(stationLike).catch(() => {
                Alert.alert('오류', '즐겨찾기 변경에 실패했습니다. 다시 시도해주세요.');
              });
            },
          },
        ],
      );
      return;
    }

    try {
      await toggleFavorite(stationLike);
    } catch {
      Alert.alert('오류', '즐겨찾기 변경에 실패했습니다. 다시 시도해주세요.');
    }
  }, [isCurrentlyFavorite, stationName, toggleFavorite, stationLike]);

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: semantic.bgSubtlePage }]}
      // Headerless root-stack screen outside the tabs: also clear the Android
      // navigation bar (edge-to-edge) so the last card isn't cut off.
      edges={['top', 'bottom']}
    >
      <ScrollView
        style={[styles.container, { backgroundColor: semantic.bgSubtlePage }]}
        contentInsetAdjustmentBehavior="automatic"
      >
      <StationDetailHeader
        stationName={stationName}
        subtitle={headerSubtitle}
        lines={headerLines}
        selectedLine={selectedHeaderLine}
        onSelectLine={handleSelectLine}
        getLineName={getHeaderLineName}
        isFavorite={isCurrentlyFavorite}
        onBack={handleBack}
        onShare={handleShare}
        onToggleFavorite={handleToggleFavorite}
        testID="station-detail-header"
      />

      {combinedAlerts.length > 0 ? (
        <View style={styles.alertWrap}>
          <AlertBanner alerts={combinedAlerts} testID="station-detail-alerts" />
        </View>
      ) : null}

      <View style={styles.segmentWrap}>
        <DirectionSegment
          value={direction}
          upLabel={upLabel}
          downLabel={downLabel}
          onChange={handleDirectionChange}
          testID="station-detail-direction"
        />
      </View>

      <View style={styles.arrivalsWrap}>
        {trainsLoading ? (
          <View style={styles.statePanel} testID="station-detail-loading">
            <ActivityIndicator size="large" color={semantic.primaryNormal} />
            <Text
              style={[styles.stateText, { color: semantic.labelNeutral }]}
              lineBreakStrategyIOS="hangul-word"
            >
              열차 정보를 불러오는 중...
            </Text>
          </View>
        ) : trainsError ? (
          <View style={styles.statePanel} testID="station-detail-error">
            <AlertCircle size={48} color={WANTED_TOKENS.status.red500} />
            <Text
              style={[styles.stateText, { color: semantic.labelNeutral }]}
              lineBreakStrategyIOS="hangul-word"
            >
              {trainsError}
            </Text>
            <Text
              accessible
              accessibilityRole="button"
              onPress={refetchTrains}
              style={[styles.retryText, { color: semantic.primaryNormal }]}
            >
              다시 시도
            </Text>
          </View>
        ) : arrivalViews.length === 0 ? (
          <View style={styles.statePanel} testID="station-detail-empty">
            <Moon size={48} color={semantic.labelAlt} />
            <Text
              style={[styles.stateText, { color: semantic.labelNeutral }]}
              lineBreakStrategyIOS="hangul-word"
            >
              현재 운행 중인 열차가 없습니다
            </Text>
            <Text style={[styles.stateSub, { color: semantic.labelAlt }]}>
              {serviceEnded ? '운행 종료 시간대입니다' : '잠시 후 다시 확인해주세요'}
            </Text>
            {serviceEnded && (
              <Text style={[styles.stateSub, { color: semantic.labelAlt }]}>
                첫차 시각은 아래 시간표에서 확인해주세요
              </Text>
            )}
            {/* 빈 상태는 일시적 API 빈 응답일 수 있어 수동 재시도를 제공한다.
                운행 종료 창에서는 재조회해도 결과가 같고 한도만 쓰므로 숨긴다. */}
            {!serviceEnded && (
            <Text
              accessible
              accessibilityRole="button"
              accessibilityLabel="열차 정보 다시 불러오기"
              onPress={refetchTrains}
              style={[styles.retryText, { color: semantic.primaryNormal }]}
              testID="station-detail-empty-retry"
            >
              다시 시도
            </Text>
            )}
          </View>
        ) : (
          <>
            {arrivalViews.map((arrival, idx) => (
              <ArrivalCard
                key={arrival.id}
                line={arrival.line}
                destination={arrival.destination}
                minutes={arrival.minutes}
                seconds={arrival.seconds}
                hasEta={arrival.hasEta}
                delayMinutes={arrival.delayMinutes}
                isFirst={idx === 0}
                carBars={cardCongestion[idx]?.carBars}
                congestionCaption={cardCongestion[idx]?.caption ?? null}
                showEmptyCongestion={cardCongestion[idx]?.notMeasured ?? false}
                testID={`station-detail-arrival-${idx}`}
              />
            ))}
            {/* 탑승 열차 선택 화면 진입 — 도착 카드가 있을 때만 노출. */}
            <View style={styles.ctaRow} testID="station-detail-cta-row">
            <TouchableOpacity
              testID="station-detail-train-select"
              onPress={handleOpenTrainSelect}
              style={[styles.trainSelectButton, { backgroundColor: semantic.primaryNormal }]}
              accessible
              accessibilityRole="button"
              accessibilityLabel="탑승할 열차 선택"
              accessibilityHint="탑승할 열차를 선택하면 칸별 혼잡도와 도착 시간을 안내합니다"
            >
              <Text
                style={[styles.trainSelectText, { color: semantic.labelOnColor }]}
                numberOfLines={1}
                {...autoShrinkProps(TRAIN_ACTION_FONT_SIZE)}
              >
                탑승할 열차 선택
              </Text>
            </TouchableOpacity>
            {/* 실시간 열차 위치 — 노선 전체 타임라인 화면 진입. */}
            <TouchableOpacity
              testID="station-detail-train-position"
              onPress={handleOpenTrainPosition}
              style={[
                styles.trainPositionButton,
                { backgroundColor: semantic.bgElevated, borderColor: semantic.primaryNormal },
              ]}
              accessible
              accessibilityRole="button"
              accessibilityLabel="실시간 열차 위치 보기"
              accessibilityHint="노선 전체에서 운행 중인 열차의 현재 위치를 보여줍니다"
            >
              <Text
                style={[styles.trainPositionText, { color: semantic.primaryNormal }]}
                numberOfLines={1}
                {...autoShrinkProps(TRAIN_ACTION_FONT_SIZE)}
              >
                열차 위치 보기
              </Text>
            </TouchableOpacity>
            </View>
          </>
        )}
      </View>

      <StationTimetableSection
        // 노선 전환 시 재마운트 — 방면 필터·펼침·스케줄 상태가 이전 노선 값으로 남지 않게.
        key={selectedLineId}
        stationName={stationName}
        lineId={selectedLineId}
        direction={direction}
        enabled={isFocused}
        onSwitchDirection={handleDirectionChange}
        testID="station-detail-timetable"
      />

      <View style={styles.sectionHeaderWrap}>
        <Text style={[styles.sectionHeader, { color: semantic.labelStrong }]}>
          출구 안내
        </Text>
      </View>
      <View style={styles.exitWrap}>
        <ExitInfoGrid exits={exitInfo} max={6} testID="station-detail-exits" />
      </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  alertWrap: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingBottom: WANTED_TOKENS.spacing.s2,
  },
  segmentWrap: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingBottom: WANTED_TOKENS.spacing.s3,
  },
  arrivalsWrap: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    gap: WANTED_TOKENS.spacing.s2,
  },
  // 디자인 wb-btn--lg: height 48 · radius 12 · 16px 700.
  ctaRow: {
    flexDirection: 'row',
    gap: WANTED_TOKENS.spacing.s2,
    marginTop: WANTED_TOKENS.spacing.s1,
  },
  trainSelectButton: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: WANTED_TOKENS.spacing.s3,
    borderRadius: WANTED_TOKENS.radius.r6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trainSelectText: {
    ...typeStyle('body2', '700'),
  },
  trainPositionButton: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: WANTED_TOKENS.spacing.s3,
    borderRadius: WANTED_TOKENS.radius.r6,
    // 외곽선 시안 — 테두리는 박스 안쪽이라 minHeight 48 그대로 왼쪽 버튼과 높이가 같다.
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trainPositionText: {
    ...typeStyle('body2', '700'),
    // 좁은 폭(320pt)에서 남은 슬롯 안으로 줄어들어야 자동 축소(autoShrinkProps)가 작동한다.
    flexShrink: 1,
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
    fontWeight: '600',
    fontFamily: weightToFontFamily('600'),
    textAlign: 'center',
  },
  stateSub: {
    fontSize: WANTED_TOKENS.type.caption1.size,
    lineHeight: WANTED_TOKENS.type.caption1.lh,
    fontWeight: '600',
    fontFamily: weightToFontFamily('600'),
    textAlign: 'center',
  },
  retryText: {
    fontSize: WANTED_TOKENS.type.label1.size,
    lineHeight: WANTED_TOKENS.type.label1.lh,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
  },
  sectionHeaderWrap: {
    paddingTop: WANTED_TOKENS.spacing.s8,
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingBottom: WANTED_TOKENS.spacing.s3,
  },
  sectionHeader: {
    ...typeStyle('headline1', '700'),
  },
  exitWrap: {
    paddingHorizontal: WANTED_TOKENS.spacing.s5,
    paddingBottom: WANTED_TOKENS.spacing.s6,
  },
});

export default React.memo(StationDetailScreen);