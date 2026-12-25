/**
 * routeVia — 고른 환승역에서 실제로 갈아타는지 실제 그래프로 확인한다.
 *
 * 두 최단 구간을 그냥 이어 붙이면 환승역을 지나쳤다가 같은 노선으로 되돌아오는
 * 경로가 나온다(산곡→건대입구→선릉이 강남구청을 두 번 지나던 문제).
 */
import { routeVia } from '@services/route/routeVia';
import { getFastestRoute } from '@services/route/kShortestPath';
import { LINE_STATIONS, STATIONS } from '@/utils/subwayMapData';
import { AVG_TRANSFER_TIME, type Route } from '@models/route';

const SANGOK = 's_ec82b0ea';

const visitedStations = (route: Route): string[] => {
  const rides = route.segments.filter((s) => !s.isTransfer);
  return [rides[0]!.fromStationId, ...rides.map((s) => s.toStationId)];
};

const revisits = (route: Route): boolean => {
  const visited = visitedStations(route);
  return new Set(visited).size !== visited.length;
};

const transferNames = (route: Route): string[] =>
  route.segments.filter((s) => s.isTransfer).map((s) => s.fromStationName);

const changesLineAt = (route: Route, via: string): boolean => {
  const rides = route.segments.filter((s) => !s.isTransfer);
  const into = rides.find((s) => s.toStationId === via);
  const out = rides.find((s) => s.fromStationId === via);
  return !!into && !!out && into.lineId !== out.lineId;
};

/** 추천 목록과 같은 기준의 1회 환승 후보. */
const candidateVias = (from: string, to: string): string[] =>
  Object.entries(STATIONS)
    .filter(([id, s]) => {
      if (id === from || id === to) return false;
      const a = STATIONS[from]!.lines.find((l) => s.lines.includes(l));
      return !!a && STATIONS[to]!.lines.some((l) => l !== a && s.lines.includes(l));
    })
    .map(([id]) => id);

// 역 단위 인접 목록: 역 → [이웃 역, 노선].
const ADJACENT = new Map<string, [string, string][]>();
const link = (a: string, b: string, line: string): void => {
  ADJACENT.set(a, [...(ADJACENT.get(a) ?? []), [b, line]]);
  ADJACENT.set(b, [...(ADJACENT.get(b) ?? []), [a, line]]);
};
Object.entries(LINE_STATIONS).forEach(([line, subs]) =>
  subs.forEach((ids, sub) => {
    ids.slice(1).forEach((id, i) => link(ids[i]!, id, line));
    if (line === '2' && sub === 0) link(ids[ids.length - 1]!, ids[0]!, line);
  }),
);

/**
 * 구현과 무관한 존재 판정: via에서 서로 다른 노선으로 나가 from과 to에 각각
 * 닿는, 역이 겹치지 않는 두 길이 있는가 (역 용량 1, 유량 2의 최대 유량).
 */
const validRouteExists = (from: string, via: string, to: string): boolean => {
  const residual = new Map<string, Map<string, number>>();
  const arc = (u: string, v: string): void => {
    if (!residual.has(u)) residual.set(u, new Map());
    if (!residual.has(v)) residual.set(v, new Map());
    residual.get(u)!.set(v, 1);
    if (!residual.get(v)!.has(u)) residual.get(v)!.set(u, 0);
  };
  for (const [station, edges] of ADJACENT) {
    if (station === via) {
      edges.forEach(([next, line]) => {
        arc('S', `line:${line}`);
        arc(`line:${line}`, `${next}:in`);
      });
      continue;
    }
    arc(`${station}:in`, `${station}:out`);
    if (station === from || station === to) {
      arc(`${station}:out`, 'T');
      continue;
    }
    edges.forEach(([next]) => {
      if (next !== via) arc(`${station}:out`, `${next}:in`);
    });
  }
  const augment = (): boolean => {
    const previous = new Map<string, string>([['S', '']]);
    const queue = ['S'];
    for (let node = queue.shift(); node !== undefined; node = queue.shift()) {
      for (const [next, capacity] of residual.get(node) ?? []) {
        if (capacity === 0 || previous.has(next)) continue;
        previous.set(next, node);
        queue.push(next);
      }
    }
    if (!previous.has('T')) return false;
    for (let v = 'T'; v !== 'S'; v = previous.get(v)!) {
      const u = previous.get(v)!;
      residual.get(u)!.set(v, residual.get(u)!.get(v)! - 1);
      residual.get(v)!.set(u, residual.get(v)!.get(u)! + 1);
    }
    return true;
  };
  return augment() && augment();
};

