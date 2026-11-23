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
