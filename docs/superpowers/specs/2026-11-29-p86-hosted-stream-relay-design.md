# P86: Stream URLs play for every user (hosted relay)

Item: `docs/queue/items/P86-stream-urls-play-for-every-user-hosted.md`. Project design: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §11 (amended by this spec: VM, not Cloud Run).

Process lines for the session that builds this:
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P86` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## 1. Intent

On the deployed hub, every RTSP or RTMP source shows "go2rtc is not running at http://localhost:1984", because the relay that turns a stream into WebRTC only ever runs on the owner's laptop. A regular user of the website must be able to paste a public stream URL and see the camera, with nothing to install and without ever reading the word go2rtc.

## 2. Goals, non-goals, anti-goals

- **Goals:** a public `rtsp://`, `rtsps://`, `rtmp://` or non-CORS `http(s)://` stream URL plays on the hosted site in a fresh Chrome profile and runs through the same triggers, rules and router as any other source. Home-network URLs keep working through a local go2rtc when one runs, and otherwise fail with a plain, useful message.
- **Non-goals:** reaching cameras behind a home router from the cloud; recording; transcoding; a relay UI; Cloud Run.
- **Anti-goals:** the relay reaching private, loopback, link-local, CGNAT or metadata addresses (it must not become a door into Google's or our network); stream URLs in Firestore or in any log; home-network video passing through the cloud (§11 of the project design); breaking the phones' TURN relay (`hearthguard-turn`).

## 3. Approaches (owner picked A, 2026-11-29)

- **A. go2rtc on a new e2-micro VM, WebRTC as today (picked).** The hub already offers WebRTC to go2rtc over its WebSocket API (`RtspSource.answerViaSocket`) and that path is tested, so playback code barely changes. A VM keeps per-user counting in one process's memory. Cost: the VM bills all the time (about $7 a month plus egress) and needs its own TLS name.
- **B. Cloud Run, video over a WebSocket (MSE).** Scales to zero with free TLS, but needs a new MediaSource playback path, a token-check sidecar and a shared store for per-user counts across instances. More new code before the deadline.
- Dropped: go2rtc on the existing TURN VM (a mistake would break phone pairing); Cloud Run with WebRTC through TURN (outbound UDP reliability unknown).

## 4. Design

### 4.1 The relay VM (`tools/stream-relay/`, new)

- Compute Engine e2-micro `hearthguard-relay` in `us-central1-a`, project `hearthguard-2026`, static IP `hearthguard-relay-ip`, network tag `stream-relay`. Modelled on `tools/turn/` (`deploy.sh` idempotent, `startup.sh` on first boot, `README.md`, a `selftest.sh`).
- Firewall `allow-stream-relay`: TCP 443 (and 80 for the ACME challenge), UDP and TCP 8555 (WebRTC media).
- Processes on the VM:
  - **Caddy** on 443 with an automatic Let's Encrypt certificate for `<ip-with-dashes>.sslip.io` (no domain to buy). Access logging off. Proxies to the guard on `127.0.0.1:1984`.
  - **guard** (`tools/go2rtc/guard.py` in a new hosted mode, §4.2) on `127.0.0.1:1984`, forwarding to go2rtc on `127.0.0.1:11984`.
  - **go2rtc 1.9.15** (same pinned binary and checksum as `tools/go2rtc/run.sh`), API on `127.0.0.1:11984` only, WebRTC on `:8555` with `webrtc.candidates: [<static ip>:8555]`, no RTSP/RTMP listeners, no streams in its config. Log level warn, so stream URLs are not logged.
- Only one camera stream per user and 20 in total keeps an e2-micro well inside its CPU and bandwidth (no transcoding).

### 4.2 Guard, hosted mode

`guard.py` keeps its local mode unchanged (stdlib only, origin allow-list). A hosted mode, switched on by an environment variable set by `startup.sh`, adds:

- **Origins:** only `https://hearthguard-2026.web.app` and `https://hearthguard-2026.firebaseapp.com`.
- **Paths:** only the WebSocket `GET /api/ws` upgrade. Every other path (stream list, config, HTTP WebRTC) gets 404, so no one can list or read other users' streams.
- **Token:** the hub sends its Firebase ID token as a `token` query parameter (WebSockets cannot set headers). The guard verifies it (RS256, Google's `securetoken` public keys, audience and issuer `hearthguard-2026`, not expired), strips it from the URL before forwarding, and never logs it. Anonymous (demo) users have ID tokens too, so they are allowed. The library is the builder's call (for example `python3-jwt` and `python3-cryptography` from apt on the VM); the local mode must keep running with no extra packages.
- **Source check:** parse `src`; allow only `rtsp`, `rtsps`, `rtmp`, `rtmps`, `http`, `https`. Resolve its host and refuse when any address is private, loopback, link-local, CGNAT, multicast, unspecified, the metadata server (`169.254.169.254`, `metadata.google.internal`) or the VM's own address. go2rtc's own source prefixes (`ffmpeg:`, `exec:`, `echo:` and the like) are refused, since `exec:` runs commands.
- **Name:** the guard sets the go2rtc stream `name` itself as `u-<uid>`, ignoring the client's, so one user cannot attach to another's stream.
- **Limits:** one open relay socket per camera (keyed by the hub's `hg-<doc id>` name), at most **3** cameras per user, **3** sockets per client address (anonymous sign-ins are free, so this stops one client filling the relay) and **20** in total; no daily or session limit (owner, 2026-11-29, after the final review). A new socket for a camera that already has one replaces it, so a reload does not lock the user out. Over a limit, the guard refuses with `hg:busy`.
- **Refusals:** a browser cannot read the status of a refused WebSocket, so the guard completes the WebSocket handshake itself, sends one go2rtc-style text message `{"type":"error","value":"hg:<code>"}` (`unauthenticated`, `busy`, `private`, `bad-src`) and closes. The hub maps each code to a message (§4.3).
- **Names per connection:** the stream name is `u-<uid>-<n>` (n counts connections), so deleting a replaced socket's stream never removes the new one.
- **Egress block (defence in depth, my call):** go2rtc runs as its own system user, and `iptables` drops that user's traffic to private, loopback (except the guard's port is inbound, unaffected), link-local, CGNAT and metadata addresses. This covers DNS rebinding and RTSP/HTTP redirects that the guard's one-time resolve cannot see.
- When a socket closes, the guard deletes that `u-<uid>` stream from go2rtc (`DELETE /api/streams?src=u-<uid>`), so the camera connection does not linger.

### 4.3 The hub (`web/src/sources/`)

- **Route at open time, not at add time.** For a binding with `streamUrl`, `createRtspSource` picks the relay when the source opens:
  - The stream's host is a private-network address (IP literal in private, loopback, link-local or CGNAT ranges, `localhost`, a `.local` or `.lan` name, or a single-label name) → the **local** go2rtc at the binding's `go2rtcUrl` (default `http://localhost:1984`), as today.
  - Otherwise → the **hosted** relay at `VITE_STREAM_RELAY_URL` (a public `https://` origin, set in `web/.env.production` and in the example env; not a secret). With no relay URL configured (local dev), fall back to the local go2rtc.
  - Bindings with a `go2rtcStream` name (P17 YAML streams) stay local.
- **Hosted path:** reuse `answerViaSocket` with `wss://<relay>/api/ws?src=…&token=<fresh ID token>`. The token comes from Firebase Auth's current user (`getIdToken()`, which refreshes when needed), injected as a dependency so tests stay offline. ICE: go2rtc's public candidate is enough; also pass the hub's existing TURN servers (`cloudIceServers`) when they are at hand, for networks that block UDP 8555 (builder's call if cheap).
- **Messages** (shown on the tile, replacing the go2rtc hint for these cases):
  - private URL, no local relay: "This camera is only reachable inside your home network, so the website can't open it. Use a phone as a camera instead." The existing "Start it with tools/go2rtc/run.sh" stays only in the folded Relay settings and the docs, not on the tile.
  - not signed in: "Sign in to add stream cameras."
  - per-user limit is handled by replacement (no message).
  - total limit: "The stream relay is busy right now. Try again in a few minutes."
  - relay unreachable: "Couldn't reach the stream relay. Try again in a minute."
  - source refused (resolves to a private address): treated like the private URL message.
  - camera did not answer: as today ("go2rtc did not answer…" reworded to "The camera didn't answer at this URL. Check it and try again.").
- **Privacy:** unchanged. The URL stays in browser storage; the Firestore doc keeps `{name, room, kind, modalities}`.
- **Add panel copy** (`web/src/ui/hub/AddSourcePanel.tsx`, "Relay settings" paragraph saying the relay runs "on this laptop") is in `web/src/ui/hub`, which P83 (in progress) owns. P86 does not edit it; it is recorded as a follow-up in the knowledge log for P83 or a later item. The tile messages above, which live in `web/src/sources/`, are what regular users see.

### 4.4 Cost and safety

- Egress about $0.12/GB, about $0.11 an hour per 2 Mbps stream; the total cap of 20 bounds the worst case at about $53 a day, and the existing project budget alert covers it. The README states this and how to stop the VM.
- The VM runs only go2rtc, the guard and Caddy, with OS security updates on (unattended-upgrades) and no SSH open beyond Google's IAP default.

## 5. Testing

- **Guard unit tests** (`tools/go2rtc/test_guard.py`): hosted mode refuses a missing, expired, wrong-audience or bad-signature token; refuses non-allowed origins and paths; refuses private, loopback, metadata and `exec:` sources, including a hostname that resolves to a private address; strips the token and rewrites `name` to `u-<uid>`; replaces a user's older socket; refuses at 20 total; local mode unchanged.
- **Hub unit tests** (`web/src/sources/`): routing (private vs public vs no relay configured vs YAML stream); the hosted URL carries the token and the right `src`; each refusal maps to its message; no stream URL reaches Firestore (existing test still passes).
- **Deployed check:** `tools/stream-relay/selftest.sh` (token-less request refused, private `src` refused). Then on the hosted site, in a fresh Chrome profile with no local go2rtc, the public `rtsp://rtsp.rtsplink.com/live/people` URL plays and triggers fire; a `192.168.x` URL shows the home-network message; with `tools/go2rtc/run.sh` running, the local fake camera URL plays.

## 6. Left to the builder

The JWT library and how the guard caches Google's keys; the exact private-host list on the hub (must match §4.2's ranges); whether TURN servers are passed to the hosted peer; Caddy install method; script layout inside `tools/stream-relay/`.
