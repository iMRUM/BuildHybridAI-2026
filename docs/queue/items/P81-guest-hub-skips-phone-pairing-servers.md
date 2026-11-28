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
