/**
 * 최소 글자 크기(13) 재발 방지 가드.
 * src 전체(테스트·.bak 제외)를 읽어 13 미만 fontSize 리터럴과 minimumFontScale 리터럴을 금지한다.
 * 자동 축소는 @/utils/fontFloor 의 autoShrinkProps(base) 로만 쓴다.
 */
import * as fs from 'fs';
import * as path from 'path';
import { MIN_FONT_SIZE, TYPOGRAPHY, WANTED_TOKENS } from '@/styles/modernTheme';
import { TYPOGRAPHY as UTIL_TYPOGRAPHY } from '@/utils/themeUtils';

const SRC_ROOT = path.resolve(__dirname, '..', '..');

// TODO(min-font-13-route): route-rail-stack 병합 후 제거
const ALLOWLIST: ReadonlySet<string> = new Set([
  'components/design/RouteSummary.tsx',
  'components/design/LineBadge.tsx',
]);

const RULES: ReadonlyArray<{ name: string; re: RegExp }> = [
  { name: 'fontSize < 13 literal', re: /fontSize:\s*([0-9]|1[0-2])(\.[0-9]+)?\b/ },
  { name: 'fontSize={< 13} prop', re: /fontSize=\{\s*([0-9]|1[0-2])(\.[0-9]+)?\s*\}/ },
  { name: 'minimumFontScale literal (use autoShrinkProps)', re: /minimumFontScale=\{\s*[0-9.]+\s*\}/ },
];

const collectSourceFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === '__tests__' ? [] : collectSourceFiles(full);
    }
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });

describe('minimum font size guard (13)', () => {
  it('MIN_FONT_SIZE is 13', () => {
    expect(MIN_FONT_SIZE).toBe(13);
  });

  it('TYPOGRAPHY.fontSize tokens are all ≥ MIN_FONT_SIZE', () => {
    Object.entries(TYPOGRAPHY.fontSize).forEach(([key, size]) => {
      expect({ key, ok: size >= MIN_FONT_SIZE }).toEqual({ key, ok: true });
    });
  });

  it('themeUtils TYPOGRAPHY.sizes tokens are all ≥ MIN_FONT_SIZE', () => {
    Object.entries(UTIL_TYPOGRAPHY.sizes).forEach(([key, size]) => {
      expect({ key, ok: size >= MIN_FONT_SIZE }).toEqual({ key, ok: true });
    });
  });

  it('WANTED_TOKENS.type.*.size are all ≥ MIN_FONT_SIZE', () => {
    Object.entries(WANTED_TOKENS.type).forEach(([key, t]) => {
      expect({ key, ok: t.size >= MIN_FONT_SIZE }).toEqual({ key, ok: true });
    });
  });

  it('no source file uses a sub-13 fontSize literal or a raw minimumFontScale', () => {
    const violations = collectSourceFiles(SRC_ROOT)
      .filter((file) => !ALLOWLIST.has(path.relative(SRC_ROOT, file).split(path.sep).join('/')))
      .flatMap((file) =>
        fs
          .readFileSync(file, 'utf8')
          .split('\n')
          .flatMap((line, idx) =>
            RULES.filter((rule) => rule.re.test(line)).map(
              (rule) => `${path.relative(SRC_ROOT, file)}:${idx + 1} [${rule.name}] ${line.trim()}`,
            ),
          ),
      );
    expect(violations).toEqual([]);
  });
});
