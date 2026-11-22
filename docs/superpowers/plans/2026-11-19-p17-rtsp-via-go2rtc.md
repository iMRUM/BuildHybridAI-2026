# P17 RTSP via go2rtc Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An RTSP stream, relayed by a local go2rtc as WebRTC, becomes a hub source that feeds the unchanged triggers and rules.

**Architecture:** `RtspSource` extends `StreamSource` and gets its `MediaStream` by POSTing a recvonly SDP offer to go2rtc's `/api/webrtc?src=<stream>`. The go2rtc address and stream name are browser-local bindings; the Firestore doc stays `{name, room, kind: "rtsp", modalities}`. `tools/go2rtc/` runs a pinned go2rtc binary and an ffmpeg publisher that loops a video into go2rtc's RTSP server, which go2rtc pulls back over `rtsp://`.

**Tech Stack:** TypeScript, React, Vitest (+ Testing Library), go2rtc (pinned release binary), ffmpeg, bash.

**Spec:** `docs/superpowers/specs/2026-11-19-p17-rtsp-via-go2rtc-design.md`

**Chain instructions:** already in the P17 worktree, create no other worktree; at finishing, run `/pick done P17` first.

## Global Constraints

- No change to `web/src/triggers/`, `firestore.rules`, or the `Source` model.
- No RTSP URL or credentials in Firestore or committed files; real-camera config goes in a gitignored `tools/go2rtc/go2rtc.local.yaml`.
- English UI copy. Default go2rtc address `http://localhost:1984`; stream placeholder `fakecam`.
- go2rtc config: `api.listen ":1984"`, `api.origin "*"`, `rtsp.listen ":8554"`, streams `fakecam_feed` (empty, pushed) and `fakecam: rtsp://127.0.0.1:8554/fakecam_feed`.
- Tests: `cd web && npm test` and `cd web && npx tsc --noEmit` pass.

## Review Focus

1. go2rtc not running → start rejects with "go2rtc not reachable at <url>", tile shows error, no hang. (Task 1 test)
2. Unknown stream name → go2rtc replies non-2xx; error carries go2rtc's text. (Task 1 test)
3. Stream has no audio but "has audio" ticked → start must not wait forever for an audio track; resolve with video after the track wait times out if video is present. (Task 1 test)
4. go2rtc stopped while live → peer connection `failed`/`disconnected`-then-failed → source becomes `ended`, not stuck `live`. (Task 1 test)
5. Trailing slash in the address (`http://localhost:1984/`) → still posts to `/api/webrtc`. (Task 1 test)

---

### Task 1: `RtspSource` and factory

**Files:**
- Create: `web/src/sources/rtsp.ts`, `web/src/sources/rtsp.test.ts`
- Modify: `web/src/sources/types.ts` (`SourceBinding` gains `go2rtcUrl?: string; go2rtcStream?: string`), `web/src/sources/index.ts` (export `createRtspSource`)

**Interfaces:**
- Produces: `createRtspSource(doc: Source, binding: SourceBinding | undefined, deps?: RtspDeps): LiveSource`
- `type RtspDeps = { fetch?: typeof fetch; createPeer?: () => RTCPeerConnection; timeoutMs?: number; doc?: Document }` (test seams; defaults to globals, `timeoutMs` 8000)
- `webrtcUrl(base: string, stream: string): string` → `${base without trailing /}/api/webrtc?src=${encodeURIComponent(stream)}`

- [ ] **Step 1: Write failing tests** in `rtsp.test.ts` with a `FakePeer` (records transceivers, `createOffer`/`setLocalDescription`/`setRemoteDescription`, `iceGatheringState` set to `"complete"` immediately, `emitTrack(kind)`, `setConnectionState(s)` dispatching `connectionstatechange`, `close()` flag) and a `vi.fn` fetch:
  - `webrtcUrl("http://localhost:1984/", "fake cam")` === `"http://localhost:1984/api/webrtc?src=fake%20cam"`
  - posts the offer SDP to that URL with `method: "POST"`, header `Content-Type: application/sdp`; sets remote `{type:"answer", sdp: <response text>}`; start resolves with a stream containing the emitted video+audio tracks; status `live`
  - video-only doc (`modalities: ["video"]`) adds exactly one `video` recvonly transceiver
  - fetch rejects → start rejects `/go2rtc not reachable at http:\/\/localhost:1984/`, status `error`, peer closed
  - fetch returns 404 with text `stream not found` → rejects with message containing `stream not found`
  - audio expected but only video arrives → resolves with the video track after `timeoutMs`
  - no tracks at all → rejects `/no video from go2rtc/` after `timeoutMs`
  - live, then `setConnectionState("failed")` → status `ended`
  - `stop()` closes the peer and removes the hidden audio element
  - no binding, or binding missing `go2rtcStream` → `status()` is `needs-input`, start rejects `/set up this RTSP camera on this hub/`
