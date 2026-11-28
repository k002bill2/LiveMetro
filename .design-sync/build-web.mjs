#!/usr/bin/env node
// design-sync pre-build: React Native design atoms -> a web "dist" package the
// design-sync converter can consume (ESM entry + .d.ts tree + tokens/fonts CSS).
// The app has no library build, so this is cfg.buildCmd. Run from the repo root:
//   node .design-sync/build-web.mjs
// Output: .ds-sync/web-dist/ (gitignored scratch, regenerated every run).
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const OUT = resolve(ROOT, '.ds-sync/web-dist');
const ENTRY = resolve(ROOT, '.design-sync/web-entry.ts');
const appPkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// Metro resolves *.web.* first on web; esbuild needs it spelled out.
const WEB_EXTS = ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.mjs', '.json'];
const shared = {
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2020',
  tsconfig: join(ROOT, 'tsconfig.json'),
  resolveExtensions: WEB_EXTS,
  jsx: 'automatic',
  define: {
    __DEV__: 'false',
    'process.env.NODE_ENV': '"production"',
    'process.env.EXPO_OS': '"web"',
    global: 'globalThis',
  },
  logLevel: 'warning',
};

// 1. JS: react-native -> react-native-web; react/react-dom stay external (the
//    converter maps them onto window.React / window.ReactDOM).
await build({
  ...shared,
  entryPoints: [ENTRY],
  outfile: join(OUT, 'index.js'),
  alias: { 'react-native': 'react-native-web' },
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'],
  // Expo packages ship JSX inside plain .js files.
  loader: { '.js': 'jsx', '.png': 'dataurl', '.jpg': 'dataurl', '.svg': 'dataurl', '.ttf': 'dataurl', '.otf': 'dataurl' },
});

// 2. Types: tsc declarations for the entry's import graph, with the '@/' alias
//    rewritten to relative paths so the tree resolves without tsconfig paths.
const TYPES = join(OUT, 'types');
writeFileSync(join(OUT, 'tsconfig.dts.json'), JSON.stringify({
  extends: '../../tsconfig.json',
  compilerOptions: {
    noEmit: false, declaration: true, emitDeclarationOnly: true, outDir: './types', rootDir: '../..',
    noUnusedLocals: false, noUnusedParameters: false, skipLibCheck: true,
  },
  files: ['../../.design-sync/web-entry.ts'],
  include: [],
}, null, 2));
try {
  execFileSync(process.execPath, [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', join(OUT, 'tsconfig.dts.json')], { stdio: 'pipe' });
} catch (e) {
  // Type errors don't stop declaration emit; surface them without failing.
  console.error('[build-web] tsc reported diagnostics (declarations still emitted):\n' + String(e.stdout).split('\n').slice(0, 10).join('\n'));
}
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
for (const f of walk(TYPES).filter((p) => p.endsWith('.d.ts'))) {
  const rel = (spec) => { let r = relative(dirname(f), join(TYPES, 'src', spec)).split('\\').join('/'); return r.startsWith('.') ? r : './' + r; };
  const src = readFileSync(f, 'utf8');
  const next = src.replace(/(['"])@\/([^'"]+)\1/g, (_m, q, spec) => q + rel(spec) + q);
  if (next !== src) writeFileSync(f, next);
}
// Flat entry at types/index.d.ts so the whole tree sits under one root.
writeFileSync(join(TYPES, 'index.d.ts'),
  readFileSync(join(TYPES, '.design-sync/web-entry.d.ts'), 'utf8').replace(/(['"])\.\.\/src\//g, '$1./src/'));

// 3. Tokens + fonts CSS, generated from the same TS objects the components read.
const tmp = join(OUT, '.tokens-src.mjs');
await build({ ...shared, stdin: { contents: "export { WANTED_TOKENS } from '@/styles/modernTheme'; export { SUBWAY_LINE_COLORS } from '@/utils/colorUtils';", resolveDir: ROOT, loader: 'ts' }, outfile: tmp });
const { WANTED_TOKENS: T, SUBWAY_LINE_COLORS: LINES } = await import(pathToFileURL(tmp).href);
rmSync(tmp);
const kebab = (s) => String(s).replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
const decl = (name, value) => '  --' + name + ': ' + value + ';';
const root = [];
for (const fam of ['neutral', 'cool', 'blue', 'status']) for (const [k, v] of Object.entries(T[fam])) root.push(decl(fam + '-' + kebab(k), v));
for (const [k, v] of Object.entries(T.light)) root.push(decl(kebab(k), v));
for (const [k, v] of Object.entries(T.congestion)) root.push(decl('congestion-' + k, v.color));
for (const [k, v] of Object.entries(T.direction)) root.push(decl('direction-' + k, v));
for (const [k, v] of Object.entries(LINES)) root.push(decl('line-' + k, v));
for (const [k, v] of Object.entries(T.spacing)) root.push(decl('spacing-' + k, v + 'px'));
for (const [k, v] of Object.entries(T.radius)) root.push(decl('radius-' + k, v + 'px'));
for (const [k, v] of Object.entries(T.fontFamily)) root.push(decl('font-' + kebab(k), '"' + v + '"'));
for (const [k, v] of Object.entries(T.type)) {
  root.push(decl('font-size-' + k, v.size + 'px'));
  root.push(decl('line-height-' + k, v.lh + 'px'));
}
const dark = Object.entries(T.dark).map(([k, v]) => decl(kebab(k), v));
const FACES = { Thin: 100, ExtraLight: 200, Light: 300, Regular: 400, Medium: 500, SemiBold: 600, Bold: 700, ExtraBold: 800, Black: 900 };
mkdirSync(join(OUT, 'fonts'), { recursive: true });
const faces = Object.keys(FACES).map((face) => {
  cpSync(join(ROOT, 'assets/fonts', 'Pretendard-' + face + '.otf'), join(OUT, 'fonts', 'Pretendard-' + face + '.otf'));
  // Each weight is its own family name ("Pretendard-Bold"), exactly as the app
  // registers them with useFonts — components select a face by family, not weight.
  return '@font-face { font-family: "Pretendard-' + face + '"; src: url("./fonts/Pretendard-' + face + '.otf") format("opentype"); font-display: swap; }';
});
writeFileSync(join(OUT, 'styles.css'),
  '/* Generated by .design-sync/build-web.mjs from src/styles/modernTheme.ts (WANTED_TOKENS) and src/utils/colorUtils.ts. Do not edit. */\n' +
  faces.join('\n') + '\n\n:root {\n' + root.join('\n') + '\n}\n\n[data-theme="dark"] {\n' + dark.join('\n') + '\n}\n');

writeFileSync(join(OUT, 'package.json'), JSON.stringify({
  name: 'livemetro-design', version: appPkg.version, private: true, type: 'module',
  module: 'index.js', main: 'index.js', types: 'types/index.d.ts',
}, null, 2) + '\n');
console.error('[build-web] ok -> ' + relative(ROOT, OUT) + ' (' + (statSync(join(OUT, 'index.js')).size / 1024).toFixed(0) + ' KB js)');
