# P90 — Dark mode and light mode themes, app-wide (Impeccable)

Status lives in the index (`../README.md`), not here.

## Why

The owner (2026-11-29): keep the current look as a named "Dark mode" theme and add a designed "Light mode" theme for the whole web app, not just the hub. Today the hub and the live camera force dark, and the light tokens on `:root` were never designed as a full theme across every screen.

## Sources

- `web/src/styles.css` (`:root`, `prefers-color-scheme: dark`, `[data-theme="dark"]` blocks) and every per-screen CSS under `web/src/ui/` (hub, node, alerts, household, shell, demo screens)
- `web/src/ui/shell/useHubTheme.ts`, `web/src/ui/node/NodeScreen.tsx` (forced dark), `web/src/ui/shell/tokens.test.ts`
- `docs/design/brief.md`, `docs/design/contrast-pairs.json`, `PRODUCT.md`
- The Impeccable design skill (`impeccable:impeccable`)

## Decided

- Today's dark tokens are saved as the "Dark mode" theme, with no visual change.
- A "Light mode" theme is designed with Impeccable and covers every screen of the app: the picker, hub, camera node, alerts, household, join, demo.
- The user picks the theme per device from the header menu, and the choice is saved and applies on every route.
- Meaning colours keep their roles in both themes: teal for on-device, blue for cloud, red for danger only.

## Open question

What is the default: the system setting, or dark on the hub as today? Does the live camera screen stay dark in light mode? Do the elements that sit over photos (tiles, boxes) keep their dark values?

## Done when

- Both themes can be chosen from the header menu on every screen and survive a reload.
- Dark mode looks the same as today on every screen.
- Light mode is applied on every screen and passes the contrast pairs.
- Tests cover how the theme is chosen, saved and applied, and the `web/` tests pass.
- Both themes have been checked in Chrome on the hosted app.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added via /add from an owner request (scope: the whole web app).
- 2026-11-29: done on branch `P90-dark-mode-and-light-mode-themes-app-wide` (session `f99247e3-3629-4d86-9234-b5e57e3df84d`). Spec `docs/superpowers/specs/2026-11-29-p90-dark-light-themes-design.md`, plan `docs/superpowers/plans/2026-11-29-p90-dark-light-themes.md`. Owner decisions: default is the system setting (hub included); choice applied only when Light or Dark is picked (approach A).
  - **What changed:** the header menu has a Theme group (System, Light, Dark; `MenuRadio`, keyboard-reachable). `web/src/ui/shell/theme.ts` saves it per device (`hearthguard.theme`; System removes the key), applies `data-theme`, `color-scheme` and the `theme-color` metas, follows other tabs, and colours the browser bar on load (`startTheme()` in `main.tsx`). `index.html`'s head script applies a saved choice before the first paint on every route; `useHubTheme` and the always-dark route list are gone. The live camera stays dark (data-theme, color-scheme, browser bar) and re-applies the newest saved choice on Stop. Light mode (Impeccable pass): kept the P40 light tokens, fixed the painting fades (mixed from `var(--bg)`, no more muddy band under the sign-in and join text), spinner and demo focus ring in `--accent-line`, radio dot drawn in CSS. `contrast-pairs.json` has a light twin for every dark pair (103 pairs, all pass); brief §1, §2 and §8 updated; shots of every screen in both themes in `docs/design/p90/`.
  - **Tests:** `cd web && npm test` → 2520 passed, 1 expected fail (2521); `npx tsc --noEmit` clean; `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` → 103 PASS. New: `theme.test.tsx`, `contrast.test.ts`, dark-token pin in `tokens.test.ts`, rewritten `headTheme.test.ts`, menu radio and header Theme tests, live-camera theme tests.
  - **Dark unchanged:** before/after Dark shots pixel-diffed: only the playing video, the "Since …" timestamp, the new radio dot, and the painting fades by < 8/255 (`color-mix` rounding).
  - **Run report:** 4 plan tasks done with tests; ledger kept; final whole-branch review by a fresh reviewer (opus): no Critical, 1 Important (browser bar not set on load) fixed, 2 Minors re-graded Important (live camera color-scheme and browser bar) fixed, each RED→GREEN. Rulings: System removes the key; header tests in `App.test.tsx`; `.menu-check-box` moved to `styles.css`; SignIn "always dark" test rewritten; dark baseline from local shots before Task 4 (copying env files into a scratch base checkout is denied); kept P40 light values; light twin of "accent on bg" uses `--accent-line`; the path of light and the red alarm block were not shot (no Nano or alarm headless). Deferred minors: blocked storage plus the live camera returns to System after Stop while the menu shows the session's choice; `/signin` does not follow another tab's change until navigation; the contrast drift test checks colours exist in the theme block, not the exact token; the demo check dot keeps a fixed walnut over posters (intended); the PWA manifest colours stay dark.
  - **After landing:** see the next entry.
- 2026-11-29: landed on master at `27222c9` and deployed hosting from it (live bundle `index-CMpfsKWa.js` has `hearthguard.theme`). Hosted check in Chrome (Playwright Chromium, light OS): with nothing saved every screen follows the system; Dark and Light each chosen from the header menu survive a reload and apply on `/`, `/signin`, `/hub`, `/alerts`, `/node`, `/household`, `/demo/cameras` and `/join/…`, page background and browser bar matching (`#1b1510` / `#f6ecd9`). All *Done when* lines met.
