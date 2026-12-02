#!/usr/bin/env node
/**
 * KRIC 역 코드 매핑 번들 생성기.
 *
 * 입력: scripts/data/kric-station-codes-2026-11-01.csv (출처: KRIC 레일포털 역 코드표 2026.11.01판 발췌)
 *       src/data/seoulStations.json (앱 역 목록)
 * 출력: src/data/kricStationCodes.json — 앱 station_cd → { railOprIsttCd, lnCd, stinCd, seq }
 *
 * - seq: 노선 안에서 코드표 행 순서(code_table_row) 기준 1부터. 방향 판정에 쓴다.
 * - railOprIsttCd는 역 단위(서해선 KR/SW, GTX-A GX/SR처럼 노선 안에서 다르다).
 * - 출력은 키 정렬로 결정적이다. 미매칭 역은 stdout에 출력한다.
 *
 * 실행: node scripts/build-kric-station-codes.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CSV_PATH = join(ROOT, 'scripts/data/kric-station-codes-2026-11-01.csv');
const APP_PATH = join(ROOT, 'src/data/seoulStations.json');
const OUT_PATH = join(ROOT, 'src/data/kricStationCodes.json');

/**
 * KRIC provider 노선(앱 line_num). 경의선(경의중앙)·경춘선은 지선 그래프 방향 모델
 * (src/services/api/kricTimetableApi.ts BRANCH_PATHS)로 2단계에 추가됐다.
 * 이 두 노선은 앱 fr_code와 KRIC 코드가 다른 역(청량리 K117↔K209 등)이 있어 역명으로만 매칭한다.
 */
const KRIC_LINES = [
  'GTX-A', '경강선', '공항철도', '김포도시철도', '서해선', '신림선',
  '신분당선', '용인경전철', '우이신설경전철', '의정부경전철', '인천2호선', '인천선',
  '경의선', '경춘선',
];

/** 앱 역명 → KRIC 역명 (정규화로 못 맞추는 경우만) */
const NAME_EXCEPTIONS = {
  '인천2호선': { '서구청': '서해구청' },
};

const normalizeName = (name) =>
  name.replace(/\(.*?\)/g, '').trim().replace(/역$/, '').replace(/·/g, '.');

const parseCsv = (text) => {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const keys = header.split(',');
  return lines.map((line) => {
    const cells = line.split(',');
    return Object.fromEntries(keys.map((k, i) => [k, (cells[i] ?? '').trim()]));
  });
};

const build = () => {
  const csvRows = parseCsv(readFileSync(CSV_PATH, 'utf8'));
  const appRows = JSON.parse(readFileSync(APP_PATH, 'utf8')).DATA;
  const stations = {};
  const unmatched = [];

  for (const line of KRIC_LINES) {
    const codes = csvRows
      .filter((r) => r.app_line === line)
      .sort((a, b) => Number(a.code_table_row) - Number(b.code_table_row))
      .map((r, index) => ({ ...r, seq: index + 1 }));
    const byName = new Map(codes.map((c) => [normalizeName(c.stin_name), c]));
    const exceptions = NAME_EXCEPTIONS[line] ?? {};

    for (const app of appRows.filter((r) => r.line_num === line)) {
      const kricName = exceptions[app.station_nm] ?? app.station_nm;
      const hit = byName.get(normalizeName(kricName));
      if (!hit) {
        unmatched.push(`${line} ${app.station_cd} ${app.station_nm}`);
        continue;
      }
      stations[app.station_cd] = {
        railOprIsttCd: hit.railOprIsttCd,
        lnCd: hit.lnCd,
        stinCd: hit.stinCd,
        seq: hit.seq,
      };
    }
  }

  const sorted = Object.fromEntries(
    Object.keys(stations).sort().map((k) => [k, stations[k]])
  );
  const out = {
    source: 'KRIC 역 코드표 2026.11.01 (scripts/data/kric-station-codes-2026-11-01.csv)',
    generatedBy: 'scripts/build-kric-station-codes.mjs',
    stations: sorted,
  };
  writeFileSync(OUT_PATH, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`kricStationCodes: ${Object.keys(sorted).length} stations`);
  console.log(`unmatched (${unmatched.length}):${unmatched.length ? `\n  ${unmatched.join('\n  ')}` : ' none'}`);
};

build();
