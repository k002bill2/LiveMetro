/**
 * useGuidanceKeepAlive — 길안내 위치 세션(잠금 중 JS 생존용 keep-alive)의 시작·정지를
 * 결정하는 단일 소유자. 위치 세션이 필요한 구간은 승강장 대기(board/transfer)뿐이다:
 * 대기 중에는 실시간 폴링으로 출발을 감지하고 탑승 알림을 다시 예약해야 하지만,
 * ride 중 하차 알림은 진입 시 로컬 알림으로 미리 예약돼 JS 없이도 OS가 울린다.
 *
 * 계약:
 * - 시작은 `shouldKeepAlive && isAppActive`일 때만 — iOS 「사용하는 동안」 권한과
 *   Android 12+ FGS는 포그라운드에서 시작한 세션만 허용한다. background에서 조건이
 *   참이 되면 보류하고 다음 active 전이에서 평가한다(이미 돌던 세션은 유지).
 * - 정지는 `shouldKeepAlive`가 거짓이 되는 즉시(앱 상태 무관) 또는 언마운트 시.
 *   `getStopBarrier`가 promise(예: 하차 알림 예약)를 주면 그것이 settle된 뒤(최대
 *   STOP_BARRIER_TIMEOUT_MS) 정지한다 — 정지 직후 iOS가 프로세스를 suspend해도 알림
 *   예약은 끝나 있어야 하지만, 영원히 pending이어도 세션이 남지 않아야 한다.
 * - 앱 레벨 `useGuidanceBackgroundLocationSync`는 정지 전용 안전망이다.
 */
import { useEffect, useRef, useState } from 'react';
import {
  startGuidanceBackgroundLocation,
  stopGuidanceBackgroundLocation,
} from '@/services/guidance/guidanceBackgroundLocationTask';

/** 같은 대기 스텝에서 앱이 background로 머물 수 있는 keep-alive 상한. */
export const WAIT_KEEPALIVE_CAP_MS = 20 * 60_000;

export interface GuidanceKeepAliveOptions {
  /** 활성 세션 && 포커스 && 대기 스텝 && !isAtEnd && 상한 미도달. */
  readonly shouldKeepAlive: boolean;
  readonly isAppActive: boolean;
  /** 정지 전에 settle을 기다릴 promise(없으면 null → 즉시 정지). */
  readonly getStopBarrier?: () => Promise<unknown> | null;
}

/** barrier(예: 알림 예약)가 영원히 pending이어도 위치 세션이 꺼지도록 하는 대기 상한. */
export const STOP_BARRIER_TIMEOUT_MS = 10_000;

/** barrier settle(성공·실패 무관) 또는 상한 경과 중 먼저 오는 쪽에서 resolve. 타이머는 정리한다. */
const settleOrTimeout = (barrier: Promise<unknown>): Promise<void> =>
  new Promise<void>((resolve) => {
    const id = setTimeout(resolve, STOP_BARRIER_TIMEOUT_MS);
    void barrier
      .catch(() => undefined)
      .then(() => {
        clearTimeout(id);
        resolve();
      });
  });

const stopAfter = (
  barrier: Promise<unknown> | null,
  stillWanted: () => boolean,
  stop: () => void
): void => {
  if (barrier === null) {
    stop();
    return;
  }
  void settleOrTimeout(barrier).then(() => {
    if (!stillWanted()) stop();
  });
};

export const useGuidanceKeepAlive = ({
  shouldKeepAlive,
  isAppActive,
  getStopBarrier,
}: GuidanceKeepAliveOptions): void => {
  const barrierRef = useRef(getStopBarrier);
  barrierRef.current = getStopBarrier;
  const wantedRef = useRef(shouldKeepAlive);
  wantedRef.current = shouldKeepAlive;
  // 실제 stop 호출 횟수 — start가 끝나기 전에 stop이 먼저 실행된 경우만 감지한다.
  const stopCountRef = useRef(0);
  const stop = (): void => {
    stopCountRef.current += 1;
    void stopGuidanceBackgroundLocation();
  };

  useEffect(() => {
    if (!shouldKeepAlive) {
      stopAfter(barrierRef.current?.() ?? null, () => wantedRef.current, stop);
      return;
    }
    if (!isAppActive) return; // 보류 — 다음 active 전이에서 평가
    const stopsAtStart = stopCountRef.current;
    void startGuidanceBackgroundLocation().then(() => {
      // start 진행 중에 stop이 먼저 실행됐다면 방금 시작된 세션이 남는다 → 다시 정지.
      // (아직 barrier를 기다리는 stop은 start 이후에 실행되므로 여기서 건드리지 않는다.)
      if (stopCountRef.current !== stopsAtStart && !wantedRef.current) stop();
    });
    // stop은 ref만 만지는 안정 함수라 deps에서 제외한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldKeepAlive, isAppActive]);

  useEffect(
    () => () => {
      wantedRef.current = false;
      stopAfter(barrierRef.current?.() ?? null, () => false, stop);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
};

export interface WaitKeepAliveCapOptions {
  /** 현재 대기 스텝 식별자(세션:스텝 인덱스). 대기 스텝이 아니면 null. */
  readonly waitKey: string | null;
  readonly isAppActive: boolean;
}

/**
 * 같은 대기 스텝에서 앱이 background로 WAIT_KEEPALIVE_CAP_MS 넘게 머물면 true.
 * 탑승 확정이 안 된 채 잠금 상태로 대기 스텝에 갇혀 세션 TTL(3h)까지 위치 세션·
 * 폴링이 도는 꼬리를 자른다. foreground(사용자가 보는 중)에서는 걸지 않고, active
 * 복귀·대기 스텝 변경 시 리셋된다. 판정은 Date.now() + one-shot 타이머(표시 시계 무관).
 */
export const useWaitKeepAliveCap = ({ waitKey, isAppActive }: WaitKeepAliveCapOptions): boolean => {
  const [reached, setReached] = useState(false);
  useEffect(() => {
    setReached(false);
    if (waitKey === null || isAppActive) return undefined;
    const startedAtMs = Date.now();
    const id = setTimeout(() => {
      if (Date.now() - startedAtMs >= WAIT_KEEPALIVE_CAP_MS) setReached(true);
    }, WAIT_KEEPALIVE_CAP_MS);
    return () => clearTimeout(id);
  }, [waitKey, isAppActive]);
  return reached;
};

export default useGuidanceKeepAlive;
