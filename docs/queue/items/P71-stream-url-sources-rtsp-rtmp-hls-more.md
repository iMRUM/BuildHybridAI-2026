# P71 — Stream URL sources (RTSP, RTMP, HLS, more)

Status lives in the index (`../README.md`), not here.

## Why

The owner wants users to add sources such as RTSP, RTMP and other streams. P17 shipped RTSP only, and adding a camera means editing go2rtc YAML and typing a stream name. A single "Stream URL" field in Add source makes any camera or stream a hub source in one paste.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.1 (sources), §4 (approach A: go2rtc relay), §8 (anti-goals: no continuous cloud streaming)
- P17's item and Log (`items/P17-rtsp-cameras-via-go2rtc-stretch.md`), its spec `docs/superpowers/specs/2026-11-19-p17-rtsp-via-go2rtc-design.md`
- `web/src/sources/rtsp.ts`, `web/src/sources/manager.ts` (`addRtsp`, `registerKind`), `web/src/ui/hub/AddSourcePanel.tsx`
- `tools/go2rtc/` (`run.sh`, `publish.sh`, `go2rtc.yaml`, `README.md`)

## Decided

- Owner, 2026-11-23: a single "Stream URL" field in Add source. The hub plays HLS (`.m3u8`) and MP4 URLs directly in Chrome when the server allows CORS. It sends everything else through the local go2rtc on `127.0.0.1`: RTSP, RTMP, HTTP-FLV, MJPEG, and HLS without CORS. If go2rtc is not running, the hub shows the command that starts it.
- The hub registers the URL with go2rtc at runtime. Nobody edits YAML.
- No cloud relay. Streams go from the source to the laptop to the hub, and only escalated frames leave the home, as for every other source.
- The URLs and any credentials in them stay in browser local storage. The Firestore doc keeps just `{name, room, kind, modalities}`, as in P17.
- Owner, 2026-11-23: **no YouTube** (VOD or live), and no tools whose terms or licence the hackathon would not clearly allow, such as yt-dlp. Demo and README examples use only our own or generated footage.
- These sources use the same triggers, rules and router as every other source.

## Open question

- Should the hub add streams through go2rtc's streams API, or pass the URL as `src=` directly?
- Can the hub tell in advance whether a URL can play directly or needs the relay, or should it try direct play and fall back?
- How are RTMP and HLS tested without a real camera? One option is `publish.sh` variants.
- Does the hosted HTTPS app reach go2rtc on localhost? P17 never tested Chrome's local-network-access prompt.
- Which of P17's deferred minors does this fix along the way? They are the fetch timeout, the late `open()` race and the `run.sh` checksum.

## Done when

- An RTSP, an RTMP and an HLS stream, each served by a local test publisher, are each added by pasting a URL. Each goes live as a hub source and fires the same triggers and rules.
- A CORS-enabled HLS URL plays with go2rtc stopped.
- With go2rtc stopped, a URL that needs the relay shows the start-go2rtc hint instead of failing silently.
- No stream URL reaches Firestore, shown by a test.
- Unit tests pass. `tools/go2rtc/README.md` documents the URL kinds and the test publishers.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-23: queued

- Added by `/superbrainstorming`. The owner chose local go2rtc plus direct browser play, dropped YouTube, and placed the item first among the open todos.

### 2026-11-23: done

