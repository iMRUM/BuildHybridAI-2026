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
