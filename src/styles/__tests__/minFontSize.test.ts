/**
 * 최소 글자 크기(13) 재발 방지 가드.
 * src 전체(테스트 제외)를 읽어 fontSize 식(삼항 포함) 안의 13 미만 숫자 리터럴과,
 * fontFloor.ts 밖의 adjustsFontSizeToFit·minimumFontScale 토큰 자체를 금지한다.
 * 자동 축소는 @/utils/fontFloor 의 autoShrinkProps(base) 로만 쓴다.
 */
import * as fs from 'fs';
import * as path from 'path';
import { MIN_FONT_SIZE, TYPOGRAPHY, WANTED_TOKENS } from '@/styles/modernTheme';
import { TYPOGRAPHY as UTIL_TYPOGRAPHY } from '@/utils/themeUtils';
import { fontSizeFor } from '@/components/design/LineBadge';

const SRC_ROOT = path.resolve(__dirname, '..', '..');

/** Files exempt from the line rules (empty: every src file is checked). */
const ALLOWLIST: ReadonlySet<string> = new Set<string>([]);

/** The only file allowed to spell the auto-shrink props (everything else goes through autoShrinkProps). */
const FONT_FLOOR_HELPER = 'utils/fontFloor.ts';

/** A numeric literal not glued to an identifier or another number (`size2`, `0x1`, `.5` parts excluded). */
const NUMBER_LITERAL = /(?<![\w.])\d+(?:\.\d+)?(?![\w.])/g;

/**
 * Expressions assigned to a fontSize key (`fontSize: …`, `fontSize : …`) or prop (`fontSize={…}`)
 * on one line, cut at the first `,` / `;` / `}` so sibling keys (lineHeight: 10) do not count.
 */
const fontSizeExpressions = (line: string): string[] =>
  Array.from(line.matchAll(/\bfontSize\s*(?::|=\{)([^,;}]*)/g), (m) => m[1] ?? '');

/** Every numeric literal in a fontSize expression (ternary arms included) must be ≥ 13. */
const hasSubMinFontLiteral = (line: string): boolean =>
  fontSizeExpressions(line).some((expr) =>
    Array.from(expr.matchAll(NUMBER_LITERAL), (m) => Number(m[0])).some((n) => n < MIN_FONT_SIZE),
  );

/** Comment-only lines (`//`, `/*`, ` *`) may name the props when explaining them. */
const isCommentLine = (line: string): boolean => /^\s*(\/\/|\/\*|\*)/.test(line);

const RULES: readonly { name: string; test: (line: string, rel: string) => boolean }[] = [
  { name: 'fontSize < 13 literal', test: (line) => hasSubMinFontLiteral(line) },
  {
    name: 'adjustsFontSizeToFit/minimumFontScale outside fontFloor (use autoShrinkProps)',
    test: (line, rel) =>
      rel !== FONT_FLOOR_HELPER && !isCommentLine(line) && /\b(adjustsFontSizeToFit|minimumFontScale)\b/.test(line),
  },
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

  it('LineBadge label font is ≥ MIN_FONT_SIZE at every badge size', () => {
    [12, 16, 18, 20, 22, 24, 28, 32, 40].forEach((size) => {
      expect({ size, ok: fontSizeFor(size) >= MIN_FONT_SIZE }).toEqual({ size, ok: true });
    });
  });

  it('line rules catch ternary, spaced-key and bare auto-shrink variants', () => {
    expect(hasSubMinFontLiteral("{ fontSize: size === 'small' ? 10 : 13 }")).toBe(true);
    expect(hasSubMinFontLiteral('fontSize : 12,')).toBe(true);
    expect(hasSubMinFontLiteral('fontSize={11}')).toBe(true);
    expect(hasSubMinFontLiteral('fontSize: 13, lineHeight: 10,')).toBe(false);
    expect(hasSubMinFontLiteral("fontSize: size === 'large' ? 15 : MIN_FONT_SIZE,")).toBe(false);
    expect(RULES[1]?.test('<Text adjustsFontSizeToFit>', 'components/X.tsx')).toBe(true);
    expect(RULES[1]?.test('minimumFontScale={SCALE}', 'components/X.tsx')).toBe(true);
    expect(RULES[1]?.test('minimumFontScale: 0.5,', FONT_FLOOR_HELPER)).toBe(false);
    expect(RULES[1]?.test(' * adjustsFontSizeToFit is off here', 'components/X.tsx')).toBe(false);
  });

  it('no source file uses a sub-13 fontSize literal or raw auto-shrink props', () => {
    const violations = collectSourceFiles(SRC_ROOT)
      .map((file) => ({ file, rel: path.relative(SRC_ROOT, file).split(path.sep).join('/') }))
      .filter(({ rel }) => !ALLOWLIST.has(rel))
      .flatMap(({ file, rel }) =>
        fs
          .readFileSync(file, 'utf8')
          .split('\n')
          .flatMap((line, idx) =>
            RULES.filter((rule) => rule.test(line, rel)).map(
              (rule) => `${path.relative(SRC_ROOT, file)}:${idx + 1} [${rule.name}] ${line.trim()}`,
            ),
          ),
      );
    expect(violations).toEqual([]);
  });
});
