# P86 — Stream URLs play for every user (hosted relay)

Status lives in the index (`../README.md`), not here.

## Why

On the deployed site (2026-11-29), every RTSP or RTMP camera shows "go2rtc is not running at http://localhost:1984. Start it with tools/go2rtc/run.sh". Browsers cannot open `rtsp://` themselves, and P17/P71 relay only through a go2rtc on the hub's own laptop, so only the owner can use Stream URLs. A regular user should paste a URL and see the camera, with nothing to install.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §11 (this change), §5.1 (sources), §8 (anti-goal, scoped by §11)
- P71's item and spec `docs/superpowers/specs/2026-11-23-p71-stream-url-sources-design.md`; P73's spec `docs/superpowers/specs/2026-11-23-p73-go2rtc-origin-guard-design.md`
- `web/src/sources/rtsp.ts` (`answerViaSocket`, `notRunning`, `GO2RTC_HINT`), `web/src/sources/streamUrl.ts`, `web/src/sources/manager.ts`, `web/src/ui/hub/AddSourcePanel.tsx`
- `tools/go2rtc/` (`go2rtc.yaml`, `guard.py`, `run.sh`, `README.md`)

## Decided

- Owner, 2026-11-29: a hosted relay, go2rtc on Cloud Run in `hearthguard-2026`, video to the browser over a WebSocket (no inbound UDP on Cloud Run).
- Path order: CORS-friendly HLS/MP4 direct; public URL via the hosted relay; private-network URL via a local go2rtc if running, else a plain "only reachable inside your home, use a phone as a camera" message. The main flow never says go2rtc.
- The relay carries only already-public streams; it refuses private, loopback, link-local and metadata addresses. No recording, no stored or logged URLs. URLs stay out of Firestore.
- Limits: Firebase ID token required (signed-in or demo user), at most 2 live streams per user, about 60-minute sessions then reconnect, low `max-instances`.
- Verified 2026-11-29: with a local go2rtc running, the deployed site plays the public `rtsp://rtsp.rtsplink.com/live/people` stream (guard allows the web.app origin), so the hub side works once a relay answers.

## Open question

- go2rtc's MSE WebSocket into a `<video>`, or its HLS output? Which keeps frame capture for triggers simple and the latency low?
- How does the relay check the Firebase token and count streams per user: a sidecar like `guard.py` in the same container, or something in front of it? Where does the per-user count live with more than one instance?
- How is the relay deployed reproducibly (Dockerfile + `gcloud run deploy` script, or IaC), and how is a public test URL kept for the Done-when check?

## Done when

- On the hosted site, in a fresh Chrome profile with no local go2rtc, pasting the public `rtsplink.com` RTSP URL plays and fires triggers and rules like any other source.
- A `192.168.x` URL shows the home-camera message without a local go2rtc, and plays with one running.
- The relay refuses a request without a valid token, a third live stream for one user, and a private or metadata address, each shown by a test.
- No stream URL appears in Firestore or in the relay's logs, shown by a test or a log check.
- Unit tests pass; `tools/go2rtc/README.md` documents the hosted relay and how to deploy it.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: Added from the owner's report that RTSP does not play on the deployed hub. Spec §11 written in the same commit.
- 2026-11-29: Brainstorm: the owner picked a VM running go2rtc with WebRTC (not Cloud Run), and limits of 1 live stream per user and 20 in total, with no daily or session limit. Spec: `docs/superpowers/specs/2026-11-29-p86-hosted-stream-relay-design.md`; project spec §11 updated to match.