- [ ] **Step 2: Run** `cd web && npx vitest run src/sources/rtsp.test.ts` — expected FAIL (module missing).
- [ ] **Step 3: Implement `rtsp.ts`.** `open()`: create peer; `addTransceiver("video",{direction:"recvonly"})`, audio likewise if modalities include audio; offer → setLocalDescription → wait for ICE `complete` (max 2 s) → POST `pc.localDescription.sdp`; fetch error → `Error("go2rtc not reachable at <base>")`; `!res.ok` → `Error("go2rtc: <status> <text>")`; setRemoteDescription; collect `track` events until the expected kinds arrive or `timeoutMs` passes (reject if no video). Attach the stream to a hidden muted `<audio>` element appended to `document.body` when it has audio (Chrome needs a sink before Web Audio gets remote audio). Listen `connectionstatechange`: on `failed`/`closed` stop all received tracks and dispatch `ended` on each (the base class turns that into `ended`). `close()`: `pc.close()`, remove the element.
- [ ] **Step 4: Run** the test file — PASS; `cd web && npx tsc --noEmit` clean.
- [ ] **Step 5: Commit** `feat(p17): RtspSource pulls a go2rtc stream over WebRTC`.

### Task 2: Manager `addRtsp` and default `rtsp` kind

**Files:**
- Modify: `web/src/sources/manager.ts`, `web/src/sources/manager.test.ts`, `web/src/ui/hub/useHubSources.ts` (add `"addRtsp"` to `HubSourceManager` Pick), mocks in `web/src/ui/hub/HubScreen.test.tsx` and `useHubSources.test.tsx` (add `addRtsp: vi.fn()`)

**Interfaces:**
- Consumes: `createRtspSource` (Task 1)
- Produces: `SourceManager.addRtsp(input: { name: string; room: string; go2rtcUrl: string; stream: string; audio: boolean }): Promise<LiveSource>`

- [ ] **Step 1: Failing tests** in `manager.test.ts`:
  - `addRtsp({name:"Porch cam", room:"Porch", go2rtcUrl:"http://localhost:1984", stream:"fakecam", audio:true})` → repo doc `{name:"Porch cam", room:"Porch", kind:"rtsp", modalities:["video","audio"]}` (no URL/stream fields); binding `{go2rtcUrl:"http://localhost:1984", go2rtcStream:"fakecam"}`; `audio:false` → `modalities:["video"]`
  - empty `stream` or empty `go2rtcUrl` (after trim) → rejects `"give the go2rtc address and stream name"`
  - `load()` of an `rtsp` doc with a stored binding builds a source whose status is `idle` (not `needs-input`)
- [ ] **Step 2: Run** `cd web && npx vitest run src/sources/manager.test.ts` — FAIL.
- [ ] **Step 3: Implement**: `rtsp: createRtspSource` in `DEFAULT_FACTORIES`; `addRtsp` trims inputs and reuses the private `add`.
- [ ] **Step 4: Run** `cd web && npm test` — PASS; typecheck clean.
- [ ] **Step 5: Commit** `feat(p17): SourceManager.addRtsp`.

### Task 3: "RTSP camera via go2rtc" row in Add source

**Files:**
- Modify: `web/src/ui/hub/AddSourcePanel.tsx`
- Create: `web/src/ui/hub/AddSourcePanel.test.tsx`

**Interfaces:**
- Consumes: `HubSourceManager.addRtsp` (Task 2)

