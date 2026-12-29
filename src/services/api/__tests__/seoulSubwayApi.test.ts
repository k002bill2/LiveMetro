/**
 * Seoul Subway API Service Tests
 *
 * Note: This tests the actual implementation, not the mock from setup.ts
 * We need to reset modules and set env vars before importing the real module.
 */

// Set environment variable for API key BEFORE module import
process.env.EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY = 'test-api-key-1';
process.env.EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY_2 = 'test-api-key-2';
process.env.EXPO_PUBLIC_DATA_PORTAL_API_KEY = 'test-data-portal-key';

// Reset module registry BEFORE any imports
jest.resetModules();

// Unmock the seoulSubwayApi module to test actual implementation
jest.unmock('../seoulSubwayApi');

// Mock fetch globally - must be const since module captures reference at load time
const mockFetch = jest.fn();
global.fetch = mockFetch;

// Now require the actual module (after reset and unmock)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { seoulSubwayApi, RateLimiter, parseRecptnDtToMs, SeoulApiError, parseTrainType } = jest.requireActual('../seoulSubwayApi');

// Type for test use
interface SeoulRealtimeArrival {
  rowNum: string;
  selectedCount: string;
  totalCount: string;
  subwayId: string;
  updnLine: string;
  trainLineNm: string;
  subwayHeading: string;
  statnFid: string;
  statnTid: string;
  statnId: string;
  statnNm: string;
  trainCo: string;
  ordkey: string;
  subwayList: string;
  statnList: string;
  btrainSttus: string;
  barvlDt: string;
  btrainNo: string;
  bstatnId: string;
  bstatnNm: string;
  recptnDt: string;
  arvlMsg2: string;
  arvlMsg3: string;
  arvlCd: string;
}

// Increase timeout for retry delay tests (3 retries × 3s backoff = ~9s)
jest.setTimeout(30000);

