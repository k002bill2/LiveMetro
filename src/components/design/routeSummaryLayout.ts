/**
 * RouteSummary layout rules (pure): badge-chain width estimates and the
 * deterministic full ↔ compact choice (route-rail-unstack).
 *
 * All widths are in dp and derive from one input, the summary row width, which
 * is measured on an element whose width does not depend on the chosen mode (so a
 * mode switch cannot feed back into the decision).
 */
import { MIN_FONT_SIZE, WANTED_TOKENS } from '@/styles/modernTheme';
import { badgeBoxSize, fontSizeFor, getLineShortLabel } from '@/components/design/LineBadge';
import type { RouteDisplayLeg } from '@/components/design/RouteTimeline';

export type RouteLayoutMode = 'full' | 'compact';

export const NODE_SIZE = 36;
export const BADGE_SIZE = 22;
export const RAIL_MIN_WIDTH = 3;
/** Compact outer rails: long enough to read as a line, not a dot (route-rail-stack §1). */
export const COMPACT_OUTER_RAIL_MIN = 6;
export const CHAIN_GAP = 2;
/** summaryRow columnGap: one gap on each side of the badge chain. */
export const ROW_GAP = 6;
/** Node + node↔text gap in an inline endpoint. */
const ENDPOINT_CHROME = NODE_SIZE + WANTED_TOKENS.spacing.s2;

/**
 * Approximate ExtraBold glyph width per character, as a fraction of the font size.
 * Hangul/CJK glyphs are near full-em (measured ≈11.3dp for 13px → 0.87, kept at
 * 0.9). Latin capitals, digits and hyphens are narrower (Pretendard ExtraBold
 * capitals ≈0.69em); 0.7 keeps the estimate on the wide side so a pill never
 * overflows, without the 0.9 over-estimate (GTX-A 73dp vs ≈55dp on device).
 */
const HANGUL_GLYPH_RATIO = 0.9;
const LATIN_GLYPH_RATIO = 0.7;
const CJK_GLYPH = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF\u4E00-\u9FFF]/;

/**
 * Natural width of a 「08:00」 time label in em: measured ≈33.5dp at 12px on device
 * (route-rail-a1 FIX1) → 2.8em, rounded up so the comfort width errs wide.
 */
const TIME_NATURAL_EM = 2.8;
/**
 * Time label font size (styles.time). It is the app-wide minimum (MIN_FONT_SIZE, min-font-15),
 * so the time never auto-shrinks.
 */
export const TIME_FONT_SIZE = MIN_FONT_SIZE;
/** Endpoint name font size (styles.name). */
export const NAME_FONT_SIZE = MIN_FONT_SIZE;

/**
 * Estimated rendered width of a LineBadge. Single-character labels are a
 * `size` circle; longer labels (신분당, GTX-A) are pills: LineBadge's horizontal
 * padding (round(size·0.32) per side) plus the label text. The text part is an
 * approximation (per glyph: 0.9·fontSize for Hangul, 0.7·fontSize for Latin/digits/
 * hyphen), rounded up so the chain errs wide rather than letting a pill overflow. Only the
 * text part scales with the system font scale (LineBadge Text allows font scaling);
 * padding and the fixed-size single-character circle do not.
 */
export const estimateBadgeWidth = (lineId: string, requestedSize: number, fontScale: number): number => {
  const size = badgeBoxSize(requestedSize);
  const label = getLineShortLabel(lineId);
  if (label === null || label.length <= 1) return size;
  const padding = 2 * Math.round(size * 0.32);
  const ems = Array.from(label).reduce(
    (sum, ch) => sum + (CJK_GLYPH.test(ch) ? HANGUL_GLYPH_RATIO : LATIN_GLYPH_RATIO),
    0,
  );
  return padding + Math.ceil(ems * fontSizeFor(size) * fontScale);
};

/**
 * Content minimum of the badge chain. Full: Σ badge widths, 2n rails at their
 * minimum and (3n−1) gaps → 34n−2 for single-character badges. Compact (inner
 * rails not rendered): Σ badges, the two outer rails at outerRailMin (6 or 3) and
 * (n+1) gaps → 24n+14 at 6dp, 24n+8 at 3dp.
 * Pill badges count at their estimated width so they cannot overflow onto the
 * destination endpoint.
 */
export const chainMinWidth = (
  legs: readonly RouteDisplayLeg[],
  fontScale: number,
  compact: boolean,
  outerRailMin: number = COMPACT_OUTER_RAIL_MIN,
): number => {
  const badges = legs.reduce((sum, leg) => sum + estimateBadgeWidth(leg.lineId, BADGE_SIZE, fontScale), 0);
  return compact
    ? badges + 2 * outerRailMin + (legs.length + 1) * CHAIN_GAP
    : badges + 2 * legs.length * RAIL_MIN_WIDTH + (3 * legs.length - 1) * CHAIN_GAP;
};

