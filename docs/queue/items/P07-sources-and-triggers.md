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

### 2026-11-18: done

- **Spec:** `docs/superpowers/specs/2026-11-18-p07-sources-and-triggers-design.md`. **Plan:** `docs/superpowers/plans/2026-11-18-p07-sources-and-triggers.md`. Session `5d93bda9-c0bb-43c9-a779-cd3587740d05` (resume with `claude --resume 5d93bda9-c0bb-43c9-a779-cd3587740d05`).
- **Changed:**
  - `web/src/sources/`: the `LiveSource` interface; local and file sources; per-hub bindings; `SourceManager` with `registerKind` for P11/P17.
  - `web/src/triggers/`: pure detectors (motion, adaptive heartbeat, level, beeps with the T3/T4 hint), a PCM ring with WAV export, a frame ring, `TriggerEngine`, samplers plus an AudioWorklet, `startPipeline`, and the debug page at `/debug/triggers`. `web/src/App.tsx` has one route line added.
- **Tests:** `npm --prefix web test` → 30 files, 242 tests passed. `npm --prefix web run build` is clean, and the worklet is emitted as its own asset. `realClips.test.ts` runs on the harness recordings through ffmpeg:
  - real-1, real-2 and t3-noisy smoke alarms give the T3 hint (real-1 only matches at the edges of the ranges);
  - kettle: no pattern;
  - room tone: no event;
  - baby crying 2, 3 and far: an event each;
  - microwave: a spike with no pattern (its beeps are below the alarm band).
- **Live (Chrome, emulators):**
  - Webcam and mics were listed, and "Laptop cam" (Living room) went live.
  - Motion candidates fired with thumbnails and 5 recent frames. A forced heartbeat reset the timer.
  - Sound spikes were logged, and a fresh clip was a 160,044-byte WAV (5 s at 16 kHz).
  - The looping "Fire clip" file source went live and fired motion.
  - After a reload, both sources came back and went live again. There were no console errors.
- **Not verified:**
  - A natural (unforced) heartbeat in the busy room; it is covered by unit tests.
  - A T3 alarm played through the speaker into the mic, since the room was occupied.
  - The cloud verifier accepting `audio/wav`, because the App Check debug token for `localhost:5177` is not registered.
- **Final review** (fresh reviewer, the most capable model): 7 Important findings, all fixed with tests that failed first (startup floor, clip lifecycle, source teardown and races, debug-page leaks). One Minor was upgraded and fixed: a 12 s PCM ring so late follow-up clips don't expire. 6 Minors were deferred: listed in the knowledge log.