describe('SeoulSubwayApiService', () => {
  beforeEach(() => {
    // mockReset clears calls + once-implementations (specificMockImpls)
    mockFetch.mockReset();
    // Clear rate limiter and in-flight requests to avoid cross-test contamination
    seoulSubwayApi.getRateLimiter().clear();
    seoulSubwayApi.clearInflightRequests();
    // Auth failures now disable a key for a long TTL — don't let one test's
    // INFO-100 starve the singleton's keys in later tests.
    seoulSubwayApi.resetKeyStates();
  });

  describe('getRealtimeArrival', () => {
    it('should return arrival data on successful API call', async () => {
      const mockData = {
        realtimeArrivalList: [
          {
            rowNum: '1',
            selectedCount: '1',
            totalCount: '10',
            subwayId: '1002',
            updnLine: '상행',
            trainLineNm: '2호선',
            subwayHeading: '시청',
            statnFid: '0221',
            statnTid: '0223',
            statnId: '0222',
            statnNm: '강남',
            trainCo: '',
            ordkey: '01',
            subwayList: '',
            statnList: '',
            btrainSttus: '일반',
            barvlDt: '',
            btrainNo: '2145',
            bstatnId: '0250',
            bstatnNm: '시청',
            recptnDt: '2024-01-01 12:00:00',
            arvlMsg2: '2분후[1번째전]',
            arvlMsg3: '홍대입구',
            arvlCd: '2',
          },
        ],
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockData),
      });

      const result = await seoulSubwayApi.getRealtimeArrival('강남');

      expect(result).toHaveLength(1);
      expect(result[0]?.statnNm).toBe('강남');
      expect(result[0]?.arvlMsg2).toBe('2분후[1번째전]');
    });

    it.each([
      ['오목교', '오목교(목동운동장앞)'],
      ['신정', '신정(은행정)'],
      ['군자', '군자(능동)'],
    ])('uses the Seoul realtime alias for %s station', async (inputName, apiName) => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({
          realtimeArrivalList: [
            {
              rowNum: '1',
              selectedCount: '1',
              totalCount: '1',
              subwayId: '1005',
              updnLine: '상행',
              trainLineNm: '방화행 - 목동방면',
              subwayHeading: '',
              statnFid: '',
              statnTid: '',
              statnId: '1005000521',
              statnNm: apiName,
              trainCo: '',
              ordkey: '01',
              subwayList: '',
              statnList: '',
              btrainSttus: '일반',
              barvlDt: '60',
              btrainNo: '5164',
              bstatnId: '',
              bstatnNm: '방화',
              recptnDt: '2026-06-27 23:01:00',
              arvlMsg2: `${apiName} 진입`,
              arvlMsg3: '',
              arvlCd: '0',
            },
          ],
        }),
      });

      const result = await seoulSubwayApi.getRealtimeArrival(inputName);

      expect(result).toHaveLength(1);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent(apiName)),
        expect.anything(),
      );
    });

    it('should return empty array when no arrival data', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ realtimeArrivalList: null }),
      });

      const result = await seoulSubwayApi.getRealtimeArrival('강남');

      expect(result).toEqual([]);
    });

    it('should throw SeoulApiError on API error response preserving errorCode', async () => {
      // PR #123 introduced SeoulApiError class - error responses are now
      // re-thrown directly instead of wrapped with the legacy generic message,
      // so callers can branch on errorCode/category. The outer catch only
      // wraps non-SeoulApiError throws.
      //
      // Single getRealtimeArrival call + try/catch to avoid retry-backoff
      // timeout: each rejects assertion would invoke a fresh call with the
      // mocked error response, triggering withRetry's backoff sequence twice
      // and exceeding Jest's 30s default.
      const mockError = {
        errorMessage: {
          status: 500,
          code: 'ERROR-300',
          message: 'Internal Server Error',
        },
      };

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockError),
      });

      let caught: unknown;
      try {
        await seoulSubwayApi.getRealtimeArrival('강남');
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(SeoulApiError);
      expect((caught as InstanceType<typeof SeoulApiError>).errorCode).toBe('ERROR-300');
    });

    it('returns [] for top-level INFO-200 (no trains right now, not an error)', async () => {
      // INFO-200 ("해당하는 데이터가 없습니다") is a NORMAL no-data signal —
      // the dataset has no realtime row for this station right now (out of
      // service hours, between dispatches, train turnaround, etc.). Earlier
      // PRs treated INFO-200 as an error, which routed it through
      // `categorizeSeoulApiError` → 'unknown' → `keyManager.reportError`, so
      // every off-hours call disabled an API key. Multiple keys went down in
      // sequence until the manager ran out (see colocated `getStationTimetable`
      // INFO-200 handling at the same file). Realtime arrival now matches that
      // behavior: empty array, no throw, no key penalty.
      const topLevelNoData = {
        status: 200,
        code: 'INFO-200',
        message: '해당하는 데이터가 없습니다.',
        link: '',
        developerMessage: '',
        total: 0,
      };

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(topLevelNoData),
      });

      const result = await seoulSubwayApi.getRealtimeArrival('신설동역');

      expect(result).toEqual([]);
    });

    it('should throw SeoulApiError on top-level auth error (invalid API key)', async () => {
      // An invalid/expired key also returns the top-level shape — code
      // INFO-100. Without explicit handling the app reports the key as
      // "successful" to the key manager and returns [], hiding the real auth
      // failure behind an empty arrival list.
      const authError = {
        status: 500,
        code: 'INFO-100',
        message: '인증키가 유효하지 않습니다.',
        link: '',
        developerMessage: '',
        total: 0,
      };

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(authError),
      });

      // The backup-key swap waits for the 30s per-station limiter.
      jest.useFakeTimers();
      let caught: unknown;
      try {
        const pending = seoulSubwayApi.getRealtimeArrival('강남').catch((err: unknown) => {
          caught = err;
        });
        await jest.runAllTimersAsync();
        await pending;
      } finally {
        jest.useRealTimers();
      }

      expect(caught).toBeInstanceOf(SeoulApiError);
      expect((caught as InstanceType<typeof SeoulApiError>).errorCode).toBe('INFO-100');
      expect((caught as InstanceType<typeof SeoulApiError>).category).toBe('auth');
    });

    it('should throw error on network failure after retries', async () => {
      // With retry logic, need to mock multiple failures (3 retries)
      mockFetch
        .mockRejectedValueOnce(new Error('Network error'))
        .mockRejectedValueOnce(new Error('Network error'))
        .mockRejectedValueOnce(new Error('Network error'));

      await expect(seoulSubwayApi.getRealtimeArrival('강남')).rejects.toThrow(
        '실시간 도착정보를 가져오는데 실패했습니다'
      );
    });

    it('should throw error on HTTP error status after retries', async () => {
      // Mock multiple HTTP errors for retry
      mockFetch
        .mockResolvedValueOnce({
          ok: false,
          status: 503,
          statusText: 'Service Unavailable',
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 503,
          statusText: 'Service Unavailable',
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 503,
          statusText: 'Service Unavailable',
        });

      await expect(seoulSubwayApi.getRealtimeArrival('강남')).rejects.toThrow(
        '실시간 도착정보를 가져오는데 실패했습니다'
      );
    });
  });

  describe('getRealtimePosition', () => {
    const buildPositionRow = (overrides: Partial<Record<string, string>> = {}) => ({
      subwayId: '1002',
      subwayNm: '2호선',
      statnId: '0205',
      statnNm: '동대문역사문화공원',
      trainNo: '2445',
      recptnDt: '2024-01-01 12:00:00',
      updnLine: '1',
      statnTid: '0211',
      statnTnm: '성수',
      trainSttus: '1',
      directAt: '0',
      lstcarAt: '0',
      ...overrides,
    });

    it('should return position rows on successful API call', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ realtimePositionList: [buildPositionRow()] }),
      });

      const result = await seoulSubwayApi.getRealtimePosition('2호선');

      expect(result).toHaveLength(1);
      expect(result[0]?.trainNo).toBe('2445');
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/json/realtimePosition/0/100/'),
        expect.anything()
      );
    });

    it('should return empty array when no position data', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ realtimePositionList: null }),
      });

      const result = await seoulSubwayApi.getRealtimePosition('2호선');

      expect(result).toEqual([]);
    });

    it('should treat INFO-200 (no running trains) as empty data, not an error', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({
          errorMessage: { status: 500, code: 'INFO-200', message: '해당하는 데이터가 없습니다.' },
        }),
      });

      const result = await seoulSubwayApi.getRealtimePosition('2호선');

      expect(result).toEqual([]);
    });

    it('should throw SeoulApiError on top-level error shape preserving errorCode', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ status: 500, code: 'ERROR-300', message: '필수 값 누락' }),
      });

      try {
        await seoulSubwayApi.getRealtimePosition('2호선');
        throw new Error('expected SeoulApiError');
      } catch (error) {
        expect(error).toBeInstanceOf(SeoulApiError);
        expect((error as InstanceType<typeof SeoulApiError>).errorCode).toBe('ERROR-300');
      }
    });

    it('should deduplicate concurrent requests for the same line', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ realtimePositionList: [buildPositionRow()] }),
      });

      const [a, b] = await Promise.all([
        seoulSubwayApi.getRealtimePosition('2호선'),
        seoulSubwayApi.getRealtimePosition('2호선'),
      ]);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(a).toEqual(b);
    });
  });

  describe('convertToTrainPosition', () => {
    const baseRow = {
      subwayId: '1002',
      subwayNm: '2호선',
      statnId: '0205',
      statnNm: '동대문역사문화공원',
      trainNo: '2445',
      recptnDt: '2024-01-01 12:00:00',
      updnLine: '1',
      statnTid: '0211',
      statnTnm: '성수역',
      trainSttus: '1',
      directAt: '1',
      lstcarAt: '1',
    };

    it('maps position code 0 → up and 1 → down (NOT Korean words)', () => {
      expect(seoulSubwayApi.convertToTrainPosition({ ...baseRow, updnLine: '0' }).direction).toBe('up');
      expect(seoulSubwayApi.convertToTrainPosition({ ...baseRow, updnLine: '1' }).direction).toBe('down');
    });

    it('maps trainSttus codes to status enum', () => {
      expect(seoulSubwayApi.convertToTrainPosition({ ...baseRow, trainSttus: '0' }).status).toBe('entering');
      expect(seoulSubwayApi.convertToTrainPosition({ ...baseRow, trainSttus: '1' }).status).toBe('arrived');
      expect(seoulSubwayApi.convertToTrainPosition({ ...baseRow, trainSttus: '2' }).status).toBe('departed');
      expect(seoulSubwayApi.convertToTrainPosition({ ...baseRow, trainSttus: '3' }).status).toBe('departed_prev');
      expect(seoulSubwayApi.convertToTrainPosition({ ...baseRow, trainSttus: '99' }).status).toBe('unknown');
    });

    it('normalizes station names and maps express/last-train flags', () => {
      const pos = seoulSubwayApi.convertToTrainPosition(baseRow);
      expect(pos.stationName).toBe('동대문역사문화공원');
      expect(pos.terminalName).toBe('성수'); // 역 suffix stripped
      expect(pos.isExpress).toBe(true);
      expect(pos.isLastTrain).toBe(true);
      expect(pos.receivedAt).not.toBeNull();
    });

    it('handles missing/empty fields defensively', () => {
      const pos = seoulSubwayApi.convertToTrainPosition({
        ...baseRow,
        trainNo: '',
        statnNm: '',
        statnTnm: '',
        directAt: '',
        lstcarAt: '',
        recptnDt: '',
      });
      expect(pos.trainNo).toBe('');
      expect(pos.stationName).toBe('');
      expect(pos.isExpress).toBe(false);
      expect(pos.isLastTrain).toBe(false);
      expect(pos.receivedAt).toBeNull();
    });
  });

  describe('getStationsByLine', () => {
    it('should return stations for a line on success', async () => {
      const mockData = {
        SearchInfoBySubwayNameService: {
          list_total_count: 2,
          RESULT: {
            CODE: 'INFO-000',
            MESSAGE: '정상 처리되었습니다.',
          },
          row: [
            {
              STATION_CD: '0222',
              STATION_NM: '강남',
              LINE_NUM: '02호선',
              FR_CODE: '222',
              XPOS: '127.0276',
              YPOS: '37.4979',
            },
            {
              STATION_CD: '0221',
              STATION_NM: '역삼',
              LINE_NUM: '02호선',
              FR_CODE: '221',
              XPOS: '127.0365',
              YPOS: '37.5007',
            },
          ],
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockData),
      });

      const result = await seoulSubwayApi.getStationsByLine('2');

      expect(result).toHaveLength(2);
      expect(result[0]?.STATION_NM).toBe('강남');
    });

    it('should throw error on API error response after retries', async () => {
      const mockError = {
        errorMessage: {
          status: 400,
          code: 'ERROR-100',
          message: 'Invalid parameter',
        },
      };

      // Mock 3 failures for retry exhaustion
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockError),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockError),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockError),
        });

      await expect(seoulSubwayApi.getStationsByLine('99')).rejects.toThrow(
        '역 정보를 가져오는데 실패했습니다'
      );
    });

    it('should throw error on non-success result code after retries', async () => {
      const mockData = {
        SearchInfoBySubwayNameService: {
          list_total_count: 0,
          RESULT: {
            CODE: 'INFO-200',
            MESSAGE: '해당하는 데이터가 없습니다.',
          },
          row: [],
        },
      };

      // Mock 3 failures for retry exhaustion
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockData),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockData),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockData),
        });

      await expect(seoulSubwayApi.getStationsByLine('99')).rejects.toThrow(
        '역 정보를 가져오는데 실패했습니다'
      );
    });

    it('should surface the error code from a top-level error response (auth/quota)', async () => {
      // Seoul API returns auth/quota failures in the top-level
      // { status, code, message } shape — no errorMessage wrapper, no
      // SearchInfoBySubwayNameService. The legacy `RESULT.CODE` check then
      // threw a useless "API Error: undefined" without informing the key
      // manager. The real code must survive into the thrown error.
      const topLevelError = {
        status: 500,
        code: 'INFO-100',
        message: '인증키가 유효하지 않습니다.',
        link: '',
        developerMessage: '',
        total: 0,
      };

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(topLevelError),
      });

      await expect(seoulSubwayApi.getStationsByLine('2')).rejects.toThrow('INFO-100');
    });
  });

  describe('getAllStations', () => {
    it('should return unique stations from all lines', async () => {
      const line2Stations = {
        SearchInfoBySubwayNameService: {
          list_total_count: 1,
          RESULT: { CODE: 'INFO-000', MESSAGE: 'OK' },
          row: [{ STATION_CD: '0222', STATION_NM: '강남', LINE_NUM: '02호선', FR_CODE: '222', XPOS: '127', YPOS: '37' }],
        },
      };

      const line3Stations = {
        SearchInfoBySubwayNameService: {
          list_total_count: 1,
          RESULT: { CODE: 'INFO-000', MESSAGE: 'OK' },
          row: [{ STATION_CD: '0333', STATION_NM: '교대', LINE_NUM: '03호선', FR_CODE: '333', XPOS: '127', YPOS: '37' }],
        },
      };

      // Mock for all 9 lines (some will return same data for simplicity)
      for (let i = 0; i < 9; i++) {
        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(i % 2 === 0 ? line2Stations : line3Stations),
        });
      }

      const result = await seoulSubwayApi.getAllStations();

      // Should have unique stations only
      expect(result.length).toBeGreaterThan(0);
    });

    it('should handle partial failures gracefully', async () => {
      const successResponse = {
        SearchInfoBySubwayNameService: {
          list_total_count: 1,
          RESULT: { CODE: 'INFO-000', MESSAGE: 'OK' },
          row: [{ STATION_CD: '0222', STATION_NM: '강남', LINE_NUM: '02호선', FR_CODE: '222', XPOS: '127', YPOS: '37' }],
        },
      };

      // With retry logic, failures will be retried 3 times
      // For lines 0, 3, 6 (i % 3 === 0), mock 3 failures each
      // For other lines, mock success
      for (let i = 0; i < 9; i++) {
        if (i % 3 === 0) {
          // Mock 3 failures for retry exhaustion
          mockFetch
            .mockRejectedValueOnce(new Error('Network error'))
            .mockRejectedValueOnce(new Error('Network error'))
            .mockRejectedValueOnce(new Error('Network error'));
        } else {
          mockFetch.mockResolvedValueOnce({
            ok: true,
            json: () => Promise.resolve(successResponse),
          });
        }
      }

      // Should not throw, just log warnings
      const result = await seoulSubwayApi.getAllStations();
      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe('checkServiceStatus', () => {
    it('should return true when API is available', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ realtimeArrivalList: [] }),
      });

      const result = await seoulSubwayApi.checkServiceStatus();

      expect(result).toBe(true);
    });

    it('should return false when API is unavailable', async () => {
      // Mock 3 failures for retry exhaustion
      mockFetch
        .mockRejectedValueOnce(new Error('Network error'))
        .mockRejectedValueOnce(new Error('Network error'))
        .mockRejectedValueOnce(new Error('Network error'));

      const result = await seoulSubwayApi.checkServiceStatus();

      expect(result).toBe(false);
    });
  });

  describe('getStationTimetable', () => {
    it('should return timetable data on success', async () => {
      const mockData = {
        SearchSTNTimeTableByIDService: {
          list_total_count: 2,
          RESULT: { CODE: 'INFO-000', MESSAGE: 'OK' },
          row: [
            {
              STATION_CD: '0222',
              STATION_NM: '강남',
              TRAIN_NO: '2101',
              ARRIVETIME: '05:30:00',
              LEFTTIME: '05:30:30',
              ORIGINSTATION: '0211',
              DESTSTATION: '0201',
              SUBWAYSNAME: '성수',
              SUBWAYENAME: '시청',
              WEEK_TAG: '1',
              INOUT_TAG: '1',
              FL_FLAG: '',
            },
          ],
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockData),
      });

      const result = await seoulSubwayApi.getStationTimetable('0222', '1', '1');

      expect(result).toHaveLength(1);
      expect(result[0]?.ARRIVETIME).toBe('05:30:00');
    });

    it('requests the API maximum of 1000 rows so busy stations (성수 591행) are not truncated', async () => {
      const mockData = {
        SearchSTNTimeTableByIDService: {
          list_total_count: 0,
          RESULT: { CODE: 'INFO-000', MESSAGE: 'OK' },
          row: [],
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockData),
      });

      await seoulSubwayApi.getStationTimetable('0222', '1', '1');

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/SearchSTNTimeTableByIDService/1/1000/0222/1/1/'),
        expect.any(Object)
      );
    });

    it('should return empty array for INFO-200 (no data)', async () => {
      const mockData = {
        SearchSTNTimeTableByIDService: {
          list_total_count: 0,
          RESULT: { CODE: 'INFO-200', MESSAGE: '해당하는 데이터가 없습니다.' },
          row: [],
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockData),
      });

      const result = await seoulSubwayApi.getStationTimetable('9999', '1', '1');

      expect(result).toEqual([]);
    });

    it('should throw error on other error codes after retries', async () => {
      const mockData = {
        SearchSTNTimeTableByIDService: {
          list_total_count: 0,
          RESULT: { CODE: 'ERROR-500', MESSAGE: 'Server Error' },
          row: [],
        },
      };

      // Mock 3 failures for retry exhaustion
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockData),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockData),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockData),
        });

      await expect(seoulSubwayApi.getStationTimetable('0222', '1', '1')).rejects.toThrow(
        '시간표 정보를 가져오는데 실패했습니다'
      );
    });

    it('should throw on a top-level gateway error (invalid key) instead of returning []', async () => {
      // When the timetable gateway rejects the request (invalid key, quota)
      // the body has no SearchSTNTimeTableByIDService wrapper — only a
      // top-level { RESULT: { CODE, MESSAGE } }. Swallowing that as [] both
      // hides the cause and falsely reports the key as healthy.
      const gatewayError = {
        RESULT: { CODE: 'INFO-100', MESSAGE: '인증키가 유효하지 않습니다.' },
      };

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(gatewayError),
      });

      await expect(seoulSubwayApi.getStationTimetable('0222', '1', '1')).rejects.toThrow(
        'INFO-100'
      );
    });

    it('returns [] for a top-level INFO-200 (genuine no-data, not a gateway error)', async () => {
      // A top-level { RESULT: { CODE: 'INFO-200' } } means the query matched
      // no timetable — a valid empty result, not an error. It must stay [].
      const noData = {
        RESULT: { CODE: 'INFO-200', MESSAGE: '해당하는 데이터가 없습니다.' },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(noData),
      });

      const result = await seoulSubwayApi.getStationTimetable('9999', '1', '1');
      expect(result).toEqual([]);
    });
  });

  describe('request deduplication', () => {
    it('should deduplicate concurrent requests for same station', async () => {
      const mockData = {
        realtimeArrivalList: [
          {
            rowNum: '1', selectedCount: '1', totalCount: '1',
            subwayId: '1002', updnLine: '상행', trainLineNm: '2호선',
            subwayHeading: '시청', statnFid: '0221', statnTid: '0223',
            statnId: '0222', statnNm: '강남', trainCo: '', ordkey: '01',
            subwayList: '', statnList: '', btrainSttus: '일반', barvlDt: '',
            btrainNo: '2145', bstatnId: '0250', bstatnNm: '시청',
            recptnDt: '2024-01-01 12:00:00', arvlMsg2: '2분후', arvlMsg3: '', arvlCd: '2',
          },
        ],
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockData),
      });

      // Fire two concurrent requests for the same station
      const [result1, result2] = await Promise.all([
        seoulSubwayApi.getRealtimeArrival('강남'),
        seoulSubwayApi.getRealtimeArrival('강남'),
      ]);

      // Both should return same data
      expect(result1).toEqual(result2);
      // fetch should only be called once (deduplication)
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('should make new request after previous one completes', async () => {
      const mockData = {
        realtimeArrivalList: [],
      };

      mockFetch
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockData) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockData) });

      // First request
      await seoulSubwayApi.getRealtimeArrival('역삼');
      // Clear rate limiter between sequential calls to same station
      seoulSubwayApi.getRateLimiter().clear();
      // Second request (after first completes)
      await seoulSubwayApi.getRealtimeArrival('역삼');

      // Two separate fetches
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('should not deduplicate requests for different stations', async () => {
      const mockData = { realtimeArrivalList: [] };

      mockFetch
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockData) })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockData) });

      await Promise.all([
        seoulSubwayApi.getRealtimeArrival('강남'),
        seoulSubwayApi.getRealtimeArrival('역삼'),
      ]);

      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('convertToAppTrain', () => {
    // Real 2026-10-04 선릉 response: the 수인분당(1075) rows carry barvlDt '0'
    // while arvlCd/arvlMsg2 say the train is still a station (or more) away.
    // '0' there means "remaining seconds unknown", not "arriving now".
    describe("barvlDt '0' (remaining time unknown)", () => {
      const row = (overrides: Partial<SeoulRealtimeArrival>): SeoulRealtimeArrival => ({
        rowNum: '1', selectedCount: '1', totalCount: '8',
        subwayId: '1075', updnLine: '상행', trainLineNm: '왕십리행 - 한티방면',
        subwayHeading: '', statnFid: '', statnTid: '', statnId: '1075075220', statnNm: '선릉',
        trainCo: '', ordkey: '01', subwayList: '', statnList: '', btrainSttus: '일반',
        barvlDt: '0', btrainNo: '6101', bstatnId: '', bstatnNm: '왕십리',
        recptnDt: '', arvlMsg2: '', arvlMsg3: '', arvlCd: '',
        ...overrides,
      });

      it('falls through to arvlCd for a previous-station entry (전역 진입)', () => {
        const result = seoulSubwayApi.convertToAppTrain(row({ arvlCd: '4', arvlMsg2: '전역 진입' }));
        expect(result.arrivalTime).toBe(180);
      });

      it('treats a far-away running train (arvlCd 99) as unknown, not 0s', () => {
        const result = seoulSubwayApi.convertToAppTrain(row({ arvlCd: '99', arvlMsg2: '[6]번째 전역 (수서)' }));
        expect(result.arrivalTime).toBeNull();
      });

      it('still reports 0s when the train has actually arrived (arvlCd 1)', () => {
        const result = seoulSubwayApi.convertToAppTrain(row({ arvlCd: '1', arvlMsg2: '선릉 도착' }));
        expect(result.arrivalTime).toBe(0);
      });

      it('uses the message text when it carries minutes', () => {
        const result = seoulSubwayApi.convertToAppTrain(row({ arvlCd: '99', arvlMsg2: '5분 후' }));
        expect(result.arrivalTime).toBe(300);
      });
    });

    it('should convert Seoul API data to app format with minutes', () => {
      // arvlCd left empty: this fixture exercises the "X분후" text-fallback
      // path. Real API responses never combine "3분후" text with arvlCd='2'
      // (당역 출발) — the prior fixture had that contradictory pairing as
      // noise that only passed because text fallback ran before arvlCd.
      const seoulData: SeoulRealtimeArrival = {
        rowNum: '1',
        selectedCount: '1',
        totalCount: '10',
        subwayId: '1002',
        updnLine: '상행',
        trainLineNm: '2호선',
        subwayHeading: '시청',
        statnFid: '0221',
        statnTid: '0223',
        statnId: '0222',
        statnNm: '강남',
        trainCo: '',
        ordkey: '01',
        subwayList: '',
        statnList: '',
        btrainSttus: '일반',
        barvlDt: '',
        btrainNo: '2145',
        bstatnId: '0250',
        bstatnNm: '시청',
        recptnDt: '2024-01-01 12:00:00',
        arvlMsg2: '3분후[2번째전]',
        arvlMsg3: '홍대입구',
        arvlCd: '',
      };

      const result = seoulSubwayApi.convertToAppTrain(seoulData);

      expect(result.lineId).toBe('1002');
      expect(result.stationName).toBe('강남');
      expect(result.direction).toBe('up');
      expect(result.arrivalTime).toBe(180); // 3 minutes = 180 seconds
      expect(result.trainNumber).toBe('2145');
      expect(result.destinationStation).toBe('시청');
    });

    it('should handle "곧 도착" message', () => {
      const seoulData: SeoulRealtimeArrival = {
        rowNum: '1',
        selectedCount: '1',
        totalCount: '10',
        subwayId: '1002',
        updnLine: '하행',
        trainLineNm: '2호선',
        subwayHeading: '강남',
        statnFid: '0221',
        statnTid: '0223',
        statnId: '0222',
        statnNm: '강남',
        trainCo: '',
        ordkey: '01',
        subwayList: '',
        statnList: '',
        btrainSttus: '일반',
        barvlDt: '',
        btrainNo: '2146',
        bstatnId: '0201',
        bstatnNm: '성수',
        recptnDt: '2024-01-01 12:00:00',
        arvlMsg2: '곧 도착[0번째전]',
        arvlMsg3: '역삼',
        arvlCd: '0',
      };

      const result = seoulSubwayApi.convertToAppTrain(seoulData);

      expect(result.direction).toBe('down');
      expect(result.arrivalTime).toBe(30); // "곧 도착" = 30 seconds
    });

    it('should handle "진입" message', () => {
      const seoulData: SeoulRealtimeArrival = {
        rowNum: '1',
        selectedCount: '1',
        totalCount: '10',
        subwayId: '1002',
        updnLine: '상행',
        trainLineNm: '2호선',
        subwayHeading: '시청',
        statnFid: '0221',
        statnTid: '0223',
        statnId: '0222',
        statnNm: '강남',
        trainCo: '',
        ordkey: '01',
        subwayList: '',
        statnList: '',
        btrainSttus: '일반',
        barvlDt: '',
        btrainNo: '2147',
        bstatnId: '0250',
        bstatnNm: '시청',
        recptnDt: '2024-01-01 12:00:00',
        arvlMsg2: '강남 진입',
        arvlMsg3: '',
        arvlCd: '1',
      };

      const result = seoulSubwayApi.convertToAppTrain(seoulData);

      expect(result.arrivalTime).toBe(30); // "진입" = 30 seconds
    });

    it('should handle empty arrival message', () => {
      const seoulData: SeoulRealtimeArrival = {
        rowNum: '1',
        selectedCount: '1',
        totalCount: '10',
        subwayId: '1002',
        updnLine: '상행',
        trainLineNm: '2호선',
        subwayHeading: '시청',
        statnFid: '0221',
        statnTid: '0223',
        statnId: '0222',
        statnNm: '강남',
        trainCo: '',
        ordkey: '01',
        subwayList: '',
        statnList: '',
        btrainSttus: '일반',
        barvlDt: '',
        btrainNo: '',
        bstatnId: '',
        bstatnNm: '',
        recptnDt: '',
        arvlMsg2: '',
        arvlMsg3: '',
        arvlCd: '',
      };

      const result = seoulSubwayApi.convertToAppTrain(seoulData);

      expect(result.arrivalTime).toBeNull();
      expect(result.trainNumber).toBe('');
      expect(result.destinationStation).toBe('시청'); // Falls back to subwayHeading
    });

    // Regression: arvlCd is the authoritative signal for departure/前驛 states.
    // Text-only matches must not override the code semantics — a departed
    // train (arvlCd='2') was previously rendered as "도착" (0s).
    it('should filter departed trains (arvlCd 2) regardless of message text', () => {
      const seoulData: SeoulRealtimeArrival = {
        rowNum: '1', selectedCount: '1', totalCount: '10',
        subwayId: '1002', updnLine: '상행', trainLineNm: '2호선',
        subwayHeading: '시청', statnFid: '0221', statnTid: '0223',
        statnId: '0222', statnNm: '강남', trainCo: '', ordkey: '01',
        subwayList: '', statnList: '', btrainSttus: '일반',
        barvlDt: '',
        btrainNo: '2150', bstatnId: '0250', bstatnNm: '시청',
        recptnDt: '2024-01-01 12:00:00',
        arvlMsg2: '당역출발',
        arvlMsg3: '',
        arvlCd: '2',
      };

      const result = seoulSubwayApi.convertToAppTrain(seoulData);

      expect(result.arrivalTime).toBeNull();
    });

    it('should map 전역출발 (arvlCd 3) to ~120 seconds', () => {
      const seoulData: SeoulRealtimeArrival = {
        rowNum: '1', selectedCount: '1', totalCount: '10',
        subwayId: '1002', updnLine: '상행', trainLineNm: '2호선',
        subwayHeading: '시청', statnFid: '0221', statnTid: '0223',
        statnId: '0222', statnNm: '강남', trainCo: '', ordkey: '01',
        subwayList: '', statnList: '', btrainSttus: '일반',
        barvlDt: '',
        btrainNo: '2151', bstatnId: '0250', bstatnNm: '시청',
        recptnDt: '2024-01-01 12:00:00',
        arvlMsg2: '전역출발',
        arvlMsg3: '',
        arvlCd: '3',
      };

      const result = seoulSubwayApi.convertToAppTrain(seoulData);

      expect(result.arrivalTime).toBe(120);
    });

    it('strips trailing "역" from statnNm and bstatnNm to prevent double-suffix', () => {
      const seoulData: SeoulRealtimeArrival = {
        rowNum: '1', selectedCount: '1', totalCount: '10',
        subwayId: '1002', updnLine: '상행', trainLineNm: '2호선',
        subwayHeading: '시청', statnFid: '0221', statnTid: '0223',
        statnId: '0222',
        statnNm: '강남역',
        trainCo: '', ordkey: '01',
        subwayList: '', statnList: '', btrainSttus: '일반',
        barvlDt: '',
        btrainNo: '2160',
        bstatnId: '0250',
        bstatnNm: '시청역',
        recptnDt: '2024-01-01 12:00:00',
        arvlMsg2: '3분후',
        arvlMsg3: '',
        arvlCd: '',
      };

      const result = seoulSubwayApi.convertToAppTrain(seoulData);

      expect(result.stationName).toBe('강남');
      expect(result.destinationStation).toBe('시청');
    });

    it('leaves already-suffix-less names unchanged', () => {
      const seoulData: SeoulRealtimeArrival = {
        rowNum: '1', selectedCount: '1', totalCount: '10',
        subwayId: '1002', updnLine: '상행', trainLineNm: '2호선',
        subwayHeading: '시청', statnFid: '0221', statnTid: '0223',
        statnId: '0222',
        statnNm: '강남',
        trainCo: '', ordkey: '01',
        subwayList: '', statnList: '', btrainSttus: '일반',
        barvlDt: '',
        btrainNo: '2161',
        bstatnId: '0250',
        bstatnNm: '시청',
        recptnDt: '2024-01-01 12:00:00',
        arvlMsg2: '3분후',
        arvlMsg3: '',
        arvlCd: '',
      };

      const result = seoulSubwayApi.convertToAppTrain(seoulData);

      expect(result.stationName).toBe('강남');
      expect(result.destinationStation).toBe('시청');
    });

    it('should map 전역진입 (arvlCd 4) to ~180 seconds (not confused with 당역진입)', () => {
      const seoulData: SeoulRealtimeArrival = {
        rowNum: '1', selectedCount: '1', totalCount: '10',
        subwayId: '1002', updnLine: '상행', trainLineNm: '2호선',
        subwayHeading: '시청', statnFid: '0221', statnTid: '0223',
        statnId: '0222', statnNm: '강남', trainCo: '', ordkey: '01',
        subwayList: '', statnList: '', btrainSttus: '일반',
        barvlDt: '',
        btrainNo: '2152', bstatnId: '0250', bstatnNm: '시청',
        recptnDt: '2024-01-01 12:00:00',
        arvlMsg2: '전역진입',
        arvlMsg3: '',
        arvlCd: '4',
      };

      const result = seoulSubwayApi.convertToAppTrain(seoulData);

      expect(result.arrivalTime).toBe(180);
    });

    // GAP_REPORT item #1: arvlCd 99 (운행중) — guide-mandated 7th code, was
    // missing from prior implementation. Treat as null (no countdown) since
    // "운행중" is a plain operating state without imminent-arrival info.
    it('should map 운행중 (arvlCd 99) to null (no countdown, no imminent info)', () => {
      const seoulData: SeoulRealtimeArrival = {
        rowNum: '1', selectedCount: '1', totalCount: '10',
        subwayId: '1002', updnLine: '상행', trainLineNm: '2호선',
        subwayHeading: '시청', statnFid: '0221', statnTid: '0223',
        statnId: '0222', statnNm: '강남', trainCo: '', ordkey: '01',
        subwayList: '', statnList: '', btrainSttus: '일반',
        barvlDt: '',
        btrainNo: '2152', bstatnId: '0250', bstatnNm: '시청',
        recptnDt: '2024-01-01 12:00:00',
        arvlMsg2: '운행중',
        arvlMsg3: '',
        arvlCd: '99',
      };

      const result = seoulSubwayApi.convertToAppTrain(seoulData);

      expect(result.arrivalTime).toBeNull();
    });

    // Phase B.3 (sprightly-hugging-snail plan, GAP_REPORT.md item #2):
    // recptnDt latency compensation — subtract elapsed seconds between server
    // response generation and client render so displayed arrivalTime reflects
    // real-world remaining time. Guide (2026-05-16) mandates this for accuracy.
    describe('recptnDt latency compensation', () => {
      let nowSpy: jest.SpyInstance;

      const baseFixture = (overrides: Partial<SeoulRealtimeArrival> = {}): SeoulRealtimeArrival => ({
        rowNum: '1', selectedCount: '1', totalCount: '1', subwayId: '1002',
        updnLine: '상행', trainLineNm: '강남', subwayHeading: '강남',
        statnFid: '', statnTid: '', statnId: '0220', statnNm: '선릉',
        trainCo: '', ordkey: '', subwayList: '', statnList: '',
        btrainSttus: '일반', barvlDt: '180', btrainNo: '1234',
        bstatnId: '', bstatnNm: '강남',
        recptnDt: '2026-05-17 12:00:00',
        arvlMsg2: '', arvlMsg3: '', arvlCd: '',
        ...overrides,
      });

      afterEach(() => {
        nowSpy?.mockRestore();
      });

      it('subtracts elapsed seconds from arrivalTime when recptnDt is in the past', () => {
        // recptnDt = 12:00:00 KST, now = 12:00:05 KST → 5s elapsed
        // barvlDt 180s → corrected to 175s.
        const recptnMs = Date.parse('2026-05-17T12:00:00+09:00');
        nowSpy = jest.spyOn(Date, 'now').mockReturnValue(recptnMs + 5000);

        const result = seoulSubwayApi.convertToAppTrain(baseFixture());

        expect(result.arrivalTime).toBe(175);
      });

      it('clips arrivalTime to 0 when elapsed exceeds arrivalTime', () => {
        // barvlDt 30s but 60s elapsed → corrected to 0 (train passed).
        const recptnMs = Date.parse('2026-05-17T12:00:00+09:00');
        nowSpy = jest.spyOn(Date, 'now').mockReturnValue(recptnMs + 60_000);

        const result = seoulSubwayApi.convertToAppTrain(
          baseFixture({ barvlDt: '30' }),
        );

        expect(result.arrivalTime).toBe(0);
      });

      it('skips correction when recptnDt is empty (legacy fixture)', () => {
        const result = seoulSubwayApi.convertToAppTrain(
          baseFixture({ recptnDt: '', barvlDt: '120' }),
        );

        expect(result.arrivalTime).toBe(120);
      });

      it('skips correction when recptnDt is unparseable', () => {
        const result = seoulSubwayApi.convertToAppTrain(
          baseFixture({ recptnDt: 'not-a-date', barvlDt: '90' }),
        );

        expect(result.arrivalTime).toBe(90);
      });

      it('skips correction when clock skew puts recptnDt in the future', () => {
        // recptnDt 12:00:00, now 11:59:55 → elapsed = -5s → skip (no inflate).
        const recptnMs = Date.parse('2026-05-17T12:00:00+09:00');
        nowSpy = jest.spyOn(Date, 'now').mockReturnValue(recptnMs - 5_000);

        const result = seoulSubwayApi.convertToAppTrain(
          baseFixture({ barvlDt: '120' }),
        );

        expect(result.arrivalTime).toBe(120);
      });

      it('skips correction when elapsed exceeds 600s safety cap (stale fixture)', () => {
        // 700s elapsed > RECPTN_DT_MAX_AGE_SECONDS (600) → skip.
        const recptnMs = Date.parse('2026-05-17T12:00:00+09:00');
        nowSpy = jest.spyOn(Date, 'now').mockReturnValue(recptnMs + 700_000);

        const result = seoulSubwayApi.convertToAppTrain(
          baseFixture({ barvlDt: '180' }),
        );

        expect(result.arrivalTime).toBe(180);
      });

      it('skips correction when arrivalTime is null (arvlCd 2 departed)', () => {
        const recptnMs = Date.parse('2026-05-17T12:00:00+09:00');
        nowSpy = jest.spyOn(Date, 'now').mockReturnValue(recptnMs + 10_000);

        const result = seoulSubwayApi.convertToAppTrain(
          baseFixture({ barvlDt: '', arvlCd: '2' }),
        );

        expect(result.arrivalTime).toBeNull();
      });

      it('handles compact YYYYMMDDHHMMSS format', () => {
        const recptnMs = Date.parse('2026-05-17T12:00:00+09:00');
        nowSpy = jest.spyOn(Date, 'now').mockReturnValue(recptnMs + 10_000);

        const result = seoulSubwayApi.convertToAppTrain(
          baseFixture({ recptnDt: '20260517120000', barvlDt: '180' }),
        );

        expect(result.arrivalTime).toBe(170);
      });
    });
  });

  describe('parseRecptnDtToMs', () => {
    it('parses YYYY-MM-DD HH:MM:SS (space-separated) as KST', () => {
      const ms = parseRecptnDtToMs('2026-05-17 12:00:00');

      expect(ms).toBe(Date.parse('2026-05-17T12:00:00+09:00'));
    });

    it('parses YYYYMMDDHHMMSS (compact) as KST', () => {
      const ms = parseRecptnDtToMs('20260517120000');

      expect(ms).toBe(Date.parse('2026-05-17T12:00:00+09:00'));
    });

    it('returns null for empty string', () => {
      expect(parseRecptnDtToMs('')).toBeNull();
    });

    it('returns null for unrecognized format (slash separator)', () => {
      expect(parseRecptnDtToMs('2026/05/17 12:00:00')).toBeNull();
    });

    it('returns null for unrecognized format (ISO T separator without offset)', () => {
      expect(parseRecptnDtToMs('2026-05-17T12:00:00')).toBeNull();
    });

    it('returns null for non-date string', () => {
      expect(parseRecptnDtToMs('not-a-date')).toBeNull();
    });

    it('treats input as KST regardless of test runner TZ', () => {
      // KST 2026-01-01 00:00:00 == UTC 2025-12-31 15:00:00.
      // Memory: [TZ-naive Date.getHours CI 회귀] — explicit +09:00 prevents
      // local-TZ parsing drift across jest TZ=Asia/Seoul vs CI UTC.
      const ms = parseRecptnDtToMs('2026-01-01 00:00:00');
      expect(new Date(ms!).toISOString()).toBe('2025-12-31T15:00:00.000Z');
    });
  });

  // GAP_REPORT item #6: error code categorization — ERROR-500/501 + ERROR-336 +
  // 등 (etc.) per the guide. SeoulApiError preserves errorCode and category
  // so UI callers can branch (transient → cached fallback, auth → key swap).
  describe('SeoulApiError categorization', () => {
    it('categorizes ERROR-500 / ERROR-501 / ERROR-334 / ERROR-337 / INFO-300 as quota (retryable)', () => {
      for (const code of ['ERROR-500', 'ERROR-501', 'ERROR-334', 'ERROR-337', 'INFO-300']) {
        const err = new SeoulApiError(code, 'sample');
        expect(err.category).toBe('quota');
        expect(err.retryable).toBe(true);
      }
    });

    it('categorizes ERROR-335 / ERROR-336 as transient (retryable, no key rotation)', () => {
      for (const code of ['ERROR-335', 'ERROR-336']) {
        const err = new SeoulApiError(code, 'sample');
        expect(err.category).toBe('transient');
        expect(err.retryable).toBe(true);
      }
    });

    it('categorizes INFO-100 / ERROR-331 / ERROR-332 as auth (NOT retryable)', () => {
      for (const code of ['INFO-100', 'ERROR-331', 'ERROR-332']) {
        const err = new SeoulApiError(code, 'sample');
        expect(err.category).toBe('auth');
        expect(err.retryable).toBe(false);
      }
    });

    it('categorizes INFO-200 as no-data (NOT an error, NOT retryable)', () => {
      // INFO-200 = "해당하는 데이터가 없습니다" is a normal empty-result
      // signal. It must NOT route through key-error handling — see colocated
      // realtime / timetable INFO-200 handling.
      const err = new SeoulApiError('INFO-200', '해당하는 데이터가 없습니다.');
      expect(err.category).toBe('no-data');
      expect(err.retryable).toBe(false);
    });

    it('categorizes ERROR-300 / ERROR-301 / ERROR-310 / ERROR-333 as client (NOT retryable)', () => {
      for (const code of ['ERROR-300', 'ERROR-301', 'ERROR-310', 'ERROR-333']) {
        const err = new SeoulApiError(code, 'sample');
        expect(err.category).toBe('client');
        expect(err.retryable).toBe(false);
      }
    });

    it('falls back to "unknown" for unmapped codes', () => {
      const err = new SeoulApiError('ERROR-999', 'novel');
      expect(err.category).toBe('unknown');
      expect(err.retryable).toBe(false);
    });

    it('exposes errorCode property and human-readable message', () => {
      const err = new SeoulApiError('ERROR-336', 'Dispatcher unavailable');
      expect(err.errorCode).toBe('ERROR-336');
      expect(err.message).toContain('ERROR-336');
      expect(err.message).toContain('Dispatcher unavailable');
      expect(err.name).toBe('SeoulApiError');
    });

    it('is an instanceof Error (catchable as generic Error)', () => {
      const err = new SeoulApiError('ERROR-500', 'overload');
      expect(err).toBeInstanceOf(Error);
      expect(err).toBeInstanceOf(SeoulApiError);
    });
  });

  // GAP_REPORT item #8: btrainSttus normalization. UI can branch on the
  // normalized enum (normal / express / rapid) instead of regex'ing Korean
  // strings at every render site.
  describe('parseTrainType', () => {
    it('returns "normal" for "일반"', () => {
      expect(parseTrainType('일반')).toBe('normal');
    });

    it('returns "express" for "급행"', () => {
      expect(parseTrainType('급행')).toBe('express');
    });

    it('returns "rapid" for "특급"', () => {
      expect(parseTrainType('특급')).toBe('rapid');
    });

    it('returns "rapid" for "ITX" variants (ITX-청춘, ITX 청춘)', () => {
      expect(parseTrainType('ITX-청춘')).toBe('rapid');
      expect(parseTrainType('ITX 청춘')).toBe('rapid');
    });

    it('returns "rapid" for "직통" (공항철도 직통)', () => {
      expect(parseTrainType('직통')).toBe('rapid');
    });

    it('returns "normal" for empty string (safe fallback)', () => {
      expect(parseTrainType('')).toBe('normal');
    });

    it('returns "normal" for unknown string (safe fallback)', () => {
      expect(parseTrainType('미정의값')).toBe('normal');
    });

    it('trims whitespace before classification', () => {
      expect(parseTrainType('  급행  ')).toBe('express');
    });
  });

  describe('convertToAppTrain — trainType field', () => {
    const baseFixture = (overrides: Partial<SeoulRealtimeArrival> = {}): SeoulRealtimeArrival => ({
      rowNum: '1', selectedCount: '1', totalCount: '1', subwayId: '1009',
      updnLine: '하행', trainLineNm: '김포공항', subwayHeading: '김포공항',
      statnFid: '', statnTid: '', statnId: '0901', statnNm: '강남',
      trainCo: '', ordkey: '', subwayList: '', statnList: '',
      btrainSttus: '일반', barvlDt: '', btrainNo: '9001',
      bstatnId: '', bstatnNm: '김포공항',
      recptnDt: '',
      arvlMsg2: '', arvlMsg3: '', arvlCd: '0',
      ...overrides,
    });

    it('exposes trainType="normal" by default (일반)', () => {
      const result = seoulSubwayApi.convertToAppTrain(baseFixture());
      expect(result.trainType).toBe('normal');
    });

    it('exposes trainType="express" when btrainSttus is "급행" (9호선 express)', () => {
      const result = seoulSubwayApi.convertToAppTrain(baseFixture({ btrainSttus: '급행' }));
      expect(result.trainType).toBe('express');
    });

    it('exposes trainType="rapid" when btrainSttus is "특급" or "ITX"', () => {
      expect(seoulSubwayApi.convertToAppTrain(baseFixture({ btrainSttus: '특급' })).trainType).toBe('rapid');
      expect(seoulSubwayApi.convertToAppTrain(baseFixture({ btrainSttus: 'ITX-청춘' })).trainType).toBe('rapid');
    });

    it('falls back to "normal" when btrainSttus is empty', () => {
      const result = seoulSubwayApi.convertToAppTrain(baseFixture({ btrainSttus: '' }));
      expect(result.trainType).toBe('normal');
    });
  });

  describe('fetchWithTimeout', () => {
    it('should handle AbortError correctly after retries', async () => {
      // Simulate abort error (timeout) - needs 3 failures for retry exhaustion
      const abortError = new Error('Aborted');
      abortError.name = 'AbortError';
      mockFetch
        .mockRejectedValueOnce(abortError)
        .mockRejectedValueOnce(abortError)
        .mockRejectedValueOnce(abortError);

      await expect(seoulSubwayApi.getRealtimeArrival('강남')).rejects.toThrow(
        '실시간 도착정보를 가져오는데 실패했습니다'
      );
    });
  });

  describe('RateLimiter', () => {
    it('should throttle requests within minimum interval', async () => {
      const rateLimiter = new RateLimiter(100); // 100ms for testing

      // First request should not wait
      const waited1 = await rateLimiter.throttle('test');
      expect(waited1).toBe(0);

      // Second request should wait
      const startTime = Date.now();
      const waited2 = await rateLimiter.throttle('test');
      const elapsed = Date.now() - startTime;

      expect(waited2).toBeGreaterThan(0);
      expect(elapsed).toBeGreaterThanOrEqual(waited2 - 10); // Allow some tolerance
    });

    it('should not throttle different keys', async () => {
      const rateLimiter = new RateLimiter(1000);

      const waited1 = await rateLimiter.throttle('key1');
      const waited2 = await rateLimiter.throttle('key2');

      expect(waited1).toBe(0);
      expect(waited2).toBe(0);
    });

    it('should report canRequest correctly', async () => {
      const rateLimiter = new RateLimiter(100);

      expect(rateLimiter.canRequest('test')).toBe(true);

      await rateLimiter.throttle('test');

      expect(rateLimiter.canRequest('test')).toBe(false);

      // Wait for interval to pass
      await new Promise(resolve => setTimeout(resolve, 110));

      expect(rateLimiter.canRequest('test')).toBe(true);
    });

    it('should clear rate limits', async () => {
      const rateLimiter = new RateLimiter(1000);

      await rateLimiter.throttle('test');
      expect(rateLimiter.canRequest('test')).toBe(false);

      rateLimiter.clear('test');
      expect(rateLimiter.canRequest('test')).toBe(true);
    });

    it('should get remaining cooldown', async () => {
      const rateLimiter = new RateLimiter(1000);

      expect(rateLimiter.getRemainingCooldown('test')).toBe(0);

      await rateLimiter.throttle('test');

      const remaining = rateLimiter.getRemainingCooldown('test');
      expect(remaining).toBeGreaterThan(0);
      expect(remaining).toBeLessThanOrEqual(1000);
    });
  });
});

