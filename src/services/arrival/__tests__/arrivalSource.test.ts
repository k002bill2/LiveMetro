/**
 * getArrivalSource — default server, 'direct' (case/whitespace-insensitive) is the kill switch (contract v1.4).
 */
import { getArrivalSource } from '@/services/arrival/arrivalSource';

describe('getArrivalSource', () => {
  const ORIGINAL = process.env.EXPO_PUBLIC_ARRIVAL_SOURCE;
  afterEach(() => {
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = ORIGINAL;
  });

  it('defaults to server when unset', () => {
    delete process.env.EXPO_PUBLIC_ARRIVAL_SOURCE;
    expect(getArrivalSource()).toBe('server');
  });

  it.each(['server', '', 'SERVER', 'bogus'])('treats %p as server', (value) => {
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = value;
    expect(getArrivalSource()).toBe('server');
  });

  // #470 결정으로 정규화: 기존 'Direct' → server 단언을 뒤집는다(오타성 철자도 킬 스위치로 인정).
  it.each(['Direct', ' direct ', 'DIRECT\n'])('normalizes %p to direct', (value) => {
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = value;
    expect(getArrivalSource()).toBe('direct');
  });

  it('direct is the kill switch', () => {
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'direct';
    expect(getArrivalSource()).toBe('direct');
  });
});
