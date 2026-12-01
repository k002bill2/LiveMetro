/**
 * EXPO_PUBLIC_ARRIVAL_SOURCE 설정 검사 (#470).
 *
 * 킬 스위치 철자 오류(`Direct `, `dirct`)는 앱에서 조용히 server로 처리되므로,
 * 워크플로·eas.json에 값이 설정돼 있다면 정확히 server|direct 인지 CI에서 검사한다.
 * 루트 파일이라 path alias가 없다 — 상대 import 대신 fs만 사용.
 */
import fs from 'fs';
import path from 'path';

const KEY = 'EXPO_PUBLIC_ARRIVAL_SOURCE';
const VALID = ['server', 'direct'];

/** 주석 줄을 제외하고 KEY가 값으로 설정된 줄의 값(따옴표 제거 전 원문 트림)을 모은다. */
export function findArrivalSourceValues(text: string): string[] {
  const values: string[] = [];
  for (const line of text.split('\n')) {
    if (line.trim().startsWith('#')) continue;
    const m = line.match(new RegExp(`["']?${KEY}["']?\\s*[:=]\\s*(.*)$`));
    if (!m) continue;
    const raw = (m[1] ?? '').replace(/[,]\s*$/, '').replace(/\s+#.*$/, '');
    values.push(raw.replace(/^["']|["']$/g, ''));
  }
  return values;
}

export function findInvalidArrivalSourceValues(text: string): string[] {
  return findArrivalSourceValues(text).filter((v) => !VALID.includes(v));
}

describe('findInvalidArrivalSourceValues (pure)', () => {
  it('accepts exact server/direct', () => {
    expect(findInvalidArrivalSourceValues(`  ${KEY}: direct\n  ${KEY}: server`)).toEqual([]);
  });
  it('catches trailing space, case and typos', () => {
    expect(findInvalidArrivalSourceValues(`${KEY}: "Direct "`)).toEqual(['Direct ']);
    expect(findInvalidArrivalSourceValues(`${KEY}: dirct`)).toEqual(['dirct']);
    expect(findInvalidArrivalSourceValues(`"${KEY}": "Server",`)).toEqual(['Server']);
    expect(findInvalidArrivalSourceValues(`${KEY}: Direct`)).toEqual(['Direct']);
    expect(findInvalidArrivalSourceValues(`${KEY}: DIRECT`)).toEqual(['DIRECT']);
  });
  it('ignores comment lines and unrelated text', () => {
    expect(findInvalidArrivalSourceValues(`# ${KEY}: Direct\nfoo: bar`)).toEqual([]);
  });
});

describe('repo config files', () => {
  const root = path.resolve(__dirname, '..');
  const wfDir = path.join(root, '.github', 'workflows');
  const files = [
    path.join(root, 'eas.json'),
    ...(fs.existsSync(wfDir)
      ? fs.readdirSync(wfDir).filter((f) => /\.ya?ml$/.test(f)).map((f) => path.join(wfDir, f))
      : []),
  ].filter((f) => fs.existsSync(f));

  it('scans at least eas.json', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files.map((f) => [path.relative(root, f), f]))('%s has only server|direct', (_n, f) => {
    expect(findInvalidArrivalSourceValues(fs.readFileSync(f as string, 'utf8'))).toEqual([]);
  });
});
