# P40 Visual System v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land the Lamplight tokens, fonts, lantern mark, icons and motion primitives in `web/src/styles.css` and the shell, and restyle header, sign-in and mode picker.

**Architecture:** One token file (`styles.css`) stays the single source; light tokens on `:root`, dark under the system media query and `[data-theme="dark"]`. A `useHubTheme` hook in the shell forces dark on `<html>` while on `/hub`. Fonts are generated once by a Python fontTools script and served from `web/public/fonts`.

**Tech Stack:** Vite + React + TypeScript, Vitest + Testing Library, plain CSS, Python fontTools (+brotli) for subsetting/PNG-free font work, Playwright (MCP) for screenshots.

**Spec:** `docs/superpowers/specs/2026-11-21-p40-visual-system-v2-design.md` (with `docs/design/brief.md` §2–§5, §8).

## Global Constraints

- English UI; no CDN fonts or third-party icons/media; fonts self-hosted with `OFL-*.txt` beside them.
- Hub keeps monitoring: no navigation away from `/hub`, no `alert()`/`confirm()`.
- Motion: only `opacity`/`transform` animate; no `transition: all`; no JS animation loops; `prefers-reduced-motion: reduce` stops ambient motion.
- Red (`--crit*`) only for danger.
- Token names used anywhere in `web/src` must stay defined.
- In this worktree `web/node_modules` is a symlink to the main checkout's; never `git add -A` in `web/`.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_015CvHAXmRLMJWkDgUpyrb1H`.

## Review Focus

1. Dark-mode critical text: screen CSS that uses `var(--crit)` as text colour would drop to ~2.5:1 on walnut once `--crit` becomes `#b8321f` → Task 1 remaps text uses to `--crit-text` and ring/border uses to `--crit-line`, pinned by a stylesheet test.
2. Leaving `/hub` must restore the system theme (no `data-theme` left on `<html>`, theme-color restored) → Task 3 test.
3. A token referenced in any `.css`/`.tsx` but not defined in `styles.css` → Task 1 test `every var(--x) used in web/src is defined`.
4. Reduced motion still shows the awake glow (static, full) rather than hiding it → Task 2 stylesheet test.
5. `FirstScreenFooter` with no action renders nothing (no dead "Try the demo" button) → Task 4 test.

---

### Task 1: Tokens, theme scoping and crit remap

**Files:**
- Modify: `web/src/styles.css` (token blocks, focus ring, `button.danger*`, `.banner.error`)
- Modify: `web/src/ui/hub/hub.css`, `web/src/ui/alerts/alerts.css`, `web/src/ui/node/node.css` (crit remap only)
- Modify: `docs/design/contrast-pairs.json` (banner tints)
- Create: `web/src/ui/shell/tokens.test.ts`

**Interfaces:**
- Produces: tokens of brief §2 plus `--warn-bg`, `--error-bg`, `--info-bg`, `--t-2xl`, `--font-serif`, `--font-sans`, `--dur-fast`, `--dur`, `--ease-out`, `--r-lg`.

- [ ] **Step 1: Write failing test** `tokens.test.ts` (`// @vitest-environment node`, reads `styles.css` and every `*.css`/`*.tsx` under `web/src` with `readdirSync(recursive)`):
  - `every var(--x) used in web/src is defined in styles.css` — collect `/var\((--[a-z0-9-]+)/g` across files, collect `/(--[a-z0-9-]+)\s*:/g` from `styles.css`, expect missing = `[]`.
  - `dark tokens apply to [data-theme="dark"] and the system dark scheme` — `expect(css).toMatch(/\[data-theme="dark"\]/)` and `/prefers-color-scheme:\s*dark\)[\s\S]*:root:not\(\[data-theme="light"\]\)/`.
  - `walnut and parchment values` — css contains `--bg: #1b1510` and `--bg: #f6ecd9`, `--accent: #f2a54a`, `--device: #0b6e62`.
  - `critical text never uses --crit as a colour` — across all css files, `expect(src).not.toMatch(/(^|[;{\s])color:\s*var\(--crit\)/m)`.
