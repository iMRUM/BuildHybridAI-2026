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
- 2026-11-20 done (items 1–4, 7–8 fixed; 5, 6 deferred). Spec `docs/superpowers/specs/2026-11-20-p30-webrtc-relay-hardening-design.md`, plan `docs/superpowers/plans/2026-11-20-p30-webrtc-relay-hardening.md`. Session `6c713c48-18d7-40c2-b22a-1a291a8fc9c5`.
  - **Fixed, each with a test that failed first:**
    - 1 and 4 (`iceServers.ts`): credentials that are stale but still valid are returned at once while one refresh runs in the background. After a failure there is a 60 s negative cache (still-valid cache, else STUN), logged with `console.warn` at most once per window. Five new tests went RED, then GREEN. "A success after the window clears it" passes on old code too and is kept as a regression guard.
    - 2 (`nodeSession.ts`): `iceRestart` bails if the peer is `live` again after the credential fetch. No offer and no answer timer, so no false "Hub not answering".
    - 3 (`webrtcSource.ts`): a rejecting `IceServersFn` answers a new session over public STUN, and an ICE restart is still answered with the peer's current servers. The reviewer re-confirmed that all 3 Task 2 tests go RED without the fixes.
    - 7 (`startup.sh`, `selftest.sh`):
      - coturn is masked before its first install.
      - The secret read is retried 10 times with backoff. On a final failure coturn is left as it was.
      - The secret is substituted with bash (quoted, safe under bash 5.2 `patsub_replacement`) and written with `printf`, so it never appears in argv.
      - `selftest.sh` computes the HMAC in python from stdin, prints PASS or FAIL and exits accordingly. It uses a unique user per run: the VM showed coturn's `user-quota` keys on the name after the colon, so reruns hit "Allocation Quota Reached".
    - 8 (`deploy.sh`): checks the network (`NETWORK`, default `default`) and reconciles the `allow-turn` ports, ranges and tags.
  - **Verified:**
    - `cd web && npm test`: 84 files, 929/929 pass. `npx tsc --noEmit -p .` is clean. `shellcheck tools/turn/*.sh` is clean. The leak grep for secrets in `sed` or `openssl` args went from 2 hits to 0.
    - Live VM (owner OK):
      - `deploy.sh`: network exists, firewall "matches", metadata updated.
      - After a reset: `startup.sh` ran clean, coturn active and enabled, `/etc/turnserver.conf` mode 600 owned by `turnserver`.
      - `selftest.sh`: PASS, exit 0, twice back to back. A copy with expectations flipped: FAIL (2), exit 1.
    - Debian 12 systemd container:
      - mask, install: apt exits 0, `turnserver` never runs, the unit stays masked.
      - unmask, restart: active.
      - Control without the mask: the install leaves coturn enabled but not started. The mask therefore closes the case "first boot's secret read fails, next boot starts coturn with the default config".
  - **Final review (opus):** 0 Critical. 1 Important (first-boot path untested), closed by the container run. 5 Minor, deferred: the warn-again assertion, the warn noise on guest hubs, the rotation note in the README, the network compare in `deploy.sh`, and a synchronous throw from `IceServersFn`.
  - **Not fixed:**
    - 5 (prefetch only for households that can pair, outside `useMemo`): it edits `web/src/ui/hub/HubScreen.tsx`, which P15 was changing in parallel. The only gain is one wasted callable call per guest hub, which now also logs a warning once a minute.
    - 6 (expiry independent of client clock skew): it needs a `getIceServers` change and a functions deploy, which are outside P30's scope. Skew under the 5-minute margin is harmless.
    - Both are left until after judging.
