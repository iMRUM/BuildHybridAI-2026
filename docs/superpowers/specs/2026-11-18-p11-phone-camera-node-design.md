# P11: Phone camera node (design)

Queue item: `docs/queue/items/P11-phone-camera-node.md`. Project design: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.1, §5.5, §5.6.

**Chain instructions (keep these through plan and implementation):**

- You are already in this item's isolated worktree (`.worktrees/P11`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P11` first, which closes the item and then finishes the branch.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <this spec's path>` in place of `superpowers:writing-plans`.

## Intent and why

The demo needs more than one camera, and the cat scene needs a camera in the kitchen. The owner's Pixel 7a becomes that camera and mic: it streams to the laptop hub over WebRTC and shows up there as an ordinary named source ("Kitchen phone", room "Kitchen"). The hub's motion and sound triggers, the rules and the on-device/cloud router then treat it exactly like the laptop webcam. P12 builds on the command channel this item opens to play the bark on the phone.

## Goals

1. On the hub, **Add phone camera** (name + room) creates a `webrtc` source and shows a QR code. Scanning it on the Pixel opens `/node?hid=<hid>&source=<sourceId>`, which goes through sign-in when needed (P21 keeps the deep link), lets the owner pick front or rear camera, and starts streaming.
2. The phone's stream appears in that source's hub tile and runs through the same `startPipeline` → router path as every other source. Nothing in `web/src/triggers/` changes.
3. Wake Lock keeps the phone streaming for 30 minutes with the screen on.
4. After a network blip (Wi-Fi off/on, or a hub tab reload) the stream comes back by itself.
5. A WebRTC data channel carries hub-to-node commands. This item ships one command, `ping` → `pong` with a round-trip time shown on the hub tile (or its details) and on the node screen.

## Non-goals

- Joining from a phone that is not signed in to the owner's account (one-time pairing tokens, anonymous nodes). Rejected by the owner on 2026-11-18. Members added by email (P13) can later sign in on their own phones; the household role check already admits secondaries to read, but writing the node side of signaling is limited to members (see rules below).
- Playing sounds on the phone (P12). The command schema leaves room for it.
- A TURN server. Phone and hub are on the same home network, so host candidates connect directly. One public STUN server (`stun:stun.l.google.com:19302`) is configured for robustness.
- Front and rear cameras at once (browsers cannot; §5.1). Switching camera is a reconnect.
- Hub-to-node audio or video.
- Deploying to the shared Firebase project. Development and the Pixel test run against the emulators over the LAN.

## Anti-goals

- Video leaving the home: the media path is peer-to-peer on the LAN. Firestore carries only session descriptions and ICE candidates.
- A phone node that silently stops: if the stream dies and cannot recover, both screens say so.

## Constraints

- One Vite + React TypeScript app for Chrome; no native code. The Pixel runs Chrome for Android.
- Firestore rules: every new path is limited to household members, validated field by field, and written through the `firestore-rules-author` workflow, with emulator rule tests under `web/test/`.
- `getUserMedia` on the phone needs a secure context; see "Testing on the Pixel".
- UI text in English. No new secrets.

## Approaches considered

1. **Phone is the offerer, one session doc per source (picked).** The phone owns the camera and is the side that drops off Wi-Fi, so it starts every connection and every recovery. The hub only listens and answers. Recovery is quick (ICE restart) with a fallback to a fresh session.
2. **Hub is the offerer.** Simpler for the hub to own a peer per source, but the phone knows when its network is back; recovery then needs the phone to ask the hub to re-offer, a round trip more.
3. **One doc with candidate arrays for both sides.** Simplest rules, but both peers write the same doc at once (arrayUnion races, size growth over many reconnects).

The owner picked 1 and the QR flow below on 2026-11-18.

## Design

### Firestore schema

`households/{hid}/sources/{sourceId}` is unchanged (`kind: "webrtc"`, `modalities: ["video", "audio"]`). The hub creates it (primaries only, as today).

`households/{hid}/sources/{sourceId}/session/current` (one doc):

| field | type | written by |
|---|---|---|
| `sessionId` | string 1..64 (random) | node, on create/replace |
| `offer` | `{ type: "offer", sdp: string ≤ 20 000 }` | node |
| `answer` | `{ type: "answer", sdp: string ≤ 20 000 } \| null` | hub |
| `nodeUid` | string == `request.auth.uid` | node |
| `camera` | `"front" \| "rear"` | node |
| `restart` | int ≥ 0 (ICE-restart counter within the session) | node |
| `updatedAt` | `== request.time` | both |

`households/{hid}/sources/{sourceId}/session/current/nodeCandidates/{id}` and `.../hubCandidates/{id}`: `{ sessionId, restart, candidate: string ≤ 1 000, sdpMid: string|null, sdpMLineIndex: int|null, createdAt == request.time }`. Create-only; members may delete (cleanup on a new session).

Rules (my call, the rules author refines):
- Read: members of `hid`.
- Last writer wins: a new session from any member replaces `current` (rules allow replacing when `sessionId` changes). A node whose own `sessionId` is no longer current stops and shows "Another phone took over this camera".
- Node side (create/replace `current` with a new `sessionId`, update `offer`/`restart`/`camera`, write `nodeCandidates`): members of `hid`, and the parent source must exist with `kind == "webrtc"`.
- Hub side (set `answer`, write `hubCandidates`): primaries of `hid` (the hub is a primary's tab, as everywhere else).
- Field shapes as above; unknown keys rejected; delete of `current` by members.

### Connection flow

1. **Node** (on `/node?hid&source`, after camera pick): `getUserMedia({ video: { facingMode }, audio: true })`, new `RTCPeerConnection({ iceServers: [STUN] })`, adds tracks, creates the data channel `"cmd"` (ordered), creates the offer, deletes old candidate docs, writes `current` with a fresh `sessionId`, `answer: null`, `restart: 0`, then streams its candidates to `nodeCandidates`. Listens to `current` for `answer` and to `hubCandidates` filtered by `sessionId` and `restart`.
2. **Hub**: for each `webrtc` source the `SourceManager` builds a `WebRtcSource` (extends `StreamSource`). Its `open()` subscribes to `current`; on a new `sessionId` (or a higher `restart`) it creates or renegotiates its `RTCPeerConnection`, applies the offer, writes the answer, sends candidates to `hubCandidates`, and resolves with the remote `MediaStream` once both tracks arrive (video-only if the phone sent no audio). `WebRtcSource` starts `idle`, so the hub auto-runs it like a local camera (`useHubSources.adopt` skips only `needs-input`). While `open()` waits for a phone the status is `starting`; the tile shows "Waiting for phone" for a `webrtc` source in `starting` (no new `LiveSourceStatus` value).
3. **Single hub:** only the tab holding the hub lock (`inference/router/hubLock.ts`) answers. The existing hub screen already holds it; a second hub tab does not answer.

### Reconnect

- The node watches `pc.connectionState`. On `disconnected` for 3 s, or `failed`: ICE restart (`createOffer({ iceRestart: true })`, `restart + 1`, new offer written). If not `connected` 10 s later: tear down and start a fresh session (new `sessionId`, same tracks if they are still live, otherwise re-open the camera).
- The node also starts a fresh session on `online` events and when the page becomes visible again after being hidden.
- The hub, on a new `sessionId` (or when its peer reaches `failed`, or stays `disconnected` for 10 s), closes its old peer and sets the source `ended`. A remote track does not end on an ICE blip, and the pipeline's audio graph binds to tracks at creation, so a stream is never patched in place.
- **New in `useHubSources` (this item):** a source whose kind is `webrtc` that goes `ended` is restarted automatically (teardown, then `run()`, which waits for the next session), with no Retry click. Other kinds keep P09's manual Retry. An ICE restart that succeeds keeps the same tracks and stream, so nothing restarts on the hub.
- If no phone session answers for 30 s after `ended`, the tile shows "Phone disconnected" (the auto-restart keeps waiting underneath).
- A hub reload: the hub answers whatever session is current. If the node's peer is already established with a now-dead hub, the node sees `disconnected`/`failed` and recovers as above.

### Data channel

Channel `"cmd"`, JSON messages `{ id: string, type: string, ...payload }`. Hub → node: `{ type: "ping", id, sentAt }`; node → hub: `{ type: "pong", id, sentAt }`. Unknown types are answered with `{ type: "error", id, reason: "unknown command" }` so P12 can add `play-sound` without breaking older nodes. `WebRtcSource` exposes `send(cmd): Promise<reply>` (timeout 5 s) and `rttMs()` for the ping.

### Hub UI

- In a guest (anonymous) household the Phone camera option is disabled with "Sign in with Google to pair a phone": a guest uid cannot be shared with a phone. The judges' demo (P14) uses clips, not phones.
- `AddSourcePanel` gets a third option, **Phone camera**: name + room → `manager.addWebRtc({ name, room })` → a QR panel with the join URL (`location.origin` + `/node?hid=…&source=…`), the URL as copyable text, and "Waiting for phone…" until the source goes live.
- `SourceTile` for `webrtc` sources: the 📱 icon (already mapped), status "Waiting for phone" / "Live" / "Phone disconnected", a **Ping** button showing the round-trip time, and **Show QR** to pair again.
- QR rendering: `qrcode` npm package (MIT) to an inline SVG/data URL. Builder's call on the exact API.

### Node UI (`/node`)

- With no `hid`/`source` params and no remembered pairing: short instructions only ("Scan the QR code on the hub"). No source picker.
- With params (or a remembered pairing in localStorage, key `hearthguard.nodePairing`): the source name and room (read from the source doc), a camera choice (front / rear), Start, then a live self-preview, connection status (Connecting / Live / Reconnecting / Hub not answering), wake-lock status, last ping time, and Stop. If `hid` is not a household the user belongs to, show `<HouseholdError>`-style plain text: "This phone is signed in to a different account than the hub."
- Wake Lock: `navigator.wakeLock.request("screen")` on Start, re-requested on `visibilitychange` to visible; a visible warning when unsupported or denied.
- Stop releases the camera, closes the peer, deletes `current`.

### Testing on the Pixel (dev)

- `firebase/app.ts` connects the emulators at `location.hostname` instead of `127.0.0.1`, so a phone loading the dev server from the laptop's LAN address reaches them.
- `firebase.json` emulators bind `0.0.0.0`; Vite runs with `--host` (an npm script such as `dev:lan`).
- On the Pixel, `chrome://flags/#unsafely-treat-insecure-origin-as-secure` lists `http://<laptop-ip>:5177` so `getUserMedia` and Wake Lock work. Documented in `web/src/sources/webrtc/README.md`.
- In the Auth emulator, signing in on the phone with the same fake Google account (same email) gives the same uid as the hub.

