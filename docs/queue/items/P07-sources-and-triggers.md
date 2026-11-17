# P07 — Sources and triggers

Status lives in the index (`../README.md`), not here.

## Why

The inputs to everything: cameras, mics and video files, plus the cheap non-AI triggers that decide when to spend an on-device check.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.1 (sources and triggers)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (no ML outside AI Logic)

## Decided

- Triggers are plain signal processing: frame differencing, a heartbeat timer, RMS loudness and sustained sound.
- A video-file source is a first-class source.
- Each source has a name and a room.

## Open question

What is the source interface, so WebRTC (P11) and RTSP (P17) sources plug in unchanged? What are the default thresholds?

## Done when

- All local cameras and mics can be enumerated and added as named, room-tagged sources; a looping video-file source works.
- The motion trigger and adaptive heartbeat emit frame candidates (downscaled JPEG); the audio trigger emits events, with a rolling ~5 s buffer exportable as a clip.
- Unit tests cover the trigger logic; a debug view shows triggers firing on a live webcam.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
