/**
 * Delay Detection Hook
 * Seoul Open Data API에서 실시간 지연 정보를 감지합니다
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { isUserIdle, subscribeUserActivity } from '@/services/activity/userActivity';
import { arrivalService } from '@/services/arrival/arrivalService';
import type { DelayInfo } from '@/components/delays/DelayAlertBanner';

// 지연 감지 키워드
const DELAY_KEYWORDS = [
  '지연',
  '운행지연',
  '서행',
  '운행중지',
  '운행중단',
  '장애',
  '고장',
  '사고',
  '점검',
];

// 노선별 대표 역 (지연 감지용)
const LINE_REPRESENTATIVE_STATIONS: Record<string, string> = {
  '1': '서울역',
  '2': '강남',
  '3': '교대',
  '4': '동대문역사문화공원',
  '5': '광화문',
  '6': '삼각지',
  '7': '건대입구',
  '8': '잠실',
  '9': '여의도',
};

interface UseDelayDetectionOptions {
  /** 폴링 간격 (ms). 기본값: 60000 (1분) */
  pollingInterval?: number;
  /** 감시할 노선 목록. 기본값: 전체 노선 */
  lineIds?: string[];
  /** 자동 폴링 활성화. 기본값: true */
  autoPolling?: boolean;
  /**
   * 훅 활성화 여부. 기본값: true.
   * false면 초기 fetch와 폴링 모두 중단되며, 진행 중 fetch도 setState를 무시한다.
   * 화면 포커스 게이트(useIsFocused 등)와 결합해 백그라운드 폴링을 막는다.
   */
  enabled?: boolean;
}

interface UseDelayDetectionResult {
  /** 현재 감지된 지연 정보 목록 */
  delays: DelayInfo[];
  /** 로딩 상태 */
  loading: boolean;
  /** 에러 메시지 */
  error: string | null;
  /** 마지막 업데이트 시간 */
  lastUpdated: Date | null;
  /** 수동 새로고침 함수 */
  refresh: () => Promise<void>;
}

/**
 * 도착 메시지에서 지연을 감지합니다.
 *
 * 입력은 arrivalService가 정규화한 `arrivalMessage`(원본 arvlMsg2 우선, 없으면
 * arvlMsg3) 문자열이다. 지연 키워드(지연·서행·운행중지 등)는 arvlMsg2에 실리므로
 * 단일 문자열만으로 충분하다.
 */
function detectDelayFromArrival(message: string): {
  isDelayed: boolean;
  delayMinutes: number;
  reason?: string;
} {
  // 지연 키워드 검색
  const hasDelayKeyword = DELAY_KEYWORDS.some(keyword =>
    message.includes(keyword)
  );

  if (!hasDelayKeyword) {
    return { isDelayed: false, delayMinutes: 0 };
  }

  // 지연 시간 추출 시도 (예: "약 10분 지연"). 정규식은 "N분 지연/서행"만 좁게 매칭한다
  // (도착시간 "2분후" 같은 숫자를 지연 시간으로 오추출하지 않기 위함).
  // 분 추출 실패 시 거짓 "5분"을 단정하지 않고 0(시간 미상)으로 둔다 — 중대 장애를
  // 약하게 표시할 위험을 제거. 표시 레이어가 0을 "지연(분 미상)"으로 정직하게 렌더한다.
  const minuteMatch = message.match(/(\d+)\s*분\s*(지연|서행)/);
  const delayMinutes = minuteMatch && minuteMatch[1] ? parseInt(minuteMatch[1], 10) : 0;

  // 지연 원인 추출
  let reason: string | undefined;
  if (message.includes('고장')) reason = '열차 고장';
  else if (message.includes('사고')) reason = '사고 발생';
  else if (message.includes('점검')) reason = '시설 점검';
  else if (message.includes('혼잡')) reason = '역 혼잡';
  else reason = '운행 지연';

  return { isDelayed: true, delayMinutes, reason };
}

/**
 * Seoul Open Data API를 사용하여 실시간 지연 정보를 감지하는 훅
 */
