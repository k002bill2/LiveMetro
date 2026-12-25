/**
 * Commute Prediction Screen (formerly "Weekly Prediction")
 *
 * Phase 7 — full hero redesign matching the design handoff
 * (livemetro/project/src/screens/commute-prediction.jsx).
 *
 * Information model: single hero answering "오늘 예측 출발 시각 기준 몇 분?"
 * (replaces the 7-day list). Route name 'WeeklyPrediction' kept for
 * navigation backward compatibility.
 *
 * Sections (top to bottom):
 *   1. Top bar — chevron-left back button + ML predict tag + settings icon
 *   2. Hero header — "오늘 출근은 약" lead-in
 *   3. Big number card — 96px tabular-nums display + range bar + confidence
 *   4. Route summary — origin → destination row
 *   5. CTA button — schedule departure alert
 *
 * Wired sections (real data):
 *   6. Segment breakdown (Task 2)
 *   7. Hourly congestion forecast (Task 10 — congestionService.getHourlyForecast)
 *   8. "예측에 반영된 요소" factors list (Task 7 — usePredictionFactors)
 *   9. Weekly comparison bar chart (Task 4)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/services/auth/AuthContext';
import { Alert, Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ArrowRight, Bell, ChevronLeft, ChevronRight, Settings2, ShieldCheck, Sparkles } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCommutePattern } from '@/hooks/useCommutePattern';
import { usePredictionFactors } from '@/hooks/usePredictionFactors';
import { useIntegratedAlerts } from '@/hooks/useIntegratedAlerts';
import { useCommuteHeroEstimate } from '@/hooks/useCommuteHeroEstimate';
import { useCommuteRouteSteps } from '@/hooks/useCommuteRouteSteps';
import { useSemanticTokens } from '@/services/theme';
import { WANTED_TOKENS, typeStyle, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';
import { truncateMinutes } from '@/utils/dateUtils';
import { Pill } from '@/components/design';
import { WeeklyTrendChart, PredictionFactorsSection, type DayBarData, type WeekdayLabel } from '@/components/prediction';
import { GuidanceStepRow } from '@/components/guidance';
import { type DayOfWeek, type PredictedCommute } from '@/models/pattern';
import { type Direction } from '@/models/route';
import { selectCommuteRoute } from '@services/route/selectCommuteRoute';
import { deriveLoopDirection } from '@/utils/loopDirection';
import { isCommutePredictionEnabled, ROUTE_BASED_ESTIMATE_LABEL } from '@/utils/commutePrediction';

/**
 * Format an "HH:mm" time string as "오전/오후 h:mm".
 * Returns null on missing/malformed input so the caller can omit the label.
 *
 * Used for the header arrival time. The header is NOT the current wall-clock
 * time — the old `new Date()` value showed the wrong field (a night-time clock
 * on a "오늘 출근" card) and went stale because it was frozen at mount. It now
 * shows the predicted 도착 시각, the same field HomeScreen's card surfaces
 * ("○ 출발 시 ○ 도착" / "○ 도착 예정"), so the two screens read consistently.
 */
