import { ReactionCounts, totalReactions } from '@/models/delayReport';

describe('totalReactions', () => {
  it('counts a missing kind as 0', () => {
    expect(totalReactions({ helped: 1 } as ReactionCounts)).toBe(1);
  });

  it('keeps negative counts as stored', () => {
    expect(totalReactions({ helped: -1, same: 3, recovered: 0, differ: 0 })).toBe(2);
  });
});