export function useDelayDetection(
  options: UseDelayDetectionOptions = {}
): UseDelayDetectionResult {
  const {
    pollingInterval = 60000, // 1분
    lineIds: lineIdsProp,
    autoPolling = true,
    enabled = true,
  } = options;

  const defaultLineIds = useMemo(() => Object.keys(LINE_REPRESENTATIVE_STATIONS), []);
  // Stabilize lineIds reference to prevent infinite re-renders
  const lineIds = useMemo(
    () => lineIdsProp ?? defaultLineIds,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lineIdsProp?.join(','), defaultLineIds]
  );

  const [delays, setDelays] = useState<DelayInfo[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const isMountedRef = useRef<boolean>(true);
  const loadingRef = useRef<boolean>(false);
  const pollingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /**
   * 지정된 노선들의 지연 정보를 조회합니다
   */
  const fetchDelays = useCallback(async (): Promise<void> => {
    if (loadingRef.current) return;

    loadingRef.current = true;
    setLoading(true);
    setError(null);

    try {
      const detectedDelays: DelayInfo[] = [];
      const delayMap = new Map<string, DelayInfo>(); // 중복 방지

      // 각 노선의 대표 역에서 도착 정보 조회.
      //
      // arrivalService.getArrivals를 경유한다(seoulSubwayApi.getRealtimeArrival
      // 직접 호출 금지). 직접 호출은 StationDetail과 같은 per-station rate-limit
      // 키를 캐시 공유 없이 리셋해, 상세 화면 첫 로드를 최대 30초 throttle로
      // 굶주리게 만들었다. 공유 캐시 계층을 통하면 30초 윈도 안의 중복 요청은
      // 캐시로 흡수되어 rate-limit 충돌이 사라진다.
      const fetchPromises = lineIds.map(async (lineId) => {
        const stationName = LINE_REPRESENTATIVE_STATIONS[lineId];
        if (!stationName) return;

        try {
          const info = await arrivalService.getArrivals(stationName);

          // arrivalService는 lineId를 "1".."9"로 정규화하므로 직접 비교한다.
          const lineArrivals = info.arrivals.filter((a) => a.lineId === lineId);

          // 각 도착 정보에서 지연 감지
          for (const arrival of lineArrivals) {
            const detection = detectDelayFromArrival(arrival.arrivalMessage);

            if (detection.isDelayed && !delayMap.has(lineId)) {
              const delayInfo: DelayInfo = {
                lineId,
                lineName: `${lineId}호선`,
                delayMinutes: detection.delayMinutes,
                reason: detection.reason,
                timestamp: new Date(),
              };
              delayMap.set(lineId, delayInfo);
            }
          }
        } catch (lineError) {
          console.warn(`Failed to fetch delays for line ${lineId}:`, lineError);
        }
      });

      await Promise.allSettled(fetchPromises);

      // Map을 배열로 변환
      delayMap.forEach(delay => detectedDelays.push(delay));

      // 지연 시간 순으로 정렬 (큰 지연부터)
      detectedDelays.sort((a, b) => b.delayMinutes - a.delayMinutes);

      if (isMountedRef.current) {
        setDelays(detectedDelays);
        setLastUpdated(new Date());
      }
    } catch (err) {
      console.error('Error detecting delays:', err);
      if (isMountedRef.current) {
        setError('지연 정보를 가져오는데 실패했습니다');
      }
    } finally {
      loadingRef.current = false;
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [lineIds]);

  /**
   * 수동 새로고침
   */
  const refresh = useCallback(async (): Promise<void> => {
    await fetchDelays();
  }, [fetchDelays]);

  // 초기 로드 및 폴링 설정
  useEffect(() => {
    isMountedRef.current = true;

    if (!enabled) {
      // 비활성 상태: fetch도 polling도 하지 않음.
      // 진행 중인 fetch가 있다면 isMountedRef로 setState가 차단된다.
      return () => {
        isMountedRef.current = false;
      };
    }

    // 초기 조회
    fetchDelays();

    const canPoll = autoPolling && pollingInterval >= 30000; // 최소 30초
    // 유휴(IDLE_PAUSE_MS 무조작) 중에는 tick을 건너뛰고, background에서는 interval을
    // 멈춘다('inactive'는 무시 — arrivalService와 같은 규칙).
    const startPolling = (): void => {
      if (!canPoll || pollingTimerRef.current) return;
      pollingTimerRef.current = setInterval(() => {
        if (isUserIdle()) return;
        fetchDelays();
      }, pollingInterval);
    };
    const stopPolling = (): void => {
      if (!pollingTimerRef.current) return;
      clearInterval(pollingTimerRef.current);
      pollingTimerRef.current = null;
    };

    let appState: AppStateStatus = AppState.currentState;
    if (appState !== 'background') startPolling();

    const subscription = AppState.addEventListener('change', (next: AppStateStatus) => {
      const prev = appState;
      appState = next;
      if (next === 'background') {
        stopPolling();
        return;
      }
      if (prev === 'background' && next === 'active') {
        startPolling();
        fetchDelays();
      }
    });
    // 유휴 후 첫 터치: 즉시 1회 갱신 (fetch 중이면 loadingRef가 중복을 막는다)
    const unsubscribeWake = subscribeUserActivity(() => {
      if (appState === 'background') return;
      fetchDelays();
    });

    return () => {
      isMountedRef.current = false;
      stopPolling();
      subscription.remove();
      unsubscribeWake();
    };
  }, [enabled, autoPolling, pollingInterval, fetchDelays]);

  return {
    delays,
    loading,
    error,
    lastUpdated,
    refresh,
  };
}

export default useDelayDetection;
