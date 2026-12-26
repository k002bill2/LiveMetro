/**
 * serviceNotice — 실제 서울교통공사 공지로 판정 규칙과 노선별 현재 상태를 검증한다.
 */
import notices from './__fixtures__/officialNotices.json';
import {
  classifyNotice,
  DELAY_TTL_MS,
  resolveLineAlerts,
  SUSPENSION_TTL_MS,
  type NoticeStatus,
} from '../serviceNotice';
import type { AlertRawData, SubwayAlert } from '@/models/publicData';

const rows: readonly AlertRawData[] = notices;
const kst = (local: string): Date => new Date(`${local}+09:00`);
const rowAt = (occurredAt: string): AlertRawData => {
  const row = rows.find((r) => r.noftOcrnDt === occurredAt && /[가-힣]/.test(r.noftCn ?? ''));
  if (!row) throw new Error(`fixture 없음: ${occurredAt}`);
  return row;
};
const classifyAt = (occurredAt: string): NoticeStatus => {
  const row = rowAt(occurredAt);
  return classifyNotice(row.noftTtl ?? '', row.noftCn ?? '');
};
/** 그 시각까지 나온 공지만 있는 API 응답(최신순)으로 상태를 구한다. */
const stateAt = (local: string): Record<string, SubwayAlert['serviceStatus']> => {
  const now = kst(local);
  const published = rows.filter((r) => kst(r.noftOcrnDt ?? '') <= now);
  return Object.fromEntries(
    resolveLineAlerts(published, now).map((a) => [a.lineName, a.serviceStatus])
  );
};
const plus = (local: string, ms: number): Date => new Date(kst(local).getTime() + ms);

describe('classifyNotice', () => {
  it.each<[string, NoticeStatus, string]>([
    ['2022-12-22T16:18:09', 'suspended', '7호선 중단 + "정상화될 수 있도록" 인사말'],
    ['2022-12-22T17:01:45', 'suspended', '7호선 대체버스 운영 중'],
    ['2022-12-22T17:31:16', 'ended', '7호선 정상운행'],
    ['2024-03-15T05:36:45', 'suspended', '3호선 "열차가 중지 중"'],
    ['2024-03-15T10:38:30', 'delayed', '조치완료되었으나 여파로 순연운행'],
    ['2026-05-28T21:33:26', 'none', '"오늘밤 12시부터" 예고'],
    ['2026-05-29T05:28:34', 'suspended', '첫차부터 실제 중단'],
    ['2026-05-29T06:23:37', 'ended', '전구간 정상운행'],
    ['2021-09-08T14:43:41', 'none', '훈련상황'],
    ['2021-09-08T14:56:42', 'none', '훈련 종료는 실제 중단을 풀지 않는다'],
    ['2026-11-20T06:36:11', 'suspended', '2호선 성수지선 중지'],
    ['2026-11-20T08:47:08', 'ended', '성수지선 재개'],
    ['2026-12-10T08:53:24', 'suspended', '5호선 분할 운전, 중단 구간 있음'],
    ['2026-12-10T09:04:44', 'ended', '5호선 조치 완료'],
    ['2017-01-13T18:14:46', 'delayed', '고장 열차 한 편만 운행불가'],
    ['2022-11-06T21:32:39', 'suspended', '상선만 재개, 하선 중지 중'],
    ['2022-11-06T21:40:39', 'ended', '상·하선 재개'],
    ['2024-02-24T12:07:08', 'suspended', '중단 중이며 재개는 예정'],
    ['2022-11-07T06:05:05', 'none', '시위 사전안내'],
    ['2022-11-07T09:24:24', 'none', '"지연될 수 있으니"'],
    ['2022-11-07T11:20:06', 'delayed', '시위는 종료, 여파로 지연'],
    ['2026-12-18T10:42:57', 'none', '무정차 통과'],
    ['2026-12-18T11:07:07', 'none', '무정차 통과 종료'],
  ])('%s → %s (%s)', (occurredAt, expected) => {
    expect(classifyAt(occurredAt)).toBe(expected);
  });

  it.each<[string, string, NoticeStatus]>([
    ['9호선 운행불가 안내', '사고로 인해 운행불가 상태입니다. 복구는 07:30 이후로 예상됩니다.', 'suspended'],
    ['5호선 열차지연', '방화방면 열차 명일역에서 차량고장으로 지연 운행 중입니다.', 'delayed'],
    ['3호선 시위 종료', '시위는 종료되어 열차가 정상운행되고 있으며, 일부구간은 여파로 순연 운행 중입니다.', 'ended'],
  ])('%s → 문구 조합도 바르게 판정한다', (title, content, expected) => {
    expect(classifyNotice(title, content)).toBe(expected);
  });

  it.each<[string, string, NoticeStatus]>([
    ['2호선 강남역 에스컬레이터 운행 중단', '강남역 에스컬레이터 운행을 중단합니다.', 'none'],
    ['파업 예고', '노동조합 파업으로 열차 운행이 중단되거나 지연될 수 있습니다.', 'none'],
    ['열차 지연 사과문', '어제 열차 운행 중단으로 불편을 드려 사과의 말씀을 드립니다.', 'none'],
    ['', '', 'none'],
  ])('%s → 상태로 올리지 않는다', (title, content, expected) => {
    expect(classifyNotice(title, content)).toBe(expected);
  });
});

