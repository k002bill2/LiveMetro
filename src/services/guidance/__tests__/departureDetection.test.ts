/**
 * departureDetection — 순수 출발 감지 단위 테스트.
 *
 * 도착(arvlCd '2') 열차는 상위 레이어에서 이미 필터링되므로, 출발은
 * "직전 스냅샷에서 ETA≈0이던 열차 id가 다음 스냅샷에서 사라짐"으로 추론한다.
 * 지배 원칙: false-positive(미출발인데 진행)가 비싼 오류 → 보수적 게이트.
 */
import {
  detectDeparture,
  nearestAwaitedEtaSec,
  ARRIVING_ETA_THRESHOLD_SEC,
  ARRIVED_GRACE_SEC,
} from '../departureDetection';
import { TrainStatus, type Train } from '@/models/train';
import { LINE_STATIONS, STATIONS } from '@/utils/subwayMapData';

const NOW = 1_700_000_000_000;

const train = (over: Partial<Train> & { readonly id: string }): Train => ({
  lineId: '2',
  direction: 'up',
  currentStationId: 's1',
  nextStationId: null,
  finalDestination: '성수',
  status: TrainStatus.NORMAL,
  arrivalTime: null,
  delayMinutes: 0,
  lastUpdated: new Date(NOW),
  ...over,
});

/** Train whose ETA is `etaSec` seconds from NOW. */
const arriving = (id: string, etaSec: number, over: Partial<Train> = {}): Train =>
  train({ id, arrivalTime: new Date(NOW + etaSec * 1000), ...over });

