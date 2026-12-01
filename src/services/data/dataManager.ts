/**
 * Integrated Data Manager
 * Handles data flow between Seoul API, Firebase, and local cache with offline support
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { seoulSubwayApi } from '@/services/api/seoulSubwayApi';
import { arrivalService, ArrivalInfo } from '../arrival/arrivalService';
import { Train, Station, TrainDelay, DelaySeverity, TrainStatus, ServiceDisruption } from '../../models/train';
import { getLocalStationByName } from './stationsDataService';

interface CachedData<T> {
  data: T;
  timestamp: number;
  expiry: number;
}

interface RealtimeTrainData {
  stationId: string;
  trains: Train[];
  /** null: pause-window empty result (arrivalService) — no refresh time. */
  lastUpdated: Date | null;
}

interface DataSyncStatus {
  lastSync: Date;
  isOnline: boolean;
  pendingSyncs: number;
  errors: string[];
}

class DataManager {
  private readonly CACHE_PREFIX = '@livemetro_cache_';
  private readonly DEFAULT_CACHE_DURATION = 5 * 60 * 1000; // 5 minutes
  // Cache duration for offline scenarios  
  // private readonly OFFLINE_CACHE_DURATION = 30 * 60 * 1000; // 30 minutes
  // Maximum retry attempts for API calls
  // private readonly MAX_RETRY_ATTEMPTS = 3;
  
  private syncStatus: DataSyncStatus = {
    lastSync: new Date(),
    isOnline: true,
    pendingSyncs: 0,
    errors: []
  };

  private subscribers: Map<string, ((data: RealtimeTrainData | null) => void)[]> = new Map();
  private activeIntervals: Map<string, ReturnType<typeof setInterval>> = new Map();

  /**
   * Get realtime train data with Stale-While-Revalidate pattern
   * 1. Cache hit → return immediately (even if stale)
   * 2. Background: fetch from Seoul API → update cache
   * 3. Cache miss → await Seoul API directly
   */
  async getRealtimeTrains(stationName: string): Promise<RealtimeTrainData | null> {
    const cacheKey = `realtime_trains_${stationName}`;

    // Check cache first (Stale-While-Revalidate)
    const cachedData = await this.getCachedData<RealtimeTrainData>(cacheKey);

    if (cachedData) {
      // Return cached data immediately, refresh in background
      this.refreshInBackground(stationName, cacheKey);
      return cachedData;
    }

    // No cache → must await Seoul API
    return this.fetchFromSeoulApi(stationName, cacheKey);
  }

  /**
   * Fetch fresh data via arrivalService (server cache first, direct Seoul API
   * fallback built in) and update cache.
   *
   * `throwOnError` keeps the legacy failure contract here: an API failure
   * returns null and marks the sync status offline instead of being masked by
   * arrivalService's cache/empty fallback. Departed trains (arvlCd '2') are
   * already filtered by arrivalService.convertToArrivalInfo, and arrivalTime is
   * anchored to info.lastUpdated (server: fetchedAt — contract v1.3).
   */
  private async fetchFromSeoulApi(stationName: string, cacheKey: string): Promise<RealtimeTrainData | null> {
    try {
      const info = await arrivalService.getArrivals(stationName, { throwOnError: true });
      const trains = this.adaptArrivalInfoToRealtimeData(info)?.trains ?? [];
      const result: RealtimeTrainData = {
        stationId: stationName,
        trains,
        lastUpdated: info.lastUpdated,
      };

      if (trains.length > 0) {
        await this.setCachedData(cacheKey, result, this.DEFAULT_CACHE_DURATION);
      }
      this.updateSyncStatus(true);
      return result;
    } catch (error) {
      console.warn('Seoul API failed:', error);
      this.updateSyncStatus(false, error instanceof Error ? error.message : 'Seoul API error');
      return null;
    }
  }

  /**
   * Refresh data in background without blocking the caller.
   * Notifies subscribers when fresh data arrives.
   */
  private refreshInBackground(stationName: string, cacheKey: string): void {
    this.fetchFromSeoulApi(stationName, cacheKey)
      .then((result) => {
        if (result) {
          this.notifySubscribers(stationName, result);
        }
      })
      .catch(() => {
        // Background refresh failure is non-critical, already returned cached data
      });
  }

