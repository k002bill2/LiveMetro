/**
 * 최소 글자 크기(iOS 15 / Android 14) 재발 방지 가드.
 * src 전체(테스트 제외)를 읽어 fontSize 식(삼항 포함·줄바꿈 포함) 안의 16 미만 숫자 리터럴,
 * 글자 크기 상수(`const X_FONT_SIZE = 15`)의 16 미만 값과,
 * fontFloor.ts 밖의 adjustsFontSizeToFit·minimumFontScale 토큰 자체를 금지한다.
 * 자동 축소는 @/utils/fontFloor 의 autoShrinkProps(base) 로만 쓴다.
 */
import * as fs from 'fs';
import * as path from 'path';
import { Platform } from 'react-native';
import { MIN_FONT_SIZE, TYPOGRAPHY, WANTED_TOKENS } from '@/styles/modernTheme';
import { TYPOGRAPHY as UTIL_TYPOGRAPHY } from '@/utils/themeUtils';
import { badgeBoxSize, fontSizeFor } from '@/components/design/LineBadge';

const SRC_ROOT = path.resolve(__dirname, '..', '..');

/** Files exempt from the line rules (empty: every src file is checked). */
const ALLOWLIST: ReadonlySet<string> = new Set<string>([]);

/** The only file allowed to spell the auto-shrink props (everything else goes through autoShrinkProps). */
const FONT_FLOOR_HELPER = 'utils/fontFloor.ts';

/**
 * Smallest fontSize literal allowed in source. Anything at or below the iOS floor (15) must be
 * spelled MIN_FONT_SIZE so Android gets its own floor (14) instead of a hard-coded 15.
 */
const LITERAL_FONT_FLOOR = 16;

/** A numeric literal not glued to an identifier or another number (`size2`, `0x1`, `.5` parts excluded). */
const NUMBER_LITERAL = /(?<![\w.])\d+(?:\.\d+)?(?![\w.])/g;

/**
 * Expressions assigned to a fontSize key (`fontSize: …`, `fontSize : …`) or prop (`fontSize={…}`)
 * on one line, cut at the first `,` / `;` / `}` so sibling keys (lineHeight: 10) do not count.
 */
const fontSizeExpressions = (line: string): string[] =>
  Array.from(line.matchAll(/\bfontSize\s*(?::|=\{)([^,;}]*)/g), (m) => m[1] ?? '');

/** Every numeric literal in a fontSize expression (ternary arms included) must be ≥ LITERAL_FONT_FLOOR. */
const hasSubMinFontLiteral = (line: string): boolean =>
  fontSizeExpressions(line).some((expr) =>
    Array.from(expr.matchAll(NUMBER_LITERAL), (m) => Number(m[0])).some((n) => n < LITERAL_FONT_FLOOR),
  );

/**
 * A font-size constant below LITERAL_FONT_FLOOR: SCREAMING_CASE with FONT (`const INFO_FONT_SIZE = 13`,
 * `const BODY_FONT = 14`) or any name containing both "font" and "size" (`const bodyFontSize = 13`).
 */
const hasSubMinFontConstant = (line: string): boolean => {
  const m = /\bconst\s+(\w+)\s*(?::\s*\w+\s*)?=\s*(\d+(?:\.\d+)?)(?![\w.])/.exec(line);
  if (m === null) return false;
  const name = m[1] ?? '';
  const isFontSizeName = /^[A-Z0-9_]*FONT[A-Z0-9_]*$/.test(name) || (/font/i.test(name) && /size/i.test(name));
  return isFontSizeName && Number(m[2]) < LITERAL_FONT_FLOOR;
};

/**
 * fontSize whose value starts on the next line (`fontSize:\n  13`, `fontSize={\n  13`), which the
 * per-line rules cannot see. Returns the 1-based line numbers of the fontSize keys.
 */
