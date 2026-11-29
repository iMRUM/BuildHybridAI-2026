# P90: Dark mode and Light mode themes, app-wide

Queue item: `docs/queue/items/P90-dark-mode-and-light-mode-themes-impecca.md`.

**Session lines (keep these through plan and execution):**

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P90` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <this spec path>` in place of `superpowers:writing-plans`.

## Intent

The owner (2026-11-29) wants two named themes. **Dark mode** is today's look, unchanged. **Light mode** is a properly designed theme that covers every screen. Today the hub, sign-in, the mode picker, join, the demo camera picker and the live camera force dark. The light values on `:root` in `web/src/styles.css` were tuned for the phone screens (alerts, household), not designed as a theme for the whole app. Each device picks its theme from the header menu. The choice is saved, applies on every route and survives a reload.

## Goals

- The header menu has a **Theme** choice: **System**, **Light**, **Dark**. Until someone picks one, every device follows its system setting, the hub included (owner, 2026-11-29). This replaces "the hub is always dark" (brief §1, §2 Theme scoping; P39, P78 decisions).
- **Dark mode** looks the same as today on every screen: no dark token value changes.
- **Light mode** is designed with Impeccable (`impeccable:impeccable`) and applied on every screen: the mode picker, sign-in, hub (including the rules, digest and Ask panels, details panel and pairing), camera node (setup and stopped states), alerts list and detail, household, join, the demo camera picker and the demo screens.
- The meaning colours keep their roles in both themes: teal is on-device, blue is cloud, red is danger only.
- Every light pair passes `docs/design/contrast-pairs.json`, extended with any new light pairs the design adds.

## Non-goals

- No redesign of layouts, type or motion. This is colour and theme only.
- No per-account or synced theme: the choice is per device (localStorage).
- No change to the dark token values.

## Anti-goals (a failure even if it works)

- A flash of the wrong theme on first paint, on any route, for any saved choice.
- Dark mode drifting from today's look.
- Red used for anything but danger, or teal and blue swapping meaning, in Light mode.
- A light-mode hub that is hard to read from across a room.

## Approaches

- **A. Set the attribute only on a choice (picked, owner 2026-11-29).** The CSS already has three cases. No `data-theme` on `<html>` follows the system through the existing `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }` block. `data-theme="dark"` forces dark. `data-theme="light"` forces light. So **System** removes the attribute, and **Light** or **Dark** sets it. It is the least code and it keeps the no-JavaScript fallback.
- B. Always resolve and set it in JavaScript (`matchMedia` plus a change listener), and drop the media-query copy from the CSS. Rejected: more JavaScript and a listener, and a flash risk if the script and the CSS disagree.

## Design

### Choosing, saving, applying

- A small theme module in `web/src/ui/shell/` (it replaces `useHubTheme.ts` and its always-dark route list). It holds the saved choice `"system" | "light" | "dark"` under one localStorage key, `hearthguard.theme` (the prefix `hearthguard.lastMode` uses). A missing or unknown value means `"system"`. Every read and write is wrapped in try/catch, and a blocked storage behaves as `"system"`.
- Applying a choice: `"light"` or `"dark"` sets `html.dataset.theme` and `html.style.colorScheme`. `"system"` removes both. It also sets the `theme-color` metas. A forced theme sets every meta to that theme's `--bg` (`#1b1510` dark, the light `--bg` light). System restores the two `media`-scoped values that `index.html` ships.
- A hook gives the current choice and a setter. Setting a choice saves it, applies it at once and re-renders the menu. A `storage` event from another tab applies the new choice too (small; my call).
- **First paint:** the inline `<head>` script in `web/index.html` stops checking routes. It reads the saved choice (in try/catch) and, for light or dark, sets `data-theme` and `colorScheme` before any stylesheet loads. `web/src/ui/shell/headTheme.test.ts` is rewritten for this: each saved value gives the right attribute on every route, and a missing value, a bad value or a throwing storage gives none.
- `SignIn.tsx` and `Layout.tsx` stop calling `useHubTheme()`. The theme applies from the head script and the module, not per route.

### The menu

