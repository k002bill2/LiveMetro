import React from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Footprints } from 'lucide-react-native';

import { WANTED_TOKENS, weightToFontFamily, type WantedSemanticTheme } from '@/styles/modernTheme';
import { JourneyStrip, type JourneyStripLeg } from '@/components/design/JourneyStrip';
import { LineBadge } from '@/components/design/LineBadge';
import { deriveFare, estimateWalkingMinutes, getLegDirection, getRouteDirection } from '@/services/route/routeMeta';
import { truncateMinutes } from '@/utils/dateUtils';
import type { RouteWithMLMeta } from '@/hooks/useRouteSearch';
import type { Route, RouteCategory, RouteSegment, RouteSortTab } from '@/models/route';

/**
 * Tags shown in the top-left of each card. Two tags per category mirrors the
 * Wanted handoff: a "why this card" label + a softer descriptor.
 *
 * `via-station` is intentionally empty — the dynamic tag comes from
 * `route.viaTags` (e.g. ['강남구청 경유']) set by `labelViaStation` in
 * kShortestPath.ts (Task 3).
 */
const CATEGORY_TAGS: Record<RouteCategory, readonly string[]> = {
  'fastest': ['추천', '최단'],
  'min-transfer': ['환승 최소', '빠른 길'],
  'via-station': [],
  'elevator-priority': ['엘리베이터 우선', '환승역 엘베'],
};

/**
 * Badge shown on the #1 card to reflect the user's selected sort tab. Gives
 * visual feedback when switching tabs even if the ordering is unchanged
 * (common on short/single-fare OD pairs). `optimal` is intentionally absent —
 * the "종합 추천" tab keeps its richer category tags (추천/최단/환승최소).
 */
const SORT_TAB_BADGE: Partial<Record<RouteSortTab, string>> = {
  'fastest': '최소시간',
  'min-transfer': '최소환승',
  'min-fare': '최소요금',
};

interface Props {
  route: RouteWithMLMeta;
  expanded: boolean;
  onToggleExpand: () => void;
  recommended?: boolean;
  /** Currently selected sort tab — drives the badge on the recommended card. */
  activeSortTab?: RouteSortTab;
  /**
   * True when this card is the route "길안내 시작" will use (expanded card,
   * else the first sorted route). Visual only — artboard 17 primary border.
   */
  selected?: boolean;
}

/**
 * Map a domain Route into the JourneyStrip leg sequence.
 *
 * Each hop in `route.segments` is one inter-station edge; for display we
 * coalesce consecutive hops on the same line into a single train leg
 * (accumulating their minutes), and emit a transfer leg at the segment
 * marked `isTransfer`. Net result: 25 same-line hops + 1 transfer render
 * as `[train, transfer, train]` instead of 26 chips.
 */
function routeToLegs(route: Route): JourneyStripLeg[] {
  const legs: JourneyStripLeg[] = [];
  for (const seg of route.segments) {
    if (seg.isTransfer) {
      legs.push({ type: 'transfer' });
      continue;
    }
    const last = legs[legs.length - 1];
    if (last && last.type === 'train' && last.lineId === seg.lineId) {
      legs[legs.length - 1] = {
        type: 'train',
        lineId: last.lineId,
        minutes: last.minutes + seg.estimatedMinutes,
      };
    } else {
      legs.push({ type: 'train', lineId: seg.lineId, minutes: seg.estimatedMinutes });
    }
  }
  // 첫 탑승 대기(boardingWaitMinutes)는 위 pill로 별도 표시되고, 첫 segment의
  // estimatedMinutes에 이미 합산돼 있다(applyRealtimeBoardingWait). 첫 train leg
  // 시간에서 그 대기를 빼 ride 시간만 보이게 한다 — 빼지 않으면 leg가 ride+wait를
  // 무표시로 보여 pill의 대기와 이중계산으로 읽힌다. 총시간(totalMinutes)은 불변.
  const wait = route.boardingWaitMinutes ?? 0;
  if (wait > 0) {
    const firstTrainIdx = legs.findIndex(l => l.type === 'train');
    const firstTrain = legs[firstTrainIdx];
    if (firstTrain && firstTrain.type === 'train') {
      legs[firstTrainIdx] = {
        ...firstTrain,
        minutes: Math.max(0, firstTrain.minutes - wait),
      };
    }
  }
  return legs;
}

/**
 * Display-only trim: a transfer leg with no train on one side renders a
 * dangling 「→」 at the card start/end (artboard 17 native QA). Route data and
 * `routeToLegs` stay untouched — this only filters what JourneyStrip draws.
 */
function trimEdgeTransfers(legs: readonly JourneyStripLeg[]): JourneyStripLeg[] {
  let start = 0;
  let end = legs.length;
  while (start < end && legs[start]!.type === 'transfer') start += 1;
  while (end > start && legs[end - 1]!.type === 'transfer') end -= 1;
  return legs.slice(start, end);
}

