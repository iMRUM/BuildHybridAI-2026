# P29 — Hosting cache headers (short design)

> You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
> When you reach `superpowers:finishing-a-development-branch`, run `/pick done P29` first.
> Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

Approved by the owner 2026-11-19.

## Intent

After a deploy, phones and judges must load the new build at once. Today (checked live 2026-11-19) every path on
hearthguard-2026.web.app, including `/`, `/node`, `/assets/*.js`, the push service worker and the manifest, is served
with `Cache-Control: max-age=3600`, so a reopened tab can run a stale `index.html` that points at the old bundle.

## Goals / non-goals

- Goal: `index.html` (direct and via the SPA rewrite) revalidates every load; hashed assets cache forever.
- Goal: `firebase-messaging-sw.js` and `manifest.webmanifest` (fixed names) revalidate too.
- Non-goal: icons (fixed names, no code) keep a 1 h cache. No service-worker cache busting, no build changes.

## Approaches

- **`hosting.headers` in `firebase.json` (picked).** Config only, no code.
- Build-step or query-string cache busting: more moving parts for the same result. Rejected.

## Design

Header matching runs on the original request path, before rewrites, and matching rules apply in order (a later one
overrides an earlier one), per the Firebase Hosting full-config docs. So:

1. `**` → `Cache-Control: no-cache` (covers `/`, deep links, the SW, the manifest)
2. `/assets/**` → `Cache-Control: public, max-age=31536000, immutable`
3. `/icons/**` → `Cache-Control: max-age=3600`

## Verification (Done when)

- Emulator check of each path, then `firebase deploy --only hosting`, then `curl -sI` on `/`, `/node`,
  `/firebase-messaging-sw.js`, `/manifest.webmanifest`, `/icons/icon-192.png` and a `/assets/*.js` file.
- Phone: open `/node`, deploy again, reopen, confirm the new bundle filename (needs the owner holding the Pixel).
