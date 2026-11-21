# WebRTC camera node (P11)

A phone streams its camera to the hub tab over WebRTC. Signaling goes through Firestore.

## Architecture
- The phone (`nodeSession.ts`) is the offerer and owns recovery. `disconnected` for 3 s or `failed` triggers an ICE restart (same session, `restart + 1`). Not `connected` 10 s later, it starts a fresh session (new `sessionId`).
- A fresh session also follows `online`, the page becoming visible (only while not `live`), or the session doc disappearing. Errors retry with backoff 2/5/10/15 s.
- The hub (`webrtcSource.ts`) is the answerer, exposed as a `LiveSource`. Only the tab holding the hub lock answers.
- A new peer on the hub never answers an ICE-restart offer (`restart > 0`): its DTLS/SCTP would differ and the phone's `cmd` channel could not reach it. The hub waits for the phone's fresh session instead.
- On the hub, a new `sessionId`, the doc disappearing, `failed`, or `disconnected` for 10 s ends the source. The hub then auto-restarts it and answers the next session.
- The hub goes live only once the peer is `connected` and its tracks arrived (video + audio, or video + 2 s).
- Removing a phone source on the hub also deletes its session doc and candidates. The phone's next signaling write is denied, and it shows "This camera was removed on the hub." (Start may be pressed again.)
- Last writer wins: a second phone pairing the same source replaces the session, and the first shows "Another phone took over this camera".
- Commands (`commands.ts`) are JSON request/reply over the `cmd` data channel. `ping` is built in.

## Signaling schema (see `firestore.rules`)
- `households/{hid}/sources/{sourceId}` must have `kind: "webrtc"`.
- `.../session/current`: `sessionId`, `offer {type, sdp}`, `answer null | {type, sdp}`, `nodeUid`, `camera "front"|"rear"`, `restart 0..1000`, `updatedAt`. The phone creates or replaces it (answer null, restart 0). Same `sessionId`: the phone may ICE-restart, a primary (hub) may only set `answer`, and only while it is null (the first hub tab to answer wins). Members read and delete.
- `.../nodeCandidates/{id}` (phone) and `.../hubCandidates/{id}` (hub): `sessionId`, `restart`, `candidate`, `sdpMid`, `sdpMLineIndex`, `createdAt`. Create-only; members read and delete.

## Timings
| Event | Wait |
| --- | --- |
| phone `disconnected` -> ICE restart | 3 s |
| ICE restart not `connected` -> fresh session | 10 s |
| phone: no hub answer -> "hub-not-answering" | 15 s |
| phone: while "hub-not-answering", fresh session every | 30 s |
| hub `disconnected` -> source ends, auto-restart | 10 s |
| hub audio grace when opening | 2 s |

## Pixel (phone) setup
1. Laptop and phone on the same Wi-Fi (a trusted network: this is for dev only).
2. In `web/`: `npm run emulators:lan`. It starts the auth, firestore and storage emulators from `firebase.lan.json`, which binds them to `0.0.0.0` so the phone can reach them. Plain `firebase.json` keeps the emulators on localhost; never use the LAN config on an untrusted network.
3. In `web/`: `VITE_JOIN_ORIGIN=http://<laptop-ip>:<port> npm run dev:lan` (`<port>` is the one Vite prints). The QR and join links point the phone at that address; the app reaches the emulators on the same hostname.
4. Open the hub on the laptop at `http://localhost:<port>`, not the LAN address: only localhost is a secure context, which the hub needs for audio checks, ping, the hub lock, the clipboard and the camera. The hub shows a warning banner if it is opened elsewhere.
5. On the phone only, in Chrome open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, add `http://<laptop-ip>:<port>`, enable, relaunch (the camera needs a secure context).
6. Sign in on the phone with the same emulator account as the hub. Scan the QR from the hub's "Add source" panel, then tap Start.

## TURN relay and "Can't reach the hub" (P27)
- ICE servers come from `iceServers.ts`: `VITE_ICE_SERVERS` if it is set and valid (dev override), else the `getIceServers` callable (`cloudIceServers.ts`), with a 5 s timeout and a cache until 5 min before the credentials expire, else public STUN.
- The callable returns public STUN plus TURN on the relay in `tools/turn/` (coturn on a Compute Engine VM), with one username per user per UTC day, valid for 24 to 48 h. Only signed-in, non-anonymous users get them, and App Check is enforced.
- The phone fetches ICE servers before each new peer and before each ICE restart (`setConfiguration`). The hub does the same before each new peer and before answering a restart. Expired credentials therefore never break a restart.
- `iceTransportPolicy` stays `"all"`: a direct pair wins whenever one works, and the relay carries traffic only when nothing else connects.
- Privacy: media is DTLS-SRTP encrypted from end to end. The relay forwards ciphertext and cannot see or hear the stream.
- The node state `cant-connect` turns on when an attempt (a fresh session or an ICE restart) that the hub answered reaches ICE `failed` without connecting. It stays on through the recovery underneath, in place of "Reconnecting…", until the stream is live. `hub-not-answering` replaces it when the hub stops answering. The screen says "Can't reach the hub" with what to try.