/** 바꾸기 전 방식: 두 최단 구간을 그대로 이어 붙인 값. */
const stitched = (from: string, via: string, to: string) => {
  const a = getFastestRoute(from, via)!;
  const b = getFastestRoute(via, to)!;
  const into = a.segments[a.segments.length - 1]!.lineId;
  const changes = into !== b.segments[0]!.lineId;
  return {
    minutes: a.totalMinutes + b.totalMinutes + (changes ? AVG_TRANSFER_TIME : 0),
    rides: [...a.segments, ...b.segments].filter((s) => !s.isTransfer),
  };
};

describe('routeVia — 고른 환승역에서 갈아탄다', () => {
  it.each([
    ['산곡 → 선릉', SANGOK, 'seolleung', '7', '2'],
    ['선릉 → 산곡', 'seolleung', SANGOK, '2', '7'],
  ])('%s: 건대입구에서 갈아타고 되돌아가지 않는다', (_label, from, to, first, last) => {
    const route = routeVia(from, 'konkuk_univ', to)!;

    expect(transferNames(route)).toEqual(['건대입구']);
    expect(route.lineIds).toEqual([first, last]);
    expect(revisits(route)).toBe(false);
  });

  it.each(['gangnam_gu_office', 'daelim', 'sindorim'])(
    '산곡 → %s → 선릉: 이미 조건을 만족하는 결과는 그대로다',
    (via) => {
      const before = stitched(SANGOK, via, 'seolleung');
      const route = routeVia(SANGOK, via, 'seolleung')!;

      expect(route.segments.filter((s) => !s.isTransfer)).toEqual(before.rides);
      expect(route.totalMinutes).toBeCloseTo(before.minutes, 6);
    },
  );

  it('노선이 하나뿐인 역을 고르면 지금 방식의 결과를 유지한다', () => {
    const via = LINE_STATIONS['7']![0]!.find(
      (id) => STATIONS[id]!.lines.length === 1 && id !== SANGOK,
    )!;
    const before = stitched(SANGOK, via, 'seolleung');
    const route = routeVia(SANGOK, via, 'seolleung')!;

    expect(route.segments.filter((s) => !s.isTransfer)).toEqual(before.rides);
    expect(route.totalMinutes).toBeCloseTo(before.minutes, 6);
  });

  it.each([
    [SANGOK, 'seolleung'],
    ['seolleung', SANGOK],
    ['s_1032', 'seolleung'],
    ['seoul', 'seolleung'],
    ['hongdae', 'jamsil_8'],
    ['gangnam', 'jongno3ga_5'],
    ['nowon', 'yeouido_9'],
    ['s_1713', 'gangnam'],
  ])('%s → %s: 모든 추천 환승역에서, 가능하면 되돌아가지 않고 갈아탄다', (from, to) => {
    const vias = candidateVias(from, to);
    expect(vias.length).toBeGreaterThan(0);

    const broken = vias.filter((via) => {
      const route = routeVia(from, via, to);
      if (!route) return true;
      const satisfied = !revisits(route) && changesLineAt(route, via);
      return !satisfied && validRouteExists(from, via, to);
    });
    expect(broken.map((id) => STATIONS[id]!.name)).toEqual([]);
  });
});
