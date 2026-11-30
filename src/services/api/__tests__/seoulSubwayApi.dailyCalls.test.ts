// setup.ts mocks this module globally — test the real implementation.
jest.unmock('@/services/api/seoulSubwayApi');

// The module captures `fetch` at load time, so install the mock before requiring it.
process.env.EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY = 'TEST_KEY';
const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;

// eslint-disable-next-line @typescript-eslint/no-var-requires
const api = jest.requireActual('@/services/api/seoulSubwayApi') as typeof import('@/services/api/seoulSubwayApi');

describe('seoulSubwayApi daily call counter wiring', () => {
  it('counts realtime arrival requests that hit the network', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ realtimeArrivalList: [] }),
      text: async () => '',
    });
    const before = api.getDailyCallStats().byEndpoint.realtimeStationArrival ?? 0;
    await api.seoulSubwayApi.getRealtimeArrival('강남').catch(() => undefined);
    const after = api.getDailyCallStats().byEndpoint.realtimeStationArrival ?? 0;
    expect(mockFetch).toHaveBeenCalled();
    expect(after - before).toBe(mockFetch.mock.calls.length);
  });
});
