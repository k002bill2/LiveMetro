/**
 * serverArrivalSource alias tests — 앱 역명 → 서버 키 별칭 (계약 v1.2, 2026-11-30 실측)
 * 픽스처: fixtures/serverKeys.20261130.txt = 첫 수집 시 64개 버킷의 역 키 557개.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import {
  bucketOf,
  toServerStationKey,
  normalizeStationKey,
  SERVER_KEY_ALIASES,
} from '@/services/arrival/serverArrivalSource';

jest.mock('@/services/firebase/config', () => ({ firestore: { __db: true } }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), getDoc: jest.fn(), onSnapshot: jest.fn() }));

const readLines = (path: string): string[] =>
  readFileSync(path, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l.length > 0);

const SERVER_KEYS: ReadonlySet<string> = new Set(
  readLines(join(__dirname, 'fixtures', 'serverKeys.20261130.txt')),
);

interface StationEntry { readonly name: string }
const APP_STATION_NAMES: readonly string[] = [
  ...new Set(
    Object.values(
      JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'data', 'stations.json'), 'utf8')) as Record<string, StationEntry>,
    ).map((s) => s.name),
  ),
];

/**
 * 서울시 실시간 API가 데이터를 주지 않는 구간(인천·김포·용인·의정부 경전철,
 * 서해선·경강선 일부 등) — 2026-11-30 첫 수집에 키가 없던 앱 역명. 개수 고정.
 */
const NOT_PROVIDED_BY_SEOUL_API: readonly string[] = [
  '가재울',
  '가정',
  '가정중앙시장',
  '간석오거리',
  '갈산',
  '강남대',
  '걸포북변',
  '검단사거리',
  '검단오류',
  '검단호수공원',
  '검바위',
  '경기도청북부청사',
  '경인교대입구',
  '경전철의정부',
  '계산',
  '고진',
  '고촌',
  '곤제',
  '광명',
  '구래',
  '국제업무지구',
  '굴포천',
  '귤현',
  '김량장',
  '남동구청',
  '도라산',
  '독정',
  '동막',
  '동백',
  '동수',
  '동오',
  '동춘',
  '둔전',
  '마산',
  '마전',
  '만수',
  '명지대',
  '모래내시장',
  '문학경기장',
  '박촌',
  '발곡',
  '범골',
  '별내별가람',
  '보평',
  '부평삼거리',
  '부평시장',
  '사우',
  '삼가',
  '새말',
  '서구청',
  '서동탄',
  '서부여성회관',
  '석바위시장',
  '석천사거리',
  '선학',
  '센트럴파크',
  '송도달빛축제공원',
  '송산',
  '시민공원',
  '시청.용인대',
  '신검단중앙',
  '신연수',
  '아라',
  '아시아드경기장',
  '양촌',
  '어룡',
  '어정',
  '예술회관',
  '오남',
  '완정',
  '왕길',
  '용인중앙시장',
  '운양',
  '운연',
  '의정부시청',
  '의정부중앙',
  '인천가좌',
  '인천대공원',
  '인천대입구',
  '인천시청',
  '인천터미널',
  '임진강',
  '임학',
  '작전',
  '장기',
  '전대.에버랜드',
  '주안국가산단',
  '지석',
  '지식정보단지',
  '진접',
  '초당',
  '캠퍼스타운',
  '탑석',
  '테크노파크',
  '풍무',
  '효자',
  '흥선',
];

describe('SERVER_KEY_ALIASES (contract v1.2)', () => {
  it.each([
    ['4·19민주묘지', '4.19 민주묘지'],
    ['응암', '응암순환'],
    ['이수', '총신대입구'],
    ['자양', '뚝섬유원지'],
    ['평택지제', '지제'],
    ['세종대왕릉', '세종왕릉'],
  ])('%s → %s (and same bucket as the server key)', (appName, serverKey) => {
    expect(toServerStationKey(appName)).toBe(serverKey);
    expect(bucketOf(toServerStationKey(appName))).toBe(bucketOf(serverKey));
    expect(SERVER_KEYS.has(serverKey)).toBe(true);
  });

  it('has exactly the 6 measured aliases and is frozen', () => {
    expect(Object.keys(SERVER_KEY_ALIASES)).toHaveLength(6);
    expect(Object.isFrozen(SERVER_KEY_ALIASES)).toBe(true);
  });

  it('does not change normalizeStationKey (collector parity)', () => {
    expect(normalizeStationKey('이수')).toBe('이수');
    expect(normalizeStationKey('총신대입구(이수)')).toBe('총신대입구');
  });

  it('leaves non-aliased names to normalizeStationKey', () => {
    expect(toServerStationKey('서울역')).toBe('서울');
    expect(toServerStationKey('총신대입구(이수)')).toBe('총신대입구');
  });
});

describe('app stations vs measured server keys (regression)', () => {
  it('pins the not-provided list size', () => {
    expect(NOT_PROVIDED_BY_SEOUL_API).toHaveLength(97);
  });

  it('every app station resolves to a server key unless explicitly not provided', () => {
    const excluded = new Set(NOT_PROVIDED_BY_SEOUL_API);
    const unresolved = APP_STATION_NAMES.filter(
      (name) => !excluded.has(name) && !SERVER_KEYS.has(toServerStationKey(name)),
    );
    expect(unresolved).toEqual([]);
  });

  it('every excluded name is a real app station that truly has no server key', () => {
    const appNames = new Set(APP_STATION_NAMES);
    const stale = NOT_PROVIDED_BY_SEOUL_API.filter(
      (name) => !appNames.has(name) || SERVER_KEYS.has(toServerStationKey(name)),
    );
    expect(stale).toEqual([]);
  });
});
