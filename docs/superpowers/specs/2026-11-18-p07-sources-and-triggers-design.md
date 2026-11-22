# P07: Sources and triggers (design)

Queue item: `docs/queue/items/P07-sources-and-triggers.md`.
Project design: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3, §5.1.
Builds on: P05 (`web/src/rules/model.ts` `Source`, `sourcesRepo.ts`), P06 (`web/src/inference/cloud/README.md`).

**Chain instructions (carry into the plan):**
- You are already in this item's isolated worktree (`.worktrees/P07`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P07` first, which closes the item and then finishes the branch.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## 1. Intent and why

Every frame and sound the hub judges comes from here. P07 turns the hub's cameras, its mics and a looping video file into named, room-tagged **live sources**. It also adds the cheap, non-AI **triggers** that decide when a frame or clip is worth an on-device or cloud check. Spending Nano and cloud calls only on changes (plus a slow heartbeat) is what makes the hybrid design affordable and private.

Downstream users:
- **P08** (router) consumes frame candidates, recent-frame sets (3–5 JPEGs for cloud confirm, per P06) and audio events with a WAV clip.
- **P09** (hub dashboard) shows live tiles and manages sources with the same manager.
- **P11** (phone over WebRTC) and **P17** (RTSP via go2rtc) add source kinds **without changing** the trigger code or the interface.

## 2. Goals, non-goals, anti-goals