const formatHHmmLabel = (hhmm?: string): string | null => {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const h = parseInt(match[1]!, 10);
  const period = h < 12 ? '오전' : '오후';
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${period} ${h12}:${match[2]!}`;
};

/* ───────── Task 4: Section 9 weekly trend helpers ───────── */

const WEEKDAY_LABELS: readonly WeekdayLabel[] = ['월', '화', '수', '목', '금'];
// PredictedCommute.dayOfWeek is the numeric `DayOfWeek` type (Sun=0..Sat=6),
// so Mon-Fri map to [1,2,3,4,5].
const WEEKDAY_KEYS = [1, 2, 3, 4, 5] as const;
const NO_WEEK_PREDICTIONS: readonly PredictedCommute[] = [];

/**
 * Build the Mon-Fri DayBarData[] consumed by WeeklyTrendChart from the
 * raw `useCommutePattern.weekPredictions` list. Reads
 * `PredictedCommute.predictedMinutes` directly; a prediction without it
 * renders the hasData:false ghost placeholder — never a fabricated number
 * (prod: unresolved station ids once made all five bars claim "30분").
 *
 * `isToday` is the single source of truth; `todayIndex` is derived
 * from `findIndex(d => d.isToday)` to keep them consistent.
 */
const buildWeeklyDays = (
  weekPredictions: readonly PredictedCommute[],
  now: Date,
): { days: DayBarData[]; todayIndex: number; averageMin: number } => {
  // JS getDay() returns Sun=0..Sat=6, matching `DayOfWeek`. todayKey is
  // null on weekends so `isToday` is uniformly false across Mon-Fri.
  const today = now.getDay();
  const todayKey = today >= 1 && today <= 5 ? today : null;

  // Always emit all five Mon-Fri columns — no `.filter`. Days without a
  // prediction carry `hasData: false` so WeeklyTrendChart renders an honest
  // ghost placeholder instead of dropping the column (which previously left
  // only 목/금 visible once the pattern threshold gated the rest).
  const days: DayBarData[] = WEEKDAY_KEYS.map((key, i) => {
    const pred = weekPredictions.find((p) => p.dayOfWeek === key);
    const durationMin = pred?.predictedMinutes ?? 0;
    return {
      dayLabel: WEEKDAY_LABELS[i]!,
      durationMin,
      isToday: key === todayKey,
      hasData: durationMin > 0,
    };
  });

  const todayIndex = days.findIndex((d) => d.isToday);
  // Average only over days with real data so ghost placeholders (0 min) never
  // drag the baseline down.
  const dataDays = days.filter((d) => d.hasData);
  const averageMin =
    dataDays.length > 0
      ? dataDays.reduce((sum, d) => sum + d.durationMin, 0) / dataDays.length
      : 0;
  return { days, todayIndex, averageMin };
};

export const WeeklyPredictionScreen: React.FC = () => {
  const navigation = useNavigation();
  const semantic = useSemanticTokens();
  // The top safe-area inset is an opaque band on the container (both platforms)
  // so scrolled content never shows through under the status bar — iOS
  // contentInsetAdjustmentBehavior only offset the content, leaving the bar
  // translucent. The ScrollView no longer overlaps the top inset, so iOS adds
  // no extra top content inset; the last CTA still pads by insets.bottom.
  const insets = useSafeAreaInsets();
  const topInsetPadding = { paddingTop: insets.top };
  const styles = useMemo(() => createStyles(semantic), [semantic]);

  // 출퇴근 경로 등록/변경 진입점. HomeScreen.handleOpenCommuteSettings와 동일
  // 목적이지만, 이 화면은 root Stack 상의 'WeeklyPrediction'(= Main 탭 위에
  // push된 형제)이라 Main을 한 단계 더 거친다:
  //   Root('Main') → Tab('Profile'=SettingsNavigator) → Stack('CommuteSettings').
  // `initial: false`는 SettingsNavigator 스택을 [SettingsHome, CommuteSettings]로
  // 시드해 뒤로가기가 SettingsHome으로 빠지게 한다 (CommuteSettings가 유일
  // entry가 되어 pop 불가해지는 것 방지 — HomeScreen 주석 참조). types.ts의
  // 중첩 alias는 런타임에 없어 시그니처를 타입으로 표현 불가하므로 navigate를
  // 한 번 캐스팅한다 (project_dual_stack_paramlist).
  const handleOpenCommuteSettings = useCallback((): void => {
    const navigateToCommuteSettings = navigation.navigate as (
      route: 'Main',
      params: {
        screen: 'Profile';
        params: { screen: 'CommuteSettings'; initial: false; pop: true };
      },
      options: { pop: true },
    ) => void;
    // pop: 7.x navigate('Main') from this root-stack screen would push a
    // second Main (6.x popped back to it); the inner pop does the same for
    // a CommuteSettings already deeper in the Profile stack.
    navigateToCommuteSettings(
      'Main',
      {
        screen: 'Profile',
        params: { screen: 'CommuteSettings', initial: false, pop: true },
      },
      { pop: true },
    );
  }, [navigation]);

  const { user } = useAuth();
  const predictionEnabled = isCommutePredictionEnabled(user);

  // 출퇴근 hero 추정치는 HomeScreen과 단일 소스(useCommuteHeroEstimate)를
  // 공유한다. 이 hook이 useMLPrediction/useFirestoreMorningCommute/
  // useCommuteRouteSummary와 역명 resolution의 유일 호출자이므로, 두 화면의
  // 숫자·출발 시각·역명이 절대 어긋나지 않는다(과거: 홈=graph ride 분, 이
  // 화면=4+3+10+3 fallback 상수). morningCommute(2-store 해석)·
  // commuteStationNames도 여기서 받아 직접 lookup을 제거한다.
  const {
    morningCommute,
    commuteStationNames,
    effectiveHero,
    hasRealPrediction,
  } = useCommuteHeroEstimate();

  // 스위치가 꺼지면 기록 기반 값은 여기서 끊는다 — 추세는 빈 상태, 노선·방향은 등록 경로.
  const commutePattern = useCommutePattern();
  const todayPrediction = predictionEnabled ? commutePattern.todayPrediction : null;
  const weekPredictions = predictionEnabled ? commutePattern.weekPredictions : NO_WEEK_PREDICTIONS;
  const { scheduleDepartureAlert } = useIntegratedAlerts();

  // 전체 경로 타임라인 — 설정된 출퇴근 OD에서 길안내와 동일한
  // board→ride→transfer→alight 스텝을 즉시 계산한다. ML 로그 누적과 무관하게
  // 경로만 설정돼 있으면 표시된다. 미설정/미해결 시 빈 배열.
  const routeSteps = useCommuteRouteSteps(
    morningCommute?.stationId,
    morningCommute?.destinationStationId,
    morningCommute?.transferStationId,
    morningCommute?.routePreference,
  );

  // Hero predictedMinutes — shared single source with HomeScreen via
  // useCommuteHeroEstimate (ML door-to-door 분 ?? graph-search ride 분). 0 when
  // no estimate is available yet; the big number renders "—" in that case.
  // 과거의 walk+wait+ride+walk=20 fallback 상수는 홈과 어긋나는 원인이라 제거.
  const predictedMinutes = effectiveHero?.predictedMinutes ?? 0;

  // ±2 band around the unified estimate (the source carries a point estimate,
  // not a confidence interval).
  const rangeMin = useMemo(
    () => [Math.max(0, predictedMinutes - 2), predictedMinutes + 2] as const,
    [predictedMinutes],
  );

  // hasRealPrediction(=실 ML 예측 존재)는 hook이 단일 판정한다. false면 신뢰도
  // "87% · 최근 30일 기록"은 거짓 fallback이므로, 신뢰도 자리에는 "데이터 수집중"을
  // 표기해 정직한 빈 상태를 만든다.
  const confidencePct =
    effectiveHero?.confidence != null ? Math.round(effectiveHero.confidence * 100) : 87;
  const arrivalTime = effectiveHero?.arrivalTime ?? '';
  const departureTime = effectiveHero?.departureTime;
  // 헤더 = 도착 시각(현재 벽시계 시각 아님). 홈 카드("○ 출발 시 ○ 도착")와
  // 동일한 effectiveHero.arrivalTime을 써서 두 화면 시각이 일치한다. 미설정이면
  // null → 라벨 자체를 생략한다.
  const arrivalLabel = formatHHmmLabel(arrivalTime);

  // Section 9: weekly trend — Mon-Fri bars with today highlighted.
  // `now` is captured per `weekPredictions` change so the today highlight
  // refreshes whenever the underlying predictions update; refresh on next
  // mount is acceptable for a daily commute screen.
  const { days: weeklyDays, todayIndex: weeklyTodayIndex } = useMemo(
    () => buildWeeklyDays(weekPredictions, new Date()),
    [weekPredictions],
  );

  // Section 8: prediction factors (weather/congestion/delay/pattern).
  // Task 5 made `DayOfWeek` numeric (0=Sun..6=Sat) — same convention as
  // `buildWeeklyDays` above. The cast is justified because JS `getDay()`
  // is typed `number` but its runtime range matches `DayOfWeek` exactly.
  // `todayDow` is captured once per mount for parity with weekly trend.
  const todayDow = useMemo<DayOfWeek>(() => new Date().getDay() as DayOfWeek, []);

  // Task 4 — configured commute route → boarding direction fallback.
  // Even without an ML `todayPrediction`, the registered OD lets us derive the
  // first-ride direction so the congestion section can render. selectCommuteRoute
  // is the same null-safe SSOT `useCommuteRouteSteps` uses.
  const configuredRoute = useMemo(
    () =>
      selectCommuteRoute(
        morningCommute?.stationId,
        morningCommute?.destinationStationId,
        morningCommute?.transferStationId,
        morningCommute?.routePreference,
      ),
    [
      morningCommute?.stationId,
      morningCommute?.destinationStationId,
      morningCommute?.transferStationId,
      morningCommute?.routePreference,
    ],
  );
  const firstRideSeg = configuredRoute?.segments.find((s) => !s.isTransfer);

  // (lineId, direction) MUST come from a single source so the congestion chart
  // never cross-binds a stale line with a route-derived direction. Priority:
  //   1. ML todayPrediction.direction → pair with its own route.lineIds[0].
  //   2. else configured first-ride segment → pair its lineId with
  //      deriveLoopDirection (Line 2 loop only). deriveDirection is NOT used
  //      here: it compares station slugs lexicographically, which does not
  //      track real 상/하행 (e.g. seoul→city_hall is 'down' but runs 상행).
  //      Linear lines (1, 3–9) therefore stay direction-undefined in this
  //      fallback and surface the honest "unavailable" card.
  //   3. else (no route) → undefined; the section renders nothing.
  const congestionContext = useMemo(():
    | { lineId: string; direction: Direction | undefined }
    | undefined => {
    if (todayPrediction?.direction !== undefined) {
      return {
        lineId: todayPrediction.route.lineIds[0] ?? '2',
        direction: todayPrediction.direction as Direction | undefined,
      };
    }
    const seg = firstRideSeg;
    if (seg) {
      return {
        lineId: seg.lineId,
        direction: deriveLoopDirection(seg.lineId, seg.fromStationId, seg.toStationId),
      };
    }
    return undefined;
  }, [todayPrediction, firstRideSeg]);

  // Factors are direction-independent, so they must reflect the prediction's
  // own line even when the direction (and thus the congestion chart) can't be
  // resolved — otherwise an undetermined-direction prediction would surface
  // another line's congestion/delay factors. Direction stays paired to
  // congestionContext (undefined here is honest, not a cross-bind).
  const factorsLineId =
    congestionContext?.lineId ?? todayPrediction?.route.lineIds[0] ?? '2';

  const { factors } = usePredictionFactors({
    lineId: factorsLineId,
    direction: congestionContext?.direction,
    dayOfWeek: todayDow,
    historyEnabled: predictionEnabled,
  });

  // Section 7: hourly congestion forecast — TODO(혼잡도): disabled until a data
  // source exists. congestionData has no writer (app, Functions, scripts) and is
  // empty in production, so congestionService.getHourlyForecast always produced
  // "0%" placeholder slots — and every open fired 7 Firestore queries that
  // failed on a missing composite index (fetchSlotAverage). Restore the
  // getHourlyForecast effect + HourlyCongestionChart once data is collected.

  // Animated count-up for the big number — 900ms ease-out cubic.
  const animatedValue = useRef(new Animated.Value(0)).current;
  const [displayMin, setDisplayMin] = useState(0);

  useEffect(() => {
    const id = animatedValue.addListener(({ value }) => {
      setDisplayMin(truncateMinutes(value));
    });
    Animated.timing(animatedValue, {
      toValue: predictedMinutes,
      duration: 900,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
    return () => animatedValue.removeListener(id);
  }, [animatedValue, predictedMinutes]);

  // Range bar geometry — track represents a 20-min window centered on the
  // prediction; fill spans only [최단, 최장] within that, marker sits at the
  // predicted minute. Mirrors the design handoff (commute-prediction.jsx
  // line 92-108) so the fill visibly shows "this is the predicted band
  // within a wider possible range" instead of filling the whole track.
  const TRACK_SPAN_MIN = 20;
  const trackMin = predictedMinutes - TRACK_SPAN_MIN / 2;
  const clampPct = (n: number): number => Math.max(0, Math.min(100, n));
  const fillLeftPct = clampPct(((rangeMin[0] - trackMin) / TRACK_SPAN_MIN) * 100);
  const fillWidthPct = clampPct(((rangeMin[1] - rangeMin[0]) / TRACK_SPAN_MIN) * 100);
  const markerLeftPct = clampPct(((predictedMinutes - trackMin) / TRACK_SPAN_MIN) * 100);

  return (
    <View style={[styles.container, topInsetPadding]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        contentInsetAdjustmentBehavior="automatic"
        testID="commute-prediction-screen"
      >
        {/* 1. Top bar */}
        <View style={styles.topBar}>
          <Pressable
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="뒤로 가기"
            style={styles.topBarLeft}
            testID="commute-prediction-back"
          >
            <ChevronLeft size={24} color={semantic.labelNeutral} strokeWidth={2} />
            <Text style={[styles.topBarLeftText, { color: semantic.labelNeutral }]}>홈</Text>
          </Pressable>
          <Pressable
            onPress={handleOpenCommuteSettings}
            accessibilityRole="button"
            accessibilityLabel="출퇴근 경로 설정"
            testID="commute-prediction-settings"
            style={styles.topBarIconButton}
            hitSlop={8}
          >
            <Settings2 size={22} color={semantic.labelNeutral} strokeWidth={1.8} />
          </Pressable>
        </View>

        {/* 2. Hero header */}
        <View style={styles.heroHeader}>
          <View style={styles.heroTagRow}>
            <Pill tone="primary" size="sm" testID="commute-prediction-tag">
              <View style={styles.tagInner}>
                <Sparkles size={12} color={semantic.primaryNormal} strokeWidth={2.2} />
                <Text style={[styles.tagText, { color: semantic.primaryNormal }]}>
                  {predictionEnabled ? '출퇴근 예측' : ROUTE_BASED_ESTIMATE_LABEL}
                </Text>
              </View>
            </Pill>
            {arrivalLabel && (
              <Text style={[styles.heroTagTime, { color: semantic.labelAlt }]}>오늘 {arrivalLabel} 도착</Text>
            )}
          </View>
          <Text style={[styles.heroLead, { color: semantic.labelStrong }]}>오늘 출근은 약</Text>
        </View>

        {/* 3. Big number card */}
        <View style={styles.cardPad}>
          <View style={[styles.bigCard, { backgroundColor: semantic.bgBase, borderColor: semantic.lineSubtle }]}>
            <View style={styles.bigNumberRow}>
              <View style={styles.bigNumberGroup}>
                <Text
                  style={[styles.bigNumber, { color: semantic.labelStrong }]}
                  accessibilityRole="text"
                  testID="commute-prediction-minutes"
                >
                  {effectiveHero ? displayMin : '—'}
                </Text>
                <Text style={[styles.bigUnit, { color: semantic.labelNeutral }]}>분</Text>
              </View>
            </View>

            {/* Range bar — hidden until a shared estimate is available. */}
            {effectiveHero && (
            <View style={styles.rangeWrap}>
              <View style={styles.rangeLabels}>
                <Text style={[styles.rangeLabelSide, { color: semantic.labelAlt }]}>최단 {truncateMinutes(rangeMin[0])}분</Text>
                <Text style={[styles.rangeLabelCenter, { color: semantic.primaryNormal }]}>
                  예상 {truncateMinutes(predictedMinutes)}분
                </Text>
                <Text style={[styles.rangeLabelSide, { color: semantic.labelAlt }]}>최장 {truncateMinutes(rangeMin[1])}분</Text>
              </View>
              <View style={[styles.rangeTrack, { backgroundColor: semantic.bgSubtle }]}>
                <View
                  style={[
                    styles.rangeFill,
                    { left: `${fillLeftPct}%`, width: `${fillWidthPct}%` },
                  ]}
                />
                <View
                  style={[
                    styles.rangeMarker,
                    {
                      left: `${markerLeftPct}%`,
                      backgroundColor: semantic.bgBase,
                      borderColor: semantic.primaryNormal,
                    },
                  ]}
                />
              </View>
            </View>
            )}

            {/* Confidence row — solid top rule (design: border-top line-subtle). */}
            <View style={[styles.confidenceRow, { borderTopColor: semantic.lineSubtle }]}>
              <View style={styles.confidenceLeft}>
                <ShieldCheck size={18} color={semantic.primaryNormal} strokeWidth={2} />
                <Text style={[styles.confidenceLabel, { color: semantic.labelNeutral }]}>예측 신뢰도</Text>
              </View>
              <View style={styles.confidenceRight}>
                {hasRealPrediction ? (
                  <>
                    <Text style={[styles.confidenceValue, { color: semantic.labelStrong }]}>{confidencePct}%</Text>
                    <Text style={[styles.confidenceMeta, { color: semantic.labelAlt }]}>· 최근 30일 기록</Text>
                  </>
                ) : (
                  <Text
                    style={[styles.confidenceMeta, { color: semantic.labelAlt }]}
                    testID="commute-prediction-collecting"
                  >
                    {predictionEnabled ? '데이터 수집중' : '예측 꺼짐'}
                  </Text>
                )}
              </View>
            </View>
          </View>
        </View>

        {/* 4. Route summary — 설정 시 '경로 변경' 진입, 미설정 시 설정 유도 배너.
            미설정 상태에서는 todayPrediction/factors 등 하위 섹션이 모두 빈
            상태("경로 정보 없음" 등)가 되므로, 침묵하는 공백 대신 원인을 설명하고
            CommuteSettings로 보내는 탭 가능한 배너를 노출한다. */}
        {commuteStationNames.origin && commuteStationNames.destination ? (
          <View style={styles.routeHeaderPad}>
            <Pressable
              onPress={handleOpenCommuteSettings}
              accessibilityRole="button"
              accessibilityLabel="출퇴근 경로 변경"
              testID="commute-prediction-route-row"
              style={({ pressed }) => [styles.routeRow, { opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={[styles.routeText, { color: semantic.labelStrong }]}>
                {commuteStationNames.origin}
              </Text>
              <ArrowRight size={18} color={semantic.labelAlt} strokeWidth={2} />
              <Text style={[styles.routeText, { color: semantic.labelStrong }]}>
                {commuteStationNames.destination}
              </Text>
              <View style={styles.routeActionWrap}>
                <Text style={[styles.routeAction, { color: semantic.primaryNormal }]}>경로 변경</Text>
                <ChevronRight size={16} color={semantic.primaryNormal} strokeWidth={2.2} />
              </View>
            </Pressable>
          </View>
        ) : (
          <View style={styles.routeSetupPad}>
            <Pressable
              onPress={handleOpenCommuteSettings}
              accessibilityRole="button"
              accessibilityLabel="출퇴근 경로 설정"
              testID="commute-prediction-route-setup"
              style={({ pressed }) => [
                styles.routeSetupBanner,
                {
                  backgroundColor: semantic.bgBase,
                  borderColor: semantic.lineSubtle,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={styles.routeSetupTextWrap}>
                <Text style={[styles.routeSetupTitle, { color: semantic.labelStrong }]}>
                  출퇴근 경로를 설정해 주세요
                </Text>
                <Text style={[styles.routeSetupSub, { color: semantic.labelAlt }]}>
                  경로를 등록하면 도착 시간·혼잡도 예측이 정확해져요
                </Text>
              </View>
              <View style={styles.routeSetupCta}>
                <Text style={[styles.routeSetupCtaText, { color: semantic.primaryNormal }]}>
                  설정하기
                </Text>
                <ArrowRight size={15} color={semantic.primaryNormal} strokeWidth={2.4} />
              </View>
            </Pressable>
          </View>
        )}

        {/* 6. 전체 경로 타임라인 — 설정된 출퇴근 경로를 길안내 화면과 동일한
            board→ride→transfer→alight 스텝으로 보여준다. routeSteps는
            useCommuteRouteSteps가 OD에서 즉시 계산하므로 ML 로그 누적 전에도
            노출된다. 미설정/미해결(빈 배열)이면 섹션을 숨긴다 — 위 설정 배너가
            이미 원인을 안내한다. 라이브 여정이 아닌 미리보기라 모든 스텝은
            'upcoming'(중립 아웃라인) 상태. 경계 있는 짧은 리스트(≤~10 스텝)라
            ScrollView 내부 .map() 사용 — FlatList 중첩 시 VirtualizedList 경고.
            디자인 배치: 경로 헤더(4) 바로 아래 흰 카드. */}
        {routeSteps.length > 0 && (
          <View style={styles.cardPad} testID="commute-prediction-route-timeline">
            <View style={[styles.surfaceCard, styles.routeTimelineCard, { backgroundColor: semantic.bgBase, borderColor: semantic.lineSubtle }]}>
              {routeSteps.map((step, i) => (
                <GuidanceStepRow
                  key={step.id}
                  step={step}
                  status="upcoming"
                  isFirst={i === 0}
                  isLast={i === routeSteps.length - 1}
                  variant="prediction"
                />
              ))}
            </View>
          </View>
        )}

        {/* 7. Hourly congestion forecast — "preparing" card while the data source
            is missing (TODO(혼잡도), see the note above the hooks). Hidden when no
            route is configured: the route-setup banner above already explains it. */}
        {congestionContext === undefined ? null : (
          <View style={styles.sectionPad} testID="hourly-congestion-pending">
            <Text style={[styles.sectionTitle, { color: semantic.labelStrong }]}>
              시간대별 혼잡도
            </Text>
            <View
              style={[
                styles.surfaceCard,
                styles.hourlyUnavailableCard,
                { backgroundColor: semantic.bgBase, borderColor: semantic.lineSubtle },
              ]}
            >
              <Text style={[styles.hourlyUnavailableBody, { color: semantic.labelAlt }]}>
                혼잡도 예측 데이터를 준비하고 있어요
              </Text>
            </View>
          </View>
        )}

        {/* 8. Prediction factors (Section 8 — wired in Task 7). */}
        <View style={styles.sectionPad}>
          <PredictionFactorsSection factors={factors} />
        </View>

        {/* 9. Weekly trend (Section 9 — wired in Task 4). */}
        <View style={styles.sectionPad}>
          <WeeklyTrendChart
            days={weeklyDays}
            todayIndex={weeklyTodayIndex}
          />
        </View>
      </ScrollView>

      {/* 5. CTA — bottom-fixed footer (design: sticky bar, bg-base + top rule). */}
      <View
        style={[
          styles.ctaFooter,
          {
            backgroundColor: semantic.bgBase,
            borderTopColor: semantic.lineSubtle,
            paddingBottom: Math.max(insets.bottom, WANTED_TOKENS.spacing.s5),
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="출발 시간에 알림 예약"
          style={({ pressed }) => [
            styles.ctaButton,
            {
              backgroundColor: semantic.primaryNormal,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
          testID="commute-prediction-cta"
          onPress={async () => {
            if (!user?.id) {
              Alert.alert('알림 설정 실패', '로그인이 필요합니다.');
              return;
            }
            if (!predictionEnabled) {
              Alert.alert(
                '출퇴근 예측이 꺼져 있어요',
                '출퇴근 설정에서 출퇴근 시간 예측을 켜면 출발 알림을 예약할 수 있어요.',
              );
              return;
            }
            const alert = await scheduleDepartureAlert();
            if (alert) {
              Alert.alert(
                '알림 설정 완료',
                arrivalTime
                  ? `출발 시간에 알려드릴게요 (${arrivalTime} 도착 예정)`
                  : '출발 시간에 알려드릴게요',
              );
            } else {
              // user is signed in but scheduleDepartureAlert returned null
              // (commute pattern not yet learned, or service-level failure).
              // Hook's setError holds the precise reason but state hasn't
              // flushed yet — surface a likely-cause hint instead.
              Alert.alert(
                '알림 설정 실패',
                '출퇴근 기록이 부족하거나 일시적 오류입니다. 잠시 후 다시 시도해주세요.',
              );
            }
          }}
        >
          <Bell size={18} color={semantic.labelOnColor} strokeWidth={2.2} />
          <Text style={[styles.ctaText, { color: semantic.labelOnColor }]}>
            출발 시간에 알려드릴게요{departureTime ? ` (${departureTime} 출발)` : ''}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

const createStyles = (semantic: ReturnType<typeof useSemanticTokens>) => {
  const { spacing, radius } = WANTED_TOKENS;
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: semantic.bgSubtlePage,
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingTop: spacing.s2,
      paddingBottom: spacing.s6,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.s2,
      paddingVertical: spacing.s2,
    },
    topBarLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      height: 44,
      paddingLeft: spacing.s2,
      paddingRight: spacing.s3,
    },
    topBarLeftText: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('600'),
    },
    topBarIconButton: {
      width: 44,
      height: 44,
      borderRadius: radius.r5,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroHeader: {
      paddingHorizontal: spacing.s5,
      paddingTop: spacing.s2,
      paddingBottom: spacing.s3,
      gap: spacing.s2,
    },
    heroTagRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s2,
    },
    heroTagTime: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('600'),
    },
    heroLead: {
      ...typeStyle('heading1'),
    },
    tagInner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s1,
    },
    tagText: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('700'),
      letterSpacing: 0.3,
    },
    // Card wrapper with no section title above it (hero card, route timeline).
    cardPad: {
      paddingHorizontal: spacing.s5,
    },
    // Titled section — design: padding 28 20 0, title → card gap 12.
    sectionPad: {
      paddingHorizontal: spacing.s5,
      paddingTop: spacing.s6 + spacing.s1,
    },
    sectionTitle: {
      ...typeStyle('headline1', '700'),
      marginBottom: spacing.s3,
    },
    surfaceCard: {
      borderWidth: 1,
      borderRadius: radius.r8,
      overflow: 'hidden',
    },
    // Rows (GuidanceStepRow variant="prediction") carry their own 16px
    // padding + dividers, so the card has no inner padding (design 02).
    routeTimelineCard: {
      paddingVertical: 0,
      paddingHorizontal: 0,
    },
    hourlyUnavailableCard: {
      padding: spacing.s4,
    },
    hourlyUnavailableBody: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('500'),
    },
    bigCard: {
      borderRadius: radius.r10,
      padding: spacing.s6,
      borderWidth: 1,
      gap: spacing.s5,
    },
    bigNumberRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      gap: spacing.s2,
    },
    bigNumberGroup: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 6,
    },
    bigNumber: {
      // lineHeight(88) >= fontSize(64): RN/iOS clips glyphs that overflow the
      // lineHeight box, so keep lineHeight ≥ fontSize to show "25"·"분" fully.
      fontSize: 64,
      fontFamily: weightToFontFamily('800'),
      lineHeight: 88,
      letterSpacing: -3.2,
      fontVariant: ['tabular-nums'],
    },
    bigUnit: {
      ...typeStyle('title2'),
    },
    rangeWrap: {
      gap: spacing.s2,
    },
    rangeLabels: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    rangeLabelSide: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('600'),
    },
    rangeLabelCenter: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('700'),
    },
    rangeTrack: {
      position: 'relative',
      height: spacing.s2,
      borderRadius: radius.pill,
      overflow: 'visible',
    },
    rangeFill: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      borderRadius: radius.pill,
      backgroundColor: WANTED_TOKENS.blue[300],
    },
    rangeMarker: {
      position: 'absolute',
      top: -spacing.s1,
      width: spacing.s4,
      height: spacing.s4,
      borderRadius: radius.pill,
      borderWidth: spacing.s1,
      marginLeft: -spacing.s2,
    },
    confidenceRow: {
      paddingTop: spacing.s4,
      borderTopWidth: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s2,
    },
    confidenceLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s2,
    },
    confidenceLabel: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 20,
      fontFamily: weightToFontFamily('600'),
    },
    confidenceRight: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 6,
    },
    confidenceValue: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('800'),
      fontVariant: ['tabular-nums'],
    },
    confidenceMeta: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('600'),
    },
    // Route header — design: padding 24 20 12, 18/26 bold title + accent action.
    routeHeaderPad: {
      paddingHorizontal: spacing.s5,
      // minHeight 44 row adds ~9px above/below the 26px title line.
      paddingTop: spacing.s4,
      paddingBottom: spacing.s1,
    },
    routeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s2,
      minHeight: 44,
    },
    routeText: {
      ...typeStyle('headline1', '700'),
    },
    routeActionWrap: {
      marginLeft: 'auto',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    routeAction: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('700'),
    },
    routeSetupPad: {
      paddingHorizontal: spacing.s5,
      paddingTop: spacing.s6,
    },
    routeSetupBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderRadius: radius.r8,
      borderWidth: 1,
      paddingVertical: spacing.s4,
      paddingHorizontal: spacing.s4,
      gap: spacing.s3,
    },
    routeSetupTextWrap: {
      flex: 1,
    },
    routeSetupTitle: {
      fontSize: MIN_FONT_SIZE,
      lineHeight: 22,
      fontFamily: weightToFontFamily('700'),
      letterSpacing: -0.2,
    },
    routeSetupSub: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('500'),
      marginTop: 2,
      lineHeight: 20,
    },
    routeSetupCta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    routeSetupCtaText: {
      fontSize: MIN_FONT_SIZE,
      fontFamily: weightToFontFamily('700'),
    },
    ctaFooter: {
      borderTopWidth: 1,
      paddingTop: spacing.s3,
      paddingHorizontal: spacing.s5,
    },
    ctaButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      width: '100%',
      height: spacing.s12,
      borderRadius: radius.r6,
    },
    ctaText: {
      fontSize: 16,
      fontFamily: weightToFontFamily('700'),
      letterSpacing: 0.1,
    },
  });
};

export default WeeklyPredictionScreen;
