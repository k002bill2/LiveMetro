import type { RealtimeTrainCongestion } from '@/models/congestion';
import type { LineCongestionResult } from '@/services/api/seoulMetroCongestionApi';

/** App Train.id exactly as arrivalService builds it: "train_{btrainNo}_{statnId}". */
export const appTrainId = (btrainNo: string, statnId = '1007000760'): string =>
  `train_${btrainNo}_${statnId}`;

export const liveSnapshot = (trains: RealtimeTrainCongestion[]): LineCongestionResult => ({
  trains,
  source: 'live',
});

export const fallbackSnapshot = (trains: RealtimeTrainCongestion[]): LineCongestionResult => ({
  trains,
  source: 'fallback',
});
