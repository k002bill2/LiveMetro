/**
 * Train Arrival Alert Service Tests
 * Tests for real-time train arrival monitoring and notification
 */

import { trainArrivalAlertService } from '../trainArrivalAlertService';
import { TrainArrivalConfig } from '@/models/ml';
import type { ArrivalInfo } from '@/services/arrival/arrivalService';

// Mock dependencies
jest.mock('../notificationService', () => ({
  notificationService: {
    sendLocalNotification: jest.fn().mockResolvedValue('notification-123'),
  },
  NotificationType: {
    ARRIVAL_REMINDER: 'ARRIVAL_REMINDER',
  },
}));

jest.mock('@/services/api/seoulSubwayApi', () => ({
  seoulSubwayApi: {
    getRealtimeArrival: jest.fn(),
  },
}));

// Arrivals come from arrivalService (server cache first, direct fallback).
// seoulSubwayApi stays mocked only to prove it is never called directly.
jest.mock('@/services/arrival/arrivalService', () => ({
  arrivalService: {
    getArrivals: jest.fn(),
  },
}));

jest.mock('@/services/ml', () => ({
  modelService: {
    predict: jest.fn(),
  },
}));

jest.mock('@/services/pattern/commuteLogService', () => ({
  commuteLogService: {
    getRecentLogsForAnalysis: jest.fn(),
  },
}));

let mockTrainAlertIdCounter = 0;
jest.mock('@/models/ml', () => ({
  generateAlertId: jest.fn(() => `alert-${++mockTrainAlertIdCounter}-${Date.now()}`),
}));

const mockNotificationService = require('../notificationService').notificationService;
const mockSeoulSubwayApi = require('@/services/api/seoulSubwayApi').seoulSubwayApi;
const mockGetArrivals = require('@/services/arrival/arrivalService').arrivalService
  .getArrivals as jest.Mock;
const mockModelService = require('@/services/ml').modelService;

interface ArrivalFixture {
  lineId?: string;
  direction: 'up' | 'down';
  arrivalSeconds: number | null;
  arrivalMessage: string;
  trainNumber: string;
  destination: string;
}

/** ArrivalInfo as arrivalService.getArrivals returns it (lineId normalized, 내선→up/외선→down). */
const arrivalInfo = (
  fixtures: readonly ArrivalFixture[],
  lastUpdated: Date = new Date(),
): ArrivalInfo => ({
  stationName: '강남',
  stationId: '0222',
  arrivals: fixtures.map((f) => ({
    trainId: `train_${f.trainNumber}_0222`,
    lineId: f.lineId ?? '2',
    direction: f.direction,
    destination: f.destination,
    arrivalSeconds: f.arrivalSeconds,
    arrivalMessage: f.arrivalMessage,
    trainNumber: f.trainNumber,
  })),
  lastUpdated,
  source: 'api',
});
const mockCommuteLogService = require('@/services/pattern/commuteLogService').commuteLogService;

