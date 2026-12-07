/**
 * Per-train screen travel direction on the train-position timeline.
 *
 * The timeline lists branch.stationIds in lines.json order, and that order
 * does not encode the up/down direction consistently across lines, so the
 * API direction code alone cannot tell whether a train moves toward a higher
 * or lower row index.
 */
import type { TravelSign } from '@/components/station/TrainMarkerOverlay';
import type { LineBranch } from '@/utils/subwayMapData';
import type { TrainPosition } from '@/models/trainPosition';

/**
 * Branches whose 'up' trains move toward a higher index. Only verified
 * entries: Line 2 loop trunk (내선 = 시청→을지로입구→…→성수, index increasing).
 * Every other branch keeps the legacy assumption (up = index decreasing).
 */
const UP_IS_INDEX_INCREASING: ReadonlySet<string> = new Set(['2-0']);

const tableSign = (branchKey: string, direction: TrainPosition['direction']): TravelSign => {
  const upSign: TravelSign = UP_IS_INDEX_INCREASING.has(branchKey) ? 1 : -1;
  return direction === 'up' ? upSign : upSign === 1 ? -1 : 1;
};

export interface TravelSignInput {
  readonly branch: Pick<LineBranch, 'key' | 'isLoop'>;
  readonly direction: TrainPosition['direction'];
  readonly currentIndex: number;
  /** Index of the train's terminal on the same branch, -1 when unresolved. */
  readonly terminalIndex: number;
}

/**
 * +1 = toward a higher row index (screen down), -1 = toward a lower one.
 * Loop trunk: direction table (index comparison is meaningless on a circle).
 * Other branches: terminal position relative to the current station, falling
 * back to the direction table when the terminal is off-branch or the same row.
 */
export const resolveTravelSign = ({ branch, direction, currentIndex, terminalIndex }: TravelSignInput): TravelSign => {
  if (!branch.isLoop && terminalIndex >= 0 && terminalIndex !== currentIndex) {
    return terminalIndex > currentIndex ? 1 : -1;
  }
  return tableSign(branch.key, direction);
};
