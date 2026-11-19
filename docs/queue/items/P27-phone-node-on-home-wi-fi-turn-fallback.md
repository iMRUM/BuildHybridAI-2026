# P27 — Phone node on home Wi-Fi: TURN fallback and ICE-failure hint

Status lives in the index (`../README.md`), not here.

## Why

P11's Pixel 7a check found that, on Android 17 (Chrome 157), the OS blocked Chrome's local-network traffic. `appops` showed `ACCESS_LOCAL_NETWORK` with uid mode `ignore`, even with "Nearby devices" allowed. With public STUN only, a phone and a hub on the same Wi-Fi never connect: ICE fails after about 17 s on both sides, the phone shows "Reconnecting…" forever, and nothing says why. Laptop firewalls (ufw defaults to dropping inbound traffic) drop the phone's UDP too. The two share one public address, so there is no other path. The check passed only over USB with a local TURN relay. "Ready" needs the Pixel as a camera node over a home network (spec §2).

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §2 (the Pixel 7a is a camera node), §5.1 (phone camera nodes over WebRTC), §5.6 (Firestore signaling, Functions)
- `docs/queue/items/P11-phone-camera-node.md`, Log entry 2026-11-19 (the finding and how the check was run)
- `web/src/sources/webrtc/README.md`, sections "Android 17: Chrome may have no LAN access" and "Dev workaround: phone over USB with a TURN relay"
- `web/src/sources/webrtc/signaling.ts` (`ICE_SERVERS`, `parseIceServers`), `nodeSession.ts`, `webrtcSource.ts`, `web/src/ui/node/NodeScreen.tsx`

## Decided

- `VITE_ICE_SERVERS` (P11) already overrides public STUN with a JSON list of `RTCIceServer`. A dev TURN relay over `adb reverse` works.
- No TURN secrets in the repo (standing constraint). Long-lived credentials stay server-side.
- The phone owns recovery (P11). This item adds a route (TURN), not a new recovery scheme.

## Open question

Which TURN should be used: a hosted provider with short-lived credentials from a callable, or a relay on the hub laptop? What does it cost under the budget? Can the Android local-network block be lifted by the user (a separate "Local network" permission, or a Chrome site prompt), so the node screen can point to it? And what does the node screen say when ICE fails?

## Done when

- The Pixel 7a on the same home Wi-Fi as the hub laptop (no USB, no Chrome flags, laptop firewall at its defaults) streams to the hub. The tile goes live, and Ping works.
- No TURN secret is in the repo or the client bundle. Credentials, if any, are short-lived and issued per user.
- When ICE cannot connect, the node screen says so in plain words, with what to try, instead of "Reconnecting…" forever.
- Cloud cost stays within the budget alert, and the relay is used only when a direct path fails.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-19 created from P11's close (Pixel check over USB + local coturn). Placed right after P11, ahead of P12, by the owner's choice.
- 2026-11-19 done. Spec `docs/superpowers/specs/2026-11-19-p27-phone-turn-relay-design.md`, plan `docs/superpowers/plans/2026-11-19-p27-phone-turn-relay.md` (Tasks 1-7, run inline, then a fresh whole-branch review). The owner chose an all-Google stack, so the relay is self-hosted coturn rather than Cloudflare TURN.
  - Code: callable `getIceServers` (`functions/src/turn.ts`): App Check, non-anonymous users only, HMAC TURN REST credentials, one username per user per UTC day (valid 24-48 h). The secret and the relay IP are Secret Manager secrets `turn-shared-secret` and `turn-host`. Client `iceServers.ts` / `cloudIceServers.ts`: `VITE_ICE_SERVERS` override, else the callable (10 s timeout, cached until 5 min before expiry), else public STUN. Phone and hub fetch servers per peer and `setConfiguration` before each ICE restart. New node state `cant-connect` with a "Can't reach the hub" hint. Phone favors resolution: 720p, 15 fps, `contentHint = "detail"`. Relay tooling in `tools/turn/` (`deploy.sh`, `startup.sh`, template, `selftest.sh`, README).
  - Cloud: VM `hearthguard-turn` (e2-micro, `us-central1-a`, IP 34.71.154.138), firewall `allow-turn`, service account `turn-relay`. Deployed: function `getIceServers`, hosting, and **Firestore rules** (production lacked P11's signaling rules, so every phone pairing was denied; the deployed rules are the same as master's).
  - Tests: `npm --prefix web test` 76 files / 803 pass; `npm --prefix functions test` 83 pass; `npm --prefix web run test:rules` 129 pass; `npm --prefix web run build` and `npm --prefix functions run build` clean; shellcheck clean. On the VM, `selftest.sh`: UDP and TCP allocate and relay, and a wrong password is refused.
  - Live check (hosted app, Pixel 7a on home Wi-Fi, no USB or flags, ufw at defaults): tile live, Ping works (owner). Pair phone prflx to relay, 720x1280 at 14 fps, RTT about 330 ms (relay in Iowa; the owner declined `me-west1`). coturn stopped mid-stream: "Can't reach the hub" about 30 s after the drop. Restarted: Live in 14 s with no tap. Node on the laptop: host/host UDP, relay unused. The secret appears 0 times in files, git history and `web/dist`.
  - Review fixes: `no-tcp-relay`, deny the relay's own IP, per-user quota through the daily username (`user-quota=6`, `total-quota=60`), tests for the fetch windows, 24/7 cost in the README (about $60/month for one phone relayed all the time). Deferred minors are in the knowledge log.
  - Session: `bbfc84b9-2df6-45b1-8f01-7f55dd97dd02` (resume with `claude --resume bbfc84b9-2df6-45b1-8f01-7f55dd97dd02`).
