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
