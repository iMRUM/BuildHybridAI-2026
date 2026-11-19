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
