# P28 — Recheck the phone's direct LAN path (Android local-network access)

Status lives in the index (`../README.md`), not here.

## Why

P27 routes a phone on the same Wi-Fi as the hub through a TURN relay (coturn on a GCE e2-micro), because Android 17 (Chrome 157) blocks Chrome's local-network traffic on the Pixel 7a (`ACCESS_LOCAL_NETWORK` uid mode `ignore`, even with "Nearby devices" allowed). A direct LAN path would cost nothing, add no latency, and keep even the encrypted video inside the home. The owner asked (2026-11-19) to check it again later.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.1 (phone camera nodes over WebRTC)
- `docs/queue/items/P11-phone-camera-node.md`, Log entry 2026-11-19 (the finding)
- `docs/queue/items/P27-phone-node-on-home-wi-fi-turn-fallback.md` and its spec `docs/superpowers/specs/2026-11-19-p27-phone-turn-relay-design.md`
- `web/src/sources/webrtc/README.md`, section "Android 17: Chrome may have no LAN access"
- Android docs: https://developer.android.com/privacy-and-security/local-network-permission

## Decided

- ICE uses `iceTransportPolicy: "all"` (P27), so if a direct pair works it wins over the relay automatically; no routing code should be needed.
- The relay stays as the fallback.

## Open question

Can the user grant Chrome local-network access on Android 17 (an app permission, a Chrome site prompt, or a newer Chrome default)? What does the hub laptop need (ufw drops inbound UDP by default), and is that reasonable to ask of a household? If it works, how does the node screen point users to it?

## Done when

- The Pixel 7a on home Wi-Fi with whatever the user can grant is checked, and `chrome://webrtc-internals` on the hub shows which pair is selected (`host`/`srflx` vs `relay`). The result and the exact steps are recorded in this Log.
- If a direct path is reachable, the node screen's "Can't reach the hub" hint and the webrtc README name the permission or setting to turn on.
- If not, the README says so with the date and Chrome/Android versions tested.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-19 created at the owner's request from the P27 session (P27 chose the GCE coturn relay; this rechecks the direct path later).
