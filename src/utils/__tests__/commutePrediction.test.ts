import { isCommutePredictionEnabled } from '@/utils/commutePrediction';
import type { SmartFeatures } from '@/models/user';

const userWith = (smartFeatures?: Partial<SmartFeatures>): Parameters<typeof isCommutePredictionEnabled>[0] =>
  ({ preferences: { commuteSchedule: { smartFeatures } } }) as Parameters<
    typeof isCommutePredictionEnabled
  >[0];

describe('isCommutePredictionEnabled', () => {
  it.each([
    ['로그아웃(null)', null],
    ['commuteSchedule 없음', { preferences: {} } as Parameters<typeof isCommutePredictionEnabled>[0]],
    ['smartFeatures 없음', userWith(undefined)],
    ['mlPredictionEnabled 없음', userWith({ autoAlternativeRoutes: false })],
    ['명시적 true', userWith({ mlPredictionEnabled: true })],
  ])('%s → 켜짐', (_label, user) => {
    expect(isCommutePredictionEnabled(user)).toBe(true);
  });

  it('명시적 false만 꺼짐', () => {
    expect(isCommutePredictionEnabled(userWith({ mlPredictionEnabled: false }))).toBe(false);
  });
});