**Goals (Done when):**
1. All local cameras and mics can be enumerated and added as named, room-tagged sources (saved as P05 source docs). A looping video-file source works.
2. A motion trigger and an adaptive heartbeat emit frame candidates (downscaled JPEG). The audio trigger emits events and can export the last ~5 s as a clip.
3. Unit tests cover the trigger logic. A debug view shows triggers firing on a live webcam.
4. The audio trigger also reports a smoke/CO alarm **beep-pattern hint** (owner's decision, see §4.1).

**Non-goals:**
- Any AI call, queueing, routing or rate capping (P08).
- WebRTC and RTSP source implementations (P11, P17). Only the interface they plug into.
- The real hub dashboard and source management UI (P09/P15). P07 ships a plain debug page.
- Uploading snapshots or clips (P10/P12). Changing `firestore.rules`.
- Background workers (see §4.2: a planned later improvement, not this item).

**Anti-goals (failure even if it works):**
- Any ML model outside Firebase AI Logic (spec §3). Only signal processing.
- Trigger logic that can only be tested in a browser. Detectors must be pure functions over numbers or sample arrays.
- A source interface with per-kind special cases in the trigger layer. That would break P11/P17 "plug in unchanged".
- Frames or audio leaving the device. P07 does no network I/O except saving source docs.
- Missing a real smoke alarm because of the beep detector. The hint never suppresses anything.

## 3. Constraints

- Chrome only (hub is Chrome on Linux, fallback Chrome on Windows). Chrome-only APIs are fine (`HTMLMediaElement.captureStream`, `AudioWorklet`).
- Hub hardware: one built-in webcam and one built-in mic. Expect 2–4 sources in the demo.
- `firestore.rules` source docs allow only `name`, `room`, `kind`, `modalities`, `createdAt`, `updatedAt` (P05). Device IDs therefore cannot be stored there, and they are browser-local anyway.
- Nano input: a single JPEG/PNG, about 9k tokens total. Candidates stay small.
- Develop against the emulators. No hosted deploy.

## 4. Approaches

### 4.1 The smoke-alarm beep pattern (owner's decision: hint only)

P06 found the cloud rates microwave beeps and a kettle whistle as smoke alarms at 0.99. The audio trigger can detect the standard alarm patterns cheaply: T3 (three ~0.5 s beeps around 3 kHz, then a pause) and T4 (CO: four short beeps, then a pause).
- **A. Hint only (chosen).** Every loud sound still produces an audio event and clip. The event carries `alarmPattern: "t3" | "t4" | null`. P08 may use it to reject cloud smoke-alarm matches without a pattern. A detector miss costs nothing more than today.
- B. Gate: check smoke-alarm only when the pattern is heard. Fewest false alarms, but a detector miss means a silent real fire. Rejected.

### 4.2 Where processing runs (owner's decision: main thread now, workers later)

All source kinds end up as a `MediaStream`: `getUserMedia`; a `<video>` playing a file via `captureStream()`; a WebRTC remote stream; go2rtc's WebRTC output. So the interface is "a named, room-tagged stream", and triggers only see streams.
- **A. Main thread with light sampling (chosen).** Small greyscale frames 3×/s for motion. Contiguous PCM from a minimal `AudioWorklet` that only forwards samples. Analysis on the main thread. Rolling raw-audio ring exported as WAV.
- B. Workers (`MediaStreamTrackProcessor` → worker; analysis inside the worklet). Smoother UI with many cameras, more plumbing. **The owner wants this as a later improvement.** So the design keeps samplers (browser I/O) separate from detectors (pure), and moving to B replaces only the samplers.
- Dropped: separate pipelines per source kind (breaks the shared interface).

Correction made during design: Chrome's `AnalyserNode` gives snapshots, not continuous samples, so it cannot fill the clip buffer. Audio capture uses the forwarding worklet instead.

### 4.3 Clip format (builder's call: WAV)

P06 accepts `MediaRecorder` WebM blobs, but cutting a rolling 5 s window out of WebM needs header surgery or overlapping recorders. A raw PCM ring (16 kHz mono after downsampling, 5 s ≈ 160 KB as 16-bit WAV) is exact, and `audio/wav` is a Gemini-supported input. **Check:** the plan includes one harness or manual call with a WAV clip through `classifyAudio` to confirm the verifier accepts `audio/wav`.

## 5. Design

### 5.1 Module layout

```
web/src/sources/
  types.ts         LiveSource interface, SourceBinding, LiveSourceStatus
  local.ts         enumerateDevices (+ permission prompt for labels), createLocalSource
  file.ts          createFileSource (looping <video> → captureStream, audio via WebAudio)
  bindings.ts      per-hub localStorage map: sourceId → binding
  manager.ts       SourceManager: Firestore source docs + local bindings → live sources
  index.ts
web/src/triggers/
  motion.ts        pure: frame diff → changed fraction; MotionDetector (threshold + debounce)
  heartbeat.ts     pure: adaptive interval scheduler
  audioLevel.ts    pure: RMS dBFS, adaptive noise floor, spike + sustained detection
  beeps.ts         pure: Goertzel band energy, beep segmentation, T3/T4 pattern matcher
  pcmRing.ts       pure: rolling Float32 ring + downsample + WAV encoder
  frameRing.ts     pure-ish: last N JPEG blobs with timestamps
  videoSampler.ts  browser: hidden <video> + canvas; grey frames + JPEG encode
  audioSampler.ts  browser: AudioContext + worklet (pcm-forwarder.worklet.ts)
  pipeline.ts      wires one LiveSource to samplers + detectors; emits typed events
  index.ts
web/src/triggers/debug/TriggerDebugScreen.tsx   route /debug/triggers (hub only)
```

`App.tsx` gets one route line for the debug view, inside the authenticated layout.

### 5.2 Source interface (`sources/types.ts`)

```ts
export type LiveSourceStatus = "idle" | "starting" | "live" | "needs-input" | "error" | "ended";

export interface LiveSource {
  readonly id: string;          // Firestore source doc id
  readonly name: string;
  readonly room: string;
  readonly kind: SourceKind;    // "local" | "webrtc" | "rtsp" | "file" (P05)
  readonly modalities: ("video" | "audio")[];
  status(): LiveSourceStatus;
  start(): Promise<MediaStream>;   // idempotent; resolves with the live stream
  stop(): void;                    // releases tracks/elements
  onStatus(cb: (s: LiveSourceStatus, err?: string) => void): () => void;
}
```

- P11/P17 implement `LiveSource` and register a factory with the manager: `manager.registerKind("webrtc", factory)`. Nothing in `triggers/` knows the kind.
- A track ending (camera unplugged, peer gone) sets `ended`. The pipeline stops and reports it. Restarting is the manager's job.

### 5.3 Local and file sources

- **Enumerate:** `navigator.mediaDevices.enumerateDevices()`. Labels are empty until permission is granted, so "Scan devices" first calls `getUserMedia({video:true, audio:true})` once, then stops those tracks and enumerates again. It lists `videoinput` and `audioinput`.
- **A local source** binds one `videoDeviceId` and/or one `audioDeviceId` (e.g. "Living room cam" = webcam + built-in mic). Constraints use `deviceId: {exact}` and video at most 1280×720. Audio sets `echoCancellation`, `noiseSuppression` and `autoGainControl` to `false`, because they distort level and beep detection.
- **A file source** plays a hidden `<video loop muted playsInline>`. Video comes from `captureStream()`. Audio goes through `createMediaElementSource` into a `MediaStreamAudioDestinationNode` and is not connected to the speakers. That is reliable even while the element is muted (builder may simplify if `captureStream` audio proves reliable while muted). Input is a picked file (object URL) or a URL. In dev, the debug page offers the bundled clips through the existing harness `/repo/` middleware pattern or Vite static import, builder's call. After a reload, a picked-file source has status `needs-input` until a file is picked again.
- **Bindings** (`bindings.ts`): `localStorage["hearthguard.sourceBindings"]` = `{ [sourceId]: { videoDeviceId?, audioDeviceId?, fileUrl?, fileName? } }`. Bindings are per hub browser. A source doc with no binding on this hub shows as `needs-input` ("not on this device").
- **Manager:** `addLocal({name, room, videoDeviceId?, audioDeviceId?})` and `addFile({name, room, file|url})` save the doc via `saveSource` (kind and modalities derived) and then the binding. It also lists live sources and removes sources (doc and binding). It reloads source docs on start.

### 5.4 Video triggers

- **Sampling:** for each video source, 3 grey frames/s at 160×90 (`drawImage` to a small canvas, luma = 0.299R+0.587G+0.114B). Plus one JPEG per second into the **frame ring** (last 6 s, max 6 frames). JPEG: longest side 640 px, quality 0.8, `image/jpeg`.
- **Motion (pure):** `changedFraction(prev, cur, pixelDelta)` = share of pixels whose luma changed by more than `pixelDelta`. `MotionDetector` fires when `changedFraction ≥ motionFraction` and at least `motionMinGapMs` has passed since its last fire. A lighting change can fire it. That costs at most one Nano check per gap, which is acceptable.
- **Heartbeat (pure):** `HeartbeatScheduler` per source. The interval is `heartbeatActiveSec` when there was motion or a `boost()` (P08 calls it after a rule match) in the last `activeWindowSec`, else `heartbeatQuietSec`. Any emitted candidate (motion or heartbeat) resets the timer. It takes `now` as input, so it is testable without timers.
- **Force heartbeat** (debug button, and `forceHeartbeat()` on the pipeline): emits a `heartbeat` candidate now and resets the timer. It does **not** count as activity (builder-check call).
- **JPEG size:** 640 px longest side, quality 0.8, one size for both the candidate and the ring frames. The P02 spike used 640 px with Nano and got 54/54 valid replies, and P06 confirms with the same frames (builder-check call).
- **Frame candidate:**
  ```ts
  type FrameCandidate = {
    sourceId: string; sourceName: string; room: string;
    reason: "motion" | "heartbeat";
    at: number;                 // ms epoch
    jpeg: Blob;                 // freshly encoded at emit time
    changedFraction: number | null;
    recentFrames(): Blob[];     // up to 5 most recent ring frames, oldest first, incl. this one
  };
  ```

### 5.5 Audio triggers

- **Capture:** `AudioContext` (native rate, usually 48 kHz) → `MediaStreamSource` → `AudioWorkletNode("pcm-forwarder")`. The worklet posts 128-sample blocks, batched to about 20 ms. The main thread downsamples to 16 kHz (box filter or linear, builder's call), pushes into the **PCM ring** (10 s), and runs analysis on 50 ms windows.
- **Level (pure):** RMS in dBFS per window. The noise floor is a slow EMA of window levels that only adapts toward quieter levels quickly and toward louder ones slowly (time constants in the defaults below). The first 3 s are warm-up and never fire.
  - **spike:** level ≥ floor + `spikeDb` and ≥ `minLevelDbfs`.
  - **sustained:** level ≥ floor + `sustainDb` for `sustainSec` (gaps under 300 ms are tolerated, so speech and crying count).
  - One event per `audioMinGapMs` per source. A sustained sound reports once, then again only after the gap.
- **Beeps (pure):** per 50 ms window, Goertzel energy in the 2.7–3.6 kHz band (several bins) relative to total energy. A **beep** is a run of band-dominant windows (ratio ≥ `beepBandRatio`). Patterns:
  - **T3:** 3 beeps of 0.35–0.75 s with 0.35–0.75 s gaps, then a pause of ≥ 1.0 s (or the end of the buffer).
  - **T4:** 4 beeps of 0.05–0.25 s with 0.05–0.25 s gaps, then a pause of ≥ 2 s.
  - A continuous band tone longer than 1.5 s (kettle) is never a beep.
  - The matcher runs over the last 6 s of beep segments whenever an audio event is emitted. If it matches, it also runs once more 1.5 s after the event, so a pattern that completes just after the trigger is still caught; that may update the hint through a follow-up `alarm-pattern` event.
- **Audio event:**
  ```ts
  type AudioTriggerEvent = {
    sourceId: string; sourceName: string; room: string;
    reason: "spike" | "sustained" | "alarm-pattern";
    at: number; levelDbfs: number; floorDbfs: number;
    alarmPattern: "t3" | "t4" | null;
    clip(): Promise<Blob>;   // WAV (audio/wav), window pinned to the event, see below
  };
  ```
  `clip()` is **pinned to the event time** (builder-check call): it covers `[at − 4 s, at + 1 s]` and resolves once the 1 s tail has been captured (immediately if it already has). The PCM ring holds 10 s, so a clip requested up to ~5 s after the event is still complete. After that, `clip()` rejects with `RangeError("clip expired")`. Each event snapshots nothing up front, so there is no memory cost until P08 asks.

### 5.6 Default thresholds (tunable constants in one `defaults.ts`)

| Setting | Default | Reason |
|---|---|---|
| `motionPixelDelta` | 25 / 255 | Above webcam sensor noise in normal light |
| `motionFraction` | 0.02 (2% of pixels) | A cat on a counter at 3 m covers more than this |
| `motionMinGapMs` | 3000 | At most one motion candidate per 3 s per camera |
| `heartbeatQuietSec` / `heartbeatActiveSec` | 30 / 20 | Spec §5.1: about 20–30 s, adaptive |
| `activeWindowSec` | 120 | Matches the unattended window |
| `spikeDb` / `minLevelDbfs` | 18 dB / −45 dBFS | Clear jump over room tone; ignores far whispers |
| `sustainDb` / `sustainSec` | 10 dB / 2 s | Spec §5.1: sustained loud sound over 2 s |
| `audioMinGapMs` | 10000 | One clip per 10 s per mic; P08 caps cloud calls |
| floor EMA time constants | down 2 s, up 30 s | Floor follows quiet fast, ignores bursts |
| `beepBandRatio` | 0.6 | Alarm beeps are near-pure tones in the band |

They are tuned during implementation against `tools/harness/clips/audio/*` (smoke-alarm-real-1/2, smoke-alarm-t3-noisy, microwave-beeps, kettle-whistle, baby-crying-*, room-tone, people-talking). The tuned values and per-clip results go in the item Log.

### 5.6a Hub tab visibility (builder-check call)

The supported mode for P07 is **the hub tab visible** (the demo runs that way, and the hub is a dedicated laptop). A hidden tab is best effort. Chrome throttles timers to about 1/s there, so motion sampling slows, while the audio worklet keeps running. The pipeline reports `stats().throttled = document.hidden`, and the debug view shows a banner "Hub tab hidden: video checks slow down". Surviving a hidden tab properly is part of the later workers improvement (§4.2 B). No keep-alive tricks now.

### 5.7 Pipeline (`triggers/pipeline.ts`)

`startPipeline(source: LiveSource, opts?) → { stop(), on(type, cb), boost(), stats() }`. Event types: `frame-candidate`, `audio-event`, `motion-score` (every sample, for the debug view), `level` (every window, for the debug view), `status`. It starts video and/or audio samplers from the source's modalities. It is the only place where samplers and detectors meet.

### 5.8 Debug view (`/debug/triggers`)

A plain page for the owner and for verifying Done-when:
- **Devices:** "Scan devices" lists cameras and mics. "Add source" takes a name, a room, a camera and/or mic, or a file.
- **Per live source:** a video preview with the grey-frame motion score as a live number and bar; a scrolling log of candidates (reason, changed fraction, JPEG thumbnail, number of recent frames); an audio level meter with the floor; a log of audio events with pattern badges and a "play clip" button (5 s WAV).
- "Force heartbeat now" button. "Remove source".

```
Kitchen cam · Kitchen · live        [stop] [remove]
┌ preview ┐  motion 0.031 ███░░  heartbeat in 17 s
└─────────┘  11:02:14 motion 0.04  [thumb] 5 frames
             11:01:50 heartbeat    [thumb] 5 frames
Laptop mic · Living room · live
  level -38 dBFS  floor -61  ████████░░
  11:03:02 sustained  T3  [▶ clip]
```

### 5.9 Tests

- **Pure detectors (vitest, jsdom):** motion on synthetic luma arrays (noise below threshold, moving block above, debounce); heartbeat schedule with fake clock (quiet/active/boost/reset); level spike/sustained/gap tolerance/warm-up on synthetic sine and noise PCM; beeps on synthetic T3, T4, a continuous tone and an irregular beep train; PCM ring wraparound, downsampling and the WAV header (RIFF, 16 kHz, mono, 16-bit, correct sizes); frame ring order and cap; bindings round trip with a fake storage.
- **Real clips:** a test helper decodes harness clips with `ffmpeg` (present on the dev machine) to 16 kHz mono f32 into a gitignored cache, then runs the level + beep path. Expectations (builder-check call):
  - **Hard assertions:** smoke-alarm-real-1/2 and smoke-alarm-t3-noisy → T3 hint (a T3 detector that misses real alarms is useless). kettle-whistle → no hint. room-tone → no event. baby-crying-* → a sustained event. Tuning may move the T3 windows only within the NFPA 72 T3 timing (0.5 s on, 0.5 s off, ×3, then 1.5 s off) plus or minus measured tolerance. Never widen them past what the real clips show.
  - **Recorded observation, not asserted:** microwave-beeps. If it matches T3, record that in the Log rather than over-fit. If `ffmpeg` is missing, these tests skip with a message.
- **Manager:** add/list/remove against a fake repo and fake media devices.
- **Household access:** the debug screen gets `db` from `web/src/firebase/app.ts` and the household from the existing `useHousehold(user)` hook (with the signed-in user from `auth/AuthProvider`). No layout change is needed (builder-check call).
- **Emulator check (Done-when evidence):** add a camera, a mic and a file source in the debug view against the emulators, reload, and see that they are listed again and come back live (the file one as `needs-input`). Record this in the Log.
- **Manual (Done-when):** the debug view on the laptop webcam shows motion candidates when waving, heartbeat at about 30 s, audio events on a clap, and a T3 hint when a smoke-alarm clip plays from a phone speaker. Record what was observed in the Log.

## 6. Left to the builder (marked as calls)

- Downsampling method, Goertzel bin choice, exact window sizes.
- How the debug page offers bundled clips in dev.
- Whether `captureStream()` audio works while muted (would remove the WebAudio path for file sources).
- Exact React structure of the debug page (plain, unstyled is fine; P15 polishes).
- Threshold values after tuning against the harness clips (record them).