- [ ] **Step 1: Failing tests** (Testing Library):
  - the panel shows a labelled input "go2rtc address" with value `http://localhost:1984`, a "Stream name" input (placeholder `fakecam`), and a "Has audio" checkbox, checked
  - filling Name `Porch cam`, Room `Porch`, Stream name `fakecam`, unticking Has audio, submitting → `addRtsp` called with `{name:"Porch cam", room:"Porch", go2rtcUrl:"http://localhost:1984", stream:"fakecam", audio:false}`, and `addLocal`/`addFile` not called; then `onAdded` and `onClose`
  - without a stream name, submit still goes to `addLocal` (existing behaviour)
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/hub/AddSourcePanel.test.tsx` — FAIL.
- [ ] **Step 3: Implement**: new `add-row` labelled "or an RTSP camera via go2rtc"; submit precedence: stream name → `addRtsp`, else file/url → `addFile`, else `addLocal`. Update the doc comment.
- [ ] **Step 4: Run** `cd web && npm test` — PASS; typecheck clean.
- [ ] **Step 5: Commit** `feat(p17): add an RTSP camera from the hub`.

### Task 4: `tools/go2rtc` relay, fake camera, docs, live check

**Files:**
- Create: `tools/go2rtc/run.sh`, `tools/go2rtc/publish.sh`, `tools/go2rtc/go2rtc.yaml`, `tools/go2rtc/README.md`
- Modify: `.gitignore` (`tools/go2rtc/bin/`, `tools/go2rtc/go2rtc.local.yaml`), `web/src/triggers/README.md` is NOT touched

- [ ] **Step 1:** `run.sh`: pin `GO2RTC_VERSION` (latest stable release, checked on GitHub); detect `linux_amd64`/`linux_arm64`/`mac_*`; download `https://github.com/AlexxIT/go2rtc/releases/download/v$VER/go2rtc_<plat>` to `bin/go2rtc` if missing, chmod +x; exec with `-config go2rtc.yaml` plus `-config go2rtc.local.yaml` when it exists. `set -euo pipefail`, works from any cwd.
- [ ] **Step 2:** `publish.sh <video> [stream]` (default stream `fakecam_feed`): `ffmpeg -hide_banner -loglevel warning -re -stream_loop -1 -i "$1" -map 0:v:0 -map 0:a:0? -c:v libx264 -preset veryfast -tune zerolatency -pix_fmt yuv420p -g 30 -c:a libopus -ar 48000 -f rtsp -rtsp_transport tcp rtsp://127.0.0.1:8554/$stream`. Fails clearly if the file is missing.
- [ ] **Step 3:** `go2rtc.yaml` per Global Constraints, with a commented real-camera example pointing at `go2rtc.local.yaml`.
- [ ] **Step 4:** `README.md`: what it is; Linux/mac steps (`run.sh`, `publish.sh assets/demo/fire-unattended.mp4`); Windows steps (download `go2rtc_win64.zip`, run `go2rtc.exe -config go2rtc.yaml`, the ffmpeg line); add it in the hub (Add source → stream `fakecam`); check at `http://localhost:1984` (go2rtc UI); a real camera via `go2rtc.local.yaml`; troubleshooting (ports 1984/8554/8555, "not reachable", unknown stream, Chrome's local-network-access prompt from the hosted app).
- [ ] **Step 5: Verify scripts:** `bash -n` both; run `run.sh` in background, `publish.sh assets/demo/fire-unattended.mp4`; `curl -s localhost:1984/api/streams` lists `fakecam` with a producer after a consumer connects; `ffprobe -rtsp_transport tcp rtsp://127.0.0.1:8554/fakecam` shows h264.
- [ ] **Step 6: Live hub check (Done-when evidence):** `cd web && npm run dev`, in Chrome at `localhost:5177` add an RTSP source `fakecam`; tile goes live with picture; trigger events (motion/heartbeat) appear as for a file source. Repeat with an audio clip (e.g. ffmpeg-mux `assets/demo/smoke-alarm.mp3` over a test pattern) and see the audio level move. Record what was seen.
- [ ] **Step 7: Commit** `feat(p17): go2rtc relay and fake RTSP camera tooling`.