- **Spec:** `docs/superpowers/specs/2026-11-23-p71-stream-url-sources-design.md` (amended: pasted URLs signal over go2rtc's `/api/ws`). **Plan:** `docs/superpowers/plans/2026-11-23-p71-stream-url-sources.md`. Session `08ab3728-1de6-485f-90df-856351f59403` (resume with `claude --resume 08ab3728-1de6-485f-90df-856351f59403`).
- **Changed:**
  - `web/src/sources/streamUrl.ts`: `classifyStreamUrl` (rtsp/rtmp/flv/mjpeg/other http relay; `.m3u8`/`.mp4`/`.webm` try direct) and `probeDirect` (hidden `<video crossOrigin>`, play + `captureStream`, 6 s timeout, always cleaned up).
  - `SourceManager.addStream`: direct play becomes a `file` source (`fileUrl`); everything else, and a failed probe, becomes an `rtsp` source bound to `{go2rtcUrl, streamUrl}`. Both are browser-local; the Firestore doc stays `{name, room, kind, modalities}`. No new kind, no rules change, no deploy.
  - `RtspSource`: a pasted URL signals over `ws://…/api/ws?src=<url>&name=hg-<id>` (go2rtc creates the stream in memory, nothing written to YAML); configured names keep `POST /api/webrtc`. An 8 s request timeout and the hint "go2rtc is not running at … Start it with tools/go2rtc/run.sh"; a late `open()` after stop/restart no longer touches the new connection or socket (P17 minors fixed).
  - Add source: a "Stream URL" field first; go2rtc address and P17's stream name in a small row; two inputs at once give "use one of: stream URL, go2rtc stream name, or video file/URL" (P17's silent-precedence minor fixed).
  - `tools/go2rtc/`: RTMP server on 127.0.0.1:1935 (`rtmpcam` stream), `publish.sh --rtmp`, `serve-hls.sh` (+ `hls_server.py`, CORS on/off), `run.sh` checks `unzip` and a pinned sha256 per asset (P17 minor fixed), README "Stream URLs" section with the URL kinds, publishers and a no-YouTube note.
- **Tests:** `cd web && npm test` gives 143 files, 1749 passed + 1 expected fail. `npx tsc --noEmit` is clean.
- **Live check** (Chrome 158, `localhost:5173` with the emulators, go2rtc 1.9.15), each added by pasting a URL:
  - `rtsp://127.0.0.1:8554/fakecam_feed` went live; "Unattended fire" cloud confirmed.
  - `rtmp://127.0.0.1:1935/rtmpcam` went live; "Fire or smoke (people present)" cloud confirmed.
  - `http://127.0.0.1:8089/live.m3u8` (no CORS): the probe failed, it went through go2rtc, live, fire cloud confirmed.
  - With go2rtc stopped: `http://127.0.0.1:8088/live.m3u8` (CORS) was saved as a direct source and went live with a cloud-confirmed fire (native HLS, no hls.js needed). An RTSP URL showed the start-go2rtc hint.
  - The emulator's 5 source docs hold only name, room, kind, modalities and timestamps; no URL string. `go2rtc.yaml` unchanged after the runtime adds.
  - Hosted app: from `https://hearthguard-2026.web.app`, `fetch("http://localhost:1984/api")` returned 200 and `ws://localhost:1984/api/ws` opened, with no prompt. The lab profile may have granted local-network access before; a fresh profile was not tried.
- **Rulings:** stream URLs signal over `/api/ws` because go2rtc 1.9.15's HTTP endpoint looks `src` up by name only (404); `rtmpcam` declared in `go2rtc.yaml` for the RTMP publisher; run.sh sha256s recorded from a fresh download (the release lists none); race fix kept inside `RtspSource`, `base.ts` unchanged; native HLS kept, no hls.js.
- **Final review** (fresh Opus): "ready with fixes". Fixed with tests that failed first: a start stopped during ICE gathering could hijack the next WebSocket session; an opened socket that never answers said "not running" (now "go2rtc did not answer for this stream URL").
- **Deferred minors:** HTTP fetch not aborted on stop; `serve-hls.sh --port` with no value; `serve-hls.sh` keeps serving if ffmpeg dies; the file branch uses the untrimmed video URL (pre-existing); go2rtc keeps `hg-<id>` streams (with credentials) in memory until it restarts; a go2rtc address without a scheme gives a raw error; no stall watchdog for a direct live HLS source; P17's `api.origin: "*"` lets any page reach go2rtc, which now holds pasted URLs while it runs.
