/**
 * RouteSummary layout rules (pure): badge-chain width estimates and the
 * deterministic full → compact → stacked choice (route-rail-stack §2).
 *
 * All widths are in dp and derive from one input, the summary row width, which
 * is measured on an element whose width does not depend on the chosen mode (so a
 * mode switch cannot feed back into the decision).
 */
import { WANTED_TOKENS } from '@/styles/modernTheme';
import { fontSizeFor, getLineShortLabel } from '@/components/design/LineBadge';
import type { RouteDisplayLeg } from '@/components/design/RouteTimeline';

export type RouteLayoutMode = 'full' | 'compact' | 'stacked';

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
 * Floor for time-text auto-shrink (12px → 9px) before it would ellipsize.
 * iOS: honoured (RCTTextShadowView.mm:236, MAX(minimumFontScale·pointSize, 4)).
 * Android (Fabric, RN 0.83): NOT honoured — TextLayoutManager.kt:799-923 reads only
 * paragraphAttributes.minimumFontSize (default 4dp); the public Text prop and view
 * config expose only minimumFontScale (TextProps.js:121, TextNativeComponent.js:44),
 * so there is no public way to pass a floor. {@link chooseRouteLayout} therefore
 * guarantees the floor by layout: below it the summary stacks into two rows.
 */
export const TIME_MIN_FONT_SCALE = 0.75;

/**
 * Natural width of a 「08:00」 time label in em: measured ≈33.5dp at 12px on device
 * (route-rail-a1 FIX1) → 2.8em, rounded up so the comfort width errs wide.
 */
const TIME_NATURAL_EM = 2.8;
const TIME_FONT_SIZE = 12;
/** Endpoint name font size (styles.name) for the no-time floor. */
const NAME_FONT_SIZE = 13;

/**
 * Estimated rendered width of a LineBadge. Single-character labels are a
 * `size` circle; longer labels (신분당, GTX-A) are pills: LineBadge's horizontal
 * padding (round(size·0.32) per side) plus the label text. The text part is an
 * approximation (per glyph: 0.9·fontSize for Hangul, 0.7·fontSize for Latin/digits/
 * hyphen), rounded up so the chain errs wide rather than letting a pill overflow. Only the
 * text part scales with the system font scale (LineBadge Text allows font scaling);
 * padding and the fixed-size single-character circle do not.
 */
export const estimateBadgeWidth = (lineId: string, size: number, fontScale: number): number => {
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
 * rails not rendered): Σ badges, the two 6dp outer rails and (n+1) gaps → 24n+14.
 * Pill badges count at their estimated width so they cannot overflow onto the
 * destination endpoint.
 */
export const chainMinWidth = (legs: readonly RouteDisplayLeg[], fontScale: number, compact: boolean): number => {
  const badges = legs.reduce((sum, leg) => sum + estimateBadgeWidth(leg.lineId, BADGE_SIZE, fontScale), 0);
  return compact
    ? badges + 2 * COMPACT_OUTER_RAIL_MIN + (legs.length + 1) * CHAIN_GAP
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

/**
 * Minimum endpoint text width an inline (compact) row must leave: a time label at
 * the 75% auto-shrink floor, or — with no times shown — two Hangul glyphs of the name.
 */
export const routeTimeFloor = (fontScale: number, hasTime: boolean): number =>
  hasTime
    ? Math.ceil(TIME_NATURAL_EM * TIME_FONT_SIZE * fontScale * TIME_MIN_FONT_SCALE)
    : Math.ceil(2 * HANGUL_GLYPH_RATIO * NAME_FONT_SIZE * fontScale);

/**
 * full → compact → stacked. Unmeasured rows and single legs stay full; a row with
 * comfortable endpoints stays full; otherwise compact if its endpoint text width
 * (capCompact − node − gap) still reaches {@link routeTimeFloor}, else stacked.
 */
export const chooseRouteLayout = (
  rowWidth: number | undefined,
  legs: readonly RouteDisplayLeg[],
  fontScale: number,
  hasTime: boolean,
): RouteLayoutMode => {
  if (rowWidth === undefined || legs.length < 2) return 'full';
  if (!routeChainCompact(rowWidth, legs, fontScale)) return 'full';
  const cap = routeEndpointMaxWidth(rowWidth, chainMinWidth(legs, fontScale, true)) ?? NODE_SIZE;
  return cap - ENDPOINT_CHROME >= routeTimeFloor(fontScale, hasTime) ? 'compact' : 'stacked';
};

/** Width the stacked rail row leaves for the badge chain: row − two nodes − two gaps. */
export const stackedChainWidth = (rowWidth: number): number => rowWidth - 2 * NODE_SIZE - 2 * ROW_GAP;