  /**
   * Notify all subscribers for a station with fresh data
   */
  private notifySubscribers(stationName: string, data: RealtimeTrainData): void {
    const subscriptionKey = `realtime_${stationName}`;
    const callbacks = this.subscribers.get(subscriptionKey);
    callbacks?.forEach(cb => cb(data));
  }

  /**
   * Get station information with caching
   */
  async getStationInfo(stationName: string): Promise<Station | null> {
    const cacheKey = `station_info_${stationName}`;
    
    // Try cache first for station info (rarely changes)
    const cachedStation = await this.getCachedData<Station>(cacheKey);
    if (cachedStation) {
      return cachedStation;
    }

    try {
      // 역 메타데이터는 로컬 데이터가 전량 담고 있다. 예전에는 여기서
      // trainService.getStation을 한 번 더 불러 "더 정확한 데이터"를 받으려 했지만,
      // 그 함수가 local-first로 바뀌면서(커밋 a990704) 방금 읽은 것과 같은 로컬
      // 객체를 되받는 순환이 됐다. 왕복도 없고 얻는 정보도 없어 제거한다.
      const localStation = getLocalStationByName(stationName);

      if (localStation) {
        await this.setCachedData(cacheKey, localStation, 24 * 60 * 60 * 1000); // Cache for 24 hours
        return localStation;
      }

      // Fallback to Seoul API for station coordinates
      const seoulStations = await seoulSubwayApi.getAllStations();
      const seoulStation = seoulStations.find(s => s.STATION_NM === stationName);
      
      if (seoulStation) {
        const station: Station = {
          id: seoulStation.STATION_CD,
          name: seoulStation.STATION_NM,
          nameEn: seoulStation.STATION_NM, // Seoul API doesn't provide English names
          lineId: seoulStation.LINE_NUM,
          coordinates: {
            latitude: parseFloat(seoulStation.YPOS),
            longitude: parseFloat(seoulStation.XPOS)
          },
          transfers: []
        };

        await this.setCachedData(cacheKey, station, 24 * 60 * 60 * 1000);
        return station;
      }
    } catch (error) {
      console.error('Error getting station info:', error);
    }

    return null;
  }

  /**
   * Detect and report delays.
   *
   * @deprecated The previous implementation was semantically wrong: it treated
   * "time until arrival" as schedule deviation and flagged every train arriving
   * more than 5 minutes from now as "delayed". Seoul API does not expose
   * schedule deviation directly — a correct implementation must compare
   * realtime arrivals against the published timetable
   * (`seoulSubwayApi.getStationTimetable`). Until that work is done, this
   * function returns an empty list to avoid generating false delay alerts
   * that erode user trust. Track the proper implementation in a follow-up.
   *
   * @param stationName Station name (kept for signature compatibility)
   */
  async detectDelays(stationName: string): Promise<TrainDelay[]> {
    void stationName;
    console.warn(
      '[dataManager.detectDelays] deprecated — returns []. ' +
        'Schedule-vs-actual comparison required for correct delay detection.'
    );
    return [];
  }

  /**
   * Detect service disruptions and suspensions from realtime feeds.
   *
   * Reads arrivalService.getArrivals (server cache first, direct fallback).
   * ArrivalInfo carries one message per train (arvlMsg2, else arvlMsg3) and an
   * up/down direction already mapped from updnLine (내선 → up, 외선 → down), so
   * those are what this checks. reportedAt is the snapshot time (lastUpdated).
   */
  async detectServiceDisruptions(stationName: string): Promise<ServiceDisruption[]> {
    try {
      const info = await arrivalService.getArrivals(stationName);
      if (info.arrivals.length === 0) {
        return [];
      }

      const suspensionKeywords = ['운행중단', '운행 중단', '운행중지', '운행 중지', '전면중단', '전면 중단', '운행불가', '운행 불가'];
      const incidentKeywords = ['장애', '고장', '사고', '탈선', '화재', '정전'];

      const normalize = (value: string): string => value.replace(/\s+/g, '').toLowerCase();

      const disruptions: ServiceDisruption[] = [];
      const reportedAt = info.lastUpdated ?? new Date();

      for (const arrival of info.arrivals) {
        const combinedMessage = arrival.arrivalMessage.trim();
        if (!combinedMessage) {
          continue;
        }

        const normalizedMessage = normalize(combinedMessage);

        const isSuspension = suspensionKeywords.some(keyword => normalizedMessage.includes(normalize(keyword)));
        const isIncident = !isSuspension && incidentKeywords.some(keyword => normalizedMessage.includes(normalize(keyword)));

        if (!isSuspension && !isIncident) {
          continue;
        }

        const status = isSuspension ? TrainStatus.SUSPENDED : TrainStatus.EMERGENCY;
        const severity = isSuspension ? DelaySeverity.SEVERE : DelaySeverity.MAJOR;
        const lineId = arrival.lineId || 'line';

        disruptions.push({
          id: `${lineId}_${info.stationId || info.stationName}_${status}_${reportedAt.getTime()}`,
          lineId: arrival.lineId,
          lineName: /^[1-9]$/.test(arrival.lineId) ? `${arrival.lineId}호선` : arrival.lineId,
          stationName: info.stationName,
          status,
          message: combinedMessage,
          severity,
          reportedAt,
          affectedDirections: [arrival.direction]
        });
      }

      return disruptions;
    } catch (error) {
      console.error('Error detecting service disruptions:', error);
      return [];
    }
  }