/**
 * Per-line rows for the selected transfer card ("● 2  홍대입구 → 교대 (7개역)").
 * Groups consecutive same-line train segments already in `route.segments` —
 * no new data, just a display regrouping (mirrors routeToLegs' coalescing).
 */
function legSummaries(
  route: Route,
): readonly { lineId: string; from: string; to: string; hops: number; fromId: string; toId: string }[] {
  const rows: { lineId: string; from: string; to: string; hops: number; fromId: string; toId: string }[] = [];
  for (const seg of route.segments) {
    if (seg.isTransfer) continue;
    const last = rows[rows.length - 1];
    if (last && last.lineId === seg.lineId && last.to === seg.fromStationName) {
      rows[rows.length - 1] = { ...last, to: seg.toStationName, toId: seg.toStationId, hops: last.hops + 1 };
    } else {
      rows.push({
        lineId: seg.lineId,
        from: seg.fromStationName,
        to: seg.toStationName,
        hops: 1,
        fromId: seg.fromStationId,
        toId: seg.toStationId,
      });
    }
  }
  return rows;
}

/**
 * Boarding / transfer(s) / alight — the only stations the user must act on.
 * Returns an ordered list with a label and station name per row.
 */
function routeToKeyPoints(route: Route): readonly { label: string; station: string }[] {
  if (route.segments.length === 0) return [];
  const points: { label: string; station: string }[] = [];
  const first = route.segments[0]!;
  points.push({ label: '승차', station: first.fromStationName });
  for (const seg of route.segments) {
    if (seg.isTransfer) {
      points.push({ label: '환승', station: seg.fromStationName });
    }
  }
  const last = route.segments[route.segments.length - 1]!;
  points.push({ label: '하차', station: last.toStationName });
  return points;
}

/**
 * Inline single-leg summary shown when the route has no transfer:
 * "● 2  홍대입구 → 강남  (8개역)". For transfer routes the JourneyStrip
 * already conveys the per-leg structure, so this stays hidden to avoid
 * crowding the card.
 */
function singleLegSummary(route: Route): { lineId: string; from: string; to: string; hops: number } | null {
  if (route.transferCount > 0 || route.segments.length === 0) return null;
  const trainSegs = route.segments.filter((s: RouteSegment) => !s.isTransfer);
  if (trainSegs.length === 0) return null;
  const first = trainSegs[0]!;
  const last = trainSegs[trainSegs.length - 1]!;
  return {
    lineId: first.lineId,
    from: first.fromStationName,
    to: last.toStationName,
    hops: trainSegs.length,
  };
}

export const RouteCard: React.FC<Props> = ({ route, expanded, onToggleExpand, recommended, activeSortTab, selected }) => {
  const semantic = useSemanticTokens();
  const styles = createStyles(semantic);

  const legs = trimEdgeTransfers(routeToLegs(route));
  // 1위 카드는 선택한 정렬 탭 배지를 우선 표시 (optimal 제외) — 순서가 같아도
  // 탭 전환 피드백을 준다. 그 외에는 via-station 동적 viaTags > 정적 category 매핑.
  const sortBadge = recommended && activeSortTab ? SORT_TAB_BADGE[activeSortTab] : undefined;
  const tags: readonly string[] = sortBadge
    ? [sortBadge]
    : route.category === 'via-station' && route.viaTags && route.viaTags.length > 0
      ? route.viaTags
      : route.category
        ? CATEGORY_TAGS[route.category]
        : recommended
          ? ['추천']
          : [];
  const summary = singleLegSummary(route);
  const multiLegRows = !summary && (expanded || selected) ? legSummaries(route) : [];

  return (
    <Pressable
      onPress={onToggleExpand}
      style={[
        styles.card,
        (expanded || selected) && {
          borderColor: semantic.primaryNormal,
          borderWidth: 2,
        },
      ]}
      testID="route-card"
      accessibilityRole="button"
      accessibilityLabel={`${Math.round(route.totalMinutes)}분 경로`}
      accessibilityState={{ expanded, selected: !!selected }}
    >
      {tags.length > 0 && (
        <View style={styles.tagsRow}>
          {tags.map((t) => {
            const accent = t === '추천';
            return (
              <View
                key={t}
                style={[styles.tag, { backgroundColor: accent ? semantic.primaryBg : semantic.bgSubtle }]}
              >
                <Text style={[styles.tagText, { color: accent ? semantic.primaryNormal : semantic.labelNeutral }]}>{t}</Text>
              </View>
            );
          })}
        </View>
      )}

      <View style={styles.etaRow}>
        <Text style={styles.etaNumber} testID="route-card-eta">
          {truncateMinutes(route.etaMinutes)}
        </Text>
        <Text style={styles.etaUnit}>분</Text>
        <View style={styles.etaSubMeta}>
          <Text style={styles.etaSubText}>
            {`환승 ${route.transferCount} · 도보 ${estimateWalkingMinutes(route)}분 · ${(route.fare ?? deriveFare(route)).toLocaleString()}원`}
          </Text>
        </View>
      </View>

      {typeof route.boardingWaitMinutes === 'number' && route.boardingWaitMinutes > 0 && (
        <View
          style={[styles.boardingWait, { backgroundColor: semantic.bgSubtle }]}
          testID="route-card-boarding-wait"
          accessibilityLabel={`다음 열차 ${route.boardingWaitMinutes}분 후 도착`}
        >
          <Text style={[styles.boardingWaitText, { color: semantic.primaryNormal }]}>
            {`다음 열차 ${route.boardingWaitMinutes}분`}
          </Text>
        </View>
      )}

      <JourneyStrip legs={legs} />

      {summary && (
        <View style={styles.inlineLegRow}>
          <LineBadge line={summary.lineId} size={20} />
          <Text style={styles.inlineLegText}>
            {`${summary.from} → ${summary.to} (${summary.hops}개역)`}
          </Text>
          {(() => {
            const dir = getRouteDirection(route);
            return dir ? <Text style={styles.directionText}>{`${dir} 방면`}</Text> : null;
          })()}
        </View>
      )}

      {multiLegRows.length > 0 && (
        <View style={styles.legRows} testID="route-card-leg-rows">
          {multiLegRows.map((row, idx) => {
            const dir = getLegDirection(row.lineId, row.fromId, row.toId);
            return (
              <View key={`${row.lineId}-${idx}`} style={styles.legRow}>
                <LineBadge line={row.lineId} size={20} />
                <Text style={styles.inlineLegText}>
                  {`${row.from} → ${row.to} (${row.hops}개역)`}
                </Text>
                {dir ? <Text style={styles.directionText}>{`${dir} 방면`}</Text> : null}
              </View>
            );
          })}
        </View>
      )}

      {expanded && (
        <View style={styles.details} testID="route-card-details">
          {routeToKeyPoints(route).map((kp, idx) => (
            <View key={`${kp.label}-${idx}`} style={styles.detailRow}>
              <Footprints size={14} color={semantic.labelAlt} strokeWidth={1.7} />
              <Text style={styles.detailText}>
                {`${kp.label}: ${kp.station}`}
              </Text>
            </View>
          ))}
        </View>
      )}
    </Pressable>
  );
};