describe('TrainArrivalAlertService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTrainAlertIdCounter = 0; // Reset counter
    jest.useFakeTimers();
    // Clean up any existing sessions
    trainArrivalAlertService.destroy();
  });

  afterEach(() => {
    trainArrivalAlertService.destroy();
    jest.useRealTimers();
  });

  describe('startMonitoring', () => {
    const mockConfig: TrainArrivalConfig = {
      userId: 'user-123',
      stationId: '강남',
      lineId: '2',
      direction: 'up',
      alertMinutesBefore: 3,
      pollingIntervalSeconds: 30,
    };

    it('should start monitoring and return success with alertId', async () => {
      mockGetArrivals.mockResolvedValue(arrivalInfo([]));

      const result = await trainArrivalAlertService.startMonitoring('user-123', mockConfig);

      expect(result.success).toBe(true);
      expect(result.alertId).toBeTruthy();
      expect(result.error).toBeUndefined();
    });

    it('should enforce minimum polling interval of 30 seconds', async () => {
      mockGetArrivals.mockResolvedValue(arrivalInfo([]));

      const configWithShortInterval: TrainArrivalConfig = {
        ...mockConfig,
        pollingIntervalSeconds: 10, // Below minimum
      };

      const result = await trainArrivalAlertService.startMonitoring('user-123', configWithShortInterval);

      expect(result.success).toBe(true);
      // Session should have enforced minimum interval
      const sessions = trainArrivalAlertService.getActiveSessions();
      expect(sessions[0]?.config.pollingIntervalSeconds).toBeGreaterThanOrEqual(30);
    });

    it('should perform initial poll on start', async () => {
      mockGetArrivals.mockResolvedValue(arrivalInfo([]));

      await trainArrivalAlertService.startMonitoring('user-123', mockConfig);

      expect(mockGetArrivals).toHaveBeenCalledWith('강남');
      expect(mockSeoulSubwayApi.getRealtimeArrival).not.toHaveBeenCalled();
    });

    it('should add session to active sessions', async () => {
      mockGetArrivals.mockResolvedValue(arrivalInfo([]));

      await trainArrivalAlertService.startMonitoring('user-123', mockConfig);

      const sessions = trainArrivalAlertService.getActiveSessions();
      expect(sessions.length).toBe(1);
      expect(sessions[0]?.config.userId).toBe('user-123');
    });
  });

  describe('stopMonitoring', () => {
    it('should stop monitoring for a specific alert', async () => {
      mockGetArrivals.mockResolvedValue(arrivalInfo([]));

      const result = await trainArrivalAlertService.startMonitoring('user-123', {
        userId: 'user-123',
        stationId: '강남',
        lineId: '2',
        direction: 'up',
        alertMinutesBefore: 3,
        pollingIntervalSeconds: 30,
      });

      expect(trainArrivalAlertService.getActiveSessions().length).toBe(1);

      const stopped = trainArrivalAlertService.stopMonitoring(result.alertId!);

      expect(stopped).toBe(true);
      expect(trainArrivalAlertService.getActiveSessions().length).toBe(0);
    });

    it('should return false for non-existent alert', () => {
      const stopped = trainArrivalAlertService.stopMonitoring('non-existent-id');

      expect(stopped).toBe(false);
    });
  });

  describe('stopAllMonitoring', () => {
    it('should stop all monitoring sessions for a user', async () => {
      mockGetArrivals.mockResolvedValue(arrivalInfo([]));

      // Start multiple sessions for same user
      await trainArrivalAlertService.startMonitoring('user-123', {
        userId: 'user-123',
        stationId: '강남',
        lineId: '2',
        direction: 'up',
        alertMinutesBefore: 3,
        pollingIntervalSeconds: 30,
      });

      await trainArrivalAlertService.startMonitoring('user-123', {
        userId: 'user-123',
        stationId: '잠실',
        lineId: '2',
        direction: 'down',
        alertMinutesBefore: 5,
        pollingIntervalSeconds: 30,
      });

      expect(trainArrivalAlertService.getActiveSessions().length).toBe(2);

      const stoppedCount = trainArrivalAlertService.stopAllMonitoring('user-123');

      expect(stoppedCount).toBe(2);
      expect(trainArrivalAlertService.getActiveSessions().length).toBe(0);
    });

    it('should not affect other users sessions', async () => {
      mockGetArrivals.mockResolvedValue(arrivalInfo([]));

      await trainArrivalAlertService.startMonitoring('user-123', {
        userId: 'user-123',
        stationId: '강남',
        lineId: '2',
        direction: 'up',
        alertMinutesBefore: 3,
        pollingIntervalSeconds: 30,
      });

      await trainArrivalAlertService.startMonitoring('user-456', {
        userId: 'user-456',
        stationId: '잠실',
        lineId: '2',
        direction: 'down',
        alertMinutesBefore: 5,
        pollingIntervalSeconds: 30,
      });

      trainArrivalAlertService.stopAllMonitoring('user-123');

      expect(trainArrivalAlertService.getActiveSessions().length).toBe(1);
      expect(trainArrivalAlertService.getActiveSessions()[0]?.config.userId).toBe('user-456');
    });
  });

  describe('destroy', () => {
    it('should clean up all sessions regardless of user', async () => {
      mockGetArrivals.mockResolvedValue(arrivalInfo([]));

      await trainArrivalAlertService.startMonitoring('user-123', {
        userId: 'user-123',
        stationId: '강남',
        lineId: '2',
        direction: 'up',
        alertMinutesBefore: 3,
        pollingIntervalSeconds: 30,
      });

      await trainArrivalAlertService.startMonitoring('user-456', {
        userId: 'user-456',
        stationId: '잠실',
        lineId: '2',
        direction: 'down',
        alertMinutesBefore: 5,
        pollingIntervalSeconds: 30,
      });

      trainArrivalAlertService.destroy();

      expect(trainArrivalAlertService.getActiveSessions().length).toBe(0);
    });
  });

  describe('getTrainArrivalStatus', () => {
    it('should return filtered train arrivals by line and direction', async () => {
      mockGetArrivals.mockResolvedValue(arrivalInfo([
        {
          lineId: '2',
          direction: 'up',
          arrivalSeconds: 180,
          arrivalMessage: '3분 후 도착',
          trainNumber: '2001',
          destination: '신도림',
        },
        {
          lineId: '2',
          direction: 'down',
          arrivalSeconds: 300,
          arrivalMessage: '5분 후 도착',
          trainNumber: '2002',
          destination: '강남',
        },
        {
          lineId: '3',
          direction: 'up',
          arrivalSeconds: 120,
          arrivalMessage: '2분 후 도착',
          trainNumber: '3001',
          destination: '대화',
        },
      ]));

      const statuses = await trainArrivalAlertService.getTrainArrivalStatus('강남', '2', 'up');

      expect(statuses.length).toBe(1);
      expect(statuses[0]?.lineId).toBe('2');
      expect(statuses[0]?.direction).toBe('up');
      expect(statuses[0]?.arrivalMinutes).toBe(3);
    });

    it('should parse arrival messages correctly', async () => {
      mockGetArrivals.mockResolvedValue(arrivalInfo([
        {
          lineId: '2',
          direction: 'up',
          arrivalSeconds: 30,
          arrivalMessage: '곧 도착',
          trainNumber: '2001',
          destination: '신도림',
        },
      ]));

      const statuses = await trainArrivalAlertService.getTrainArrivalStatus('강남', '2', 'up');

      expect(statuses[0]?.arrivalMinutes).toBe(1);
      expect(statuses[0]?.status).toBe('approaching');
    });

    it('should handle "도착" status', async () => {
      mockGetArrivals.mockResolvedValue(arrivalInfo([
        {
          lineId: '2',
          direction: 'up',
          arrivalSeconds: 0,
          arrivalMessage: '도착',
          trainNumber: '2001',
          destination: '신도림',
        },
      ]));

      const statuses = await trainArrivalAlertService.getTrainArrivalStatus('강남', '2', 'up');

      expect(statuses[0]?.arrivalMinutes).toBe(0);
      expect(statuses[0]?.status).toBe('arrived');
    });

    it('should return empty array on API error', async () => {
      mockGetArrivals.mockRejectedValue(new Error('API error'));

      const statuses = await trainArrivalAlertService.getTrainArrivalStatus('강남', '2', 'up');

      expect(statuses).toEqual([]);
    });

    describe('Line 2 circular direction filtering (내선/외선)', () => {
      const circularArrivals: ArrivalFixture[] = [
        {
          lineId: '2',
          direction: 'up',
          arrivalSeconds: 180,
          arrivalMessage: '3분 후 도착',
          trainNumber: '2438',
          destination: '성수',
        },
        {
          lineId: '2',
          direction: 'down',
          arrivalSeconds: 300,
          arrivalMessage: '5분 후 도착',
          trainNumber: '2445',
          destination: '성수',
        },
      ];

      it('matches 내선 trains to up direction only', async () => {
        mockGetArrivals.mockResolvedValue(arrivalInfo(circularArrivals));

        const statuses = await trainArrivalAlertService.getTrainArrivalStatus('시청', '2', 'up');

        expect(statuses.length).toBe(1);
        expect(statuses[0]?.trainNumber).toBe('2438');
        expect(statuses[0]?.direction).toBe('up');
      });

      it('matches 외선 trains to down direction (regression: 외선 was in up keywords)', async () => {
        mockGetArrivals.mockResolvedValue(arrivalInfo(circularArrivals));

        const statuses = await trainArrivalAlertService.getTrainArrivalStatus('시청', '2', 'down');

        expect(statuses.length).toBe(1);
        expect(statuses[0]?.trainNumber).toBe('2445');
        expect(statuses[0]?.direction).toBe('down');
      });
    });
  });

  describe('calculateOptimalTrain', () => {
    it('should return null when no commute logs available', async () => {
      mockCommuteLogService.getRecentLogsForAnalysis.mockResolvedValue([]);

      const result = await trainArrivalAlertService.calculateOptimalTrain(
        'user-123',
        '강남',
        '2',
        'up'
      );

      expect(result).toBeNull();
    });

    it('should calculate optimal train based on prediction and arrivals', async () => {
      mockCommuteLogService.getRecentLogsForAnalysis.mockResolvedValue([
        { departureTime: '08:30', dayOfWeek: 1 },
      ]);
      mockModelService.predict.mockResolvedValue({
        predictedDepartureTime: '08:30',
        confidence: 0.8,
      });
      mockGetArrivals.mockResolvedValue(arrivalInfo([
        {
          lineId: '2',
          direction: 'up',
          arrivalSeconds: 300,
          arrivalMessage: '5분 후 도착',
          trainNumber: '2001',
          destination: '신도림',
        },
      ]));

      const result = await trainArrivalAlertService.calculateOptimalTrain(
        'user-123',
        '강남',
        '2',
        'up'
      );

      expect(result).not.toBeNull();
      expect(result?.confidence).toBe(0.8);
      expect(result?.direction).toBe('up');
    });

    it('should return prediction-based result when no real-time data available', async () => {
      mockCommuteLogService.getRecentLogsForAnalysis.mockResolvedValue([
        { departureTime: '08:30', dayOfWeek: 1 },
      ]);
      mockModelService.predict.mockResolvedValue({
        predictedDepartureTime: '08:30',
        confidence: 0.8,
      });
      mockGetArrivals.mockResolvedValue(arrivalInfo([]));

      const result = await trainArrivalAlertService.calculateOptimalTrain(
        'user-123',
        '강남',
        '2',
        'up'
      );

      expect(result).not.toBeNull();
      expect(result?.scheduledTime).toBe('08:30');
      expect(result?.confidence).toBe(0.4); // Lower confidence without real-time
    });
  });

  describe('getActiveSessions', () => {
    it('should return all active monitoring sessions', async () => {
      mockGetArrivals.mockResolvedValue(arrivalInfo([]));

      await trainArrivalAlertService.startMonitoring('user-123', {
        userId: 'user-123',
        stationId: '강남',
        lineId: '2',
        direction: 'up',
        alertMinutesBefore: 3,
        pollingIntervalSeconds: 30,
      });

      const sessions = trainArrivalAlertService.getActiveSessions();

      expect(sessions.length).toBe(1);
      expect(sessions[0]?.config.stationId).toBe('강남');
      expect(sessions[0]?.startedAt).toBeInstanceOf(Date);
    });
  });

  describe('notification triggering', () => {
    it('should send notification when train arrives within alert threshold', async () => {
      // Train already within alert threshold on initial poll
      mockGetArrivals.mockResolvedValue(arrivalInfo([
        {
          lineId: '2',
          direction: 'up',
          arrivalSeconds: 120,
          arrivalMessage: '2분 후 도착',
          trainNumber: '2001',
          destination: '신도림',
        },
      ]));

      await trainArrivalAlertService.startMonitoring('user-123', {
        userId: 'user-123',
        stationId: '강남',
        lineId: '2',
        direction: 'up',
        alertMinutesBefore: 3, // Alert when 3 min or less, train is 2 min away
        pollingIntervalSeconds: 30,
      });

      // Allow all pending promises to resolve (initial poll is awaited in startMonitoring)
      await jest.runAllTimersAsync();

      // Initial poll happens immediately and should trigger notification
      expect(mockNotificationService.sendLocalNotification).toHaveBeenCalled();
    });

    it('should not send duplicate notifications for same train', async () => {
      const trainData: ArrivalFixture[] = [
        {
          lineId: '2',
          direction: 'up',
          arrivalSeconds: 120,
          arrivalMessage: '2분 후 도착',
          trainNumber: '2001',
          destination: '신도림',
        },
      ];

      mockGetArrivals.mockResolvedValue(arrivalInfo(trainData));

      await trainArrivalAlertService.startMonitoring('user-123', {
        userId: 'user-123',
        stationId: '강남',
        lineId: '2',
        direction: 'up',
        alertMinutesBefore: 3,
        pollingIntervalSeconds: 30,
      });

      // First notification should be sent and monitoring stopped
      expect(mockNotificationService.sendLocalNotification).toHaveBeenCalledTimes(1);

      // Session should be removed after successful alert
      expect(trainArrivalAlertService.getActiveSessions().length).toBe(0);
    });
  });

  describe('alertsSent cleanup (no leak over time)', () => {
    it('releases the sent-alert marker when a session stops after firing', async () => {
      // Train within threshold → initial poll fires an alert and auto-stops.
      mockGetArrivals.mockResolvedValue(arrivalInfo([
        {
          lineId: '2',
          direction: 'up',
          arrivalSeconds: 120,
          arrivalMessage: '2분 후 도착',
          trainNumber: '2001',
          destination: '신도림',
        },
      ]));

      await trainArrivalAlertService.startMonitoring('user-123', {
        userId: 'user-123',
        stationId: '강남',
        lineId: '2',
        direction: 'up',
        alertMinutesBefore: 3,
        pollingIntervalSeconds: 30,
      });

      // Alert fired and session stopped...
      expect(mockNotificationService.sendLocalNotification).toHaveBeenCalledTimes(1);
      expect(trainArrivalAlertService.getActiveSessions()).toHaveLength(0);

      // ...so its composite alertsSent key
      // (`${alertId}_${trainNumber}_${arrivalTime}`) must be released.
      // stopMonitoring deleted by the bare alertId, which never matched the
      // composite key — leaking one entry per fired alert and slowing the app
      // over a long session.
      expect(trainArrivalAlertService.getSentAlertKeys()).toHaveLength(0);
    });
  });
  describe('arrivalService migration (server-first, contract v1.3)', () => {
    it('getTrainArrivalStatus calls arrivalService.getArrivals, never seoulSubwayApi.getRealtimeArrival', async () => {
      mockGetArrivals.mockResolvedValue(arrivalInfo([]));

      await trainArrivalAlertService.getTrainArrivalStatus('강남', '2', 'up');

      expect(mockGetArrivals).toHaveBeenCalledWith('강남');
      expect(mockSeoulSubwayApi.getRealtimeArrival).not.toHaveBeenCalled();
    });

    it('calculateOptimalTrain calls arrivalService.getArrivals, never seoulSubwayApi.getRealtimeArrival', async () => {
      mockCommuteLogService.getRecentLogsForAnalysis.mockResolvedValue([
        { departureTime: '08:30', dayOfWeek: 1 },
      ]);
      mockModelService.predict.mockResolvedValue({ predictedDepartureTime: '08:30', confidence: 0.8 });
      mockGetArrivals.mockResolvedValue(
        arrivalInfo([
          {
            direction: 'up',
            arrivalSeconds: 300,
            arrivalMessage: '5분 후 도착',
            trainNumber: '2001',
            destination: '신도림',
          },
        ]),
      );

      const result = await trainArrivalAlertService.calculateOptimalTrain('user-123', '강남', '2', 'up');

      expect(mockGetArrivals).toHaveBeenCalledWith('강남');
      expect(mockSeoulSubwayApi.getRealtimeArrival).not.toHaveBeenCalled();
      expect(result?.trainNumber).toBe('2001');
    });

    it('matches a Seoul subwayId-style lineId ("1002") against the normalized ArrivalInfo lineId', async () => {
      mockGetArrivals.mockResolvedValue(
        arrivalInfo([
          {
            direction: 'up',
            arrivalSeconds: 180,
            arrivalMessage: '3분 후 도착',
            trainNumber: '2001',
            destination: '성수',
          },
        ]),
      );

      const statuses = await trainArrivalAlertService.getTrainArrivalStatus('강남', '1002', 'up');

      expect(statuses).toHaveLength(1);
    });

    it('subtracts the time elapsed since lastUpdated (fetchedAt) from arrivalSeconds', async () => {
      const lastUpdated = new Date(Date.now() - 60_000); // server snapshot 60s old
      mockGetArrivals.mockResolvedValue(
        arrivalInfo(
          [
            {
              direction: 'up',
              arrivalSeconds: 180,
              arrivalMessage: '3분 후 도착',
              trainNumber: '2001',
              destination: '성수',
            },
          ],
          lastUpdated,
        ),
      );

      const statuses = await trainArrivalAlertService.getTrainArrivalStatus('강남', '2', 'up');

      expect(statuses[0]?.arrivalMinutes).toBe(2);
    });

    it('floors the remaining time at 0 when the snapshot is older than the ETA', async () => {
      const lastUpdated = new Date(Date.now() - 120_000);
      mockGetArrivals.mockResolvedValue(
        arrivalInfo(
          [
            {
              direction: 'up',
              arrivalSeconds: 60,
              arrivalMessage: '1분 후 도착',
              trainNumber: '2001',
              destination: '성수',
            },
          ],
          lastUpdated,
        ),
      );

      const statuses = await trainArrivalAlertService.getTrainArrivalStatus('강남', '2', 'up');

      expect(statuses[0]?.arrivalMinutes).toBe(0);
    });

    it('treats arrivalSeconds 0 as "arrived", not as unknown (no message fallback)', async () => {
      mockGetArrivals.mockResolvedValue(
        arrivalInfo([
          {
            direction: 'up',
            arrivalSeconds: 0,
            arrivalMessage: '5분 후 도착',
            trainNumber: '2001',
            destination: '성수',
          },
        ]),
      );

      const statuses = await trainArrivalAlertService.getTrainArrivalStatus('강남', '2', 'up');

      expect(statuses[0]?.arrivalMinutes).toBe(0);
    });

    it('falls back to the arrival message when arrivalSeconds is null', async () => {
      mockGetArrivals.mockResolvedValue(
        arrivalInfo([
          {
            direction: 'up',
            arrivalSeconds: null,
            arrivalMessage: '4분 후 도착',
            trainNumber: '2001',
            destination: '성수',
          },
        ]),
      );

      const statuses = await trainArrivalAlertService.getTrainArrivalStatus('강남', '2', 'up');

      expect(statuses[0]?.arrivalMinutes).toBe(4);
    });
  });
});