const wrappedSubMinFontLines = (source: string): number[] =>
  Array.from(source.matchAll(/\bfontSize\s*(?::|=\{)[ \t]*\r?\n\s*(\d+(?:\.\d+)?)(?![\w.])/g))
    .filter((m) => Number(m[1]) < LITERAL_FONT_FLOOR)
    .map((m) => source.slice(0, m.index).split('\n').length);

const RULES: readonly { name: string; test: (line: string, rel: string) => boolean }[] = [
  { name: 'fontSize literal < 16 (use MIN_FONT_SIZE)', test: (line) => hasSubMinFontLiteral(line) },
  { name: 'font size constant < 16 (use MIN_FONT_SIZE)', test: (line) => hasSubMinFontConstant(line) },
  {
    name: 'adjustsFontSizeToFit/minimumFontScale outside fontFloor (use autoShrinkProps)',
    test: (line, rel) =>
      rel !== FONT_FLOOR_HELPER && /\b(adjustsFontSizeToFit|minimumFontScale)\b/.test(line),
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

type ThemeModule = typeof import('@/styles/modernTheme');
type ThemeUtilsModule = typeof import('@/utils/themeUtils');
type LineBadgeModule = typeof import('@/components/design/LineBadge');

interface PlatformModules {
  theme: ThemeModule;
  utils: ThemeUtilsModule;
  badge: LineBadgeModule;
}

/** Loads fresh copies of the font-floor modules with Platform.OS set to `os` at module evaluation. */
const loadFor = (os: typeof Platform.OS): PlatformModules => {
  let loaded: PlatformModules | undefined;
  jest.isolateModules(() => {
    const rn = require('react-native') as typeof import('react-native');
    jest.replaceProperty(rn.Platform, 'OS', os);
    loaded = {
      theme: require('@/styles/modernTheme') as ThemeModule,
      utils: require('@/utils/themeUtils') as ThemeUtilsModule,
      badge: require('@/components/design/LineBadge') as LineBadgeModule,
    };
  });
  if (loaded === undefined) throw new Error('isolateModules did not run');
  return loaded;
};

describe('minimum font size guard (iOS 15 / Android 14)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('MIN_FONT_SIZE is 15 on iOS (jest default) and web, 14 on Android', () => {
    expect(MIN_FONT_SIZE).toBe(15);
    expect(loadFor('ios').theme.MIN_FONT_SIZE).toBe(15);
    expect(loadFor('web').theme.MIN_FONT_SIZE).toBe(15);
    expect(loadFor('android').theme.MIN_FONT_SIZE).toBe(14);
  });

  it.each(['ios', 'android'] as const)('%s: floor tokens follow MIN_FONT_SIZE, the rest stay put', (os) => {
    const { theme, utils } = loadFor(os);
    const min = theme.MIN_FONT_SIZE;
    expect(theme.TYPOGRAPHY.fontSize.xs).toBe(min);
    expect(theme.TYPOGRAPHY.fontSize.sm).toBe(min);
    expect(theme.WANTED_TOKENS.type.caption1.size).toBe(min);
    expect(theme.WANTED_TOKENS.type.caption2.size).toBe(min);
    expect(utils.TYPOGRAPHY.sizes.xs).toBe(min);
    expect(utils.TYPOGRAPHY.sizes.sm).toBe(min);
    expect(theme.TYPOGRAPHY.fontSize.base).toBe(17);
    expect(theme.WANTED_TOKENS.type.caption1.lh).toBe(21);
    expect(theme.WANTED_TOKENS.type.caption2.lh).toBe(20);
    expect(utils.TYPOGRAPHY.sizes.base).toBe(17);
  });

  it('Android: LineBadge label uses the Android floor (14) up to size 32 and the badge still fits it', () => {
    const { theme, badge } = loadFor('android');
    [12, 16, 18, 20, 22, 24, 28, 32].forEach((size) => {
      expect({ size, font: badge.fontSizeFor(size) }).toEqual({ size, font: theme.MIN_FONT_SIZE });
      expect({ size, ok: badge.badgeBoxSize(size) >= 22 }).toEqual({ size, ok: true });
    });
    expect(badge.fontSizeFor(40)).toBe(18);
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

  it('LineBadge label font is ≥ MIN_FONT_SIZE and the badge fits it at every badge size', () => {
    [12, 16, 18, 20, 22, 24, 28, 32, 40].forEach((size) => {
      expect({ size, ok: fontSizeFor(size) >= MIN_FONT_SIZE }).toEqual({ size, ok: true });
      expect({ size, ok: badgeBoxSize(size) >= 22 }).toEqual({ size, ok: true });
    });
  });

  it('line rules catch ternary, spaced-key and bare auto-shrink variants', () => {
    expect(hasSubMinFontLiteral("{ fontSize: size === 'small' ? 10 : 13 }")).toBe(true);
    expect(hasSubMinFontLiteral('fontSize : 12,')).toBe(true);
    expect(hasSubMinFontLiteral('fontSize={11}')).toBe(true);
    expect(hasSubMinFontLiteral('fontSize: 13,')).toBe(true);
    expect(hasSubMinFontLiteral('fontSize: 14,')).toBe(true);
    expect(hasSubMinFontLiteral('fontSize={14}')).toBe(true);
    expect(hasSubMinFontLiteral('fontSize: 15, lineHeight: 10,')).toBe(true);
    expect(hasSubMinFontLiteral('fontSize={15}')).toBe(true);
    expect(hasSubMinFontLiteral('fontSize: 16, lineHeight: 10,')).toBe(false);
    expect(hasSubMinFontLiteral('fontSize: MIN_FONT_SIZE, lineHeight: 10,')).toBe(false);
    expect(hasSubMinFontConstant('const INFO_FONT_SIZE = 13;')).toBe(true);
    expect(hasSubMinFontConstant('export const BODY_FONT: number = 14;')).toBe(true);
    expect(hasSubMinFontConstant('const NAME_FONT_SIZE = MIN_FONT_SIZE;')).toBe(false);
    expect(hasSubMinFontConstant('const DOT_SIZE = 12;')).toBe(false);
    expect(hasSubMinFontConstant('const bodyFontSize = 13;')).toBe(true);
    expect(hasSubMinFontConstant('export const labelFontSize: number = 14;')).toBe(true);
    expect(hasSubMinFontConstant('const fontsizeSmall = 12;')).toBe(true);
    expect(hasSubMinFontConstant('const bodyFontSize = 15;')).toBe(true);
    expect(hasSubMinFontConstant('const INFO_FONT_SIZE = 15;')).toBe(true);
    expect(hasSubMinFontConstant('const bodyFontSize = 16;')).toBe(false);
    expect(hasSubMinFontConstant('const iconSize = 12;')).toBe(false);
    expect(hasSubMinFontConstant('const fontWeight = 7;')).toBe(false);
    expect(wrappedSubMinFontLines('a: {\n  fontSize:\n    13,\n}')).toEqual([2]);
    expect(wrappedSubMinFontLines('a: {\n  fontSize:\n    15,\n}')).toEqual([2]);
    expect(wrappedSubMinFontLines('a: {\n  fontSize:\n    16,\n}')).toEqual([]);
    expect(RULES[2]?.test('<Text minimumFontScale={0.8}>', 'components/X.tsx')).toBe(true);
    expect(hasSubMinFontLiteral("fontSize: size === 'large' ? 15 : MIN_FONT_SIZE,")).toBe(true);
    expect(hasSubMinFontLiteral("fontSize: size === 'large' ? 17 : MIN_FONT_SIZE,")).toBe(false);
    expect(RULES[2]?.test('<Text adjustsFontSizeToFit>', 'components/X.tsx')).toBe(true);
    expect(RULES[2]?.test('minimumFontScale={SCALE}', 'components/X.tsx')).toBe(true);
    expect(RULES[2]?.test('minimumFontScale: 0.5,', FONT_FLOOR_HELPER)).toBe(false);
    expect(RULES[2]?.test(' * adjustsFontSizeToFit is off here', 'components/X.tsx')).toBe(true); // token itself, comments too
  });

  it('no source file uses a fontSize literal below 16 (use MIN_FONT_SIZE) or raw auto-shrink props', () => {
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
          )
          .concat(
            wrappedSubMinFontLines(fs.readFileSync(file, 'utf8')).map(
              (lineNo) => `${path.relative(SRC_ROOT, file)}:${lineNo} [wrapped fontSize < MIN_FONT_SIZE]`,
            ),
          ),
      );
    expect(violations).toEqual([]);
  });
});
