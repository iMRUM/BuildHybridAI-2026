# P29 — index.html no-cache on Hosting

Status lives in the index (`../README.md`), not here.

## Why

During P27's live check (2026-11-19), a Pixel that reopened the node tab after a deploy ran the previous bundle (`index-Cdihx3vc.js` while `index-xtYmhSoh.js` was live) and streamed at the old low resolution. Firebase Hosting lets browsers cache `index.html`, so a phone or a judge can run a stale build after a deploy. The hashed assets are safe to cache forever; `index.html` is not.

## Sources

- `firebase.json` (`hosting` section)
- `docs/queue/items/P27-phone-node-on-home-wi-fi-turn-fallback.md`, Log 2026-11-19
- Firebase Hosting docs: custom headers (`hosting.headers`)

## Decided

- `index.html` (and the SPA rewrite target) gets `Cache-Control: no-cache`. Hashed files under `/assets/` get a long immutable cache.

## Open question

None of substance. Check whether any other unhashed file (manifest, service worker, icons) also needs `no-cache`.

## Done when

- After a deploy, `curl -sI https://hearthguard-2026.web.app/` and a deep link (e.g. `/node`) show `Cache-Control: no-cache`, and `/assets/*.js` shows a long `max-age` with `immutable`.
- A phone that reopens the tab after a deploy loads the new bundle (checked by the script URL).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-19 created from P27's close (stale bundle on the Pixel after a deploy).
- 2026-11-19 done (session `052a19c5-09b3-4420-960a-54baaa1ee5f5`, not dispatched).
  - **Changed:** `firebase.json` now has `hosting.headers`: `**` → `no-cache`, `/assets/**` → `public, max-age=31536000, immutable`, `/icons/**` → `max-age=3600`. The SPA rewrite is split into `/!(assets)` and `/!(assets)/**`, so a missing hashed asset returns a real 404 and is never `index.html` cached as immutable (final-review fix). New `tools/check-cache-headers.sh <base-url>` checks all of this.
  - **Open question answered:** the only unhashed, non-icon files are `index.html`, `firebase-messaging-sw.js` and `manifest.webmanifest`, and all three are `no-cache`. The audio worklet and CSS are hashed under `/assets`.
  - **Verified live** (`tools/check-cache-headers.sh https://hearthguard-2026.web.app` → 11/11 PASS): `/`, `/node`, the SW and the manifest are `no-cache`. `/assets/index-CVgtbQkg.js` is immutable for 1 year. `/node`, `/alerts`, `/debug/router` and `/join/h1/i1` return 200 HTML. `/assets/p29-missing-asset.js` returns 404.
  - **Phone (Pixel, over adb + Chrome DevTools):** `/node` loaded `index-CVgtbQkg.js`. A temporary uncommitted build was deployed (`index-DBJ4Clmb.js`), and reopening `/node` loaded `DBJ4Clmb`. The change was then reverted and the clean build redeployed, and the phone was back on `CVgtbQkg`.
  - **Review:** a fresh whole-branch review found one Important issue (the missing-asset fallback cached as immutable), now fixed with checker cases that went RED then GREEN. Four checker minors are deferred: `tail -1` can hide a duplicate header, the awk separator assumes one space, network errors are unclear, and the check uses HEAD rather than GET.
  - **Spec:** `docs/superpowers/specs/2026-11-19-p29-hosting-cache-headers-design.md`. **Plan:** `docs/superpowers/plans/2026-11-19-p29-hosting-cache-headers.md`.
