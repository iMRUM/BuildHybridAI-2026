# P17 — RTSP cameras via go2rtc: design

Queue item: `docs/queue/items/P17-rtsp-cameras-via-go2rtc-stretch.md`. Size: a small change (short design).

**Chain instructions (keep these):**

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P17` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

The owner wants RTSP / IP-camera support. Browsers cannot play RTSP, so a local go2rtc relay turns RTSP into WebRTC for the hub (spec §4, §5.1). There is no real IP camera: the owner will record a video, and that video is served as a fake RTSP camera. The point is to show, honestly, that an RTSP stream becomes a hub source and goes through the same triggers and rules as every other camera.

- **Goals:** an RTSP stream appears as a hub source through go2rtc, feeds the unchanged triggers/rules, and has documented setup steps. Works on Linux and on the Windows fallback hub.
- **Non-goals:** supporting specific camera brands, ONVIF discovery, PTZ, two-way audio, a go2rtc UI inside the app, deploying go2rtc anywhere.
- **Anti-goals:** RTSP URLs or camera passwords in Firestore or the repo; any change to `web/src/triggers/`; a fake path that skips RTSP (the clip must travel over `rtsp://`).

## Approaches

- **A. go2rtc single binary, started by a script (picked).** A script downloads a pinned go2rtc release and runs it with a checked-in config; ffmpeg loops the video into go2rtc's RTSP server and go2rtc pulls it back over `rtsp://` like any IP camera. No Docker, runs natively on Windows. Trade-off: needs the binary and ffmpeg locally.
- **B. Docker Compose (mediamtx fake camera + go2rtc).** One command, isolated. Rejected: Docker Desktop on the Windows fallback hub, and WebRTC networking from containers (ports, advertised addresses) adds trouble.
- **Dropped:** mediamtx's own WHEP output without go2rtc (go2rtc is the settled relay and the one that handles real cameras' codecs).

Owner said: "go ahead with your recommendations" (2026-11-19).

## Design

### `tools/go2rtc/`

- `run.sh` (and a short Windows note or `run.ps1`, builder's call): downloads a pinned go2rtc release for the platform into `tools/go2rtc/bin/` (gitignored) if missing, then runs it with `go2rtc.yaml`.
- `go2rtc.yaml`:
  - `api: { listen: ":1984", origin: "*" }` so the hub page (dev `localhost:5177`, or hosted) may call it with CORS.
  - `rtsp: { listen: ":8554" }`.
  - `webrtc` bound so localhost works (default `:8555`).
  - `streams:` `fakecam_feed:` (empty; the publisher pushes into it) and `fakecam: rtsp://127.0.0.1:8554/fakecam_feed` (pulled over RTSP, the stand-in for a real camera). A commented example shows a real camera line (`rtsp://user:pass@ip/...` and an `ffmpeg:...#audio=opus` second source), with a note that real credentials go in a local, gitignored override, never the committed file.
- `publish.sh <video>`: ffmpeg loops the file in real time (`-re -stream_loop -1`), transcodes to H.264 (zerolatency, short GOP) and Opus (audio optional, `-map 0:a?`), and pushes it to `rtsp://127.0.0.1:8554/fakecam_feed`. So any phone recording works, with or without sound.
- `README.md`: install, run, publish, add the source in the hub, swap in a real camera, troubleshooting (ports, CORS, Chrome's local-network-access prompt when the hosted https app calls `http://localhost:1984`).

### `web/src/sources/rtsp.ts`

- `RtspSource extends StreamSource`. `open()`:
  1. `new RTCPeerConnection()`, add `recvonly` transceivers: video always, audio when the source's modalities include audio.
  2. Create the offer, wait for ICE gathering to complete (short timeout), `POST` the SDP to `<go2rtcUrl>/api/webrtc?src=<stream>` with `Content-Type: application/sdp`; set the answer.
  3. Resolve with a `MediaStream` once the expected tracks arrive; reject with a clear message on fetch failure ("go2rtc not reachable at …"), a non-2xx reply (go2rtc's text, e.g. unknown stream), or a timeout.
  4. Chrome only feeds remote WebRTC audio into Web Audio when the stream is also attached to a media element, so attach the stream to a hidden, muted `<audio>` element (the audio sampler uses `createMediaStreamSource`).
- `close()`: close the peer connection, remove the element.
- If the connection state goes `failed`/`closed`, end the tracks so the source reports `ended` like an unplugged camera (the base class already handles a track `ended`).
- `createRtspSource(doc, binding)`: needs `binding.go2rtcUrl` and `binding.go2rtcStream`; otherwise `UnavailableSource("set up this RTSP camera on this hub")`.
- `SourceBinding` gains `go2rtcUrl?` and `go2rtcStream?`. Both are browser-local (bindings live in localStorage), so the Firestore source doc stays `{name, room, kind: "rtsp", modalities}` with no URL and no rules change.
- `SourceManager`: register `rtsp` in the default factories, and add `addRtsp({ name, room, go2rtcUrl, stream, audio })`.

### Hub UI (`web/src/ui/hub/AddSourcePanel.tsx`)

- A fourth option row: "or an RTSP camera via go2rtc", with go2rtc address (default `http://localhost:1984`), stream name (placeholder `fakecam`) and an "Has audio" checkbox (default on). Submitting with a stream name calls `addRtsp`.
- `SourceTile`: an RTSP source in `needs-input`/`error` shows the reason text; no special restart UI beyond what exists.

### Testing

- Unit (vitest, fake `RTCPeerConnection` and `fetch`): posts the offer to the right URL with the right content type; resolves with the tracks; error messages for unreachable, non-2xx and timeout; audio transceiver only when audio; `close()` closes the PC; failed connection → `ended`; factory returns `UnavailableSource` without a binding; manager `addRtsp` stores the binding locally and no URL in the repo doc.
- Live check (the *Done when* evidence): `run.sh` + `publish.sh assets/demo/fire-unattended.mp4`, add the RTSP source in the hub at `localhost:5177`, see it live in its tile and see motion/heartbeat trigger events (and the fire rule path) as for a file source. Repeat with a clip that has audio to see audio levels. Then repeat with the owner's recorded video when it exists.
- Full `web` test suite and typecheck pass.

## Left to the builder

- go2rtc version to pin and download URLs; Windows script vs README steps.
- Exact ICE/answer timeouts and error wording.
- UI layout details of the new row, within the existing panel style.
