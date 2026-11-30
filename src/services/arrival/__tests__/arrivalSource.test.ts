/**
 * getArrivalSource — default server, 'direct' is the only kill switch (contract v1.4).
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

  it.each(['server', '', 'SERVER', 'Direct'])('treats %p as server', (value) => {
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = value;
    expect(getArrivalSource()).toBe('server');
  });

  it('direct is the kill switch', () => {
    process.env.EXPO_PUBLIC_ARRIVAL_SOURCE = 'direct';
    expect(getArrivalSource()).toBe('direct');
  });
});
