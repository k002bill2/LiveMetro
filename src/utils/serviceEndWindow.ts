/**
 * 역 상세 빈 상태의 "운행 종료" 판정 (KST 고정 — 기기 시간대 무관).
 *
 * - server 모드: 수집기 정지창 [01:00, 05:30) KST와 같은 판정
 *   (serverFallbackPolicy.isCollectionPausedKst). 이 창에서는 서버 캐시도 갱신되지
 *   않고 직접 조회도 막혀 있어, 다시 불러와도 결과가 바뀌지 않는다.
 * - direct 모드: 기존 휴리스틱 [02:00, 05:00) KST 유지. 첫차 ≥ 05:00, 막차는
 *   자정 후 ~01:00까지라 01:00~02:00은 일부 노선이 아직 운행할 수 있다.
 *   이전 구현은 now.getHours()(기기 TZ)였고 jest TZ pin에만 기대 결정적이었다 —
 *   해외 시간대 기기에서 틀리므로 epoch ms → KST 분으로 계산한다.
 */
import { isCollectionPausedKst } from '@/services/arrival/serverFallbackPolicy';
import type { ArrivalSource } from '@/services/arrival/arrivalSource';

const MINUTE_MS = 60_000;
const KST_OFFSET_MS = 9 * 60 * MINUTE_MS;
const MINUTES_PER_DAY = 24 * 60;

/** direct 모드 운행 종료 창 [02:00, 05:00) KST, 하루 중 분. */
export const DIRECT_SERVICE_END_START_MIN_KST = 120;
export const DIRECT_SERVICE_END_END_MIN_KST = 300;

export function isServiceEndWindow(nowMs: number, source: ArrivalSource): boolean {
  if (source === 'server') return isCollectionPausedKst(nowMs);
  const minuteOfDay = Math.floor((nowMs + KST_OFFSET_MS) / MINUTE_MS) % MINUTES_PER_DAY;
  return (
    minuteOfDay >= DIRECT_SERVICE_END_START_MIN_KST &&
    minuteOfDay < DIRECT_SERVICE_END_END_MIN_KST
  );
}