describe('detectDeparture', () => {
  const awaitedLine2 = { lineId: '2', directionName: null };

  it('returns not-departed when prev is null (first snapshot)', () => {
    const result = detectDeparture({
      prev: null,
      next: [arriving('A', 10)],
      awaited: awaitedLine2,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('returns not-departed for empty→empty snapshots', () => {
    const result = detectDeparture({
      prev: [],
      next: [],
      awaited: awaitedLine2,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('detects departure: an arriving train (eta within threshold) vanishes', () => {
    const result = detectDeparture({
      prev: [arriving('A', 10)],
      next: [arriving('B', 180)], // a different, further-out train remains
      awaited: awaitedLine2,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: true, trainId: 'A' });
  });

  // H3: 빈 스냅샷(일일 한도·일시정지 창)은 출발 근거가 아니다 — 데이터 공백으로 자동 진행 금지.
  it('does NOT detect departure when the next snapshot is empty (data gap)', () => {
    const result = detectDeparture({
      prev: [arriving('A', 0)],
      next: [],
      awaited: awaitedLine2,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('does NOT detect departure when next has no train on the awaited line', () => {
    const result = detectDeparture({
      prev: [arriving('A', 0, { lineId: '2' }), arriving('L3', 60, { lineId: '3' })],
      next: [arriving('L3', 30, { lineId: '3' })],
      awaited: awaitedLine2,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('detects a train at the platform (eta exactly 0) vanishing while another line-2 train remains', () => {
    const result = detectDeparture({
      prev: [arriving('A', 0), arriving('B', 240)],
      next: [arriving('B', 210)],
      awaited: awaitedLine2,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: true, trainId: 'A' });
  });

  it('does NOT detect departure when the vanished train was beyond the threshold', () => {
    const result = detectDeparture({
      prev: [arriving('A', ARRIVING_ETA_THRESHOLD_SEC + 90)], // far away, not "arriving"
      next: [arriving('B', 400)],
      awaited: awaitedLine2,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('does NOT detect departure when the arriving train is still present', () => {
    const result = detectDeparture({
      prev: [arriving('A', 5)],
      next: [arriving('A', 0)], // same id, now at the platform — not gone
      awaited: awaitedLine2,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('ignores trains with null arrivalTime (never qualify)', () => {
    const result = detectDeparture({
      prev: [train({ id: 'A', arrivalTime: null })],
      next: [arriving('B', 400)],
      awaited: awaitedLine2,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('excludes ghost trains whose ETA is older than the arrived grace window', () => {
    const result = detectDeparture({
      prev: [arriving('A', -(ARRIVED_GRACE_SEC + 1))],
      next: [arriving('B', 400)],
      awaited: awaitedLine2,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('filters by numbered line: a vanished other-line train is not a departure', () => {
    // Transfer station: line-2 and line-3 trains mixed. Awaiting line 2.
    const result = detectDeparture({
      prev: [arriving('L2', 5, { lineId: '2' }), arriving('L3', 5, { lineId: '3' })],
      next: [arriving('L2', 0, { lineId: '2' })], // line-3 train vanished, line-2 stays
      awaited: { lineId: '2', directionName: null },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  // 예전 픽스처는 존재하지 않는 노선 'K2'를 확장 노선 대역으로 썼다. 확장 노선이
  // 노선 필터를 통째로 건너뛰던 시절엔 그래도 통했지만, canonical 필터가 붙은 지금은
  // 실재하는 노선이어야 감지 경로를 실제로 지난다. 수인분당선(청량리/인천 분기)으로 교체.
  it('degrades to manual on an extended (non-numbered) line without a direction', () => {
    const result = detectDeparture({
      prev: [arriving('K', 5, { lineId: '수인분당선' })],
      next: [],
      awaited: { lineId: '수인분당선', directionName: null },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('detects departure on an extended line when the direction matches', () => {
    const result = detectDeparture({
      prev: [
        arriving('match', 5, { lineId: '수인분당선', finalDestination: '청량리' }),
        arriving('other', 5, { lineId: '수인분당선', finalDestination: '인천' }),
      ],
      next: [arriving('other', 0, { lineId: '수인분당선', finalDestination: '인천' })],
      awaited: { lineId: '수인분당선', directionName: '청량리' },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: true, trainId: 'match' });
  });

  it('does NOT detect departure on an extended line when the matching train remains', () => {
    const result = detectDeparture({
      prev: [arriving('match', 5, { lineId: '수인분당선', finalDestination: '청량리' })],
      next: [arriving('match', 0, { lineId: '수인분당선', finalDestination: '청량리' })],
      awaited: { lineId: '수인분당선', directionName: '청량리' },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  // 실기기 QA(2026-08-29) 회귀: 환승역 스냅샷은 역 단위라 타 노선 열차가 섞인다.
  // 확장 노선이 필터를 건너뛰면 방면명이 우연히 일치하는 타 노선 열차의 출발로
  // 여정이 자동 진행됐다 — 가장 비싼 false positive.
  it('ignores an other-line train that vanishes on an extended line', () => {
    const result = detectDeparture({
      prev: [arriving('L2', 5, { lineId: '2', finalDestination: '청량리' })],
      next: [],
      awaited: { lineId: '수인분당선', directionName: '청량리' },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('ignores an other-line train even when it is the preferred destination', () => {
    const result = detectDeparture({
      prev: [arriving('L2', 5, { lineId: '2', finalDestination: '청량리' })],
      next: [],
      awaited: {
        lineId: '수인분당선',
        directionName: null,
        preferredDestinations: ['청량리'],
      },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('matches the graph slug lineId against the normalized Train.lineId domain', () => {
    const result = detectDeparture({
      prev: [arriving('SB', 5, { lineId: '수인분당선', finalDestination: '청량리' })],
      next: [arriving('SB2', 400, { lineId: '수인분당선', finalDestination: '청량리' })],
      awaited: { lineId: 'bundang', directionName: '청량리' },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: true, trainId: 'SB' });
  });

  it('returns not-departed for an unknown or empty awaited lineId (fail-closed)', () => {
    const prev = [arriving('X', 5, { lineId: 'K2', finalDestination: '청량리' })];
    expect(
      detectDeparture({ prev, next: [], awaited: { lineId: 'K2', directionName: '청량리' }, nowMs: NOW })
    ).toEqual({ departed: false, trainId: null });
    expect(
      detectDeparture({ prev, next: [], awaited: { lineId: '', directionName: '청량리' }, nowMs: NOW })
    ).toEqual({ departed: false, trainId: null });
    expect(
      detectDeparture({
        prev,
        next: [],
        awaited: { lineId: 'incheon2', directionName: '청량리' },
        nowMs: NOW,
      })
    ).toEqual({ departed: false, trainId: null });
  });
});

describe('preferredDestinations', () => {
  it('선호 종점행 열차의 소멸만 출발로 판정한다', () => {
    const macheon = arriving('m1', 10, { lineId: '5', finalDestination: '마천' });
    const hanam = arriving('h1', 15, { lineId: '5', finalDestination: '하남검단산' });
    const result = detectDeparture({
      prev: [macheon, hanam],
      next: [hanam],
      awaited: { lineId: '5', directionName: '하남검단산', preferredDestinations: ['마천'] },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: true, trainId: 'm1' });
  });

  it('선호 밖 열차(방면 매칭 포함)가 사라져도 출발로 판정하지 않는다', () => {
    const macheon = arriving('m1', 10, { lineId: '5', finalDestination: '마천' });
    const hanam = arriving('h1', 15, { lineId: '5', finalDestination: '하남검단산' });
    const result = detectDeparture({
      prev: [macheon, hanam],
      next: [macheon],
      awaited: { lineId: '5', directionName: '하남검단산', preferredDestinations: ['마천'] },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('선호 밖 후보만 남으면 방면 폴백 없이 미출발로 판정한다', () => {
    // 선호가 없었다면 방면 매칭(하남검단산)으로 preferred=[h1] → 출발 판정되었을 상황.
    // 선호가 지정되면 후보를 선호 밖으로 넓히지 않으므로 pool이 비어 미출발이어야 한다.
    const hanam = arriving('h1', 15, { lineId: '5', finalDestination: '하남검단산' });
    const result = detectDeparture({
      prev: [hanam],
      next: [arriving('h2', 400, { lineId: '5', finalDestination: '하남검단산' })],
      awaited: { lineId: '5', directionName: '하남검단산', preferredDestinations: ['마천'] },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('선호가 빈 배열이면 기존 방면 동작과 동일하다', () => {
    const hanam = arriving('h1', 15, { lineId: '5', finalDestination: '하남검단산' });
    const result = detectDeparture({
      prev: [hanam],
      next: [arriving('h2', 400, { lineId: '5', finalDestination: '하남검단산' })],
      awaited: { lineId: '5', directionName: '하남검단산', preferredDestinations: [] },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: true, trainId: 'h1' });
  });
});

// 실측(2026-12-07, 감지 발화율 4%) 재현: 실제 데이터 모양.
// dataManager는 arrivalTime = 스냅샷 기준 시각(lastUpdated/fetchedAt) + arrivalSeconds로 찍고,
// 도착(arvlCd '1')은 arrivalSeconds 0, 진입('0')은 30이다. 감지는 *다음* 스냅샷이 온
// 시점(약 30초 뒤)의 Date.now()로 *직전* 스냅샷 열차의 ETA를 계산한다.
describe('real-data shaped sequences (rider boarded, must be detected)', () => {
  const POLL_MS = 30_000;
  const awaited = { lineId: '2', directionName: '성수' };
  /** 스냅샷 기준 시각 anchorMs에 arrivalSeconds로 찍힌 열차 (dataManager 어댑터와 동일). */
  const snapTrain = (id: string, anchorMs: number, arrivalSeconds: number): Train =>
    train({ id, arrivalTime: new Date(anchorMs + arrivalSeconds * 1000), lastUpdated: new Date(anchorMs) });

  it.each([3, 15, 33, 40])(
    'detects a train that was AT the platform (arvlCd 1, arrivalSeconds 0) when it vanishes; detect at +%is',
    (extraSec) => {
      const t0 = NOW;
      const prev = [snapTrain('A', t0, 0), snapTrain('B', t0, 300)];
      const next = [snapTrain('B', t0 + POLL_MS, 270)];
      const result = detectDeparture({ prev, next, awaited, nowMs: t0 + extraSec * 1000 });
      expect(result).toEqual({ departed: true, trainId: 'A' });
    }
  );

  it('detects an entering train (arvlCd 0, 30s) from a server-cached snapshot 40s old', () => {
    const fetchedAt = NOW - 40_000; // 서버 캐시 스냅샷
    const prev = [snapTrain('A', fetchedAt, 30), snapTrain('B', fetchedAt, 300)];
    const next = [snapTrain('B', NOW + POLL_MS - 20_000, 240)];
    const result = detectDeparture({ prev, next, awaited, nowMs: NOW + POLL_MS });
    expect(result).toEqual({ departed: true, trainId: 'A' });
  });
});

describe('false-positive guards with the widened (arrived) window', () => {
  const awaited = { lineId: '2', directionName: '성수' };

  it('opposite-direction train at the platform vanishes while the awaited-direction candidate remains → not departed', () => {
    const result = detectDeparture({
      prev: [arriving('opp', -20, { finalDestination: '시청' }), arriving('mine', 25)],
      next: [arriving('mine', 0)],
      awaited,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('non-preferred train at the platform vanishes → not departed', () => {
    const result = detectDeparture({
      prev: [arriving('h1', -40, { lineId: '5', finalDestination: '하남검단산' })],
      next: [arriving('m1', 200, { lineId: '5', finalDestination: '마천' })],
      awaited: { lineId: '5', directionName: '하남검단산', preferredDestinations: ['마천'] },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('train ETA beyond -grace (stale ghost) vanishes → not departed', () => {
    const result = detectDeparture({
      prev: [arriving('ghost', -(ARRIVED_GRACE_SEC + 30))],
      next: [arriving('B', 300)],
      awaited,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });
});

describe('nearestAwaitedEtaSec', () => {
  it('returns the smallest awaited-line ETA, ignoring other lines and ghosts', () => {
    const trains = [
      arriving('a', 90),
      arriving('b', -15),
      arriving('c', -(ARRIVED_GRACE_SEC + 5)),
      arriving('x', -60, { lineId: '3' }),
    ];
    expect(nearestAwaitedEtaSec(trains, { lineId: '2', directionName: null }, NOW)).toBe(-15);
  });

  it('returns null with no awaited-line train or an unknown line', () => {
    expect(
      nearestAwaitedEtaSec([arriving('x', 10, { lineId: '3' })], { lineId: '2', directionName: null }, NOW)
    ).toBeNull();
    expect(nearestAwaitedEtaSec([arriving('a', 10)], { lineId: 'K2', directionName: null }, NOW)).toBeNull();
  });

  it('counts only trains that pass the candidate gate (P3-2): opposite-direction train at the platform is ignored', () => {
    const stationIdOn = (lineId: string, name: string): string => {
      for (const seg of LINE_STATIONS[lineId] ?? []) {
        const id = seg.find(s => STATIONS[s]?.name === name);
        if (id) return id;
      }
      throw new Error(`no ${name} on ${lineId}`);
    };
    const awaited = {
      lineId: 'bundang',
      directionName: '인천',
      ride: {
        lineId: 'bundang',
        boardStationId: stationIdOn('bundang', '강남구청'),
        alightStationId: stationIdOn('bundang', '선릉'),
      },
    };
    const trains = [
      arriving('WS', 0, { lineId: '수인분당선', finalDestination: '왕십리', direction: 'up' }),
      arriving('IC', 400, { lineId: '수인분당선', finalDestination: '인천', direction: 'down' }),
    ];
    expect(nearestAwaitedEtaSec(trains, awaited, NOW)).toBe(400);
  });
});

describe('numbered-line direction fallback (widened window false-positive guard)', () => {
  const awaited = { lineId: '2', directionName: '성수' };

  it('opposite-direction train at the platform vanishes while the awaited train is still far → not departed', () => {
    const result = detectDeparture({
      prev: [arriving('opp', -30, { finalDestination: '시청', direction: 'down' }), arriving('mine', 90)],
      next: [arriving('mine', 60)],
      awaited,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('same-direction short-turn at the platform vanishes while a name-matching train is far → departed', () => {
    const result = detectDeparture({
      prev: [arriving('short', -20, { finalDestination: '을지로입구', direction: 'up' }), arriving('mine', 300)],
      next: [arriving('mine', 270)],
      awaited,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: true, trainId: 'short' });
  });

  it('awaited travel direction not derivable (no name-matching train) → not departed', () => {
    const result = detectDeparture({
      prev: [arriving('x', -10, { finalDestination: '시청', direction: 'down' }), arriving('y', 200, { finalDestination: '을지로입구' })],
      next: [arriving('y', 170, { finalDestination: '을지로입구' })],
      awaited,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });
});


// FIX2 실사용 재현(2026-12-07): 강남구청 수인분당 환승 대기. 방면명은 subarray 끝역("인천")이지만
// 실제 열차는 단축 운행 행선지(수원·죽전 등)라 방면명 정확 일치 게이트가 후보를 0으로 만들었다.
describe('detectDeparture — reachable terminus (FIX2)', () => {
  const stationIdOn = (lineId: string, name: string): string => {
    for (const seg of LINE_STATIONS[lineId] ?? []) {
      const id = seg.find(s => STATIONS[s]?.name === name);
      if (id) return id;
    }
    throw new Error(`no ${name} on ${lineId}`);
  };
  const bundangAwaited = () => ({
    lineId: 'bundang',
    directionName: '인천',
    ride: {
      lineId: 'bundang',
      boardStationId: stationIdOn('bundang', '강남구청'),
      alightStationId: stationIdOn('bundang', '선릉'),
    },
  });
  const sb = (id: string, eta: number, dest: string): Train =>
    arriving(id, eta, { lineId: '수인분당선', finalDestination: dest, direction: 'down' });

  it('detects a short-turn train (수원행) at 강남구청 departing toward 선릉', () => {
    const result = detectDeparture({
      prev: [sb('SW', 0, '수원'), sb('FAR', 400, '죽전')],
      next: [sb('FAR', 370, '죽전')],
      awaited: bundangAwaited(),
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: true, trainId: 'SW' });
  });

  it('still detects the exact direction-name train (인천행) — the old rule is a subset', () => {
    const result = detectDeparture({
      prev: [sb('IC', 10, '인천'), sb('FAR', 400, '죽전')],
      next: [sb('FAR', 370, '죽전')],
      awaited: bundangAwaited(),
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: true, trainId: 'IC' });
  });

  it('ignores an opposite-direction train (왕십리행) leaving 강남구청', () => {
    const result = detectDeparture({
      prev: [
        arriving('WS', 0, { lineId: '수인분당선', finalDestination: '왕십리', direction: 'up' }),
        sb('FAR', 400, '죽전'),
      ],
      next: [sb('FAR', 370, '죽전')],
      awaited: bundangAwaited(),
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('ignores a train with an unknown terminus name (fail-closed)', () => {
    const result = detectDeparture({
      prev: [sb('UNK', 0, '알수없음'), sb('FAR', 400, '죽전')],
      next: [sb('FAR', 370, '죽전')],
      awaited: bundangAwaited(),
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('preferred destinations still win over the reachability rule', () => {
    const result = detectDeparture({
      prev: [sb('SW', 0, '수원'), sb('FAR', 400, '죽전')],
      next: [sb('FAR', 370, '죽전')],
      awaited: { ...bundangAwaited(), preferredDestinations: ['인천'] },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });

  it('numbered line: a short-turn train ending before the alighting station is not awaited', () => {
    const awaited = {
      lineId: '7',
      directionName: '장암',
      ride: {
        lineId: '7',
        boardStationId: stationIdOn('7', '산곡'),
        alightStationId: stationIdOn('7', '강남구청'),
      },
    };
    const l7 = (id: string, eta: number, dest: string): Train =>
      arriving(id, eta, { lineId: '7', finalDestination: dest, direction: 'up' });
    // 온수행(하차역 전 종착)만 정차 후 출발 — 방면 일치 열차(장암행)는 멀리 있다.
    const result = detectDeparture({
      prev: [l7('OS', 0, '온수'), l7('JA', 400, '장암')],
      next: [l7('JA', 370, '장암')],
      awaited,
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });
});

describe('detectDeparture — extended line without ride keeps the direction gate (P3-1)', () => {
  it('ignores an opposite-direction train (왕십리행) at 강남구청 when no ride leg is known', () => {
    const result = detectDeparture({
      prev: [
        arriving('WS', 0, { lineId: '수인분당선', finalDestination: '왕십리', direction: 'up' }),
        arriving('IC', 400, { lineId: '수인분당선', finalDestination: '인천', direction: 'down' }),
      ],
      next: [arriving('IC', 370, { lineId: '수인분당선', finalDestination: '인천', direction: 'down' })],
      awaited: { lineId: 'bundang', directionName: '인천' },
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });
});

describe('detectDeparture — line 2 circular trunk (QA2-P2-A)', () => {
  const stationIdOn = (name: string): string => {
    const id = (LINE_STATIONS['2']?.[0] ?? []).find(s => STATIONS[s]?.name === name);
    if (!id) throw new Error(`no ${name} on 2`);
    return id;
  };
  const awaited = () => ({
    lineId: '2',
    directionName: '충정로',
    ride: { lineId: '2', boardStationId: stationIdOn('강남'), alightStationId: stationIdOn('교대') },
  });

  it('detects a 성수행 내선 train leaving 강남 toward 교대 (terminus past the loop seam)', () => {
    const result = detectDeparture({
      prev: [arriving('IN', 0, { finalDestination: '성수', direction: 'up' }), arriving('OUT', 400, { finalDestination: '성수', direction: 'down' })],
      next: [arriving('OUT', 370, { finalDestination: '성수', direction: 'down' })],
      awaited: awaited(),
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: true, trainId: 'IN' });
  });

  it('ignores a 성수행 외선 train (opposite way round the loop) leaving 강남', () => {
    const result = detectDeparture({
      prev: [arriving('OUT', 0, { finalDestination: '성수', direction: 'down' }), arriving('IN', 400, { finalDestination: '성수', direction: 'up' })],
      next: [arriving('IN', 370, { finalDestination: '성수', direction: 'up' })],
      awaited: awaited(),
      nowMs: NOW,
    });
    expect(result).toEqual({ departed: false, trainId: null });
  });
});

describe('line 2 loop: endpoint-name shortcut must not bypass the loop direction (QA3-P2-A)', () => {
  const stationIdOn = (name: string): string => {
    const id = (LINE_STATIONS['2']?.[0] ?? []).find(s => STATIONS[s]?.name === name);
    if (!id) throw new Error(`no ${name} on 2`);
    return id;
  };
  const awaitedOf = (from: string, to: string, directionName: string) => ({
    lineId: '2',
    directionName,
    ride: { lineId: '2', boardStationId: stationIdOn(from), alightStationId: stationIdOn(to) },
  });
  const cases = [
    { from: '강남', to: '교대', dn: '충정로', opposite: 'down', same: 'up' },
    { from: '교대', to: '강남', dn: '시청', opposite: 'up', same: 'down' },
  ] as const;

  for (const c of cases) {
    it(`${c.from}→${c.to}: ${c.dn}행 반대 방향 열차가 정차 후 사라져도 출발로 감지하지 않는다`, () => {
      const result = detectDeparture({
        prev: [arriving('OPP', 0, { finalDestination: c.dn, direction: c.opposite })],
        next: [arriving('OTHER', 600, { finalDestination: '성수', direction: c.opposite })],
        awaited: awaitedOf(c.from, c.to, c.dn),
        nowMs: NOW,
      });
      expect(result).toEqual({ departed: false, trainId: null });
    });

    it(`${c.from}→${c.to}: ${c.dn}행 같은 방향 열차의 출발은 감지한다`, () => {
      const result = detectDeparture({
        prev: [arriving('MINE', 0, { finalDestination: c.dn, direction: c.same })],
        next: [arriving('OTHER', 600, { finalDestination: '성수', direction: c.opposite })],
        awaited: awaitedOf(c.from, c.to, c.dn),
        nowMs: NOW,
      });
      expect(result).toEqual({ departed: true, trainId: 'MINE' });
    });

    it(`${c.from}→${c.to}: nearestAwaitedEtaSec는 ${c.dn}행 반대 방향 열차를 세지 않는다`, () => {
      const awaited = awaitedOf(c.from, c.to, c.dn);
      expect(
        nearestAwaitedEtaSec([arriving('OPP', 0, { finalDestination: c.dn, direction: c.opposite })], awaited, NOW)
      ).toBeNull();
      expect(
        nearestAwaitedEtaSec([arriving('MINE', 90, { finalDestination: c.dn, direction: c.same })], awaited, NOW)
      ).toBe(90);
    });
  }
});
