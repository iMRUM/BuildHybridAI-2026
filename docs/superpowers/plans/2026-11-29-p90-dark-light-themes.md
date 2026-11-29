# P90 Dark mode and Light mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A per-device System / Light / Dark theme choice in the header menu, applied before first paint on every route, with a Light mode designed through Impeccable and Dark mode unchanged.

**Architecture:** One module `web/src/ui/shell/theme.ts` owns the saved choice (localStorage `hearthguard.theme`) and applies it to `<html>`: `data-theme` + `colorScheme` + `theme-color` metas for light/dark, nothing for system (the existing `prefers-color-scheme` CSS block follows the OS). The `index.html` head script applies the saved choice before CSS loads. The route-based `useHubTheme` goes away. Light mode is token values in `styles.css` `:root` plus per-screen fixes, checked against `docs/design/contrast-pairs.json`.

**Tech Stack:** Vite + React 19 + react-router, vitest + Testing Library, plain CSS custom properties, Impeccable skill for design.

**Spec:** `docs/superpowers/specs/2026-11-29-p90-dark-light-themes-design.md`

## Global Constraints

- Session: already in the item's worktree, no new worktree. Ask choices and approvals with `AskUserQuestion`. At finishing, run `/pick done P90` first.
- Dark token values do not change (the `prefers-color-scheme: dark` block and `:root[data-theme="dark"]` block keep today's values, identical to each other).
- Meaning colours: teal (`--device`) on-device, blue (`--cloud`) cloud, red (`--crit*`, `--error`) danger only, in both themes.
- Stay dark in both themes: the live camera while running; `--tile-bg`, `--box-person`, the `boxOverlay.css` label. QR images keep `#fff`.
- localStorage reads/writes in try/catch; a blocked or unknown value means `"system"`.
- UI copy is English: menu group "Theme", items "System", "Light", "Dark".
- Develop against emulators; hosting deploys only from `master` after landing.
- Dependencies: `cd web && npm ci` in this worktree (never symlink `web/node_modules`). If `.env*.local` files are needed for the dev server, ask the owner to copy them with `!`.

## Review Focus

- A storage event (another tab) arrives while the camera is live: the live screen must stay dark, and after Stop the newest saved choice applies (not the one captured at start). Test in Task 3.
- localStorage throws (blocked site data) in the head script and in the module: no exception, system theme. Tests in Tasks 1 and 3.
- Picking System after Light restores both `theme-color` metas to their `index.html` values (light `#f6ecd9`, dark `#1b1510`), not a forced value. Test in Task 1.
- Arrow keys / Home / End reach the radio items in the header menu (they are outside today's `ITEM` selector). Test in Task 2.
- A light value edited in `styles.css` but not in `contrast-pairs.json` (drift): the contrast vitest cross-checks values. Test in Task 4.

---

### Task 1: Theme module

**Files:**
- Create: `web/src/ui/shell/theme.ts`
- Test: `web/src/ui/shell/theme.test.tsx`

**Interfaces:**
- Produces:
  - `type ThemeChoice = "system" | "light" | "dark"`
  - `const THEME_KEY = "hearthguard.theme"`
  - `const THEME_COLORS = { light: "#f6ecd9", dark: "#1b1510" }` (the light value follows Task 4 if `--bg` changes; keep it equal to light `--bg`)
  - `readThemeChoice(): ThemeChoice`
  - `saveThemeChoice(c: ThemeChoice): void`
  - `applyThemeChoice(c: ThemeChoice, doc?: Document): void`: no-op on `<html>` attributes while `html.dataset.fullscreen === "node"` (the live camera owns the theme then); metas are still updated. Light/dark: `dataset.theme = c`, `style.colorScheme = c`, every `meta[name=theme-color]` content = `THEME_COLORS[c]`. System: delete `dataset.theme`, `colorScheme = ""`, each meta gets the colour of its `media` (`(prefers-color-scheme: light)` → light, `dark` → dark; a meta with no media → light).
  - `useThemeChoice(): [ThemeChoice, (c: ThemeChoice) => void]`: setter saves, applies, re-renders; subscribes to `window` `storage` events for `THEME_KEY` and applies them.

- [ ] **Step 1: Install deps and capture the dark baseline.** `cd web && npm ci`. Then, before any code change, take Playwright screenshots of every screen in today's dark look against the emulators (`/`, `/signin`, `/hub` with demo, `/hub` rules/digest panels, `/node` setup, `/alerts`, an alert detail, `/household`, `/join/...`, `/demo/cameras`), saved to `docs/design/p90/baseline-dark/`. For screens that follow the system today (alerts, household, node setup), capture with `prefers-color-scheme: dark` emulated.
- [ ] **Step 2: Write the failing tests** in `theme.test.tsx`:
  - `readThemeChoice` returns `"system"` when the key is missing, `"bogus"`, or `localStorage.getItem` throws; returns each valid value saved.
  - `saveThemeChoice` swallows a throwing `setItem`.
  - `applyThemeChoice("light")` sets `data-theme="light"`, `colorScheme "light"`, both metas `#f6ecd9`; `"dark"` the same with `#1b1510`.
  - After `"light"`, `applyThemeChoice("system")` removes `data-theme`, empties `colorScheme`, and the two media metas read `["#f6ecd9", "#1b1510"]`.
  - With `data-fullscreen="node"` and `data-theme="dark"`, `applyThemeChoice("light")` leaves `data-theme` `"dark"`.
  - `useThemeChoice` in a probe: the setter updates the returned value, saves it, and applies it; dispatching `new StorageEvent("storage", { key: THEME_KEY, newValue: "dark" })` applies dark and updates the value.
- [ ] **Step 3: Run** `cd web && npx vitest run src/ui/shell/theme.test.tsx`. Expected: FAIL (module missing).
- [ ] **Step 4: Implement `theme.ts`** with the interfaces above.
- [ ] **Step 5: Run** the same command. Expected: PASS.
- [ ] **Step 6: Commit** `feat(P90): theme choice module` (include the baseline screenshots).

### Task 2: Theme choice in the header menu

**Files:**
- Modify: `web/src/ui/shell/Menu.tsx` (add `MenuRadio`, extend `ITEM`)
- Modify: `web/src/ui/shell/Layout.tsx` (`HeaderMenu`)
- Modify: the shared menu CSS where `.menu-check` is styled (grep `menu-check` in `web/src/styles.css`) to style `.menu-radio` the same way
- Test: `web/src/ui/shell/Menu.test.tsx`, and the existing Layout test (grep `HeaderMenu\|Layout` in `web/src/**/*.test.tsx`; create `web/src/ui/shell/Layout.test.tsx` if none)

**Interfaces:**
- Consumes: `useThemeChoice`, `ThemeChoice` from Task 1.
- Produces: `MenuRadio({ checked, onSelect, children }: { checked: boolean; onSelect: () => void; children: ReactNode })`: `role="menuitemradio"`, `tabIndex={-1}`, `aria-checked`, class `menu-item menu-radio`, stays open on select (like `MenuCheck`). `ITEM` becomes `'[role="menuitem"]:not(:disabled), [role="menuitemcheckbox"]:not(:disabled), [role="menuitemradio"]:not(:disabled)'`.

- [ ] **Step 1: Write the failing tests.**
  - `Menu.test.tsx`: a menu with a `MenuItem` then two `MenuRadio`s opened from the keyboard: ArrowDown moves focus onto the first radio, End onto the last; clicking a radio calls `onSelect` and the menu stays open.
  - Layout test: open the header menu; a group named "Theme" holds three `menuitemradio` named "System", "Light", "Dark"; with nothing saved, "System" has `aria-checked="true"`; clicking "Light" sets `localStorage["hearthguard.theme"] === "light"`, `<html data-theme="light">`, and "Light" becomes checked.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/shell/Menu.test.tsx src/ui/shell/Layout.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** `MenuRadio` and `ITEM` in `Menu.tsx`. In `HeaderMenu`, a new `<MenuGroup label="Theme">` directly after "This device", three `MenuRadio`s in the order System, Light, Dark. The check mark matches `MenuCheck`'s box (reuse `.menu-check-box`).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(P90): theme choice in the header menu`.

### Task 3: Apply the choice on every route, before first paint

**Files:**
- Modify: `web/index.html` (head script)
- Delete: `web/src/ui/shell/useHubTheme.ts`, `web/src/ui/shell/useHubTheme.test.tsx`
- Modify: `web/src/ui/shell/Layout.tsx`, `web/src/auth/SignIn.tsx` (drop `useHubTheme()`), `web/src/ui/node/NodeScreen.tsx:240-253`
- Test: rewrite `web/src/ui/shell/headTheme.test.ts`; extend `web/src/ui/node/NodeScreen.test.tsx`

**Interfaces:**
- Consumes: `readThemeChoice`, `applyThemeChoice`, `THEME_KEY`, `THEME_COLORS` from Task 1.

- [ ] **Step 1: Write the failing tests.**
  - `headTheme.test.ts`: keep "inline script before any stylesheet or font". Run the inline script with a fake `localStorage` (pass it as a third `new Function` argument; the script reads `localStorage` as a free variable). For each route in `["/", "/hub", "/signin", "/alerts", "/node", "/household", "/join/a/b", "/demo/cameras"]`: saved `"light"` gives `dataset.theme "light"` and `colorScheme "light"`; saved `"dark"` gives `"dark"`/`"dark"`; nothing saved, `"bogus"`, or a `getItem` that throws gives no `theme`. Also assert the script's key string equals `THEME_KEY` (import from `theme.ts`). Drop the `Layout.tsx` route-list coupling assertions.
  - `NodeScreen.test.tsx`: update the existing theme tests (lines near 160 and 188): with nothing saved, live sets `data-theme="dark"` and Stop removes it; with `"light"` saved, Stop restores `"light"`; a `storage` event setting `"light"` while live leaves `"dark"`, and after Stop `data-theme` is `"light"`.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/shell/headTheme.test.ts src/ui/node/NodeScreen.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `index.html` script: `try { var t = localStorage.getItem("hearthguard.theme"); if (t === "light" || t === "dark") { document.documentElement.dataset.theme = t; document.documentElement.style.colorScheme = t; } } catch (e) {}`, with a comment that it mirrors `theme.ts`.
  - `NodeScreen` live effect: on start set `data-fullscreen="node"` and `data-theme="dark"` as today; on cleanup delete `data-fullscreen` then call `applyThemeChoice(readThemeChoice())` (no captured value).
  - Remove `useHubTheme` and its imports; `Layout` calls `useThemeChoice()` only through `HeaderMenu`.
  - Update the comment at the top of `styles.css` (no longer "the hub is always dark").
- [ ] **Step 4: Run** `cd web && npm test && npx tsc --noEmit`. Expected: all PASS, no type errors (grep for stray `isAlwaysDark`/`HUB_THEME_COLOR` imports).
- [ ] **Step 5: Commit** `feat(P90): theme applies on every route from the saved choice`.

### Task 4: Design and apply Light mode (Impeccable)

**Files:**
- Modify: `web/src/styles.css` (`:root` light values only), per-screen CSS under `web/src/ui/**` and `web/src/demo/demo.css` as the design needs
- Modify: `docs/design/contrast-pairs.json`, `docs/design/brief.md` §1, §2 (light column, Theme scoping), §8 note for P90
- Create: `web/src/ui/shell/contrast.test.ts`; `docs/design/p90/` (screenshots, notes)
- Modify: `web/src/ui/shell/tokens.test.ts`
- Modify: `web/src/ui/shell/theme.ts` `THEME_COLORS.light` if light `--bg` changes

**Interfaces:**
- Consumes: the Theme menu from Task 2 (to switch while reviewing).

- [ ] **Step 1: Write the failing tests.**
  - `tokens.test.ts`: pin the dark block. Parse the declarations of `:root[data-theme="dark"]` and of the `prefers-color-scheme: dark` block. They are equal, and they equal today's map (copy every `--name: value` from today's block into the test as a literal object).
  - `contrast.test.ts` (node env): import `ratio` logic (copy the 10-line WCAG function from `scripts/contrast-check.mjs`, or import it if the script's top-level `process.argv` handling allows). Every pair in `contrast-pairs.json` meets its `min`. For each pair, both names start with `dark:` or `light:`, and every `dark:` pair has a `light:` twin with the same suffix. Each light pair's `fg`/`bg` hex appears among the `:root` values in `styles.css` (excluding the dark blocks), and each dark pair's among the dark-block values.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/shell/tokens.test.ts src/ui/shell/contrast.test.ts`. Expected: tokens PASS (dark unchanged), contrast FAIL (missing light twins).
- [ ] **Step 3: Design with Impeccable.** Invoke `impeccable:impeccable` for a light theme of the existing Lamplight system ("a warm reading lamp by day"), screen by screen, with Light chosen in the menu: picker, sign-in, hub (path of light glows on parchment, tiles' surroundings, details panel, rules/digest/Ask panels, pairing, critical alert block), node setup and stopped, alerts list and detail, household, join, demo camera picker and demo screens, menus and popovers, and the header mark (light `--flame` must read on parchment). Save Light screenshots and Impeccable's findings to `docs/design/p90/`. Change only light values (`:root`) and add tokens over hard-coded dark looks. Keep the over-photo and live-camera exceptions from Global Constraints.
- [ ] **Step 4: Add the light pairs** to `contrast-pairs.json` (a light twin for every dark pair, plus new pairs the design adds), run `node scripts/contrast-check.mjs docs/design/contrast-pairs.json`. Expected: every line PASS.
- [ ] **Step 5: Run** `cd web && npm test && npx tsc --noEmit`. Expected: all PASS.
- [ ] **Step 6: Dark unchanged check.** Re-take the Task 1 baseline set with Dark chosen in the menu and compare with `docs/design/p90/baseline-dark/` (pixel diff, e.g. Playwright's `toHaveScreenshot` or an ImageMagick `compare -metric AE`). Expected: no differences beyond live/time content.
- [ ] **Step 7: Update `docs/design/brief.md`** (two named themes, System default, what stays dark, light values table, measured light contrast line) and commit `feat(P90): Light mode designed across every screen`.

### Hosted check (after landing, part of `/pick done P90`)

- After the branch lands on `master`, deploy hosting from `master`, confirm the live bundle has `hearthguard.theme`, and check both themes in Chrome on the hosted app on every screen: choose Light and Dark from the menu, reload, and confirm each survives.
