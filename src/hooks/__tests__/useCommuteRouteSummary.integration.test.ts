/**
 * useCommuteRouteSummary — integration test (real services).
 *
 * Unit test (`useCommuteRouteSummary.test.ts`) mocks `@services/route` to
 * exercise the hook's contract; this file pins the actual data + algorithm
 * + fare-table pipeline so that:
 *   - line-speed-weighting Phase의 가중치 변화가 hook 결과를 깨면 회귀 catch
 *   - boundary normalize (external station_cd ↔ internal slug) 실측 검증
 *
 * Anchor OD: 산곡(외부 '3762', slug 's_ec82b0ea') ↔ 선릉(외부 '0220', slug
 * 'seolleung'). Phase 목표는 강남구청 환승(7+수인분당) 경로가 fastest로
 * 선택되는 것 — `getDiverseRoutes[0]` 반환과 정확히 일치해야 함.
 */
import { renderHook } from '@testing-library/react-native';
import { routeVia } from '@services/route/routeVia';
import { useCommuteRouteSteps } from '../useCommuteRouteSteps';
import { useCommuteRouteSummary } from '../useCommuteRouteSummary';

describe('useCommuteRouteSummary — integration (no service mocks)', () => {
  it('산곡↔선릉 (외부 station_cd 입력): ready=true, 강남구청 환승 1회, 32역, 요금 ~2000원', () => {
    // 외부 station_cd 입력 — 온보딩이 실제로 persist 하는 형태.
    const { result } = renderHook(() =>
      useCommuteRouteSummary('3762', '0220'),
    );
    expect(result.current.ready).toBe(true);
    expect(result.current.transferCount).toBe(1);
    expect(result.current.stationCount).toBe(32);
    expect(result.current.fareKrw).toBe(2000);
    // 시간은 ±15% 가드. 알고리즘 출력 ~75.8min.
    expect(result.current.rideMinutes).toBeGreaterThan(65);
    expect(result.current.rideMinutes).toBeLessThan(90);
    // lineId = 첫 탑승(비환승) segment 노선 — 산곡은 7호선에서 탑승. 실그래프로
    // 검증해 mock-only 사각을 닫는다(home 카드 중앙 배지 소스).
    expect(result.current.lineId).toBe('7');
  });

  it('산곡↔선릉 legs: 7호선 → 강남구청 환승 → 2번째 노선, 역 수 합 = stationCount', () => {
    const { result } = renderHook(() => useCommuteRouteSummary('3762', '0220'));
    const legs = result.current.legs ?? [];
    expect(legs).toHaveLength(2);
    expect(legs[0]?.lineId).toBe('7');
    expect(legs[0]?.toStationName).toBe('강남구청');
    expect(legs[1]?.fromStationName).toBe('강남구청');
    expect(legs[1]?.lineId).toBe('bundang');
    expect(legs.reduce((n, l) => n + l.stationCount, 0)).toBe(result.current.stationCount);
  });

  it('산곡→선릉, 건대입구 환승: 추천 분·요약·길안내 단계가 모두 같은 경로다', () => {
    // 온보딩 추천은 slug로 routeVia를 부르고, 저장 후 화면은 station_cd로 훅을 부른다.
    const recommended = routeVia('s_ec82b0ea', 'konkuk_univ', 'seolleung')!;
    const { result: summary } = renderHook(() => useCommuteRouteSummary('3762', '0220', '0212'));
    const { result: steps } = renderHook(() => useCommuteRouteSteps('3762', '0220', '0212'));

    expect(summary.current.rideMinutes).toBe(recommended.totalMinutes);
    expect(summary.current.legs?.map((l) => [l.lineName, l.toStationName])).toEqual([
      ['7호선', '건대입구'],
      ['2호선', '선릉'],
    ]);
    const transfers = steps.current.flatMap((s) => (s.kind === 'transfer' ? [s.stationName] : []));
    expect(transfers).toEqual(['건대입구']);
    expect(steps.current.reduce((sum, s) => sum + s.durationMinutes, 0)).toBeCloseTo(
      recommended.totalMinutes,
      6,
    );
  });

  it('산곡↔선릉 (internal slug 입력): boundary normalize도 동일 결과', () => {
    // resolveInternalStationId가 slug pass-through 하므로 외부/내부 입력 동일.
    const { result } = renderHook(() =>
      useCommuteRouteSummary('s_ec82b0ea', 'seolleung'),
    );
    expect(result.current.ready).toBe(true);
    expect(result.current.transferCount).toBe(1);
    expect(result.current.stationCount).toBe(32);
    expect(result.current.fareKrw).toBe(2000);
  });

  it('빈 입력: ready=false (회귀 가드)', () => {
    const { result } = renderHook(() =>
      useCommuteRouteSummary(undefined, undefined),
    );
    expect(result.current).toEqual({ ready: false });
  });

  it('unresolvable id: ready=false', () => {
    // station_cd가 stations.json에도 seoulStations.json에도 없는 가짜 코드.
    const { result } = renderHook(() =>
      useCommuteRouteSummary('99999', '0220'),
    );
    expect(result.current.ready).toBe(false);
  });
});
