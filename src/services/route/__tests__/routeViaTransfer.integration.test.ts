/**
 * routeVia — 고른 환승역에서 실제로 갈아타는지 실제 그래프로 확인한다.
 *
 * 두 최단 구간을 그냥 이어 붙이면 환승역을 지나쳤다가 같은 노선으로 되돌아오는
 * 경로가 나온다(산곡→건대입구→선릉이 강남구청을 두 번 지나던 문제).
 */
import { routeVia } from '@services/route/routeVia';
import { getFastestRoute } from '@services/route/kShortestPath';
import { resolveInternalStationId } from '@utils/stationIdResolver';
import { LINE_STATIONS, STATIONS } from '@/utils/subwayMapData';
import { AVG_TRANSFER_TIME, type Route, type RouteSegment } from '@models/route';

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

// 구간 → 하위 노선(`2::0` 본선, `2::2` 신정지선). 한 구간은 하위 노선 하나에만 속한다.
const SUB_LINE_OF_HOP = new Map<string, string>();

const subLineOf = (s: RouteSegment): string =>
  SUB_LINE_OF_HOP.get(`${s.lineId}|${s.fromStationId}|${s.toStationId}`)!;

/** 그래프와 같은 기준: 들어온 하위 노선과 나가는 하위 노선이 다르면 환승이다. */
const changesLineAt = (route: Route, via: string): boolean => {
  const rides = route.segments.filter((s) => !s.isTransfer);
  const into = rides.find((s) => s.toStationId === via);
  const out = rides.find((s) => s.fromStationId === via);
  return !!into && !!out && subLineOf(into) !== subLineOf(out);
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

// 역 단위 인접 목록: 역 → [이웃 역, 하위 노선].
const ADJACENT = new Map<string, [string, string][]>();
const link = (a: string, b: string, line: string, sub: number): void => {
  const subLine = `${line}::${sub}`;
  SUB_LINE_OF_HOP.set(`${line}|${a}|${b}`, subLine);
  SUB_LINE_OF_HOP.set(`${line}|${b}|${a}`, subLine);
  ADJACENT.set(a, [...(ADJACENT.get(a) ?? []), [b, subLine]]);
  ADJACENT.set(b, [...(ADJACENT.get(b) ?? []), [a, subLine]]);
};
Object.entries(LINE_STATIONS).forEach(([line, subs]) =>
  subs.forEach((ids, sub) => {
    ids.slice(1).forEach((id, i) => link(ids[i]!, id, line, sub));
    if (line === '2' && sub === 0) link(ids[ids.length - 1]!, ids[0]!, line, sub);
  }),
);

/**
 * 구현과 무관한 존재 판정: via에서 서로 다른 하위 노선으로 나가 from과 to에 각각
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

describe('routeVia — 본선↔지선도 갈아타는 것이다', () => {
  const autoTransfersAt = (auto: Route, via: string): boolean =>
    auto.segments.some((s) => s.isTransfer && s.fromStationId === via) && !revisits(auto);

  it.each([
    ['문래 → 양천구청', '0235', '0248', 11.4],
    ['양천구청 → 문래', '0248', '0235', 11.4],
    ['양천구청 → 강남', '0248', '0222', 42.2],
    ['강남 → 양천구청', '0222', '0248', 42.2],
    ['신정네거리 → 구로디지털단지', '0249', '0232', 17.0],
    ['신정네거리 → 홍대입구', '0249', '0239', 25.4],
  ])('%s: 신도림을 고르면 자동 경로와 같다', (_label, fromCd, toCd, minutes) => {
    const from = resolveInternalStationId(fromCd)!;
    const to = resolveInternalStationId(toCd)!;
    const auto = getFastestRoute(from, to)!;
    const route = routeVia(from, 'sindorim', to)!;

    expect(route.totalMinutes).toBeCloseTo(minutes, 6);
    expect(transferNames(route)).toEqual(['신도림']);
    expect(route.segments).toEqual(auto.segments);
  });

  it.each([
    ['konkuk_univ', 100.98],
    ['gangnam_gu_office', 75.8],
    ['daelim', 76.56],
    ['sindorim', 83.6],
  ])('산곡 ↔ 선릉, %s: 다른 노선 간 환승 시간은 그대로다', (via, minutes) => {
    expect(routeVia(SANGOK, via, 'seolleung')!.totalMinutes).toBeCloseTo(minutes, 2);
    expect(routeVia('seolleung', via, SANGOK)!.totalMinutes).toBeCloseTo(minutes, 2);
  });

  it('같은 하위 노선으로 분기역을 지나가면 환승이 아니다 (뚝섬 → 성수 → 건대입구)', () => {
    const trunk = LINE_STATIONS['2']![0]!;
    const seongsu = trunk.indexOf('seongsu');
    const route = routeVia(trunk[seongsu - 1]!, 'seongsu', trunk[seongsu + 1]!)!;

    expect(route.transferCount).toBe(0);
  });

  it('이어 붙인 경로가 되돌아가면 본선↔지선 환승으로 다시 찾는다 (도화 → 구로 → 구일)', () => {
    const idOf = (name: string): string =>
      LINE_STATIONS['1']!.flat().find((id) => STATIONS[id]!.name === name)!;
    const route = routeVia(idOf('도화'), 'guro', idOf('구일'))!;

    expect(revisits(route)).toBe(false);
    expect(changesLineAt(route, 'guro')).toBe(true);
  });

  // 분기역 전수: 한 노선의 하위 노선 둘 이상에 있는 역.
  const junctions = Object.entries(LINE_STATIONS).flatMap(([line, subs]) =>
    [...new Set(subs.flat())]
      .map((id) => ({ line, id, subs: subs.filter((ids) => ids.includes(id)) }))
      .filter((junction) => junction.subs.length > 1),
  );

  it.each(junctions.map((j) => [`${j.line} ${STATIONS[j.id]!.name}`, j] as const))(
    '%s: 자동 경로가 여기서 갈아타면, 직접 골라도 느려지지 않는다',
    (_label, { id: via, subs }) => {
      const near = subs.map((ids) => {
        const at = ids.indexOf(via);
        return [at - 3, at - 1, at + 1, at + 3]
          .map((i) => ids[i])
          .filter((id): id is string => !!id && id !== via);
      });
      const pairs = near.flatMap((froms, i) =>
        near.flatMap((tos, j) => (i === j ? [] : froms.flatMap((f) => tos.map((t) => [f, t])))),
      );
      const compared = pairs.flatMap(([from, to]) => {
        const auto = getFastestRoute(from!, to!);
        if (!auto || !autoTransfersAt(auto, via)) return [];
        const route = routeVia(from!, via, to!)!;
        return [{ from, to, auto: auto.totalMinutes, chosen: route.totalMinutes }];
      });

      expect(compared.length).toBeGreaterThan(0);
      expect(compared.filter((c) => c.chosen > c.auto + 1e-6)).toEqual([]);
    },
  );

  it.each(
    junctions
      .filter((j) => STATIONS[j.id]!.lines.length === 1)
      .map((j) => [`${j.line} ${STATIONS[j.id]!.name}`, j] as const),
  )('%s: 노선이 하나뿐인 분기역도 환승 표시와 시간이 들어간다', (_label, { id: via, subs }) => {
    const [from, to] = subs.map((ids) => ids[ids.indexOf(via) - 1] ?? ids[ids.indexOf(via) + 1]!);
    const auto = getFastestRoute(from!, to!)!;
    const route = routeVia(from!, via, to!)!;

    expect(transferNames(auto)).toEqual([STATIONS[via]!.name]);
    expect(route.segments).toEqual(auto.segments);
  });
});

describe('routeVia — 자동 경로가 고른 역에서 이미 갈아타면 자동 경로보다 느리지 않다', () => {
  const idOf = (line: string, name: string): string =>
    LINE_STATIONS[line]!.flat().find((id) => STATIONS[id]!.name === name)!;

  it.each([
    ['신중동 → 응암 → 역촌', idOf('7', '신중동'), idOf('6', '응암'), idOf('6', '역촌'), 43.68, 4],
    ['도림천 → 신도림 → 구파발', idOf('2', '도림천'), 'sindorim', idOf('3', '구파발'), 52.96, 4],
    ['양천구청 → 신도림 → 구파발', idOf('2', '양천구청'), 'sindorim', idOf('3', '구파발'), 55.76, 4],
    ['일원 → 병점 → 서동탄', idOf('3', '일원'), idOf('1', '병점'), idOf('1', '서동탄'), 60.25, 4],
    ['까치산 → 임진강 → 도라산', idOf('5', '까치산'), idOf('gyeongui', '임진강'), idOf('gyeongui', '도라산'), 58.96, 4],
    ['충정로 → 신도림 → 신정네거리', idOf('2', '충정로'), 'sindorim', idOf('2', '신정네거리'), 33.12, 2],
    ['도림천 → 신도림 → 충정로', idOf('2', '도림천'), 'sindorim', idOf('2', '충정로'), 27.52, 2],
  ])('%s', (_label, from, via, to, minutes, transfers) => {
    const route = routeVia(from, via, to)!;

    expect(route.totalMinutes).toBeCloseTo(minutes, 2);
    expect(route.transferCount).toBe(transfers);
    expect(transferNames(route)).toContain(STATIONS[via]!.name);
    // 자동 경로 전용 필드(라벨·요금)는 붙지 않는다.
    expect(Object.keys(route).sort()).toEqual([
      'lineIds',
      'segments',
      'totalMinutes',
      'transferCount',
    ]);
  });

  it('이어 붙인 경로가 자동 경로보다 빠르면 그대로 쓴다 (용답 → 성수 → 선릉)', () => {
    const from = idOf('2', '용답');
    const route = routeVia(from, 'seongsu', 'seolleung')!;

    expect(transferNames(getFastestRoute(from, 'seolleung')!)).toContain('성수');
    expect(route.totalMinutes).toBeCloseTo(28.38, 2);
  });

  // 고정 표본: 고르게 뽑은 역끼리의 자동 경로가 실제로 갈아타는 모든 역을 직접 고른다.
  const graphStations = [...ADJACENT.keys()];
  const every = (step: number, offset: number): string[] =>
    graphStations.filter((_, i) => i % step === offset);
  const isJunction = (id: string): boolean =>
    Object.values(LINE_STATIONS).some((subs) => subs.filter((ids) => ids.includes(id)).length > 1);

  it('다른 노선에서 출발·도착해도, 분기역과 일반 환승역 모두에서 성립한다', () => {
    const chosen = every(61, 3).flatMap((from) =>
      every(59, 7).flatMap((to) => {
        const auto = from === to ? null : getFastestRoute(from, to);
        if (!auto || revisits(auto)) return [];
        const crossLine = !STATIONS[from]!.lines.some((l) => STATIONS[to]!.lines.includes(l));
        return auto.segments
          .filter((s) => s.isTransfer)
          .map(({ fromStationId: via }) => ({
            od: [from, via, to].map((id) => STATIONS[id]!.name).join(' → '),
            group: `${isJunction(via) ? '분기역' : '일반'}/${crossLine ? '다른 노선' : '같은 노선'}`,
            slower: routeVia(from, via, to)!.totalMinutes - auto.totalMinutes > 1e-6,
          }));
      }),
    );
    const groups = new Set(chosen.map((c) => c.group));

    expect(groups).toContain('분기역/다른 노선');
    expect(groups).toContain('일반/다른 노선');
    expect(chosen.filter((c) => c.slower).map((c) => c.od)).toEqual([]);
  });
});