### Testing

- Unit (vitest, jsdom with a fake `RTCPeerConnection` and a fake signaling store): offer/answer/candidate exchange, ICE-restart then fresh-session fallback, hub ignores stale `sessionId`/`restart`, ping/pong and the unknown-command reply, `WebRtcSource` status transitions, node pairing memory, the hub QR panel and node screen states.
- Rules tests (emulator, `web/test/`): member vs non-member vs secondary for each new path, field validation, the source-kind check.
- Manual on the Pixel 7a (owner present): QR pair, stream visible on the hub and a motion trigger firing on it, ping RTT shown, 30 minutes streaming with the screen on, Wi-Fi off/on recovery, hub tab reload recovery.

## Calls made after the builder check (2026-11-18)

WebRTC sources start `idle` and wait in `starting`; the hub auto-restarts `webrtc` sources on `ended`; last writer wins for sessions; guest hubs cannot pair phones; `/node` with no params shows instructions only; secondaries are allowed and tested in rules, not exercised in UI.

## Left to the builder

- Module layout under `web/src/sources/webrtc/` (signaling store interface + Firestore implementation, `WebRtcSource`, node session) and `web/src/ui/node/`.
- Exact timeouts within the ranges above, and the candidate cleanup strategy.
- Whether the QR panel and the tile's Show QR share a component.

## Hand-off notes for later items

- **P12:** `WebRtcSource.send({ type: "play-sound", … })`; the node answers unknown types with an error, so add the handler on the node side.
- **P13:** a secondary member's phone can be a node: the rules allow members on the node side, and rule tests cover a secondary, but no UI is role-aware in this item.
