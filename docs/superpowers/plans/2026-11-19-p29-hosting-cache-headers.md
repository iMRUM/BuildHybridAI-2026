# P29 Hosting Cache Headers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hosting serves `index.html` (direct and rewritten), the push SW and the manifest with `no-cache`, hashed assets as immutable.

**Architecture:** `hosting.headers` rules in `firebase.json`, ordered so later rules override `**`. A small shell checker asserts the header per path against any base URL (emulator or live).

**Tech Stack:** Firebase Hosting config, bash + curl.

**Spec:** `docs/superpowers/specs/2026-11-19-p29-hosting-cache-headers-design.md`

## Global Constraints

- Only `firebase.json` changes behaviour; deploy with `--only hosting`.
- Values: `no-cache`; `public, max-age=31536000, immutable` for `/assets/**`; `max-age=3600` for `/icons/**`.

## Review Focus

- Deep link `/node` (served by the rewrite) must get `no-cache`: header match runs on the request path, checked by the script.
- `/assets/*.js` must not end up `no-cache` (rule order): checked by the script.
- A missing `/assets/*` path must 404, not fall through to the SPA rewrite (which would cache index.html as immutable): rewrites exclude `/assets` and the checker asserts the 404 (final-review fix).

---

### Task 1: Headers config + checker

**Files:**
- Modify: `firebase.json` (`hosting.headers`)
- Create: `tools/check-cache-headers.sh` — `check-cache-headers.sh <base-url>`; exit 0 iff all pass

- [ ] Step 1: Write the checker. It fetches `<base>/`, extracts the first `/assets/*.js` path from the HTML, and asserts `cache-control` (case-insensitive) for: `/` and `/node` and `/firebase-messaging-sw.js` and `/manifest.webmanifest` = `no-cache`; the asset = `public, max-age=31536000, immutable`; `/icons/icon-192.png` = `max-age=3600`. Prints PASS/FAIL per path.
- [ ] Step 2: Build `web` and run the hosting emulator; run the checker against it. Expected: FAIL on `/`, `/node` (current headers).
- [ ] Step 3: Add the three `headers` rules in spec order.
- [ ] Step 4: Restart the emulator, rerun the checker. Expected: all PASS.
- [ ] Step 5: Commit.

### Task 2: Deploy and verify live

- [ ] Step 1: `firebase deploy --only hosting` (project hearthguard-2026).
- [ ] Step 2: `tools/check-cache-headers.sh https://hearthguard-2026.web.app`. Expected: all PASS.
- [ ] Step 3: Owner opens `/node` on the Pixel, we redeploy (bundle hash must change; any rebuild of a changed source does), owner reopens tab; confirm loaded script URL matches the new `index-*.js`.