/**
 * 2026-10-04 security review — A1 (auth key re-enable), A2 (retryable errors
 * honored + fallbackKey used), A3 (response body parsed inside the 10s
 * timeout), A5 (body preview masking). All network I/O is mocked.
 */
describe('SeoulSubwayApiService resilience (A1~A3, A5)', () => {
  const okArrival = {
    errorMessage: { status: 200, code: 'INFO-000', message: '정상 처리되었습니다.' },
    realtimeArrivalList: [],
  };
  const apiErrorBody = (code: string): Record<string, unknown> => ({
    status: 500, code, message: `msg-${code}`, link: '', developerMessage: '', total: 0,
  });
  const jsonResponse = (body: unknown): Record<string, unknown> => ({
    ok: true,
    json: () => Promise.resolve(body),
  });
  const keyOf = (callIndex: number): string => {
    const url = String(mockFetch.mock.calls[callIndex]?.[0] ?? '');
    const match = url.match(/\/api\/subway\/([^/]+)\/json\//);
    return match?.[1] ?? '';
  };
  let warnSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    mockFetch.mockReset();
    seoulSubwayApi.getRateLimiter().clear();
    seoulSubwayApi.clearInflightRequests();
    seoulSubwayApi.resetKeyStates();
    warnSpy = jest.spyOn(console, 'warn').mockImplementation();
    errorSpy = jest.spyOn(console, 'error').mockImplementation();
  });

  afterEach(() => {
    jest.useRealTimers();
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  /** Drains backoff / limiter timers under fake timers, then yields the result. */
  const settle = async <T,>(promise: Promise<T>): Promise<Promise<T>> => {
    promise.catch(() => undefined);
    await jest.runAllTimersAsync();
    return promise;
  };

  describe('A1 — auth failure keeps the key out for a long TTL', () => {
    // A backup-key swap waits for the 30s per-station limiter; fake timers
    // drain it (afterEach restores real timers).
    beforeEach(() => {
      jest.useFakeTimers();
    });

    it('disables the INFO-100 key well beyond the 60s generic cooldown after a single failure', async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse(apiErrorBody('INFO-100')))
        .mockResolvedValueOnce(jsonResponse(okArrival));

      await expect(settle(seoulSubwayApi.getRealtimeArrival('강남'))).resolves.toEqual([]);

      const disabled = seoulSubwayApi
        .getKeyStats()
        .realtime.filter((s: { isDisabled: boolean }) => s.isDisabled);
      expect(disabled).toHaveLength(1);
      expect(disabled[0].disabledUntil - Date.now()).toBeGreaterThan(60_000 * 10);
    });

    it('tries each key at most once when every key is invalid (no repeat on a disabled key)', async () => {
      mockFetch.mockResolvedValue(jsonResponse(apiErrorBody('INFO-100')));

      await expect(settle(seoulSubwayApi.getRealtimeArrival('강남'))).rejects.toMatchObject({
        errorCode: 'INFO-100',
      });

      // Two keys configured in this file → one call each, then give up.
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(keyOf(1)).not.toBe(keyOf(0));
    });

    it('does not hand the auth-disabled key out again on the next request', async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse(apiErrorBody('INFO-100')))
        .mockResolvedValueOnce(jsonResponse(okArrival));
      await settle(seoulSubwayApi.getRealtimeArrival('강남'));
      const badKey = keyOf(0);

      for (const station of ['역삼', '선릉', '삼성']) {
        mockFetch.mockResolvedValueOnce(jsonResponse(okArrival));
        await settle(seoulSubwayApi.getRealtimeArrival(station));
      }

      expect([keyOf(1), keyOf(2), keyOf(3), keyOf(4)]).not.toContain(badKey);
    });

    it('retries an auth failure once on a healthy backup key within the same request', async () => {
      // Retry ownership lives here (arrivalService no longer retries), so the
      // key swap after INFO-100 must happen inside this request.
      mockFetch
        .mockResolvedValueOnce(jsonResponse(apiErrorBody('INFO-100')))
        .mockResolvedValueOnce(jsonResponse(okArrival));

      await expect(settle(seoulSubwayApi.getRealtimeArrival('강남'))).resolves.toEqual([]);
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(keyOf(1)).not.toBe(keyOf(0));
    });
  });

  describe('A2 — retryable SeoulApiError is retried (bounded), others fail fast', () => {
    it('retries a transient ERROR-336 once and returns the successful result', async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse(apiErrorBody('ERROR-336')))
        .mockResolvedValueOnce(jsonResponse(okArrival));

      await expect(seoulSubwayApi.getRealtimeArrival('강남')).resolves.toEqual([]);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('retries a quota ERROR-500 with the fallback key returned by reportRateLimit', async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse(apiErrorBody('ERROR-500')))
        .mockResolvedValueOnce(jsonResponse(okArrival));

      await expect(seoulSubwayApi.getRealtimeArrival('강남')).resolves.toEqual([]);
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(keyOf(1)).not.toBe(keyOf(0));
      expect(keyOf(1)).not.toBe('');
    });

    it('caps Seoul API error retries at one extra call (persistent quota → 2 calls total)', async () => {
      mockFetch.mockResolvedValue(jsonResponse(apiErrorBody('ERROR-500')));

      let caught: unknown;
      try {
        await seoulSubwayApi.getRealtimeArrival('강남');
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(SeoulApiError);
      expect((caught as InstanceType<typeof SeoulApiError>).errorCode).toBe('ERROR-500');
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('does not retry a quota error when no other key is available (no wasted call)', async () => {
      // Take one of the two keys out via auth (the request itself recovers on
      // the other key), then hit quota on the remaining key.
      mockFetch
        .mockResolvedValueOnce(jsonResponse(apiErrorBody('INFO-100')))
        .mockResolvedValueOnce(jsonResponse(okArrival));
      jest.useFakeTimers(); // the auth swap waits for the 30s limiter
      await settle(seoulSubwayApi.getRealtimeArrival('강남'));
      jest.useRealTimers();

      mockFetch.mockResolvedValue(jsonResponse(apiErrorBody('ERROR-500')));
      await expect(seoulSubwayApi.getRealtimeArrival('역삼')).rejects.toBeInstanceOf(SeoulApiError);

      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it('re-checks the reserved backup key before the retry (disabled during backoff → not used)', async () => {
      // Request A hits quota on key X and reserves backup key Y. During A's
      // backoff, concurrent request B gets INFO-100 on Y, auth-disabling it.
      // A's retry must not blindly reuse Y.
      mockFetch.mockImplementation((url: string) => {
        if (url.includes(encodeURIComponent('역삼'))) {
          return Promise.resolve(jsonResponse(apiErrorBody('INFO-100')));
        }
        return Promise.resolve(
          mockFetch.mock.calls.length === 1
            ? jsonResponse(apiErrorBody('ERROR-500'))
            : jsonResponse(okArrival)
        );
      });

      const first = seoulSubwayApi.getRealtimeArrival('강남');
      await new Promise((resolve) => setTimeout(resolve, 50));
      await expect(seoulSubwayApi.getRealtimeArrival('역삼')).rejects.toBeInstanceOf(SeoulApiError);
      await first.catch(() => undefined);

      const reservedKey = keyOf(1); // 역삼 drew the same backup key and auth-disabled it
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(keyOf(2)).not.toBe(reservedKey);
    });

    it('fails fast on non-retryable client/auth errors (single call)', async () => {
      mockFetch.mockResolvedValue(jsonResponse(apiErrorBody('ERROR-300')));
      await expect(seoulSubwayApi.getRealtimePosition('2호선')).rejects.toBeInstanceOf(SeoulApiError);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('retries a transient error on realtimePosition too', async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse(apiErrorBody('ERROR-335')))
        .mockResolvedValueOnce(jsonResponse({
          errorMessage: { status: 200, code: 'INFO-000', message: 'ok' },
          realtimePositionList: [],
        }));

      await expect(seoulSubwayApi.getRealtimePosition('2호선')).resolves.toEqual([]);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('A3 — response body is read inside the 10s timeout', () => {
    it('times out and aborts when the body never arrives after headers', async () => {
      jest.useFakeTimers();
      const signals: AbortSignal[] = [];
      mockFetch.mockImplementation((_url: string, init: { signal: AbortSignal }) => {
        signals.push(init.signal);
        return Promise.resolve({ ok: true, json: () => new Promise(() => undefined) });
      });

      const assertion = expect(seoulSubwayApi.getRealtimeArrival('강남')).rejects.toThrow(
        'API 요청 시간이 초과'
      );
      await jest.advanceTimersByTimeAsync(60_000);
      await assertion;

      expect(signals.length).toBeGreaterThan(0);
      expect(signals.every((s) => s.aborted)).toBe(true);
    });

    it('pins the deadline at 10,000ms: not aborted at 9,999ms, aborted at 10,000ms', async () => {
      jest.useFakeTimers();
      const signals: AbortSignal[] = [];
      mockFetch.mockImplementation((_url: string, init: { signal: AbortSignal }) => {
        signals.push(init.signal);
        return Promise.resolve({ ok: true, json: () => new Promise(() => undefined) });
      });

      const outcome = seoulSubwayApi.getRealtimeArrival('강남').catch((e: Error) => e);
      await jest.advanceTimersByTimeAsync(9_999);
      expect(signals).toHaveLength(1);
      expect(signals[0]?.aborted).toBe(false);

      await jest.advanceTimersByTimeAsync(1);
      expect(signals[0]?.aborted).toBe(true);

      await jest.runAllTimersAsync();
      await expect(outcome).resolves.toMatchObject({ message: expect.stringContaining('시간이 초과') });
    });

    it('succeeds with a single fetch when the body arrives at 9,999ms', async () => {
      jest.useFakeTimers();
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => new Promise((resolve) => setTimeout(() => resolve(okArrival), 9_999)),
      });

      const promise = seoulSubwayApi.getRealtimeArrival('강남');
      await jest.advanceTimersByTimeAsync(9_999);

      await expect(promise).resolves.toEqual([]);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('still succeeds when the body arrives before the timeout', async () => {
      jest.useFakeTimers();
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => new Promise((resolve) => setTimeout(() => resolve(okArrival), 5_000)),
      });

      const promise = seoulSubwayApi.getRealtimeArrival('강남');
      await jest.advanceTimersByTimeAsync(5_000);

      await expect(promise).resolves.toEqual([]);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('A5 — timetable non-JSON body preview is masked', () => {
    it('never logs the API key echoed back in a non-JSON body', async () => {
      const echoed = `<RESULT><MESSAGE>invalid key test-data-portal-key</MESSAGE></RESULT>`;
      const makeResponse = (): Record<string, unknown> => ({
        ok: true,
        headers: { get: () => 'text/xml' },
        json: () => Promise.reject(new SyntaxError('Unexpected token <')),
        clone: () => ({ text: () => Promise.resolve(echoed) }),
      });
      mockFetch.mockImplementation(() => Promise.resolve(makeResponse()));

      await expect(seoulSubwayApi.getStationTimetable('0222', '1', '1')).rejects.toThrow();

      const logged = errorSpy.mock.calls.map((c) => c.map(String).join(' ')).join('\n');
      expect(logged).toContain('body[0..300]');
      expect(logged).not.toContain('test-data-portal-key');
    });
  });
});

describe('daily quota exhaustion (ERROR-337)', () => {
  const quota337 = {
    ok: true,
    json: async () => ({
      status: 500,
      code: 'ERROR-337',
      message: '데이터요청은 일일 호출건수 최대 1000건을 넘을 수 없습니다.',
    }),
  };
  const ok = (rows: unknown[] = []) => ({
    ok: true,
    json: async () => ({ errorMessage: { code: 'INFO-000', message: '정상' }, realtimeArrivalList: rows }),
  });
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    mockFetch.mockReset();
    seoulSubwayApi.getRateLimiter().clear();
    seoulSubwayApi.clearInflightRequests();
    seoulSubwayApi.resetKeyStates();
    warnSpy = jest.spyOn(console, 'warn').mockImplementation();
  });

  afterEach(() => {
    warnSpy.mockRestore();
    seoulSubwayApi.resetKeyStates();
  });

  const urlKeys = (): string[] =>
    mockFetch.mock.calls.map((c) => (String(c[0]).match(/test-api-key-\d/) ?? ['?'])[0]);

  it('switches to the backup key and keeps the exhausted key out for the rest of the day', async () => {
    // Pinned clock (2026-10-04 20:00 KST) so the 2-minute step can never
    // straddle KST midnight, where the exhausted key legitimately re-enables.
    let now = Date.UTC(2026, 9, 4, 11, 0, 0);
    const nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      mockFetch.mockResolvedValueOnce(quota337).mockResolvedValue(ok());
      await seoulSubwayApi.getRealtimeArrival('강남');

      // 2 minutes later — past the generic 60s cooldown, still before KST midnight
      now += 120_000;
      seoulSubwayApi.getRateLimiter().clear();
      await seoulSubwayApi.getRealtimeArrival('역삼');
      seoulSubwayApi.getRateLimiter().clear();
      await seoulSubwayApi.getRealtimeArrival('선릉');
    } finally {
      nowSpy.mockRestore();
    }

    const keys = urlKeys();
    const exhausted = keys[0];
    // after the first ERROR-337 the exhausted key is never used again today
    expect(keys.slice(1).every((k) => k !== exhausted)).toBe(true);
  });

  it('throws a non-retryable quota error, then rejects later calls without any network request', async () => {
    mockFetch.mockResolvedValue(quota337);

    let caught: unknown;
    try {
      await seoulSubwayApi.getRealtimeArrival('강남');
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SeoulApiError);
    expect((caught as InstanceType<typeof SeoulApiError>).errorCode).toBe('ERROR-337');
    expect((caught as InstanceType<typeof SeoulApiError>).retryable).toBe(false);
    expect((caught as InstanceType<typeof SeoulApiError>).dailyQuotaExhausted).toBe(true);
    const callsAfterExhaustion = mockFetch.mock.calls.length;
    expect(callsAfterExhaustion).toBeLessThanOrEqual(2); // one per key, no retry storm

    await expect(seoulSubwayApi.getRealtimeArrival('시청')).rejects.toMatchObject({
      errorCode: 'ERROR-337',
      retryable: false,
      dailyQuotaExhausted: true,
    });
    expect(mockFetch.mock.calls.length).toBe(callsAfterExhaustion);
  });

  it('does not mark the error as all-keys-exhausted when the other key is only in a short cooldown', async () => {
    // key A: overload (60s cooldown) → backup key B: ERROR-337. A recovers in
    // a minute, so the UI must not claim "no data until midnight".
    const overload = {
      ok: true,
      json: async () => ({ status: 500, code: 'ERROR-500', message: '서버 오류' }),
    };
    mockFetch.mockResolvedValueOnce(overload).mockResolvedValue(quota337);

    await expect(seoulSubwayApi.getRealtimeArrival('강남')).rejects.toMatchObject({
      errorCode: 'ERROR-337',
      dailyQuotaExhausted: false,
    });
  });

  it('short-circuits realtimePosition too once the shared daily quota is exhausted', async () => {
    mockFetch.mockResolvedValue(quota337);
    await expect(seoulSubwayApi.getRealtimeArrival('강남')).rejects.toBeInstanceOf(SeoulApiError);
    const before = mockFetch.mock.calls.length;

    await expect(seoulSubwayApi.getRealtimePosition('2호선')).rejects.toMatchObject({
      errorCode: 'ERROR-337',
    });
    expect(mockFetch.mock.calls.length).toBe(before);
  });
});