- [ ] **Step 2:** `cd web && npx vitest run src/ui/shell/tokens.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Replace token blocks with brief §2 values (light on `:root`; dark in `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {…} }` and `:root[data-theme="dark"] {…}` — keep the dark block as one shared rule list by writing the selector list twice or a single combined rule; set `color-scheme: dark` in the dark blocks, `light` in `:root`). Banner tints: light `--warn-bg #f6e2c2`, `--error-bg #f8dcd4`, `--info-bg #efe2cb`; dark `--warn-bg #33270f`, `--error-bg #3a1a14`, `--info-bg #2f251c` (adjust if the contrast check fails). `--shadow-panel` dark `-12px 0 32px rgba(0,0,0,.55)`, light `rgba(42,31,22,.16)`. Type: `--t-sm .875rem; --t-lg 1.375rem; --t-xl 2rem; --t-2xl 2.75rem`. `--r-lg: 1rem`. Fonts vars: `--font-serif: "Literata", Georgia, serif; --font-sans: "Atkinson Hyperlegible Next", system-ui, sans-serif`. Focus ring and input focus → `--accent-line`. `button.danger` colour `--crit-text`, border `--crit-line`; `button.danger.solid` bg `--crit`, colour `--crit-fg`; `.banner.error` colour `--crit-text`, border `--crit-line`. In hub/alerts/node css: `color: var(--crit)` → `var(--crit-text)`; `border*`/`box-shadow` uses → `var(--crit-line)`.
- [ ] **Step 4:** Add contrast pairs (fg on each `*-bg` both themes, warn on warn-bg, crit-text on error-bg) to `contrast-pairs.json`; run `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` → all PASS. Run tokens test → PASS; `npm test` → PASS.
- [ ] **Step 5: Commit** `feat(P40): Lamplight tokens, theme scoping, crit text remap`.

### Task 2: Fonts, type and motion primitives

**Files:**
- Create: `scripts/subset-fonts.py`
- Create: `web/public/fonts/Literata.woff2`, `AtkinsonHyperlegibleNext.woff2`, `OFL-Literata.txt`, `OFL-AtkinsonHyperlegibleNext.txt`
- Modify: `web/src/styles.css` (`@font-face`, type rules, motion), `web/index.html` (preload)
- Modify: `web/src/ui/shell/tokens.test.ts` (motion tests)

**Interfaces:**
- Produces: classes `.awake` (breathing `::after`), `.glow-static`, `.alarm-pulse`, `.serif`; keyframes `breathe`, `alarm-pulse`.

- [ ] **Step 1: Failing tests** appended to `tokens.test.ts`:
  - `fonts are self-hosted` — css matches `/@font-face[\s\S]*url\("\/fonts\/Literata\.woff2"\)/` and `font-display: swap`; css not matching `/fonts\.googleapis|fonts\.gstatic/`; `existsSync` of both woff2 and both OFL files in `web/public/fonts`.
  - `breathing animates opacity only` — the `@keyframes breathe` block contains `opacity` and not `box-shadow`/`transform`; `.awake::after` has `animation: breathe 6s ease-in-out infinite`.
  - `reduced motion keeps the glow, static` — the `prefers-reduced-motion: reduce` block sets `.awake::after` `animation: none` and `opacity: 1`, and `.alarm-pulse` `animation: none`.
  - `no transition: all` — `expect(css).not.toMatch(/transition:\s*all/)`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** `scripts/subset-fonts.py`: for each of the two TTFs in `docs/design/fonts/`, `fontTools.subset` with `unicodes` U+0000-00FF, U+0131, U+0152-0153, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2190-2193, U+2212, U+2215; `layout_features=["*"]`, `flavor="woff2"`, keep variation axes; write to `web/public/fonts/`; copy the matching `OFL-*.txt`. Run it with `python3 scripts/subset-fonts.py`; print resulting sizes.
