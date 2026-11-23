# P71 Stream URL Sources Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One "Stream URL" field in Add source turns an RTSP, RTMP, HLS, MP4, FLV or MJPEG URL into a hub source. It plays directly when Chrome can, and otherwise goes through the local go2rtc, registered at runtime.

**Architecture:** `classifyStreamUrl` and `probeDirect` decide at add time. Direct URLs become existing `file` sources (`fileUrl`). Relayed URLs become existing `rtsp` sources whose local binding holds `streamUrl`; `RtspSource` posts `src=<url>&name=hg-<id>` to go2rtc's `/api/webrtc`. No new kind, no rules change.

**Tech Stack:** TypeScript, React 19, vitest + jsdom, go2rtc 1.9.15, ffmpeg, bash, Python 3 (test HLS server).

**Spec:** `docs/superpowers/specs/2026-11-23-p71-stream-url-sources-design.md`

## Global Constraints

- You are already in this item's isolated worktree (`.worktrees/P71`). Do not create another worktree.
- No stream URL or credential in Firestore docs or in any committed file. The Firestore source doc stays `{name, room, kind, modalities}`.
- No YouTube and no yt-dlp anywhere (code, docs, examples).
- No change to `web/src/triggers/`, `firestore.rules`, `web/src/rules/model.ts` kinds, or anything hosted.
- go2rtc stays bound to `127.0.0.1` for api (1984), rtsp (8554), and the new rtmp (1935).
- Register relayed streams only through `/api/webrtc?src=…&name=…`, never `PUT /api/streams`.
- Tests: `cd web && npm test` and `cd web && npx tsc --noEmit`.
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P71` first. Ask choices and approvals with `AskUserQuestion`.

## Review Focus

1. A URL with credentials (`rtsp://user:p@ss@host/…`) or spaces/whitespace: it is trimmed, still reaches go2rtc intact (fully encoded in `src`), and never appears in the repo doc. (Task 2, Task 3 tests.)
2. A URL without a scheme or with an unsupported one (`ftp://`, `javascript:`, `cam.local/stream`): refused with "give an rtsp://, rtmp:// or http(s):// stream URL". (Task 1.)
3. A direct-candidate HTTPS URL that hangs (never fires loadeddata or error): the probe gives up after its timeout and falls back to the relay, and the hidden element is removed. (Task 1.)
4. go2rtc stopped while the hub adds a relay URL: the add succeeds (source saved), and the tile shows the start-go2rtc hint instead of spinning. (Task 2 hint test, Task 3 relay test.)
5. Restart during a slow start: a late `open()` result never closes the new connection. (Task 2.)

---

### Task 1: URL classification and direct-play probe

**Files:**
- Create: `web/src/sources/streamUrl.ts`
- Test: `web/src/sources/streamUrl.test.ts`

**Interfaces:**
- Produces:
  - `type StreamRoute = "relay" | "direct-candidate"`
  - `classifyStreamUrl(raw: string): StreamRoute` throws `Error("give an rtsp://, rtmp:// or http(s):// stream URL")` for an empty, scheme-less or unsupported URL.
  - `type ProbeDeps = { createVideo?: () => HTMLVideoElement; timeoutMs?: number }`, default timeout 6000 ms.
  - `probeDirect(url: string, deps?: ProbeDeps): Promise<boolean>`

- [ ] **Step 1: Write the failing tests**

`classifyStreamUrl` table test (`it.each`):
- relay: `rtsp://cam/1`, `rtsps://cam/1`, `rtmp://127.0.0.1:1935/x`, `rtmps://h/x`, `http://h/live.flv`, `http://h/video.mjpg`, `http://h/mjpeg/stream`, `http://h/axis-cgi/mjpg/video.cgi`, `http://h/whatever`
- direct-candidate: `https://h/live/index.m3u8`, `http://127.0.0.1:8088/live.m3u8?token=a`, `https://h/clip.mp4`, `https://h/clip.webm`
- It ignores the query when checking the extension and lowercases it (`HTTPS://H/A.M3U8` gives direct-candidate). It trims whitespace.
- It throws the exact message for `""`, `"cam.local/stream"`, `"ftp://h/x"`, `"javascript:alert(1)"`.

