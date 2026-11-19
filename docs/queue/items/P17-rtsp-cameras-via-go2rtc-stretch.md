# P17 — RTSP cameras via go2rtc (stretch)

Status lives in the index (`../README.md`), not here.

## Why

The owner asked for IP camera / RTSP support. Browsers cannot play RTSP directly.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.1 (sources)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §4 (approach A: go2rtc relay)

## Decided

- A local go2rtc relay turns RTSP into WebRTC for the hub.
- This is built last and can be cut.

## Open question

How is go2rtc installed and configured? How does the browser integrate with it? How is it tested without a real IP camera (for example by RTSP-serving a file)?

## Done when

- An RTSP stream (a real camera or a file served over RTSP) appears as a hub source through go2rtc and goes through the same triggers and rules.
- Setup steps are documented.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-19: done

- **Spec:** `docs/superpowers/specs/2026-11-19-p17-rtsp-via-go2rtc-design.md`. **Plan:** `docs/superpowers/plans/2026-11-19-p17-rtsp-via-go2rtc.md`. Session `31b23e19-4c47-40d6-abc7-b38057512704` (resume with `claude --resume 31b23e19-4c47-40d6-abc7-b38057512704`).
- **Changed:**
  - `web/src/sources/rtsp.ts`: `RtspSource` posts a recvonly SDP offer to go2rtc's `/api/webrtc?src=`. A hidden muted `<audio>` sink lets remote audio reach Web Audio. A video-bytes watchdog ends the source after 10 s without video, because go2rtc keeps the link up when the camera drops.
  - `SourceManager.addRtsp` and the default `rtsp` kind. The go2rtc address and stream name are kept only in the browser's local storage. The Firestore doc holds just `{name, room, kind, modalities}`.
  - Add source has a new "or an RTSP camera via go2rtc" row.
  - `tools/go2rtc/`:
    - `run.sh` runs go2rtc pinned at 1.9.15, bound to 127.0.0.1.
    - `publish.sh <video>` loops a file as a fake RTSP camera (H.264 + Opus).
    - `go2rtc.yaml` pulls `fakecam` back over `rtsp://`.
    - `README.md` covers Linux, mac, Windows, real cameras and troubleshooting.
- **Tests:** `cd web && npm test` gives 65 files and 608 tests passing. `npx tsc --noEmit` is clean.
- **Live check** (Chrome, `localhost:5177` with the emulators), using a clip that mixes `fire-unattended.mp4` with `smoke-alarm.mp3`, served by `publish.sh` and relayed by go2rtc:
  - The "Porch IP cam" RTSP source went live with the picture.
  - The on-device video checks ran and produced "Fire or smoke" and "Unattended fire" (cloud confirmed).
  - Audio produced a cloud-confirmed "Smoke alarm beeping".
  - Stopping the publisher turned the tile into "Camera disconnected" after about 16 s.
- **Final review:** a fresh Opus reviewer returned "ready with fixes". The two Important findings were fixed with tests that failed first:
  - a stalled camera stayed `live` (fixed by the watchdog)
  - go2rtc was listening on the LAN (fixed by binding to 127.0.0.1)
- **Deferred minors:**
  - A late `open()` after a stop and restart can close the next start's connection.
  - The go2rtc fetch has no timeout.
  - A connection failure during the audio wait is not watched.
  - A stream name silently wins over a picked file or URL.
  - `run.sh` has no unzip check and no checksum check.
- **Not live-tested:**
  - Chrome's local-network-access prompt from the hosted https app.
  - The Windows steps.
