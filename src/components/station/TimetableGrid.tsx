/**
 * TimetableGrid
 *
 * F3.2 (image 본문) — 시간대(HH) row + 분(mm) chip 그리드. 사용자 제공
 * 디자인의 핵심 컨텐츠 영역.
 *
 * 시각 분류 (isViewingToday === true 시):
 *   - past: arrivalTime < 현재 시각 → strikethrough + 회색 (이미 떠난 열차)
 *   - next: 가장 가까운 미래 출발 2개 → 파란 highlight (사용자에게 즉시
 *     액션 가능한 정보)
 *   - future: 그 이후 출발 → 보통 색상
 * isViewingToday === false 시: 모두 future로 분류 (browsing 모드 — 다른
 * 요일 시간표 둘러보는 중이라 "현재 시각" 분류는 의미 없음).
 *
 * 빈 schedules → null 반환 (호출자의 빈 상태 처리에 위임).
 */

import React, { memo, useMemo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { StyleSheet, Text, View } from 'react-native';

import { displayTimeOf, type TrainScheduleItem } from '@/hooks/useTrainSchedule';
import { operatingSecondsOfDate } from '@/utils/dateUtils';

import { WANTED_TOKENS, weightToFontFamily } from '@/styles/modernTheme';

export interface TimetableGridProps {
  /** 시간표 항목 — useTrainSchedule().schedules 그대로 전달 */
  readonly schedules: readonly TrainScheduleItem[];
  /** 오늘 요일 시간표인지 (hook의 isViewingToday). false면 past/next 분류 disable */
  readonly isViewingToday: boolean;
  /**
   * F3.C polish: 화면에 표시할 hour group 최대 개수. undefined면 전체 표시
   * (기본 동작 보존). 사용자 expand/collapse 토글 시 collapsed=number,
   * expanded=undefined로 전환. isViewingToday=true이면 현재 시각이 포함된
   * hour group을 anchor로 잡아 거기서부터 N개. false(browse)이면 첫 N개.
   */
  readonly maxHourGroups?: number;
  /**
   * F3.C followup (Gemini #142 review): anchor 산정에 사용할 현재 시각.
   * 미지정 시 `new Date()` 내부 평가(기존 동작). 부모가 분 단위 tick state를
   * 갖고 있으면 prop으로 전달 → useMemo deps 발현 → 시간 경계에서 anchor가
   * 즉시 갱신됨. 또한 부모-자식 일관 시계 ("현재 HH:MM"과 anchor가 같은
   * tick의 결과)을 보장.
   */
  readonly currentTime?: Date;
  /** Design 03: card head row (노선 배지 + 방면 + 현재 시각) rendered inside the card, above the hour rows. */
  readonly header?: React.ReactNode;
  /** Design 03: card bottom row (범례 + 전체 시간표 보기) rendered inside the card, below the hour rows. */
  readonly footer?: React.ReactNode;
  /** 외부 셀렉터 / 테스트용 */
  readonly testID?: string;
}

type Classification = 'past' | 'next' | 'future';

interface ChipItem {
  readonly minute: string; // 2-digit "00".."59"
  readonly classification: Classification;
  readonly key: string;
}

interface HourGroup {
  readonly hour: string; // 2-digit 표시 시 "00".."23" (24시 이상은 % 24)
  readonly chips: readonly ChipItem[];
}

const NEXT_DEPARTURE_HIGHLIGHT_COUNT = 2;

const pad2 = (n: number): string => (n < 10 ? `0${n}` : String(n));

const parseHHMM = (arrivalTime: string): { h: number; m: number } | null => {
  const parts = arrivalTime.split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  // 운행일은 04:00에 바뀌므로 확장 표기는 27:59까지만 유효 — 28시는 04시 그룹과 키가 겹친다.
  if (h < 0 || h > 27 || m < 0 || m > 59) return null;
  return { h, m };
};

/**
 * Schedule items를 시간대별로 group + 분류. memo 입력은 schedules + 현재
 * 시각 + isViewingToday → 결과는 hour row 배열.
 *
 * Operating-day arithmetic: 자정 넘긴 행(00:xx)은 24+h 정렬 anchor로 늦은
 * 시각 취급 (useTrainSchedule의 `arrivalTimeToOperatingMinutes`와 동일 정신).
 * 단순 hour sort보다 막차가 그리드 끝에 위치하는 사용자 기대치에 일치.
 */
export const groupSchedulesByHour = (
  schedules: readonly TrainScheduleItem[],
  now: Date,
  isViewingToday: boolean,
): readonly HourGroup[] => {
  if (schedules.length === 0) return [];

  // past/next 판정은 정렬과 같은 운행일 기준(04:00 시작) — 01:24는 25:24.
  const currentSec = operatingSecondsOfDate(now);

  // Parse + sort by operating-day minutes. opH: 운행일 시(0~3 → 24~27, 24+ 그대로).
  type Parsed = { h: number; m: number; opMin: number; opH: number };
  const parsed: Parsed[] = [];
  for (const item of schedules) {
    const hm = parseHHMM(displayTimeOf(item));
    if (!hm) continue;
    const opH = hm.h < 4 ? hm.h + 24 : hm.h;
    const opMin = opH * 60 + hm.m;
    parsed.push({ h: hm.h, m: hm.m, opMin, opH });
  }
  parsed.sort((a, b) => a.opMin - b.opMin);

  // 첫 N개 future (현재 시각 이상) chips를 'next'로 highlight — viewing-today에만
  const nextSet = new Set<number>();
  if (isViewingToday) {
    let assigned = 0;
    for (let i = 0; i < parsed.length && assigned < NEXT_DEPARTURE_HIGHLIGHT_COUNT; i++) {
      const itemSec = parsed[i]!.opH * 3600 + parsed[i]!.m * 60;
      if (itemSec >= currentSec) {
        nextSet.add(i);
        assigned++;
      }
    }
  }

  // Group by hour, preserving sort order
  const byHour = new Map<string, ChipItem[]>();
  parsed.forEach((p, idx) => {
    const classification: Classification = !isViewingToday
      ? 'future'
      : nextSet.has(idx)
        ? 'next'
        : (p.opH * 3600 + p.m * 60) < currentSec
          ? 'past'
          : 'future';
    // 그룹 키는 운행일 시(24:xx 와 00:xx 를 한 그룹으로), 표시는 pad2(opH % 24).
    const hourKey = pad2(p.opH);
    const chip: ChipItem = {
      minute: pad2(p.m),
      classification,
      key: `${hourKey}-${pad2(p.m)}-${idx}`,
    };
    const existing = byHour.get(hourKey);
    if (existing) existing.push(chip);
    else byHour.set(hourKey, [chip]);
  });

  // Map.entries 보존 순서 = 삽입 순서 = parsed 정렬 순서 → 시간대 오름차순
  // 표시용 hour 는 24시 이상을 00시대로 정규화 (정렬·그룹은 확장 값 유지).
  return Array.from(byHour.entries()).map(([key, chips]) => ({
    hour: pad2(Number(key) % 24),
    chips,
  }));
};

export const TimetableGrid: React.FC<TimetableGridProps> = memo(
  ({ schedules, isViewingToday, maxHourGroups, currentTime, header, footer, testID }) => {
    const semantic = useSemanticTokens();

    // Anchor 시각: prop 우선, fallback은 `new Date()`. prop 경유면 deps 발현으로
    // 시간 경계에서 자동 재평가 — 부모(StationTimetableSection)의 1분 tick state.
    const now = currentTime ?? new Date();
    const nowH = now.getHours();
    const nowMin = now.getMinutes();

    const groups = useMemo(
      // groupSchedulesByHour는 past/next 분류에만 nowSec 사용 → minute 단위로
      // anchor와 동일 시계를 공유하면 충분. deps에 nowH/nowMin 포함해 minute
      // 경계에서 분류 갱신.
      () => groupSchedulesByHour(schedules, now, isViewingToday),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [schedules, isViewingToday, nowH, nowMin],
    );

    // F3.C: collapsed 시 N개 hour groups만 표시. isViewingToday=true는 현재
    // 시각이 포함된 hour group을 anchor로 슬라이스 시작 — 사용자가 "지금부터"
    // 보고 싶어할 때 새벽부터 시작하는 슬라이스는 의미 약함. browse 모드는
    // 첫 N개로 단순 슬라이스.
    //
    // Operating-day 변환 (Gemini #142 followup): Seoul API는 자정 후를 `25:00`
    // 형식으로 표현 가능. 새벽 1시(`nowH=1`)인데 groups에 `"25"`만 있으면
    // 단순 문자열 매칭은 -1로 떨어져 fallback이 새벽(05시대)이 되어 의미 약함.
    // groups는 이미 operating-day 정렬 — h<4 → h+24로 변환해 "현재 시각 이상의
    // 첫 group"을 찾는다.
    const visibleGroups = useMemo(() => {
      if (maxHourGroups === undefined || groups.length <= maxHourGroups) {
        return groups;
      }
      if (isViewingToday) {
        const nowOp = nowH < 4 ? nowH + 24 : nowH;
        const anchorIdx = groups.findIndex((g) => {
          const h = parseInt(g.hour, 10);
          if (Number.isNaN(h)) return false;
          const opH = h < 4 ? h + 24 : h;
          return opH >= nowOp;
        });
        // 운영 끝났으면 마지막 N개 보여줌 (anchorIdx=-1 시 fallback).
        const start =
          anchorIdx >= 0
            ? anchorIdx
            : Math.max(0, groups.length - maxHourGroups);
        return groups.slice(start, start + maxHourGroups);
      }
      return groups.slice(0, maxHourGroups);
    }, [groups, maxHourGroups, isViewingToday, nowH]);

    if (visibleGroups.length === 0) return null;

    // 디자인: 현재 시(hour) 행은 primary-bg 배경 + accent 시 라벨. 오늘
    // 시간표일 때만 — browse 모드에선 "현재"가 무의미. operating-day 변환은
    // anchor 계산과 동일(h<4 → h+24).
    const nowOpHour = nowH < 4 ? nowH + 24 : nowH;
    const isCurrentHour = (hour: string): boolean => {
      if (!isViewingToday) return false;
      const h = parseInt(hour, 10);
      if (Number.isNaN(h)) return false;
      return (h < 4 ? h + 24 : h) === nowOpHour;
    };

    return (
      <View
        style={[styles.container, { backgroundColor: semantic.bgBase, borderColor: semantic.lineSubtle }]}
        testID={testID}
      >
        {header}
        {visibleGroups.map(({ hour, chips }, rowIdx) => (
          <View
            key={hour}
            style={[
              styles.row,
              (rowIdx > 0 || header != null) && [styles.rowDivider, { borderTopColor: semantic.lineSubtle }],
              isCurrentHour(hour) && { backgroundColor: semantic.primaryBg },
            ]}
          >
            <Text
              style={[
                styles.hourLabel,
                { color: isCurrentHour(hour) ? semantic.accentText : semantic.labelStrong },
              ]}
              accessibilityLabel={`${hour}시`}
            >
              {hour}
            </Text>
            <View style={styles.chipWrap}>
              {chips.map((chip) => {
                const isPast = chip.classification === 'past';
                const isNext = chip.classification === 'next';
                const chipBg = isNext
                  ? semantic.primaryNormal
                  : 'transparent';
                const chipColor = isNext
                  ? semantic.labelOnColor
                  : isPast
                    ? semantic.labelAlt
                    : semantic.labelNeutral;
                return (
                  <View
                    key={chip.key}
                    style={[
                      styles.chip,
                      isNext && [styles.chipNext, { backgroundColor: chipBg }],
                    ]}
                    testID={
                      testID
                        ? `${testID}-chip-${chip.classification}-${chip.minute}`
                        : undefined
                    }
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: chipColor },
                        isPast && styles.chipTextPast,
                      ]}
                      accessibilityLabel={
                        isNext
                          ? `${hour}시 ${chip.minute}분 다음 출발`
                          : isPast
                            ? `${hour}시 ${chip.minute}분 지난 열차`
                            : `${hour}시 ${chip.minute}분`
                      }
                    >
                      {chip.minute}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        ))}
        {footer}
      </View>
    );
  },
);

TimetableGrid.displayName = 'TimetableGrid';

const styles = StyleSheet.create({
  // Design 03: grid sits in one card (bg-base, line-subtle, r16) with
  // hairline-divided hour rows; the current-hour row fills edge to edge.
  container: {
    borderWidth: 1,
    borderRadius: WANTED_TOKENS.radius.r8,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: WANTED_TOKENS.spacing.s3,
    paddingHorizontal: WANTED_TOKENS.spacing.s4,
    paddingVertical: WANTED_TOKENS.spacing.s3,
  },
  rowDivider: {
    borderTopWidth: 1,
  },
  hourLabel: {
    fontSize: WANTED_TOKENS.type.label1.size,
    lineHeight: WANTED_TOKENS.type.label1.lh,
    fontWeight: '700',
    fontFamily: weightToFontFamily('700'),
    width: 24,
    textAlign: 'left',
  },
  chipWrap: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: WANTED_TOKENS.spacing.s2,
  },
  chip: {
    minWidth: 28,
    paddingVertical: 2,
    paddingHorizontal: 4,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipNext: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  chipText: {
    fontSize: WANTED_TOKENS.type.caption1.size,
    lineHeight: WANTED_TOKENS.type.caption1.lh,
    fontWeight: '600',
    fontFamily: weightToFontFamily('600'),
    fontVariant: ['tabular-nums'],
  },
  chipTextPast: {
    textDecorationLine: 'line-through',
  },
});
