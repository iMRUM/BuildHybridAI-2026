# P11 — Phone camera node

Status lives in the index (`../README.md`), not here.

## Why

Multiple cameras, and the cat scene: the Pixel 7a becomes a camera and mic in the kitchen.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.1 (sources; phone single-camera note)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.5 (camera node mode, pairing)

## Decided

- WebRTC with Firestore signaling; QR pairing preferred.
- The phone picks one camera at a time.

## Open question

What are the pairing and reconnect flow and the signaling schema? Is TURN needed on the home network?

## Done when

- The Pixel 7a pairs by scanning a QR code from the hub and appears there as a named source that goes through the same triggers and rules.
- Wake lock keeps it streaming for 30 minutes; it reconnects after a network blip.
- A data channel carries hub-to-node commands (tested with a ping).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-18 note: P21 makes sign-in return to the deep link it came from (path + query). If P11 is picked before P21 is done, the QR join link lands on `/` after sign-in; either do P21 first or handle it here and tell P21.
- 2026-11-19 done. Spec `docs/superpowers/specs/2026-11-18-p11-phone-camera-node-design.md`, plan `docs/superpowers/plans/2026-11-18-p11-phone-camera-node.md` (Tasks 1-9). Code: Firestore signaling and rules, data-channel commands, phone `NodeSession`, hub `WebRtcSource` with auto-restart, QR pairing on the hub, node screen with Wake Lock, LAN dev setup. Merged master (P13, P17, P25) at `5d7b4a3`, keeping both phone and RTSP sources. Last commit before close: `ecfea18` (`VITE_ICE_SERVERS`, README findings).
  - Tests: `npm --prefix web test` 75 files / 769 tests pass; `npm --prefix web run build` clean; `npm --prefix web run test:rules` 129 tests pass (run at `5d7b4a3`; rules unchanged since).
  - Pixel 7a check (Android 17, Chrome 157), all six pass: (a) paired as the hub's account, tile live, frames and audio go through the normal triggers (114 on-device checks, 152 sound clips in 31 min); (b) Ping 52 ms, phone shows the last ping; (c) 31 min Live, screen awake throughout (battery 33% -> 27% while on USB); (d) TURN relay killed 5 s: Reconnecting, then Live ~10 s after it returned, no click; (e) hub tab reload: phone back to Live in ~20 s; (f) Stop, Front, Start: the hub tile restarted by itself (camera choice is locked while live, by design).
  - Caveat, how it was run: Android 17 blocked Chrome's LAN traffic on this phone (`ACCESS_LOCAL_NETWORK` uid mode `ignore`, though "Nearby devices" was allowed), so STUN-only ICE over the KCG1 hotspot always failed (~17 s), and a plain fetch to the laptop failed too. The laptop's ufw also dropped the phone's UDP. The check ran with the phone on USB: `adb reverse` for the app, emulators and a local coturn relay, `VITE_ICE_SERVERS` pointing at it, join link opened as `localhost` instead of scanning the QR. Recovery logic and the data channel are proven; a real Wi-Fi LAN path is not.
  - New work: a phone on the same Wi-Fi as the hub can fail to connect with no explanation (Android 17 LAN block). Node screen hint when ICE fails, plus a TURN fallback.
  - Session: `b13b2824-1d3f-47bf-96ff-374074492ca6` (resume with `claude --resume b13b2824-1d3f-47bf-96ff-374074492ca6`).
