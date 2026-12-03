/**
 * One favorite-row item with its own real-time arrivals subscription. Each
 * card is gated on `isFocused` to avoid background polling
 * (project_inactive_screen_polling_gating.md).
 *
 * `isFirst` enables the design-handoff treatment for the topmost favorite:
 * a green "곧 도착" label within 90s (main.jsx:259-294). Every row shows
 * minutes only, so no row ticks at 1Hz (timer-adaptive).
 *
 * Extracted verbatim from HomeScreen.tsx (file-size split) — no behavior change.
 */
import React, { memo, useEffect, useState } from 'react';
import type { ViewStyle } from 'react-native';

import { useRealtimeTrains } from '@hooks/useRealtimeTrains';
import { FavoriteRow } from '@components/design';
import type { LineId } from '@components/design';
import type { Station } from '@models/train';
import { isOnCanonicalLine, resolveCanonicalLineId } from '@/utils/canonicalLine';
import { isEtaFresh, STALE_ETA_GRACE_SEC } from '@/utils/arrivalFreshness';
import { useAdaptiveNow, useIsAppActive } from '@hooks/useAdaptiveNow';

interface HomeFavoriteRowProps {
  station: Station;
  alias?: string | null;
  /** Favorite's own line; falls back to `station.lineId`. */
  lineId?: string;
  /** Favorite's saved direction; 'both'/undefined considers both directions. */
  direction?: 'up' | 'down' | 'both';
  isFocused: boolean;
  isFirst?: boolean;
  onPress: () => void;
  /** Visual override forwarded to FavoriteRow (grouped-list styling on Home). */
  style?: ViewStyle;
  testID?: string;
}

export const HomeFavoriteRow: React.FC<HomeFavoriteRowProps> = memo(
  ({ station, alias, lineId, direction, isFocused, isFirst = false, onPress, style, testID }) => {
    const { trains, error } = useRealtimeTrains(station.name, { enabled: isFocused });
    // The arrival snapshot is per station, so a transfer station mixes lines and
    // both directions — the earliest of all of them is almost always "0분". Keep
    // only this favorite's line (fail-closed on an unknown line, per
    // canonicalLine) and its saved direction, as the Favorites tab does.
    const canonicalLine = resolveCanonicalLineId(lineId ?? station.lineId);
    const candidates = trains.filter(
      (t) =>
        canonicalLine !== null &&
        isOnCanonicalLine(canonicalLine, t.lineId) &&
        (direction === undefined || direction === 'both' || t.direction === direction),
    );
    // Earliest train with a known, fresh ETA. A train may carry
    // arrivalTime === null (unknown, e.g. arvlCd 99) or a cached ETA long past
    // (#360) — both used to render a false "0분".
    const now = Date.now();
    const next = candidates.reduce<(typeof trains)[number] | undefined>(
      (best, t) =>
        t.arrivalTime !== null &&
        isEtaFresh(t.arrivalTime, now) &&
        (best?.arrivalTime == null || t.arrivalTime.getTime() < best.arrivalTime.getTime())
          ? t
          : best,
      undefined,
    );

    // Re-render every 30s while focused and foregrounded: re-judges ETA
    // staleness even when no data callback arrives (e.g. quota exhausted, #360).
    // A 30s interval lets RCTTiming sleep its display link (only ≤1s timers
    // keep it awake every frame).
    const appActive = useIsAppActive();
    const [, setTick] = useState(0);
    useEffect(() => {
      if (!isFocused || !appActive) return;
      const id = setInterval(() => setTick((t) => t + 1), 30_000);
      return () => clearInterval(id);
    }, [isFocused, appActive]);

    // The first row also wakes exactly where its display changes, instead of a
    // 1Hz tick. Values below use Math.round(ms/1000), so a change at "x < B ms
    // left" is reached by the hook's minute-target wake at arrival − B + 1ms:
    //   nextMinutes m→m-1 at B = 60s·m − 0.5s  → target arrival + 500
    //   imminent on (≤90s)  at B = 90.5s       → target arrival − 90_500
    //   imminent off (0s)   at B = 0.5s        → target arrival − 500
    //   grace end (next train takes over, isEtaFresh false) at now > arrival +
    //   STALE_ETA_GRACE_SEC·1000 → target arrival + grace (wake 1ms after)
    // The returned clock is ignored — values are computed from Date.now().
    const nextArrivalMs = next?.arrivalTime != null ? next.arrivalTime.getTime() : null;
    useAdaptiveNow({
      enabled: isFirst && isFocused && nextArrivalMs !== null,
      minuteTargetsMs:
        nextArrivalMs !== null
          ? [
              nextArrivalMs + 500,
              nextArrivalMs - 90_500,
              nextArrivalMs - 500,
              nextArrivalMs + STALE_ETA_GRACE_SEC * 1000,
            ]
          : undefined,
    });

    const totalSecondsLeft =
      next?.arrivalTime != null
        ? Math.max(0, Math.round((next.arrivalTime.getTime() - Date.now()) / 1000))
        : null;
    const nextMinutes = totalSecondsLeft !== null ? Math.floor(totalSecondsLeft / 60) : null;

    const destLabel = next?.finalDestination
      ? `${next.finalDestination} 방면`
      : undefined;

    const imminent =
      isFirst && totalSecondsLeft !== null && totalSecondsLeft > 0 && totalSecondsLeft <= 90;

    // Own line + first distinct transfer line (artboard 01 「2 / 신분당」),
    // same pairing the Favorites tab shows. Display only.
    const lines: LineId[] = [station.lineId, ...(station.transfers ?? [])]
      .filter((l, i, all) => all.indexOf(l) === i)
      .slice(0, 2);

    return (
      <FavoriteRow
        lines={lines}
        lineBadgeLayout="stack"
        stationName={station.name}
        nickname={alias ?? null}
        destinationLabel={destLabel}
        nextMinutes={nextMinutes}
        connectionLost={error !== null && error !== undefined}
        imminent={imminent}
        onPress={onPress}
        style={style}
        testID={testID}
      />
    );
  },
);
HomeFavoriteRow.displayName = 'HomeFavoriteRow';
