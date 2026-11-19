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