  /**
   * Subscribe to realtime updates.
   *
   * Internally delegates to {@link arrivalService.subscribe} so the app has a
   * single polling source per station. arrivalService handles rate limiting,
   * retry, caching, and per-station interval deduplication. We adapt its
   * `ArrivalInfo` payload back to {@link RealtimeTrainData} so existing
   * callers (e.g. `useRealtimeTrains`) keep working unchanged.
   *
   * @deprecated Prefer {@link arrivalService.subscribe} directly when writing
   * new code. This wrapper exists for legacy compatibility.
   */
  subscribeToRealtimeUpdates(
    stationName: string,
    callback: (data: RealtimeTrainData | null, error?: unknown) => void,
    intervalMs: number = 30000,
    subscribeOptions: { keepPollingInBackground?: boolean } = {}
  ): () => void {
    // G4 wiring + #2 opt-in: arrivalService의 error 인자를 consumer까지
    // forward + `throwOnError: true`로 cache fallback 우회. SeoulApiError
    // (category=quota/auth/transient/...) 인스턴스가 그대로 ErrorFallback의
    // category 분기까지 도달. 직접 `arrivalService.getArrivals` 호출자는
    // throwOnError 기본값(false)이라 cache fallback 동작 유지 — 본 wrapper
    // 만 ErrorFallback path로 opt-in.
    return arrivalService.subscribe(
      stationName,
      (info, error) => {
        callback(this.adaptArrivalInfoToRealtimeData(info), error);
      },
      intervalMs,
      subscribeOptions.keepPollingInBackground
        ? { throwOnError: true, keepPollingInBackground: true }
        : { throwOnError: true },
    );
  }

  /**
   * Adapter: convert arrivalService's `ArrivalInfo` to legacy `RealtimeTrainData`.
   *
   * Maintains backward compatibility for legacy consumers of
   * {@link subscribeToRealtimeUpdates}. New code should consume `ArrivalInfo`
   * directly via {@link arrivalService.subscribe}.
   */
  private adaptArrivalInfoToRealtimeData(
    info: ArrivalInfo | null
  ): RealtimeTrainData | null {
    if (!info) return null;

    // Only the empty pause-window result has no lastUpdated; arithmetic still needs an anchor.
    const anchor = info.lastUpdated ?? new Date();
    const trains: Train[] = info.arrivals.map((arrival) => ({
      id: arrival.trainId,
      lineId: arrival.lineId,
      currentStationId: info.stationId,
      nextStationId: null,
      finalDestination: arrival.destination || '종착역 미확인',
      direction: arrival.direction,
      // Anchor to the fetch time, not Date.now(): arrivalSeconds is relative to
      // when the snapshot was fetched (convertToAppTrain already compensates
      // recptnDt latency up to that point). A cached ArrivalInfo is re-adapted
      // on every callback while the API is failing; anchoring to now made its
      // ETA never age, so "0분" stuck forever (#360).
      arrivalTime:
        arrival.arrivalSeconds !== null
          ? new Date(anchor.getTime() + arrival.arrivalSeconds * 1000)
          : null,
      status: TrainStatus.NORMAL,
      lastUpdated: anchor,
      delayMinutes: 0,
      trainType: arrival.trainType,
    }));

    return {
      stationId: info.stationId,
      trains,
      lastUpdated: info.lastUpdated,
    };
  }

