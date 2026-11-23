# P73 — Tighten go2rtc's API origin

Status lives in the index (`../README.md`), not here.

## Why

P17's `tools/go2rtc/go2rtc.yaml` sets `api.origin: "*"`. Any web page open in the hub laptop's browser can therefore call go2rtc on `127.0.0.1:1984`, including `/api/streams` and `/api/ws` with any `src`. Since P71, go2rtc holds the camera URLs pasted into the hub, with their credentials, in memory while it runs. A hostile page could read them or open the cameras. Chrome's local-network-access prompt only partly protects against this.

## Sources

- `tools/go2rtc/go2rtc.yaml` (`api.origin`)
- `tools/go2rtc/README.md` "Who can reach it"
- `web/src/sources/rtsp.ts` (HTTP `/api/webrtc` for configured names, WebSocket `/api/ws` for stream URLs)
- `items/P71-stream-url-sources-rtsp-rtmp-hls-more.md` Log, 2026-11-23 (deferred minors)
- `knowledge-log.md`, 2026-11-23 P71 entry

## Decided

- Owner, 2026-11-23: queue it as a follow-up of P71.
- go2rtc stays bound to `127.0.0.1`, as in P17 and P71.

## Open question

- Can go2rtc 1.9.15 limit CORS and WebSocket origins to a list (dev `http://localhost:5173` and `:5177`, hosted `https://hearthguard-2026.web.app`)? Or does it need `api.username`/`password`, in which case how would the hub send credentials without storing them anywhere shared?
- Does go2rtc check the WebSocket `Origin` header at all, given that CORS does not apply to WebSockets?

## Done when

- A page on another origin cannot call go2rtc's HTTP API or open its `/api/ws`. Show this with a live check from a foreign origin.
- The hub, both dev and hosted, still adds RTSP, RTMP and HLS stream URLs and configured stream names.
- `tools/go2rtc/README.md` "Who can reach it" says what is allowed and why.
- Unit tests pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-23: queued

- Added by `/superbrainstorming` from P71's final review. The owner approved queueing it.
