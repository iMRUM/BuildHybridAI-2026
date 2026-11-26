# P71 — Stream URL sources (RTSP, RTMP, HLS, more): design

Queue item: `docs/queue/items/P71-stream-url-sources-rtsp-rtmp-hls-more.md`. Size: a small change (short design). Approved by the owner 2026-11-23.

**Chain instructions (keep these):**

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P71` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-23-p71-stream-url-sources-design.md` in place of `superpowers:writing-plans`.

## Intent

The owner wants users to add any camera or stream (RTSP, RTMP, HLS, MP4, HTTP-FLV, MJPEG) by pasting one URL into Add source, instead of P17's YAML editing and stream names. The stream becomes a hub source that uses the same triggers, rules and router as every other source.

- **Goals:** one "Stream URL" field. Direct browser play when possible, local go2rtc relay otherwise, registered at runtime. A clear start-go2rtc hint when the relay is needed and not running. Local test publishers for RTSP, RTMP and HLS.
- **Non-goals:** a cloud relay, camera brand quirks, ONVIF discovery, a go2rtc UI in the app.
- **Anti-goals:** a stream URL or credential in Firestore or in a committed file (including go2rtc's config); YouTube or yt-dlp anywhere (owner, 2026-11-23); any change to `web/src/triggers/`; a Firestore rules change or deploy.

## Approaches

- **A. Reuse the existing `file` and `rtsp` kinds, sorted at add time (picked).** Direct-playable URLs become `file` sources (`fileUrl`); relayed URLs become `rtsp` sources whose binding holds the URL. No rules change and no deploy (P71 does not touch `firestore.rules` or `hosted:firebase`).
- **B. A new `stream` kind.** Cleaner naming, but needs `firestore.rules`, the model, and a hosted deploy. Rejected.
- **C. Everything through go2rtc.** Simplest code, but a CORS-enabled HLS URL could not play with go2rtc stopped, which *Done when* requires. Rejected.

Open questions settled (builder's calls, approved with the design):

- **go2rtc registration:** the offer goes over go2rtc's WebSocket API, `/api/ws?src=<url>&name=hg-<sourceId>`, whose `GetOrPatch` creates that stream in memory. Not `PUT /api/streams`, which writes to the config file and could put credentials into the committed `go2rtc.yaml`. *Amended 2026-11-23 during the live check:* the spec first said `POST /api/webrtc?src=<url>&name=…`, but go2rtc 1.9.15's HTTP endpoint looks `src` up by name only and returned 404. Configured stream names keep the HTTP POST.
- **Direct or relay:** classify by URL, then probe. `rtsp(s)://`, `rtmp(s)://`, `.flv`, and MJPEG-looking URLs (`mjpeg`, `mjpg`, `.cgi`) always relay. `http(s)` URLs ending in `.m3u8`, `.mp4` or `.webm` get a short direct-play probe at add time (a hidden `<video crossOrigin="anonymous">`, play, and a check that `captureStream()` yields a video track). A pass saves a `file` source; a failure (CORS, codec, timeout) falls back to the relay. Other `http(s)` URLs relay.
- **Testing RTMP and HLS:** local publishers (below).
- **Hosted HTTPS to localhost:** live-checked from the already-deployed hosted app (P17's RTSP path is live there) against local go2rtc; recorded in the Log either way. No deploy.
- **P17 minors fixed here:** a timeout on the go2rtc fetch; a late `open()` after stop/restart can no longer close the next connection; `run.sh` checks `unzip` and a pinned sha256 of the download.

## Design

### `web/src/sources/`

- `streamUrl.ts`: `classifyStreamUrl(url) → "relay" | "direct-candidate"` and `probeDirect(url, deps) → Promise<boolean>` (timeout, cleans its element up).
- `SourceBinding` gains `streamUrl?`. `createRtspSource` accepts either `go2rtcStream` (P17, a configured name) or `streamUrl` (P71: posts `src=<streamUrl>&name=hg-<id>`). `webrtcUrl` takes the optional name.
- When the go2rtc fetch fails (unreachable or timed out), the error reads: "go2rtc is not running at <address>. Start it with `tools/go2rtc/run.sh`." The tile already shows source error text.
- `SourceManager.addStream({ name, room, url, audio, go2rtcUrl })`: validates the URL, classifies it, probes direct candidates, then saves `{name, room, kind: "file" | "rtsp", modalities}` and a local binding (`fileUrl` or `{go2rtcUrl, streamUrl}`). A test checks that the saved doc carries no URL.

### Hub UI (`AddSourcePanel.tsx`)

- A "Stream URL" field (placeholder `rtsp://, rtmp://, https://….m3u8…`) and "Has audio". The go2rtc address (default `http://localhost:1984`) moves to a small advanced line. P17's stream-name field stays, for cameras configured in `go2rtc.local.yaml`. Precedence: stream URL, then stream name, then file or video URL, then device (a stream URL or name beside a picked file shows an error instead of silently winning, fixing P17's minor).

### `tools/go2rtc/`

- `go2rtc.yaml`: `rtmp: { listen: "127.0.0.1:1935" }`.
- `publish.sh <video> [stream] [--rtmp]`: `--rtmp` pushes H.264 + AAC with FLV to `rtmp://127.0.0.1:1935/<stream>`. The hub then pastes `rtmp://127.0.0.1:1935/<stream>`, which go2rtc pulls back over RTMP.
- `serve-hls.sh <video> [--no-cors] [port]`: ffmpeg loops the file into a live HLS playlist in a temp dir, and a small Python HTTP server serves it on `127.0.0.1:<port>` with or without `Access-Control-Allow-Origin: *`.
- `README.md`: the URL kinds and how each is played, the publishers, the hint, local-network access, and the no-YouTube note.

### Testing

- Unit (vitest): URL classification table; probe pass/fail/timeout with fake elements; `addStream` picks `file` vs `rtsp`, falls back on probe failure, keeps URLs out of the repo doc; `RtspSource` posts `src`+`name` for a `streamUrl`, has a fetch timeout, shows the start hint, and a stale `open()` does not close the next connection; panel precedence.
- Live (*Done when* evidence) on `localhost:5177` with the emulators: RTSP (`publish.sh`), RTMP (`publish.sh --rtmp`), and HLS (`serve-hls.sh --no-cors`, relayed) each added by pasting a URL, go live, and fire triggers/rules. CORS HLS (`serve-hls.sh`) plays with go2rtc stopped. With go2rtc stopped, an RTSP URL shows the hint. Then the hosted-app local-network check.
- `cd web && npm test` and `npx tsc --noEmit` pass.

## Left to the builder

- The probe timeout, the fetch timeout, and the exact hint wording.
- Whether native HLS works in Chrome 158 with `captureStream`. If it does not, add `hls.js` (Apache-2.0) for direct HLS only.