  /**
   * Unsubscribe from all realtime updates
   */
  unsubscribeAll(): void {
    // Clear all intervals
    for (const intervalId of this.activeIntervals.values()) {
      clearInterval(intervalId);
    }
    this.activeIntervals.clear();
    this.subscribers.clear();
  }

  /**
   * Clean up all resources - call when service is no longer needed
   */
  destroy(): void {
    this.unsubscribeAll();
  }

  /**
   * Get sync status
   */
  getSyncStatus(): DataSyncStatus {
    return { ...this.syncStatus };
  }

  /**
   * Force sync with all data sources
   */
  async forceSync(): Promise<boolean> {
    try {
      this.syncStatus.pendingSyncs = 1;
      
      // Test Seoul API connectivity
      const isSeoulApiOnline = await seoulSubwayApi.checkServiceStatus();
      
      // Clear old errors
      this.syncStatus.errors = [];
      
      if (isSeoulApiOnline) {
        this.updateSyncStatus(true);
        return true;
      } else {
        throw new Error('Seoul API is not accessible');
      }
    } catch (error) {
      console.error('Force sync failed:', error);
      this.updateSyncStatus(false, error instanceof Error ? error.message : 'Force sync failed');
      return false;
    } finally {
      this.syncStatus.pendingSyncs = 0;
    }
  }

  /**
   * Clear all cached data
   */
  async clearCache(): Promise<void> {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const cacheKeys = keys.filter(key => key.startsWith(this.CACHE_PREFIX));
      await AsyncStorage.multiRemove(cacheKeys);
    } catch (error) {
      console.error('Error clearing cache:', error);
    }
  }

  /**
   * Get cache info for debugging
   */
  async getCacheInfo(): Promise<{ totalItems: number; totalSize: number; items: string[] }> {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const cacheKeys = keys.filter(key => key.startsWith(this.CACHE_PREFIX));
      
      let totalSize = 0;
      for (const key of cacheKeys) {
        const item = await AsyncStorage.getItem(key);
        if (item) {
          totalSize += item.length;
        }
      }

      return {
        totalItems: cacheKeys.length,
        totalSize,
        items: cacheKeys.map(key => key.replace(this.CACHE_PREFIX, ''))
      };
    } catch (error) {
      console.error('Error getting cache info:', error);
      return { totalItems: 0, totalSize: 0, items: [] };
    }
  }

  // Private helper methods

  private async setCachedData<T>(key: string, data: T, duration: number): Promise<void> {
    try {
      const cachedItem: CachedData<T> = {
        data,
        timestamp: Date.now(),
        expiry: Date.now() + duration
      };
      
      await AsyncStorage.setItem(`${this.CACHE_PREFIX}${key}`, JSON.stringify(cachedItem));
    } catch (error) {
      console.error('Error setting cached data:', error);
    }
  }

  private async getCachedData<T>(key: string): Promise<T | null> {
    try {
      const cached = await AsyncStorage.getItem(`${this.CACHE_PREFIX}${key}`);
      if (!cached) return null;

      const cachedItem: CachedData<T> = JSON.parse(cached);
      
      if (Date.now() > cachedItem.expiry) {
        // Clean up expired cache
        await AsyncStorage.removeItem(`${this.CACHE_PREFIX}${key}`);
        return null;
      }

      return cachedItem.data;
    } catch (error) {
      console.error('Error getting cached data:', error);
      return null;
    }
  }

  private updateSyncStatus(isOnline: boolean, error?: string): void {
    this.syncStatus.isOnline = isOnline;
    this.syncStatus.lastSync = new Date();
    
    if (error) {
      this.syncStatus.errors.push(`${new Date().toISOString()}: ${error}`);
      // Keep only last 10 errors
      if (this.syncStatus.errors.length > 10) {
        this.syncStatus.errors = this.syncStatus.errors.slice(-10);
      }
    }
  }
}

// Export singleton instance
export const dataManager = new DataManager();
export type { RealtimeTrainData, DataSyncStatus };
