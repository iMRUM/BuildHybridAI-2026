# P128 — New app icon from appIcon.png

Status lives in the index (`../README.md`), not here.

## Why

The owner (2026-11-30) has a new app icon: `appIcon.png` at the repo root (untracked, 1254×1254 RGB PNG; a phone with a camera and orange signal arcs on a peach tile). It fits the "private AI camera for any place" repositioning (spec §12) better than the lantern, and should be what a device shows on its home screen and in the browser tab.

## Sources

- `appIcon.png` (root checkout, untracked: copy it into the worktree from the root)
- `web/public/manifest.webmanifest`, `web/public/icons/icon-192.png`, `web/public/icons/icon-512.png`, `web/public/favicon.svg`, `web/public/favicon-32.png`, `web/index.html` (icon and apple-touch links)
- `web/src/ui/shell/headTheme.test.ts`, `web/src/ui/shell/tokens.test.ts` (may reference the icon files)
- `web/src/ui/shell/Mark.tsx` (the header lantern, which stays)
- README "Settled" 2026-11-30 (the name and mark stay); "Standing constraints" (generated assets)
- The Impeccable design skill (`impeccable:impeccable`)

## Decided

- `appIcon.png` is the source for `icons/icon-192.png`, `icons/icon-512.png`, the `apple-touch-icon` and the manifest icons; the maskable icon gets its own padded version so the safe zone holds the artwork.
- The header lantern `Mark` stays (Settled 2026-11-30: the name and mark stay). Only the app icon changes.
- The source file lands in `assets/generated/P128/` with a `LICENSES.md` entry if it is AI-generated; the stray root copy is removed.
- Use Impeccable for the change (owner rule: UI items get the fitting Impeccable command).

## Open question

Does the image read at favicon size (32 px and the SVG favicon), or does the tab keep the lantern? What is the image's provenance (model, date, prompt)?

## Done when

- The hosted app serves the new icon for the manifest, apple-touch icon and favicon (or the favicon decision is recorded), checked in Chrome: an installed PWA or home-screen shortcut shows it, and the maskable version is not cropped.
- Provenance is recorded.
- The `web/` tests pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added via /add from an owner request.
- 2026-11-30: Built (session 6263c478, `/add` then native plan execution).
  - **Spec:** `docs/superpowers/specs/2026-11-30-p128-new-app-icon-design.md`. **Plan:** `docs/superpowers/plans/2026-11-30-p128-new-app-icon.md`.
  - **Icons:** `tools/icons/make_icons.py` (Pillow) makes `icon-512.png` / `icon-192.png` (the tile, transparent rounded corners), `icon-512-maskable.png` (artwork inside the 0.4 safe circle) and `apple-touch-icon.png` (180, full-bleed, opaque) from `assets/generated/P128/appIcon.png`; `--check` verifies the safe zone and corners. The manifest's maskable entry and `index.html`'s apple-touch link point to the new files. The push icon (`icon-192.png`) changes with them.
  - **Favicon:** owner chose the new icon, simplified: hand-drawn `favicon.svg` (phone, camera dot, two arcs; amber `#a85b0c`, dark `#f2a54a`), `favicon-32.png` rendered by headless Chrome.
  - **Provenance:** `assets/generated/P128/LICENSES.md`: Synthetic (generated), Codex CLI / OpenAI image model, 2026-11-30, prompt not kept.
  - **Impeccable:** ran as `polish` (critique's page rubric and detector do not apply to icons). Findings: favicon keeps the contrast-tested amber rather than the icon's orange (turned down: keeps the tab tied to the app accent); flash lines and side buttons dropped at 16 px (applied); maskable / any / apple framing correct (no change).
  - **Tests:** `cd web && npm test` → 191 files, 2846 passed + 1 expected fail; `npm run build` ok; `python3 -I tools/icons/make_icons.py --check` → OK. New: `web/src/ui/shell/appIcons.test.ts`.
  - **Final review** (fresh reviewer): no Critical/Important. Deferred minors: any-icon crop squashed ~2% to square and radius measured at one corner; faint 1 px fringe on icon-512's top-left curve when magnified; `--check` corner test skips icon-192; apple-touch test depends on attribute order.
  - **Owner:** delete the untracked root `appIcon.png` after the merge.
- 2026-11-30: Hosted check passed. Hosting deployed from master `67d25d1`. The six icon files on https://hearthguard-2026.web.app are byte-identical to the build. In Chrome (Playwright, CDP `Page.getAppManifest`) the manifest parses with no errors, and the maskable entry is `/icons/icon-512-maskable.png`. Every icon decodes at its declared size (512, 192, 512, apple 180), and the head links `/favicon.svg`, `/favicon-32.png` and `/icons/apple-touch-icon.png`.