- [ ] **Step 4:** In `styles.css`: two `@font-face` (`font-weight: 300 800` / `200 900` matching the axes, `font-display: swap`); `:root` `font-family: var(--font-sans)`; `h1,h2,h3,.brand,.serif` `font-family: var(--font-serif); font-weight: 600; line-height: 1.15; text-wrap: balance`; `.tabular { font-variant-numeric: tabular-nums }`. Motion: `.awake { position: relative }`, `.awake::after { content:""; position:absolute; inset:0; border-radius:inherit; pointer-events:none; box-shadow: 0 0 0 1px var(--glow-line), 0 0 24px 4px var(--glow); animation: breathe 6s ease-in-out infinite }`, `@keyframes breathe { 0%,100% {opacity:.6} 50% {opacity:1} }`; `.glow-static` same shadow, no animation; `.alarm-pulse` 2 × 600ms ring pulse on `::after` opacity. Button/card/link transitions: `transition: border-color var(--dur-fast) var(--ease-out), background-color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out)` (switch keeps its own). Reduced-motion block as tested, plus spinner none and `--dur-fast: 0ms; --dur: 100ms`. `index.html`: `<link rel="preload" href="/fonts/AtkinsonHyperlegibleNext.woff2" as="font" type="font/woff2" crossorigin>`.
- [ ] **Step 5:** tests PASS, `npm test` PASS; commit `feat(P40): self-hosted Literata + Atkinson Next, motion primitives`.

### Task 3: Lantern mark, icons, favicon, app icons, hub theme hook

**Files:**
- Modify: `web/src/ui/shell/Mark.tsx`, `web/src/ui/shell/icons.tsx` (HubIcon → laptop)
- Create: `web/src/ui/shell/useHubTheme.ts`, `web/src/ui/shell/useHubTheme.test.tsx`
- Modify: `web/src/ui/shell/Layout.tsx` (call hook)
- Create: `web/public/favicon.svg`; regenerate `web/public/icons/icon-192.png`, `icon-512.png`
- Modify: `web/public/manifest.webmanifest`, `web/index.html`

**Interfaces:**
- Produces: `Mark({ className, size }: { className?: string; size?: number })`; `applyTheme(pathname: string, doc?: Document): () => void`; `useHubTheme(): void` (uses `useLocation`).

- [ ] **Step 1: Failing tests** `useHubTheme.test.tsx`:
  - `forces dark on /hub` — render a probe using `useHubTheme` in `MemoryRouter initialEntries={["/hub"]}`; expect `document.documentElement.dataset.theme === "dark"`, `style.colorScheme === "dark"`, `meta[name=theme-color]` content `#1b1510`.
  - `restores on leaving /hub` — navigate (via a `Link` click or re-render with `/node`) → `dataset.theme` undefined, colorScheme `""`, theme-color restored to `#f6ecd9` (light) — create the meta in `beforeEach` with that value.
  - `does nothing on other routes` — `/alerts` leaves `data-theme` unset.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** Implement `applyTheme` (sets attr/colorScheme/meta when `pathname === "/hub" || startsWith("/hub/")`, returns cleanup restoring the previous meta content) and `useHubTheme` (`useLayoutEffect(() => applyTheme(pathname), [pathname])`); call it at the top of `Layout`. `index.html`: `<meta name="theme-color" content="#f6ecd9" media="(prefers-color-scheme: light)">` is avoided — keep one meta `content="#f6ecd9"` (hook swaps it) plus `<link rel="icon" href="/favicon.svg" type="image/svg+xml">`.
- [ ] **Step 4:** `Mark.tsx` draws `docs/design/mark.svg` paths with lantern stroke/fill `var(--accent-line)` and flame `var(--flame)`, `width/height = size ?? undefined`, `aria-hidden`. Favicon SVG: mono paths, `fill/stroke #a85b0c`, `<style>@media (prefers-color-scheme: dark){*{…#f2a54a}}</style>` (use a class on the paths). App icons: Python script (`scripts/make-icons.py`, Pillow if present, else `rsvg-convert`/`inkscape` if present — check `python3 -c "import PIL"`) rendering `mark.svg` at 62% on `#1b1510`; record the tool used in the commit. Manifest `background_color`/`theme_color` `#1b1510`. HubIcon: laptop (`rect x=4 y=5 w=16 h=11 rx=1.5` + base `M2 19h20`).
- [ ] **Step 5:** tests PASS, `npm test` PASS; commit `feat(P40): lantern mark, favicon, icons, hub always dark`.

