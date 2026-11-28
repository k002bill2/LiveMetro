# design-sync notes — LiveMetro

Target: Design System artifact recorded in `artifact.json`. Scope: the 17 atoms exported by `src/components/design/index.ts` (15 files; `MLHeroCardPlaceholder` and `CommuteRouteCardPlaceholder` are second exports).

## How the build works (this repo is an RN app, not a web library)

- There is no `dist/`. `cfg.buildCmd` = `node .design-sync/build-web.mjs` creates one at `.ds-sync/web-dist/` (gitignored): esbuild bundles `.design-sync/web-entry.ts` with `react-native` aliased to `react-native-web`, `*.web.*` extensions first, and `.js` parsed as JSX (expo-linear-gradient ships JSX in `.js`). `tsc` emits the `.d.ts` tree and the script rewrites `@/` imports to relative paths. Run it before every converter/driver run.
- The same script generates `styles.css` (CSS variables + 9 Pretendard `@font-face`) from `WANTED_TOKENS` and `SUBWAY_LINE_COLORS`. Variable names are derived (camelCase to kebab-case); values are verbatim. `cfg.cssEntry` points at it.
- Converter command: `node .ds-sync/resync.mjs --config .design-sync/config.json --node-modules ./node_modules --entry ./.ds-sync/web-dist/index.js --out ./ds-bundle` (add `--remote .design-sync/.cache/remote-sync.json` on re-sync).
- `.design-sync/web-setup.ts` pre-creates `<style id="react-native-stylesheet">` with a comment body. Without it every card fails `[RENDER] root empty`: the render check reads the first `[id^="r"]` node, and react-native-web fills that style element through CSSOM so its markup is empty.
- `web-entry.ts` also exports `ThemeProvider` (`cfg.provider`; excluded from the component list via `componentSrcMap`), theme hooks/tokens, and `icons` (all of lucide-react-native, lowercase so it is not read as a compound component). The icons take the bundle from about 0.5 MB to 1.8 MB.

## Environment

- Sandbox: `npm i` in `.ds-sync/` needs `--cache "$TMPDIR/npm-cache"`; validate/capture/driver bind a local port and must run outside the sandbox (or with `sandbox.network.allowLocalBinding`).
- Playwright: the user's global rule forbids installing it; the user approved a one-time exception on 2026-11-29 for `.ds-sync/` only. `playwright@1.53.1` matches the cached `chromium-1179`. Ask again on the next sync.

## Previews

- All 17 are authored in `previews/` and graded good.
- Keep every story self-contained (plain `<div style>` wrappers, inline handlers, no shared helper components or consts). Story bodies are copied into each component's usage doc; a helper such as `<Frame>` would read as a design-system component there. Wide cards use `cardMode: column` (`cfg.overrides`).
- `QuickActionsGrid` `HomeActions` uses a 400px frame: five tiles wrap "경로검색" at 360px.
- `FavoriteRow` no-ETA stories pass `null as unknown as number`: the source prop is `number | null` but the extracted `.d.ts` drops `null`.
- Hover/press states are not shown (not statically renderable).

## Known render warns

- None on the last run (17/17 clean).

## Re-sync risks

- New token families or line ids appear in CSS only through `build-web.mjs`; `conventions.md` lists names by hand and can go stale.
- Preview copy (quick-action labels from `src/services/i18n/translations.ts`) is inlined.
- `docs/` guidelines are not published (`guidelinesGlob` unset; default globs are relative to `.ds-sync/web-dist`).
- Dark mode: components follow the OS scheme via `ThemeProvider`; the CSS variables switch on `[data-theme="dark"]`. Previews were verified in light mode only.
- Built with node 24 / esbuild from the repo's `node_modules`; `.nvmrc` says 22.
