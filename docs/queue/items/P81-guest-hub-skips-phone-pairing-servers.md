# P81 — Guest hub skips phone-pairing servers

Status lives in the index (`../README.md`), not here.

## Why

A guest (demo) hub calls getIceServers and gets 403 "Guest accounts cannot pair a phone", leaving a red error in the console a judge may open.

## Sources

- `docs/queue/items/P14-try-the-demo-household.md` (Log, 2026-11-28 new work)
- `web/src/sources/webrtc/`, `web/src/ui/hub/`
- `functions/` (getIceServers)

## Decided

Owner approved adding it (2026-11-28). Judge-facing; do before P19 and P38. Guests still cannot pair a phone (P14 scope).

## Open question

Where should the hub decide not to request ICE servers for a guest household, and does anything else on the guest path log errors?

## Done when

- A fresh guest demo on the hosted site shows no getIceServers request and no 403 in the console.
- A test covers that a guest hub does not call getIceServers.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-28: added from P14's new work, owner approved.
- 2026-11-29: done. `OwnerHub` (`web/src/ui/hub/HubScreen.tsx`) passes `cloudIceServers` to `registerPhoneSources` only when the household can pair a phone (`canPairPhone`, false for guests), and the manager memo now depends on it. A guest hub warms nothing; any webrtc source falls back to public STUN. The callable and its 403 are unchanged, and nothing is silenced. The only other caller, `NodeScreen` (`/node`), is not reachable from the guest demo. Tests: `npm --prefix web test` → 172 files, 2293 passed, 1 expected fail; `npx tsc -b` clean. New tests in `HubScreen.test.tsx`: "a guest hub never asks for phone-pairing servers" (RED before the fix: called once) and "an owner hub warms the phone-pairing servers once". Final whole-branch review by a fresh reviewer (opus): 0 Critical, 0 Important. Ruling: the test stops the owner hub with a `useOwnedRouter` override (`mocks.noRouter`), not a null `pickRouter`, which crashes the cleanup. Deferred minor: the P81 describe leaves `mocks.household` set after it runs. Hosted check: merged to master `41a43e4`, deployed Hosting only (owner-approved). The live bundle `assets/index-2OJ8a-H7.js` matched `web/dist`. In a cleared (signed-out) Playwright profile, Try the demo → Start with 4 cameras → `/hub`: no `getIceServers` or other callable request, 0 console errors, no 403. Two warnings remain, both from Chrome's LanguageModel: "service is not running" (no Nano in that Chromium), and "No output language was specified in a LanguageModel API request" (our on-device requests set no output language; new work). *Done when* met. Spec: `docs/superpowers/specs/2026-11-29-p81-guest-hub-skips-ice-servers-design.md`. Plan: `docs/superpowers/plans/2026-11-29-p81-guest-hub-skips-ice-servers.md`.