- In `Layout.tsx`'s `HeaderMenu`, under the **This device** group (the theme is per device), add a **Theme** row of three `menuitemradio` items: System, Light, Dark. The current one is checked (`aria-checked`). Choosing one applies it and leaves the menu open, so the change can be seen, or closes it as the other items do. Follow what `Menu.tsx` does for its existing `menuitemcheckbox` items. Its item selector (`ITEM`) covers `menuitem` and `menuitemcheckbox` only, so extend it to `menuitemradio`, with a keyboard test.
- Sign-in (`/signin`) has no header and stays without one. It follows the saved choice, or the system. That counts as "every screen" for this item (my call: a sign-in page with a theme menu is out of scope).
- The live camera hides the header while live, so the theme is chosen before starting or after Stop.

### What stays dark in both themes (my calls)

- **The live camera** (`NodeScreen` while live): it stays dark, full screen, and dims to a night light. It keeps forcing `data-theme="dark"` while live and restores the previous attribute, or none, after Stop, as it does today. A bright frame around a camera in a dark room would defeat the night light.
- **Things drawn over photos and video:** camera tiles (`--tile-bg`), person boxes (`--box-person`) and the box label in `boxOverlay.css` keep one dark value in both themes. They sit on footage, not on the page. If a tile's caption or badge sits on the page rather than the photo, it follows the theme.
- QR codes keep their white background (`.invite img`, `.pair-qr img`), so phones can scan them.

### Light mode design (Impeccable)

- Run the fitting Impeccable command(s) for the light theme across every screen above. The starting point is the existing light palette (`styles.css` `:root`; brief §2 "light (daytime)" column): parchment, walnut text, amber accent with a darker `--accent-line`. Keep its character, a warm reading lamp by day, and fix what was never designed for: the hub's night-watch surfaces, the path of light (brief §6: its pools' glows must still read on parchment), the critical alert block (brief §7), the details panel, the menus and popovers, and the demo screens.
- Any token whose light value changes is updated in `:root` only. Any per-screen rule that hard-codes a dark look gets a token, or a light override under `:root:not([data-theme="dark"])` plus the system-light case. Prefer a token.
- The mark: `Mark.tsx` already draws with `--accent-line` and `--flame`, so it follows the theme. Check that the light `--flame` reads on parchment. The favicon switches by the system scheme (brief §4) and stays that way: the browser tab is not part of the page theme (my call).
- Update `docs/design/brief.md` §1 and §2 (Theme scoping): the two named themes, System as the default, and what stays dark. Update the light column if values change. Add a short dated entry to `PRODUCT.md`'s Operating Context ("Hub: … Always dark" becomes "dark or light, per device") if `PRODUCT.md` is in the repo on this branch. It is untracked in the root checkout today, so leave it out if it is not present here.

### Contrast

- `docs/design/contrast-pairs.json` gets a light entry for every dark pair it lists, plus any pair the light design adds (for example glow pools on parchment, crit-text on card). `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` (brief §2) must pass for every pair in both themes. Nothing in `web/` tests the file today; adding a vitest that runs the same check over the JSON and cross-checks the light values against `styles.css` is my call, so the pairs cannot drift from the tokens.

## Tests

- The theme module: default System; save and read; a bad or blocked storage; applying sets and clears `data-theme`, `colorScheme` and the metas; a `storage` event.
- The menu: three radio items, the current one checked, choosing one applies and saves it, keyboard moves between them.
- The head script (rewritten `headTheme.test.ts`): as above.
- The live camera: it forces dark while live and restores the user's choice, including System (no attribute), after Stop.
- `tokens.test.ts`: dark values unchanged (extend the palette check to pin the dark block), and the test for the three-case CSS selectors stays.
- Remove or rewrite `useHubTheme.test.tsx` with the module it tested.
- The whole `web/` test suite passes (`cd web && npm test`), plus lint and the type check as the repo runs them.

## Done when (from the item)

- Both themes can be chosen from the header menu on every screen and survive a reload.
- Dark mode looks the same as today on every screen (compare screenshots before and after).
- Light mode is applied on every screen and passes the contrast pairs.
- Tests cover how the theme is chosen, saved and applied, and the `web/` tests pass.
- Both themes have been checked in Chrome on the hosted app. Hosting deploys from `master` only: land first, then deploy and check the live bundle.

## Left to the builder

- The exact light token values and per-screen fixes, through Impeccable and the contrast pairs.
- Whether choosing a theme keeps the menu open.
- How before/after dark screenshots are captured (Playwright against the emulators is the usual path here).
