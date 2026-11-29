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
