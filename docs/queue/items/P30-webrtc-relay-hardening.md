# P30 — WebRTC relay hardening

Status lives in the index (`../README.md`), not here.

## Why

P27's whole-branch review (2026-11-19) left eight Minor findings deferred. None breaks the demo, but each is a small robustness or abuse gap in the phone/hub ICE path and the coturn relay.

## Sources

- `docs/superpowers/specs/2026-11-19-p27-phone-turn-relay-design.md`
- `docs/queue/knowledge-log.md`, entry "2026-11-19: P27 Phone node on home Wi-Fi done" (New work)
- `web/src/sources/webrtc/iceServers.ts`, `nodeSession.ts` (`iceRestart`), `webrtcSource.ts` (`answerFresh`), `web/src/ui/hub/phoneSources.ts`, `web/src/ui/hub/HubScreen.tsx`
- `tools/turn/startup.sh`, `deploy.sh`, `selftest.sh`

## Decided

- Scope is exactly the deferred list below; no new features.
  1. Stale-while-revalidate for ICE credentials, so a refresh never eats the ICE-restart window.
  2. `iceRestart` bails if the peer is `live` again after the fetch await (no false "Hub not answering").
  3. `answerFresh` catches a rejecting `IceServersFn` and falls back to STUN.
  4. Negative caching (about 60 s) after a callable failure; log failures above `debug`.
  5. Prefetch credentials only for households that can pair a phone, outside `useMemo`.
  6. Expiry independent of client clock skew (relative TTL from the callable).
  7. `startup.sh`: retry the secret read; no default-config coturn window on first boot; keep the secret out of process args; `selftest.sh` exits non-zero on failure.
  8. `deploy.sh`: check the network and reconcile an existing `allow-turn` rule's ports.

## Open question

Which of these are worth doing before the 2026-11-29 submission, and which can wait until after judging?

## Done when

- Each fixed item has a test that failed first (or, for scripts, shellcheck plus a VM self-test run), and the suites pass.
- Items not fixed are recorded in this Log with the reason.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-19 created from P27's close (deferred review minors).