### Task 4: Header, sign-in, mode picker, FirstScreenFooter

**Files:**
- Create: `web/src/ui/shell/FirstScreenFooter.tsx`, `web/src/ui/shell/FirstScreenFooter.test.tsx`
- Modify: `web/src/ui/shell/ModePicker.tsx`, `web/src/auth/SignIn.tsx`, `web/src/ui/shell/Layout.tsx` (markup only if needed), `web/src/styles.css` (shell section)

**Interfaces:**
- Consumes: `Mark` (Task 3), tokens/motion (Tasks 1–2).
- Produces: `FirstScreenFooter({ action }: { action?: { label: string; onClick: () => void; busy?: boolean } })`; `ModePicker({ demo }: { demo?: FirstScreenFooterAction })`; `SignIn` gains optional `demo?: FirstScreenFooterAction` prop. Export `type FirstScreenFooterAction`.

- [ ] **Step 1: Failing tests** `FirstScreenFooter.test.tsx`:
  - `renders nothing without an action` — `container` is empty.
  - `renders the button and the privacy line` — button "Try the demo" calls onClick; text "Pictures stay home unless something is wrong." present; button disabled when `busy`.
  - `mode picker shows no demo button by default` — render `ModePicker` in `MemoryRouter`; `queryByRole("button", {name: /try the demo/i})` null; three links Hub/Camera node/Alerts still present.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** Implement footer (`<footer className="first-cta">` with `button.primary.block` and `p.muted.small`). ModePicker: `<section className="first-screen">` with `<Mark size={64} className="first-mark" />`, `h1`, hint, `nav.modes` of `.card.mode-card` (icon left in `--accent-line`, text column), then `<FirstScreenFooter action={demo} />`. SignIn: same `.first-screen` column: mark 64, `h1.serif` "Hearthguard", pitch, `.stack` with Google (primary) + guest, error banner, `FirstScreenFooter action={demo}`.
- [ ] **Step 4:** CSS: `.first-screen { max-width: 30rem; margin: 0 auto; min-height: calc(100dvh - <header>); display:flex; flex-direction:column; gap }` (sign-in uses full `100dvh`), `.first-cta { margin-top:auto; text-align:center }`; `.modes` single column (`grid-template-columns: 1fr`), `.mode-card` row layout `grid-template-columns: 2rem 1fr; align-items:center; min-height: 5.25rem; border-radius: var(--r-lg)`; hover/focus `border-color: var(--glow-line); transform: translateY(-1px)`. Header: `.brand` serif 600 `1.2rem`, `.brand svg` 32px, `.header` `background: var(--card)`, `.pill` `background: var(--soft)`. Keep ≤480 px rules.
- [ ] **Step 5:** `npm test` (incl. `App.test.tsx`) PASS, `npm run build` PASS; commit `feat(P40): first screen, sign-in and header in Lamplight`.

### Task 5: Screenshots, guidelines check, verification

**Files:**
- Create: `docs/design/p40/*.png`

- [ ] **Step 1:** Install design skills: `./scripts/install-design-skills.sh`. Run the `web-design-guidelines` rules over `web/src/ui/shell` and `web/src/auth/SignIn.tsx`; fix findings that fall in P40's scope, list the rest.
- [ ] **Step 2:** `cd web && npm run dev` (background). With Playwright at 412×915 and 1280×800: sign-in (`/signin`) light + dark; mode picker (`/` after guest sign-in, emulators or mocked auth as available) light + dark; header on `/node`; `/hub` header forced dark under a light system scheme; reduced-motion variant of mode picker. Save to `docs/design/p40/<screen>-<theme>[-reduced].png`. If the dev server cannot sign in (no emulator), screenshot sign-in and use `vite preview` with the emulators via `npm run emulators:lan`; record what was used.
- [ ] **Step 3:** Final checks: `cd web && npm test`, `npm run build`, `node scripts/contrast-check.mjs docs/design/contrast-pairs.json`; all green.
- [ ] **Step 4:** Commit `docs(P40): screenshots`.