`probeDirect` with a fake video (an EventTarget with `play()`, `captureStream()`, `remove()`, `src`, `crossOrigin`, `muted`):
- `resolves true when it plays and captureStream has a video track`
- `resolves false when play() rejects` (a CORS or codec error)
- `resolves false when captureStream has no video track`
- `resolves false after timeoutMs when play() never settles` (fake timers, `timeoutMs: 50`)
- `removes the element and clears src in every case`
- `sets crossOrigin "anonymous" and muted before playing`

- [ ] **Step 2: Run, expect FAIL** — `cd web && npx vitest run src/sources/streamUrl.test.ts` (module not found).

- [ ] **Step 3: Implement** in `streamUrl.ts`. Use `new URL()` for parsing and allow the schemes rtsp, rtsps, rtmp, rtmps, http and https. Direct means http(s) with a pathname ending `.m3u8`, `.mp4` or `.webm`. For the probe, the default `createVideo` appends a hidden `<video>` to `document.body`, races `play()` and then a `captureStream().getVideoTracks().length > 0` check against the timeout, and always cleans up: pause, `removeAttribute("src")`, `load()` if present, remove.

- [ ] **Step 4: Run, expect PASS.**

- [ ] **Step 5: Commit** `feat(P71): classify stream URLs and probe direct play`.

### Task 2: RtspSource plays a stream URL through go2rtc, with a timeout, hint, and race fix

**Files:**
- Modify: `web/src/sources/types.ts` (`SourceBinding` gains `streamUrl?: string`)
- Modify: `web/src/sources/rtsp.ts`
- Modify: `web/src/sources/base.ts`, only if the race fix needs it
- Test: `web/src/sources/rtsp.test.ts` (extend; reuse `FakePeer`)

**Interfaces:**
- Produces:
  - `webrtcUrl(base: string, src: string, name?: string): string`. With a name it is `…/api/webrtc?src=<enc src>&name=<enc name>`; without one it is unchanged.
  - `RtspDeps` gains `fetchTimeoutMs?: number` (default 8000).
  - `createRtspSource(doc, binding, deps)` accepts a binding with `go2rtcUrl` plus either `go2rtcStream` (P17) or `streamUrl` (P71; `streamUrl` wins and name = `hg-${doc.id}`).
  - Exported constant `GO2RTC_HINT = "Start it with tools/go2rtc/run.sh"`.