/**
 * Whether the summary row is too narrow for the full chain next to two endpoints
 * at their comfort width (node + gap + natural time width). Compact drops the
 * inner (transfer) rails from the tree — a 0-min rail still rendered as a 1px tick
 * and kept its two columnGaps on device. Unmeasured rows and single legs (no
 * inner rails) are never compact.
 */
export const routeChainCompact = (
  rowWidth: number | undefined,
  legs: readonly RouteDisplayLeg[],
  fontScale: number,
): boolean => {
  if (rowWidth === undefined || legs.length < 2) return false;
  const endpointComfort = ENDPOINT_CHROME + Math.ceil(TIME_NATURAL_EM * TIME_FONT_SIZE * fontScale);
  return rowWidth - 2 * ROW_GAP - 2 * endpointComfort < chainMinWidth(legs, fontScale, false);
};

/**
 * Per-endpoint max width: half of the summary row left after the chain minimum and
 * the two row gaps, so a long origin name cannot take the destination's width
 * (flex shrink is proportional to the content basis). Unbounded until the row is
 * measured; never below the node so the cap cannot squeeze the node itself.
 */
export const routeEndpointMaxWidth = (rowWidth: number | undefined, chainMin: number): number | undefined =>
  rowWidth === undefined ? undefined : Math.max(NODE_SIZE, (rowWidth - chainMin - 2 * ROW_GAP) / 2);

/** Natural width of a 13px time label (no auto-shrink): ceil(2.8·13·fs) → 37 @1.0, 48 @1.3. */
const timeWidth = (fontScale: number): number => Math.ceil(TIME_NATURAL_EM * TIME_FONT_SIZE * fontScale);
/** Two Hangul glyphs of the station name: ceil(2·0.9·13·fs) → 24 @1.0, 31 @1.3. */
const nameWidth = (fontScale: number): number => Math.ceil(2 * HANGUL_GLYPH_RATIO * NAME_FONT_SIZE * fontScale);

export interface RouteRowChoice {
  readonly mode: RouteLayoutMode;
  readonly outerRailMin: 6 | 3;
  /** false: the row omits both times (the card subtext and a11y label still carry them). */
  readonly showTimes: boolean;
}

/**
 * Single-row choice (route-rail-unstack FIX2). Deterministic order:
 * 1. Unmeasured, single leg or comfortable endpoints ({@link routeChainCompact} false) → full with times.
 * 2. Compact: endpoint text = routeEndpointMaxWidth(row, compact chain at outerRailMin) − node − gap.
 *    6dp text ≥ time width → (6, times); else 3dp text ≥ time width → (3, times);
 *    else times hidden and the rails follow the 2-glyph name width (6dp if it fits, else 3dp).
 * Without any time the name width decides the rails and showTimes stays true.
 * Times are 13px (the app minimum) and never shrink, so hiding them is the only way to keep one row.
 * Pure and input-only (row width, legs, font scale, time presence), so it cannot oscillate.
 */
export const chooseRouteRow = (
  rowWidth: number | undefined,
  legs: readonly RouteDisplayLeg[],
  fontScale: number,
  times: { readonly hasDepartureTime: boolean; readonly hasArrivalTime: boolean },
): RouteRowChoice => {
  if (rowWidth === undefined || !routeChainCompact(rowWidth, legs, fontScale)) {
    return { mode: 'full', outerRailMin: COMPACT_OUTER_RAIL_MIN, showTimes: true };
  }
  const textWidth = (outer: number): number =>
    (routeEndpointMaxWidth(rowWidth, chainMinWidth(legs, fontScale, true, outer)) ?? 0) - ENDPOINT_CHROME;
  const railFor = (need: number): 6 | 3 => (textWidth(COMPACT_OUTER_RAIL_MIN) >= need ? 6 : 3);
  if (!times.hasDepartureTime && !times.hasArrivalTime) {
    return { mode: 'compact', outerRailMin: railFor(nameWidth(fontScale)), showTimes: true };
  }
  const timeW = timeWidth(fontScale);
  if (textWidth(COMPACT_OUTER_RAIL_MIN) >= timeW) return { mode: 'compact', outerRailMin: 6, showTimes: true };
  if (textWidth(RAIL_MIN_WIDTH) >= timeW) return { mode: 'compact', outerRailMin: 3, showTimes: true };
  return { mode: 'compact', outerRailMin: railFor(nameWidth(fontScale)), showTimes: false };
};

/**
 * full ↔ compact. Unmeasured rows, single legs and rows with comfortable
 * endpoints stay full; everything else is compact (single row, inner rails dropped).
 */
export const chooseRouteLayout = (
  rowWidth: number | undefined,
  legs: readonly RouteDisplayLeg[],
  fontScale: number,
): RouteLayoutMode => (routeChainCompact(rowWidth, legs, fontScale) ? 'compact' : 'full');
