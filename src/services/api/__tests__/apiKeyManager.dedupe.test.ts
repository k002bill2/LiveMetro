import { ApiKeyManager } from '@/services/api/apiKeyManager';

describe('ApiKeyManager key dedupe', () => {
  it('registers duplicate keys (after trim) only once', () => {
    const m = new ApiKeyManager(['KEY_A', 'KEY_B', ' KEY_B ', 'KEY_B', '']);
    expect(m.keyCount).toBe(2);
    // round-robin must alternate between the two distinct keys only
    expect([m.getNextKey(), m.getNextKey(), m.getNextKey(), m.getNextKey()]).toEqual([
      'KEY_A',
      'KEY_B',
      'KEY_A',
      'KEY_B',
    ]);
    m.dispose();
  });
});