RouteCard.displayName = 'RouteCard';

const createStyles = (semantic: WantedSemanticTheme): ReturnType<typeof StyleSheet.create> =>
  StyleSheet.create({
    card: {
      backgroundColor: semantic.bgBase,
      borderRadius: WANTED_TOKENS.radius.r8,
      padding: WANTED_TOKENS.spacing.s4,
      marginBottom: WANTED_TOKENS.spacing.s2,
      gap: WANTED_TOKENS.spacing.s3,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
    },
    tagsRow: {
      flexDirection: 'row',
      gap: WANTED_TOKENS.spacing.s2,
      flexWrap: 'wrap',
    },
    tag: {
      minHeight: 24,
      justifyContent: 'center',
      paddingHorizontal: WANTED_TOKENS.spacing.s2,
      borderRadius: WANTED_TOKENS.radius.r2,
    },
    tagText: {
      fontSize: WANTED_TOKENS.type.caption2.size,
      fontFamily: weightToFontFamily('700'),
    },
    etaRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 2,
    },
    etaNumber: {
      fontSize: 32,
      fontFamily: weightToFontFamily('800'),
      color: semantic.labelStrong,
      lineHeight: 36,
      letterSpacing: -0.64,
    },
    etaUnit: {
      fontSize: WANTED_TOKENS.type.body2.size,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    etaSubMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      marginLeft: WANTED_TOKENS.spacing.s1,
      flexShrink: 1,
    },
    etaSubText: {
      fontSize: WANTED_TOKENS.type.caption1.size,
      lineHeight: WANTED_TOKENS.type.caption1.lh,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
    },
    boardingWait: {
      alignSelf: 'flex-start',
      paddingHorizontal: WANTED_TOKENS.spacing.s3,
      paddingVertical: 4,
      borderRadius: WANTED_TOKENS.radius.pill,
    },
    boardingWaitText: {
      fontSize: WANTED_TOKENS.type.caption1.size,
      fontFamily: weightToFontFamily('600'),
    },
    inlineLegRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s2,
      paddingTop: WANTED_TOKENS.spacing.s3,
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
    inlineLegText: {
      fontSize: WANTED_TOKENS.type.caption1.size,
      lineHeight: WANTED_TOKENS.type.caption1.lh,
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelNeutral,
      flex: 1,
    },
    directionText: {
      fontSize: WANTED_TOKENS.type.caption1.size,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
    },
    legRows: {
      paddingTop: WANTED_TOKENS.spacing.s3,
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
      gap: WANTED_TOKENS.spacing.s2,
    },
    legRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s2,
    },
    details: {
      paddingTop: WANTED_TOKENS.spacing.s3,
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
      gap: WANTED_TOKENS.spacing.s2,
    },
    detailRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: WANTED_TOKENS.spacing.s2,
    },
    detailText: {
      fontSize: WANTED_TOKENS.type.caption1.size,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      flex: 1,
    },
  });
