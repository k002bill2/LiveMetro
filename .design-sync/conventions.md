# Building with LiveMetro

LiveMetro is a Seoul subway app (React Native, Korean UI). These are its real design atoms, compiled for the web with react-native-web. Screens are mobile: design at 360–400px wide.

## Setup — wrap everything in `ThemeProvider`

Most components read colors through `useSemanticTokens()`. Outside `ThemeProvider` they throw `useTheme must be used within a ThemeProvider` and the tree renders nothing.

```jsx
const { ThemeProvider, SectionHeader, FavoriteRow } = window.LiveMetro;

<ThemeProvider>
  <div style={{ width: 390, padding: 'var(--spacing-s4)', background: 'var(--bg-subtle-page)' }}>
    <SectionHeader title="즐겨찾는 역" subtitle="실시간 도착" />
    <FavoriteRow lines={['2']} stationName="강남" nickname="회사" destinationLabel="잠실 방면" congestion="mid" nextMinutes={3} />
  </div>
</ThemeProvider>
```

- Components are block-level and stretch to their parent's width. Always give the parent an explicit width; side by side, put them in a flex row.
- `ThemeProvider` follows the viewer's OS light/dark setting. The CSS variables below default to light and switch under `[data-theme="dark"]`. Inside the provider, `useSemanticTokens()` returns the palette the components are actually using (`labelNormal`, `bgBase`, `lineNormal`, `primaryNormal`, …) — use it when your own layout must match in dark mode.

## Styling idiom — props and tokens, no class names

There are no CSS classes. Components are styled only through their props; the optional `style` prop takes a React Native style object (camelCase keys, numbers are px), not a class or CSS string. For your own layout glue, use plain elements with these CSS variables:

| Family | Variables |
|---|---|
| Text | `--label-strong`, `--label-normal`, `--label-neutral`, `--label-alt`, `--label-disabled`, `--label-on-color` |
| Surface | `--bg-base`, `--bg-subtle`, `--bg-subtle-page`, `--bg-elevated` |
| Line | `--line-normal`, `--line-subtle`, `--line-strong` |
| Brand | `--primary-normal`, `--primary-hover`, `--primary-press`, `--primary-bg` |
| Status | `--status-positive`, `--status-negative`, `--status-cautionary`, `--status-info` |
| Congestion | `--congestion-low`, `--congestion-mid`, `--congestion-high`, `--congestion-vhigh` |
| Subway lines | `--line-1` … `--line-9`, `--line-sinbundang`, `--line-bundang`, `--line-airport`, `--line-gyeongui` |
| Spacing | `--spacing-s1` (4px), `--spacing-s2` (8), `--spacing-s3` (12), `--spacing-s4` (16), `--spacing-s5` (20), `--spacing-s6` (24), `--spacing-s8` (32) |
| Radius | `--radius-r4` (8px), `--radius-r6` (12), `--radius-r8` (16), `--radius-r10` (20), `--radius-pill` |
| Type | `--font-size-<step>` and `--line-height-<step>` for `title3`, `heading1`, `heading2`, `headline1`, `body1`, `body2`, `label1`, `label2`, `caption1`, `caption2` |

**Fonts:** every Pretendard weight is its own family. Pick the weight by family name — `"Pretendard-Regular"`, `"Pretendard-Medium"`, `"Pretendard-SemiBold"`, `"Pretendard-Bold"`, `"Pretendard-ExtraBold"` (also `var(--font-sans)`, `var(--font-sans-medium)`, `var(--font-sans-semibold)`, `var(--font-sans-bold)`). A plain `font-weight: 700` without one of these families falls back to a system font.

```jsx
<span style={{ fontFamily: 'var(--font-sans-semibold)', fontSize: 'var(--font-size-label2)', lineHeight: 'var(--line-height-label2)', color: 'var(--label-normal)' }}>전체 보기 ›</span>
```

## Domain vocabulary

- **Line ids** (`LineBadge line`, `FavoriteRow lines`, `JourneyStrip lineId`): `'1'`–`'9'`, `'sinbundang'`, `'bundang'`, `'gyeongui'`, `'airport'`, `'gyeongchun'`, `'gimpo'`, `'wooyisinseol'`, `'gtx_a'`. An unknown id renders no badge.
- **Congestion levels**: `'low' | 'mid' | 'high' | 'vhigh'` (여유 / 보통 / 혼잡 / 매우혼잡). `congFromPct(percent)` converts 0–100 to a level. Never show congestion by color alone — use `CongestionMeter showLabel`.
- **Icons**: the Lucide set is at `window.LiveMetro.icons` (`icons.Search`, `icons.MapPin`, `icons.Bell`; props `size`, `color`, `strokeWidth`). `QuickActionsGrid` takes one as each action's `Icon`.
- `HomeTopBar userName` is the bare name; the component appends "님".
- Copy is Korean, short and polite ("곧 도착", "정보 없음", "경로 변경").

## Where the truth lives

- `components/index.d.ts` — every component's props. `components/<Name>/README.md` — usage and examples.
- `tokens.css` / `tokens.json` — all variables with values; `components/bundle.css` — the same variables plus `@font-face`.
- Also on `window.LiveMetro`: `WANTED_TOKENS` (the token object), `typeStyle(step)`, `weightToFontFamily(weight)`, `SUBWAY_LINE_COLORS`, `CONG_TONE`.