describe('resolveLineAlerts', () => {
  it('5호선 중단은 종료 공지가 오면 사라진다', () => {
    expect(stateAt('2026-12-10T08:55:00')).toEqual({ '5호선': 'suspended' });
    expect(stateAt('2026-12-10T09:05:00')).toEqual({});
  });

  it('제목에 적힌 노선에만 적용한다 (1·2호선 공지, 중단은 2호선)', () => {
    expect(stateAt('2026-11-20T06:40:00')).toEqual({ '2호선': 'suspended' });
  });

  it('제목의 노선 범위(1~8호선)를 펼쳐 적용한다', () => {
    const now = kst('2026-11-25T06:10:00');
    const delay = { ...rowAt('2017-01-13T18:14:46'), noftOcrnDt: '2026-11-25T06:00:00' };
    expect(resolveLineAlerts([delay], now)).toHaveLength(1);
    expect(resolveLineAlerts([rowAt('2026-11-25T06:06:07'), delay], now)).toEqual([]);
  });

  it('외국어 번역 행은 버린다', () => {
    expect(stateAt('2026-06-11T08:40:00')).toEqual({ '7호선': 'delayed' });
    const translations = rows.filter(
      (r) => r.noftOcrnDt === '2026-06-11T08:32:24' && !/[가-힣]/.test(r.noftCn ?? '')
    );
    expect(translations).toHaveLength(3);
    expect(resolveLineAlerts(translations, kst('2026-06-11T08:40:00'))).toEqual([]);
  });

  it('노선 목록이 빈 한국어 공지는 제목의 노선을 쓴다', () => {
    const row = { ...rowAt('2026-06-11T08:32:24'), lineNmLst: null };
    expect(resolveLineAlerts([row], kst('2026-06-11T08:40:00'))).toMatchObject([
      { lineName: '7호선' },
    ]);
  });

  it('응답 순서와 무관하게 최신 공지가 이긴다', () => {
    const now = kst('2026-12-10T09:05:00');
    expect(
      resolveLineAlerts([rowAt('2026-12-10T08:53:24'), rowAt('2026-12-10T09:04:44')], now)
    ).toEqual([]);
  });

  it.each([
    ['지연', 2, DELAY_TTL_MS, '2017-01-13T18:14:46'],
    ['중단', 12, SUSPENSION_TTL_MS, '2022-12-22T16:18:09'],
  ])('%s은 종료 공지가 없으면 %i시간 뒤 만료한다', (_, hours, ttl, occurredAt) => {
    expect(ttl).toBe(hours * 3_600_000);
    const row = rowAt(occurredAt);
    expect(resolveLineAlerts([row], plus(occurredAt, ttl - 1))).toHaveLength(1);
    expect(resolveLineAlerts([row], plus(occurredAt, ttl))).toEqual([]);
  });

  it('종료 일시가 있으면 TTL 보다 먼저 따른다', () => {
    const base = rowAt('2022-12-22T16:18:09');
    const early = { ...base, xcseSitnEndDt: '2022-12-22T08:00:00.000+00:00' }; // 17:00 KST
    const late = { ...base, xcseSitnEndDt: '2022-12-22T20:00:00.000+00:00' }; // 다음날 05:00 KST
    expect(resolveLineAlerts([early], kst('2022-12-22T16:59:59'))).toHaveLength(1);
    expect(resolveLineAlerts([early], kst('2022-12-22T17:00:00'))).toEqual([]);
    expect(resolveLineAlerts([late], kst('2022-12-23T04:59:59'))).toHaveLength(1);
  });

  it('공지보다 이른 종료 일시는 잘못된 값이므로 무시한다 (2019-03-14 탈선)', () => {
    expect(stateAt('2019-03-14T20:50:00')).toEqual({ '7호선': 'suspended' });
  });

  it('발생 시각을 실행 환경 시간대와 무관하게 한국 시각으로 읽는다', () => {
    const [alert] = resolveLineAlerts(
      [rowAt('2026-12-10T08:53:24')],
      new Date('2026-12-10T00:00:00.000Z')
    );
    expect(alert?.startTime.toISOString()).toBe('2026-12-09T23:53:24.000Z');
  });

  it('아직 시작하지 않은 공지와 깨진 행은 버린다', () => {
    const row = rowAt('2026-12-10T08:53:24');
    const now = kst('2026-12-10T08:55:00');
    expect(resolveLineAlerts([row], kst('2026-12-10T08:53:00'))).toEqual([]);
    expect(
      resolveLineAlerts([{ ...row, xcseSitnBgngDt: '2026-12-10T01:00:00.000+00:00' }], now)
    ).toEqual([]);
    expect(resolveLineAlerts([{ ...row, noftOcrnDt: null }, { ...row, noftOcrnDt: 'x' }], now)).toEqual([]);
  });

  it('배너 유형과 노선·제목을 채운다', () => {
    const [alert] = resolveLineAlerts([rowAt('2026-12-10T08:53:24')], kst('2026-12-10T08:55:00'));
    expect(alert).toMatchObject({
      lineName: '5호선',
      title: '5호선 광나루역 연기 발생',
      alertType: 'accident',
      isActive: true,
      endTime: null,
    });
  });
});