- [ ] **Step 1: Write the failing tests**
  - `webrtcUrl("http://localhost:1984/", "rtsp://u:p@ss@h/1", "hg-abc")` equals `http://localhost:1984/api/webrtc?src=rtsp%3A%2F%2Fu%3Ap%40ss%40h%2F1&name=hg-abc`.
  - `posts src=<streamUrl>&name=hg-<id> for a stream-URL binding`: the fetch URL matches the line above for `{go2rtcUrl, streamUrl}`.
  - `unreachable go2rtc gives the start hint`: a rejected fetch errors with `go2rtc is not running at http://localhost:1984. Start it with tools/go2rtc/run.sh`, and the status is `error` with that text. (Update P17's "not reachable" test to the new wording.)
  - `a go2rtc request that never answers times out with the start hint` (fake timers, `fetchTimeoutMs: 50`). The fetch receives an `AbortSignal`, and it is aborted.
  - `a late open() after stop and restart does not close the new connection`: start 1 hangs at fetch, then stop(), then start 2 gets peer 2 and goes live, then start 1's fetch resolves. Peer 2 is not `closed`, source is `live`, and peer 1 is closed.
  - `still needs setting up without go2rtcUrl or without both stream and streamUrl`.

- [ ] **Step 2: Run, expect FAIL** — `cd web && npx vitest run src/sources/rtsp.test.ts`.

- [ ] **Step 3: Implement.** Fetch with an `AbortController` and the timeout. Both an abort and a network error throw `` `go2rtc is not running at ${base}. ${GO2RTC_HINT}` ``. Race fix: keep each `open()`'s peer, sink and watchdog local to that open. After every await, if `this.pc !== pc` (stopped or replaced), close only that local peer and throw an `AbortError` `DOMException`. `close()` closes only the current `this.pc`. If base's stale-generation path calls `this.close()` and that would close the newer peer, make that path not call `close()` for a superseded open, keeping `file.ts` behaviour correct and its tests green.

- [ ] **Step 4: Run** `cd web && npx vitest run src/sources` and expect PASS.

- [ ] **Step 5: Commit** `feat(P71): go2rtc stream URLs, fetch timeout, start hint, late-open fix`.

### Task 3: `SourceManager.addStream`

**Files:**
- Modify: `web/src/sources/manager.ts`
- Test: `web/src/sources/manager.test.ts`

**Interfaces:**
- Consumes: `classifyStreamUrl` and `probeDirect` (Task 1), the `streamUrl` binding (Task 2).
- Produces: `addStream(input: { name: string; room: string; url: string; audio: boolean; go2rtcUrl: string }, deps?: { probe?: (url: string) => Promise<boolean> }): Promise<LiveSource>`. The `probe` seam may instead be a constructor option; builder's call, kept consistent with the manager's existing `opts`.

- [ ] **Step 1: Write the failing tests**
  - `a relay URL saves an rtsp doc with no URL and binds {go2rtcUrl, streamUrl}`. For `rtmp://127.0.0.1:1935/feed`, the repo save gets exactly `{name, room, kind: "rtsp", modalities: ["video","audio"]}`, and `JSON.stringify(savedDoc)` contains neither `rtmp` nor `1935`. The binding in storage is `{go2rtcUrl: "http://localhost:1984", streamUrl: "rtmp://127.0.0.1:1935/feed"}`. The probe is not called.
  - `a direct HLS URL that plays saves a file doc bound to fileUrl`: probe resolves true, kind is `file`, binding is `{fileUrl}`, and the doc has no URL.
  - `a direct candidate that fails the probe falls back to the relay`: probe false, kind `rtsp`, binding `streamUrl`.
  - `audio off gives video-only modalities` (both routes).
  - `trims the URL, and keeps credentials only in the local binding` (`"  rtsp://u:pw@h/1 "`).
  - `refuses an unsupported URL with the classify error and saves nothing`.
  - `refuses a relay URL with an empty go2rtc address` ("give the go2rtc address").

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** with the private `add()` helper. A direct `file` source keeps `modalities` per `audio` (P17's `addFile` always used both; here audio follows the checkbox).
- [ ] **Step 4: Run** `cd web && npx vitest run src/sources` and expect PASS.
- [ ] **Step 5: Commit** `feat(P71): SourceManager.addStream picks direct play or the go2rtc relay`.

### Task 4: Add source panel "Stream URL" field

**Files:**
- Modify: `web/src/ui/hub/AddSourcePanel.tsx`
- Modify: `web/src/ui/hub/useHubSources.ts`, if `HubSourceManager` needs `addStream` in its type
- Test: `web/src/ui/hub/AddSourcePanel.test.tsx`

**Interfaces:**
- Consumes: `manager.addStream` (Task 3).

- [ ] **Step 1: Write the failing tests**
  - `a pasted stream URL calls addStream with name, room, url, audio and the default go2rtc address`, using the label "Stream URL", default address `http://localhost:1984`, and Has audio checked by default.
  - `the go2rtc address can be changed` (label "go2rtc address").
  - `a stream URL together with a picked file or video URL shows an error and adds nothing`: `onError("use one of: stream URL, go2rtc stream name, or video file/URL")`.
  - P17's stream-name path still calls `addRtsp`. Keep the existing tests green, renaming labels if the layout changes.

- [ ] **Step 2: Run, expect FAIL** — `cd web && npx vitest run src/ui/hub/AddSourcePanel.test.tsx`.
- [ ] **Step 3: Implement.** A new first row under "This laptop or a video": "Stream URL" (`type="text"`, since `rtsp://` fails `type=url` in some browsers; `spellCheck` off; placeholder `rtsp://…, rtmp://…, https://….m3u8`) plus "Has audio". A second row, smaller and muted: "go2rtc address" and "or a go2rtc stream name". Precedence: conflicting inputs give the error above, then streamUrl, then stream name, then file/url, then device.
- [ ] **Step 4: Run** `cd web && npm test` and `npx tsc --noEmit`, expect PASS.
- [ ] **Step 5: Commit** `feat(P71): Stream URL field in Add source`.

### Task 5: go2rtc tools — RTMP, HLS test publisher, checksummed download, README

**Files:**
- Modify: `tools/go2rtc/go2rtc.yaml` (add `rtmp: { listen: "127.0.0.1:1935" }`)
- Modify: `tools/go2rtc/publish.sh` (`--rtmp` flag)
- Create: `tools/go2rtc/serve-hls.sh`, `tools/go2rtc/hls_server.py`
- Modify: `tools/go2rtc/run.sh` (unzip check, pinned sha256 per asset)
- Modify: `tools/go2rtc/README.md`

- [ ] **Step 1: Pinned checksums.** Download the four assets of v1.9.15 to the scratchpad. Prefer the digests GitHub lists for the release (`gh release view v1.9.15 -R AlexxIT/go2rtc --json assets`); otherwise use `sha256sum`. Record each in a `case` in `run.sh`. After download, verify with `sha256sum -c`, or `shasum -a 256` on mac. On a mismatch, delete the file and exit with "checksum mismatch for <asset>". `command -v unzip` is required for the zip assets.
- [ ] **Step 2: `publish.sh <video> [stream] [--rtmp]`.** With `--rtmp`, use `-c:a aac -ar 44100 -f flv rtmp://127.0.0.1:1935/<stream>`, default stream `rtmpcam`. Without it, nothing changes.
- [ ] **Step 3: `serve-hls.sh <video> [--no-cors] [--port N]`** (default port 8088). Make a temp dir (`mktemp -d`, removed on exit by a trap). ffmpeg loops with `-re -stream_loop -1`, H.264 + AAC, `-f hls -hls_time 2 -hls_list_size 6 -hls_flags delete_segments`, writing `live.m3u8`. Run `python3 -I hls_server.py <dir> <port> [--no-cors]`, which binds `127.0.0.1` and adds `Access-Control-Allow-Origin: *` unless `--no-cors`. Print the URL `http://127.0.0.1:<port>/live.m3u8`.
- [ ] **Step 4: Verify the tools.** Run `bash -n` on each script. `tools/go2rtc/run.sh` downloads, verifies, and starts (Ctrl-C after "listen"). With `serve-hls.sh assets/demo/fire-unattended.mp4` running, `curl -sI http://127.0.0.1:8088/live.m3u8` shows `Access-Control-Allow-Origin: *`; with `--no-cors` it does not. With `publish.sh … --rtmp` and go2rtc running, `ffprobe rtmp://127.0.0.1:1935/rtmpcam` shows h264.
- [ ] **Step 5: README.** Add a "Stream URLs" section: a table of URL kinds and how each is played (direct vs go2rtc), the three test publishers with the URL to paste, the start hint, Chrome's local-network-access prompt from the hosted app, credentials staying in this browser, and "No YouTube links: use your own cameras or footage." Retitle to "Cameras and stream URLs via go2rtc". Keep the P17 sections.
- [ ] **Step 6: Commit** `feat(P71): RTMP and HLS test publishers, checksummed go2rtc download, README`.

### Task 6: Live check (controller, not a subagent)

- [ ] Start the emulators, `npm --prefix web run dev` (port 5177), and `tools/go2rtc/run.sh`, in Chrome via the lab profile.
- [ ] RTSP: `publish.sh assets/demo/fire-unattended.mp4` (stream `fakecam_feed`), then paste `rtsp://127.0.0.1:8554/fakecam_feed`. It goes live with the picture and motion/fire trigger events.
- [ ] RTMP: `publish.sh … rtmpcam --rtmp`, then paste `rtmp://127.0.0.1:1935/rtmpcam`. It goes live with trigger events.
- [ ] HLS relayed: `serve-hls.sh … --no-cors --port 8089`, then paste the URL. The probe fails, it is relayed through go2rtc, and it goes live with trigger events.
- [ ] HLS direct: `serve-hls.sh …` (CORS), stop go2rtc, then paste. It is saved as `file` and goes live with trigger events. If native HLS plus `captureStream` fails, add `hls.js` for direct HLS only, with a test, then recheck.
- [ ] With go2rtc stopped, paste an RTSP URL. The tile shows the start hint.
- [ ] Check the Firestore emulator source docs: none contains a URL.
- [ ] Hosted app (`hearthguard-2026` web.app, already deployed with P17): add P17's `fakecam` by stream name and record whether Chrome's local-network-access prompt appears and whether it connects. Record the result either way.
- [ ] Record the evidence for the `/pick done P71` Log.