### Android 17: Chrome may have no LAN access
On the Pixel 7a (Android 17, Chrome 145/157) the OS blocked Chrome's local-network traffic (`adb shell appops get com.android.chrome ACCESS_LOCAL_NETWORK` shows `Uid mode: ... ignore` with a fresh `rejectTime`), even with "Nearby devices" allowed. Every LAN packet from the page is dropped: ICE sits in `checking` and fails after ~17 s on both sides, and a plain `fetch` to the laptop's LAN address fails. Signaling still works (it goes through Firestore). A real household on one Wi-Fi hits the same wall; with STUN only and one shared public address there is no other path. P27 adds a TURN relay and a node-screen hint for when ICE fails (below).

**Fix (P28, 2026-11-21, Pixel 7a, Android 17, Chrome 157.0.8103.80):** the block was a stale compat state, not the user's choice. `dumpsys package com.android.chrome` showed `ACCESS_LOCAL_NETWORK: granted=true, flags=[REVOKED_COMPAT ...]` with no `USER_SET` (Chrome targets SDK 36, so the Android docs promise an implicit grant). Turning **Settings → Apps → Chrome → Permissions → Nearby devices** to "Don't allow" and back to "Allow" sets the permission `USER_SET`, clears the uid `ignore` mode, and Chrome reaches the LAN at once. Turning the permission off kills Chrome, so the node page reloads stopped and needs Start again. The node screen's "Can't reach the hub" hint names this toggle.

Result on home Wi-Fi with the hosted app, read from the hub's `getStats()` (the same data `chrome://webrtc-internals` shows): selected pair local `prflx 192.168.10.6` ↔ remote `host 192.168.10.4`, UDP, RTT 4-6 ms, so no relay. ICE's `iceTransportPolicy: "all"` picked it with no code change. When the permission is blocked, the phone still connects through the relay, so a household only notices through the relay cost and latency.

The laptop's ufw needs no rule: with default input DROP and no LAN allow rule, the direct pair still connects, because the hub sends its own connectivity checks to the phone and ufw admits the replies as related traffic. A plain inbound TCP request from the phone (a `fetch` to a port on the laptop) is still dropped.

### Dev workaround: phone over USB with a TURN relay
Everything goes through `localhost` on the phone, which Android does not block, and no Chrome flag is needed (localhost is a secure context):
1. `docker run -d --rm --name p11-turn --network host coturn/coturn:4.6.3 -n --listening-ip=127.0.0.1 --relay-ip=127.0.0.1 --listening-port=3478 --min-port=49160 --max-port=49200 --allow-loopback-peers --lt-cred-mech --user=dev:dev --realm=p11.test --no-tls --no-dtls --no-cli`
2. `for p in 5173 9099 8080 9199 5001 3478; do adb reverse tcp:$p tcp:$p; done`
3. In `web/`: `VITE_ICE_SERVERS='[{"urls":"turn:127.0.0.1:3478?transport=tcp","username":"dev","credential":"dev"}]' npm run dev:lan`. `VITE_ICE_SERVERS` is a JSON list of `RTCIceServer`; unset or invalid falls back to public STUN.
4. On the phone open `http://localhost:5173/node?hid=...&source=...` (the join link with `localhost:5173` as origin).

## Manual checklist (Pixel 7a)
All passed on 2026-11-19, run over USB with the TURN relay above (see the P11 item Log).
- [x] (a) Scan the QR, sign in, Start: the hub tile goes live; motion near the phone triggers on the tile/debug.
- [x] (b) Hub Ping shows RTT; the phone shows the last ping.
- [x] (c) 30 min of streaming with the screen on.
- [x] (d) Phone Wi-Fi off for 5 s, then on: the hub tile is live again without a click.
- [x] (e) Reload the hub tab: the phone recovers.
- [x] (f) Switch to Front: the hub tile restarts by itself.

## Commands
The hub sends commands with `WebRtcSource.send(...)` over the `cmd` data channel. The node answers `ping` (`PING_HANDLER`) and, since P12, `play-sound` (`web/src/actions/nodeHandlers.ts`, passed in through `NodeDeps.handlers`). Unknown types get an error reply. See `web/src/actions/README.md` for `play-sound`.
