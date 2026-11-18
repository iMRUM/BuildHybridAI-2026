# P07 Sources and Triggers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn hub cameras, mics and looping video files into named, room-tagged live sources, and add plain-signal-processing triggers (motion, adaptive heartbeat, loudness, smoke-alarm beep-pattern hint) that emit frame candidates and audio events with clips.

**Architecture:** Every source is a `LiveSource` that yields a `MediaStream`. Browser-only samplers (`videoSampler`, `audioSampler` + forwarding worklet) feed numbers into a pure per-source `TriggerEngine` built from pure detectors. `pipeline.ts` is the only place samplers and the engine meet, so moving samplers into workers later replaces only the samplers.

**Tech Stack:** TypeScript, React 19, Vite 8, Vitest 5 (jsdom), Firebase JS SDK 13 (Firestore emulator), Web Audio `AudioWorklet`, `ffmpeg` for test fixtures.

**Spec:** `docs/superpowers/specs/2026-11-18-p07-sources-and-triggers-design.md`

**Chain instructions:**
- You are already in this item's isolated worktree (`.worktrees/P07`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P07` first, which closes the item and then finishes the branch.

## Global Constraints

- No ML outside Firebase AI Logic: triggers are only signal processing. No new npm dependencies.
- Code lives in `web/src/sources/`, `web/src/triggers/`. The only other change is one route in `web/src/App.tsx`. Do not change `firestore.rules`.
- No network I/O except saving source docs through `web/src/rules/sourcesRepo.ts`.
- Detectors are pure (numbers or `Float32Array`/`Uint8Array` in, results out, `now` passed in). No DOM, no timers.
- The beep hint never suppresses an event.
- Household id is the signed-in user's uid (`households/{uid}`); `db` comes from `web/src/firebase/app.ts`.
- Tests: co-located `*.test.ts(x)`, run with `npm --prefix web test`. Typecheck with `npm --prefix web run build`.
- UI text in English.

## Review Focus

1. **A camera or mic is unplugged or permission is revoked mid-run.** The track `ended` → the source reports `ended` and the pipeline stops cleanly without throwing in a timer loop. Test in Task 9 (pipeline with a fake track that ends).
2. **A source doc exists in Firestore but has no binding on this hub** (added on another laptop, or a file source after reload). It is listed as `needs-input` and never calls `getUserMedia`. Test in Task 8.
3. **`clip()` is requested late or before the tail exists.** It resolves after the 1 s tail, and rejects with `RangeError("clip expired")` once the window has left the 10 s ring. Test in Task 3 and Task 9.
4. **Silence, then a sound at startup.** The 3 s warm-up and floor seeding never fire on the first loud window, and a constant loud environment (fan) stops firing after the floor adapts. Test in Task 4.
5. **Black, frozen or same-sized frames from a paused/ended video file.** No motion candidates. Heartbeat still fires, and the loop restarts. Test in Task 1 (identical frames → 0) and Task 7 (file source sets `loop`).

---

### Task 1: Defaults and motion detector

**Files:**
- Create: `web/src/triggers/defaults.ts`, `web/src/triggers/motion.ts`
- Test: `web/src/triggers/motion.test.ts`

**Interfaces:**
- Produces:
  - `TRIGGER_DEFAULTS` (readonly object) with keys and values exactly: `motionPixelDelta: 25`, `motionFraction: 0.02`, `motionMinGapMs: 3000`, `heartbeatQuietSec: 30`, `heartbeatActiveSec: 20`, `activeWindowSec: 120`, `spikeDb: 18`, `minLevelDbfs: -45`, `sustainDb: 10`, `sustainSec: 2`, `sustainGapToleranceMs: 300`, `audioMinGapMs: 10000`, `floorDownTauSec: 2`, `floorUpTauSec: 30`, `warmupSec: 3`, `beepBandRatio: 0.6`, `greyWidth: 160`, `greyHeight: 90`, `greyFps: 3`, `jpegMaxSide: 640`, `jpegQuality: 0.8`, `frameRingMax: 6`, `frameRingSec: 6`, `recentFramesMax: 5`, `pcmRate: 16000`, `pcmRingSec: 10`, `analysisWindowMs: 50`, `clipBeforeMs: 4000`, `clipAfterMs: 1000`. Export `type TriggerConfig = typeof TRIGGER_DEFAULTS` (widened to `number` fields).
  - `toLuma(rgba: Uint8ClampedArray): Uint8Array` (0.299R + 0.587G + 0.114B, rounded).
  - `changedFraction(prev: Uint8Array, cur: Uint8Array, pixelDelta: number): number`. Throws `RangeError` on length mismatch.
  - `class MotionDetector { constructor(cfg?: Pick<TriggerConfig,"motionPixelDelta"|"motionFraction"|"motionMinGapMs">); push(luma: Uint8Array, at: number): { fraction: number; fired: boolean }; reset(): void }`. The first push returns `{fraction: 0, fired: false}`. A size change resets the previous frame (no throw).

- [ ] **Step 1: Write failing tests** in `motion.test.ts`:
  - `toLuma` of one pure-red pixel `[255,0,0,255]` → `[76]`.
  - `changedFraction` on identical arrays → `0`. Noise of ±10 on every pixel with delta 25 → `0`. A 40×30 block changed by 100 in a 160×90 frame → `1200/14400` (≈0.0833).
  - `MotionDetector`: first push → `fired:false`. Block move at t=1000 → `fired:true`. Another block move at t=2000 → `fired:false` (gap 3000). At t=4001 → `fired:true`. Identical frames → `fraction 0`. A frame of a different length → no throw, `fired:false`.
- [ ] **Step 2: Run** `npm --prefix web test -- src/triggers/motion.test.ts`. Expect FAIL (module not found).
- [ ] **Step 3: Implement** `defaults.ts` and `motion.ts` as specified.
- [ ] **Step 4: Run the same command.** Expect PASS.
- [ ] **Step 5: Commit** `feat(triggers): motion detector and defaults`.

### Task 2: Adaptive heartbeat

**Files:**
- Create: `web/src/triggers/heartbeat.ts`
- Test: `web/src/triggers/heartbeat.test.ts`

**Interfaces:**
- Consumes: `TRIGGER_DEFAULTS` (Task 1).
- Produces: `class HeartbeatScheduler { constructor(startAt: number, cfg?: Pick<TriggerConfig,"heartbeatQuietSec"|"heartbeatActiveSec"|"activeWindowSec">); noteActivity(at: number): void /* motion or boost */; noteEmitted(at: number): void /* any candidate resets the timer */; due(at: number): boolean; nextDueAt(at: number): number }`. Interval = active when the last activity is within `activeWindowSec` of `at`, else quiet. Measured from the last emit (or `startAt`).

- [ ] **Step 1: Write failing tests:** start 0, no activity → `due(29_999)` false, `due(30_000)` true. `noteEmitted(30_000)` → next due 60_000. `noteActivity(35_000)` → `nextDueAt(35_000)` = 50_000. Activity at 0, emit at 0, `at` = 200_000 → interval back to 30 s (`nextDueAt(200_000)` = 30_000 → `due` true). Force heartbeat = `noteEmitted` only and does not change the interval (assert `nextDueAt` uses 30 s with no activity).
- [ ] **Step 2: Run** `npm --prefix web test -- src/triggers/heartbeat.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(triggers): adaptive heartbeat scheduler`.

### Task 3: PCM ring, downsampling and WAV

**Files:**
- Create: `web/src/triggers/pcmRing.ts`
- Test: `web/src/triggers/pcmRing.test.ts`

**Interfaces:**
- Produces:
  - `downsample(input: Float32Array, fromRate: number, toRate: number, carry?: DownsampleState): { out: Float32Array; state: DownsampleState }`. Streaming, so chunk boundaries do not drop or duplicate samples. Averaging (box) decimation; non-integer ratios allowed (48000→16000, 44100→16000).
  - `class PcmRing { constructor(rate: number, seconds: number); push(samples: Float32Array, endAt: number): void /* endAt = ms time of the last sample */; readonly latestAt: number | null; window(startAt: number, endAt: number): Float32Array | null /* null if startAt is older than the ring holds */ }`.
  - `encodeWav(samples: Float32Array, rate: number): Blob`. 16-bit PCM mono, `type: "audio/wav"`, clamped to [-1, 1].

- [ ] **Step 1: Write failing tests:**
  - `downsample` 48000→16000 of 4800 samples of a constant 0.5 in chunks of 128 → total length 1600 (±1), all ≈0.5.
  - The ring (rate 16000, 10 s) pushes 12 s of a ramp. `window` of the last 5 s has length 80000 and the right ramp values at both ends. `window` starting 11 s before `latestAt` → `null`.
  - `encodeWav` of 16000 samples: blob size 44 + 32000. Header bytes `RIFF`, `WAVE`, `fmt `, sample rate 16000 at offset 24, channels 1 at offset 22, bits 16 at offset 34, data size 32000 at offset 40. Sample 1.5 is clamped to 32767.
- [ ] **Step 2: Run** `npm --prefix web test -- src/triggers/pcmRing.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement.** Read blob bytes in tests with `new Uint8Array(await blob.arrayBuffer())`.
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(triggers): pcm ring, downsampling and wav encoder`.

### Task 4: Audio level detector

**Files:**
- Create: `web/src/triggers/audioLevel.ts`
- Test: `web/src/triggers/audioLevel.test.ts`

**Interfaces:**
- Consumes: `TRIGGER_DEFAULTS`.
- Produces:
  - `rmsDbfs(window: Float32Array): number` (−120 floor for silence).
  - `class LevelDetector { constructor(startAt: number, cfg?: Partial<TriggerConfig>); push(window: Float32Array, at: number): LevelResult }`
  - `type LevelResult = { levelDbfs: number; floorDbfs: number; fired: "spike" | "sustained" | null }`.
  - Floor: an asymmetric EMA per window (tau 2 s down, 30 s up), seeded from the first window. No firing before `startAt + warmupSec`. Spike: level ≥ floor + 18 and ≥ −45. Sustained: level ≥ floor + 10 continuously for 2 s, with dips shorter than 300 ms tolerated. After any fire, nothing for `audioMinGapMs`. A sustained run fires once per run (it must drop below and rise again, or exceed the gap, to fire again).

- [ ] **Step 1: Write failing tests** with 50 ms windows at 16 kHz: a sine at amplitude A has dBFS = 20·log10(A/√2).
  - `rmsDbfs` of a sine at amp 1 → ≈ −3.01. Zeros → −120.
  - Room tone (noise amp 0.002) for 5 s, then a 100 ms burst at amp 0.5 → `spike` on the burst window.
  - A burst during the first 3 s → no fire.
  - Room tone, then a 3 s tone at amp 0.05 → `sustained` at about 2 s in (between 1.9 and 2.2 s).
  - The same tone with a 200 ms dip at 1 s → still `sustained`. With a 500 ms dip → it does not fire by 2.2 s.
  - Two spikes 5 s apart → one fire. 11 s apart → two.
  - A constant loud fan (noise amp 0.05) for 120 s after warm-up → at most 1 fire in total (the floor adapts).
- [ ] **Step 2: Run** `npm --prefix web test -- src/triggers/audioLevel.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(triggers): audio level detector`.

### Task 5: Beep-pattern detector (synthetic)

**Files:**
- Create: `web/src/triggers/beeps.ts`, `web/src/triggers/testSignals.ts` (test-only helpers: `tone`, `noise`, `concat`, `silence`)
- Test: `web/src/triggers/beeps.test.ts`

**Interfaces:**
- Consumes: `TRIGGER_DEFAULTS`.
- Produces:
  - `bandRatio(window: Float32Array, rate: number): number`: Goertzel energy summed over bins 2.7–3.6 kHz (100 Hz steps), divided by total energy (Parseval: `sum(x²)·N/2`), clamped to [0, 1].
  - `class BeepTracker { push(window: Float32Array, at: number, windowMs: number, rate: number): void; segments(sinceAt: number): BeepSegment[]; }` with `type BeepSegment = { start: number; end: number }`. A beep is a run of windows with ratio ≥ `beepBandRatio` that has some energy (rms > −60 dBFS). Runs longer than 1500 ms are dropped (continuous tone). Keeps 10 s.
  - `matchAlarmPattern(segs: BeepSegment[], nowAt: number): "t3" | "t4" | null`. T3: 3 consecutive beeps 350–750 ms long, gaps 350–750 ms, followed by ≥ 1000 ms of no beep (or `nowAt` ≥ last end + 1000). T4: 4 beeps of 50–250 ms, gaps 50–250 ms, followed by ≥ 2000 ms quiet. Any window in the list may match.

- [ ] **Step 1: Write failing tests:**
  - `bandRatio` of a 3100 Hz tone (50 ms, 16 kHz) > 0.8. A 1000 Hz tone < 0.1. White noise < 0.3.
  - Synthetic T3 (3100 Hz, 0.5 s on / 0.5 s off ×3, 1.5 s off) over room noise amp 0.002 → `"t3"`.
  - T4 (3100 Hz, 0.1/0.1 ×4, 5 s off) → `"t4"`.
  - A continuous 3100 Hz tone for 4 s (kettle) → `null`.
  - An irregular train (beeps of 0.2, 1.0, 0.5 s with gaps of 0.3 and 1.2 s) → `null`.
  - Two beeps only → `null`.
  - T3 at 2000 Hz (outside the band) → `null`.
- [ ] **Step 2: Run** `npm --prefix web test -- src/triggers/beeps.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(triggers): smoke and co alarm beep pattern hint`.

### Task 6: Trigger engine and real-clip tuning

**Files:**
- Create: `web/src/triggers/engine.ts`, `web/src/triggers/clipFixtures.ts` (test-only ffmpeg decoder)
- Test: `web/src/triggers/engine.test.ts`, `web/src/triggers/realClips.test.ts`
- Modify: `.gitignore` (add `web/.cache/`)

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces:
  - `class TriggerEngine { constructor(startAt: number, cfg?: Partial<TriggerConfig>) }`
  - Video: `pushGrey(luma: Uint8Array, at: number): { fraction: number; candidate: "motion" | "heartbeat" | null }`. Motion takes priority. Either one calls `heartbeat.noteEmitted`, and motion also calls `noteActivity`. `forceHeartbeat(at): "heartbeat"` → `noteEmitted` only. `boost(at)` → `noteActivity`. `heartbeatInSec(at): number`.
  - Audio: `pushPcm(samples16k: Float32Array, endAt: number): AudioEngineEvent[]`. Splits into 50 ms windows (with carry across calls), feeds the ring, `LevelDetector` and `BeepTracker`.
    - On a level fire it emits `{reason, at, levelDbfs, floorDbfs, alarmPattern: match(segments since at−6000, at)}`.
    - If `alarmPattern` is null, it re-checks once at `at + 1500` and emits `{reason: "alarm-pattern", at: <the original at>, …, alarmPattern}` only if it now matches.
    - It also emits `{reason: "alarm-pattern"}` on its own when a pattern completes with no level fire in the last 10 s. This covers the case of an alarm that is not loud relative to the floor.
  - `lastLevel(): LevelResult | null`.
  - `clip(at: number): Promise<Blob>`. Window `[at − 4000, at + 1000]`. Resolves when `ring.latestAt ≥ at + 1000` (checked on each `pushPcm`). Rejects `RangeError("clip expired")` if `ring.window` returns null.
  - `type AudioEngineEvent = { reason: "spike" | "sustained" | "alarm-pattern"; at: number; levelDbfs: number; floorDbfs: number; alarmPattern: "t3" | "t4" | null }`.
  - `decodeClip(path: string): Float32Array | null` (test helper). Runs `ffmpeg -i <path> -ac 1 -ar 16000 -f f32le -`, caches under `web/.cache/clips/`, and returns `null` when ffmpeg is missing.

- [ ] **Step 1: Write failing `engine.test.ts`:**
  - Grey frames: a block move → `motion`. No change for 30 s at 3 fps → exactly one `heartbeat`. A forced heartbeat resets the next one to 30 s later.
  - Synthetic T3 after 4 s of room tone, pushed in 20 ms chunks → events include `alarmPattern: "t3"` (either on the level event or a follow-up `alarm-pattern`).
  - `clip(at)` called right after the event resolves only after 1 s more is pushed. The blob is a WAV of 5 s (44 + 160000 bytes). `clip()` for an event 11 s old rejects with `RangeError`.
- [ ] **Step 2: Run** `npm --prefix web test -- src/triggers/engine.test.ts`. Expect FAIL. **Step 3: Implement** the engine. **Step 4: Run.** Expect PASS. **Commit** `feat(triggers): per-source trigger engine`.
- [ ] **Step 5: Write `realClips.test.ts`.** Clips are in `tools/harness/clips/audio/`; paths are resolved from `import.meta.url`. Prepend 4 s of zeros plus noise amp 0.001 so warm-up passes. Use `describe.skipIf(!ffmpeg)`.
  - Hard: `smoke-alarm-real-1.mp3`, `smoke-alarm-real-2.mp3` and `smoke-alarm-t3-noisy.mp3` each yield ≥ 1 event with `alarmPattern === "t3"`. `kettle-whistle.mp3` yields no event with a pattern. `room-tone.mp3` yields no events. `baby-crying-2.mp3`, `baby-crying-3.mp3` and `baby-crying-far.mp3` each yield ≥ 1 `sustained` (if `baby-crying-far` is too quiet, it may yield a spike instead; then assert ≥ 1 event).
  - Observation: `microwave-beeps.mp3` → `console.info` of the patterns found. No assertion.
- [ ] **Step 6: Run** `npm --prefix web test -- src/triggers/realClips.test.ts`. If a hard case fails, inspect the beep segments (log them) and tune only:
  - the band edges (± 200 Hz)
  - `beepBandRatio` (0.4–0.8)
  - the T3 timing, within NFPA 72 (0.5 s on/off, 1.5 s pause) ± what the real clips show

  Do not widen past the clips. Keep the Task 5 tests passing. Record the final values and per-clip results (including microwave) in a comment at the top of `defaults.ts`.
- [ ] **Step 7: Run** `npm --prefix web test`. Expect all PASS. **Commit** `test(triggers): real-clip checks and tuned thresholds`.

### Task 7: Source types, bindings, frame ring, local and file sources

**Files:**
- Create: `web/src/sources/types.ts`, `web/src/sources/bindings.ts`, `web/src/sources/local.ts`, `web/src/sources/file.ts`, `web/src/triggers/frameRing.ts`
- Test: `web/src/sources/bindings.test.ts`, `web/src/sources/local.test.ts`, `web/src/triggers/frameRing.test.ts`

**Interfaces:**
- Consumes: `Source`, `SourceKind` from `web/src/rules/model.ts`.
- Produces:
  - `types.ts`: the `LiveSource` interface and `LiveSourceStatus` exactly as in spec §5.2. Also `type LiveSourceFactory = (doc: Source, binding: SourceBinding | undefined) => LiveSource` and `type SourceBinding = { videoDeviceId?: string; audioDeviceId?: string; fileUrl?: string; fileName?: string }`.
  - `bindings.ts`: key `"hearthguard.sourceBindings"`. `loadBindings(storage?): Record<string, SourceBinding>`, `saveBinding(id, b, storage?)` and `removeBinding(id, storage?)`. Corrupt JSON → `{}`. Storage errors are swallowed (same pattern as `web/src/modes.ts`).
  - `local.ts`:
    - `scanDevices(md?: MediaDevices): Promise<{ cameras: DeviceOption[]; mics: DeviceOption[] }>` with `type DeviceOption = { deviceId: string; label: string }`. If any label is empty, it calls `getUserMedia({video:true,audio:true})` once (falling back to audio-only or video-only on error), stops those tracks and enumerates again. Empty labels become `Camera 1` / `Mic 1`.
    - `createLocalSource(doc, binding, md?): LiveSource`. With no device ids in the binding → status `needs-input`, and `start()` rejects with `Error("not on this device")`. Video uses `{deviceId:{exact}, width:{max:1280}, height:{max:720}}`. Audio uses `{deviceId:{exact}, echoCancellation:false, noiseSuppression:false, autoGainControl:false}`. Any track `ended` → status `ended`.
  - `file.ts`: `createFileSource(doc, binding): LiveSource`. With no `fileUrl` → `needs-input`. A hidden `<video loop muted playsInline>` (appended to `document.body`, `display:none`) is started with `play()`. Video comes from `captureStream()`. Audio comes from `AudioContext.createMediaElementSource` → `createMediaStreamDestination`, not connected to `destination`. `stop()` pauses, removes the element and closes the context. Also `setFileSourceInput(id, file: File)` registers an object URL in an in-memory map, which `createFileSource` checks before `binding.fileUrl`.
  - `frameRing.ts`: `class FrameRing { constructor(max = 6, maxAgeMs = 6000); push(jpeg: Blob, at: number): void; recent(n: number, upToAt?: number): Blob[] /* oldest first */ }`.

- [ ] **Step 1: Write failing tests:**
  - bindings: a round trip with a fake `Storage`; corrupt JSON → `{}`; a throwing storage → no throw.
  - local (fake `MediaDevices` object):
    - Labels empty → `getUserMedia` is called once, and the second enumerate's labels are returned.
    - Labels present → `getUserMedia` is never called.
    - `createLocalSource` with an empty binding → `status() === "needs-input"`, `start()` rejects, and `getUserMedia` is not called.
    - With both ids → constraints match exactly as above.
    - A fake track dispatching `ended` → status `ended`.
  - frameRing: push 8 → keeps 6. `recent(5)` returns the 5 newest, oldest first. Frames older than 6 s are dropped on push.
- [ ] **Step 2: Run** `npm --prefix web test -- src/sources src/triggers/frameRing.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement** all five files. `file.ts` has no unit test (jsdom has no media). It is verified in Task 11.
- [ ] **Step 4: Run.** Expect PASS. Also run `npm --prefix web run build`. Expect no type errors.
- [ ] **Step 5: Commit** `feat(sources): live source interface, local and file sources`.

### Task 8: Source manager

**Files:**
- Create: `web/src/sources/manager.ts`, `web/src/sources/index.ts`
- Test: `web/src/sources/manager.test.ts`

**Interfaces:**
- Consumes: `listSources`, `saveSource`, `deleteSource` from `sourcesRepo.ts`; Task 7.
- Produces:
  - `type SourcesRepo = { list(): Promise<Source[]>; save(s: Omit<Source,"id"> & {id?: string}): Promise<string>; remove(id: string): Promise<void> }`
  - `firestoreSourcesRepo(db: Firestore, hid: string): SourcesRepo`
  - `class SourceManager { constructor(repo: SourcesRepo, opts?: { storage?: Storage; factories?: Partial<Record<SourceKind, LiveSourceFactory>> }) }` with:
    - `registerKind(kind, factory): void`
    - `load(): Promise<LiveSource[]>`: docs plus bindings → sources. A kind with no factory → a placeholder `LiveSource` with status `needs-input`.
    - `addLocal(input: { name: string; room: string; videoDeviceId?: string; audioDeviceId?: string }): Promise<LiveSource>`: `kind "local"`; modalities from the ids given (at least one required, else throws `Error("pick a camera or a mic")`).
    - `addFile(input: { name: string; room: string; file?: File; url?: string }): Promise<LiveSource>`: `kind "file"`, modalities `["video","audio"]`.
    - `remove(id): Promise<void>`: stops the source, deletes the doc and the binding.
    - `list(): LiveSource[]`
  - Default factories: `local` → `createLocalSource`, `file` → `createFileSource`.

- [ ] **Step 1: Write failing tests** with an in-memory repo and fake storage:
  - `addLocal` with a camera only saves `{kind:"local", modalities:["video"]}` and a binding `{videoDeviceId}`.
  - `addLocal` with neither id throws.
  - `load()` with a doc and no binding → a source with status `needs-input`. A `webrtc` doc with no factory registered → `needs-input`. After `registerKind("webrtc", f)`, `load()` uses `f`.
  - `remove` calls `stop()`, `repo.remove` and clears the binding.
- [ ] **Step 2: Run** `npm --prefix web test -- src/sources/manager.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** `feat(sources): source manager`.

### Task 9: Samplers and pipeline

**Files:**
- Create: `web/src/triggers/videoSampler.ts`, `web/src/triggers/audioSampler.ts`, `web/src/triggers/pcm-forwarder.worklet.ts`, `web/src/triggers/pipeline.ts`, `web/src/triggers/index.ts`
- Test: `web/src/triggers/pipeline.test.ts`

**Interfaces:**
- Consumes: `TriggerEngine` (Task 6), `FrameRing` (Task 7), `LiveSource` (Task 7).
- Produces:
  - `type VideoSampler = { onGrey(cb: (luma: Uint8Array, at: number) => void): void; encodeJpeg(): Promise<Blob>; stop(): void }`.
  - `startVideoSampler(stream: MediaStream, cfg): VideoSampler`. A hidden `<video muted playsInline>`. A `setInterval` at 1000/`greyFps` draws to a 160×90 canvas → `toLuma`. `encodeJpeg` draws to a canvas whose longest side is 640 and calls `canvas.toBlob("image/jpeg", 0.8)`. It skips while `video.readyState < 2`.
  - `type AudioSampler = { onPcm(cb: (samples16k: Float32Array, endAt: number) => void): void; stop(): void }`.
  - `startAudioSampler(stream): Promise<AudioSampler>`. Loads the worklet via `new URL("./pcm-forwarder.worklet.ts", import.meta.url)` with `audioWorklet.addModule`. The worklet posts copies of channel 0, batched to about 20 ms. The main thread runs `downsample` to 16 kHz. `endAt = Date.now()` on receipt.
  - `type PipelineEvents = { "frame-candidate": FrameCandidate; "audio-event": AudioTriggerEvent; "motion-score": { fraction: number; at: number; heartbeatInSec: number }; "level": { levelDbfs: number; floorDbfs: number; at: number }; "status": { status: LiveSourceStatus; error?: string } }`
  - `FrameCandidate` and `AudioTriggerEvent` are exactly as in spec §5.4/§5.5, with `clip(): Promise<Blob>`.
  - `startPipeline(source: LiveSource, opts?: { config?: Partial<TriggerConfig>; samplers?: { video?: (s: MediaStream) => VideoSampler; audio?: (s: MediaStream) => Promise<AudioSampler> }; now?: () => number }): Promise<Pipeline>` with `Pipeline = { on<K extends keyof PipelineEvents>(type: K, cb: (e: PipelineEvents[K]) => void): () => void; boost(): void; forceHeartbeat(): Promise<void>; stats(): { candidates: number; audioEvents: number; throttled: boolean }; stop(): void }`.
    - The ring gets one JPEG per second (every `greyFps`-th grey frame).
    - On a candidate it encodes a fresh JPEG, pushes it to the ring, and emits with `recentFrames = () => ring.recent(5, at)`.
    - On source status `ended`, it stops samplers and emits `status`.
    - `throttled = document.hidden`.
- [ ] **Step 1: Write failing `pipeline.test.ts`** with a fake `LiveSource` (resolves a dummy object as the stream), fake samplers that expose `emitGrey` / `emitPcm`, and an injected `now`:
  - A block move → a `frame-candidate` with `reason "motion"`, a jpeg blob from the fake encoder, and `recentFrames().length ≥ 1`.
  - Synthetic T3 pcm → an `audio-event` with `alarmPattern "t3"`. Its `clip()` resolves to a `audio/wav` blob after 1 s more pcm.
  - `forceHeartbeat()` → a `heartbeat` candidate.
  - Source status `ended` → samplers' `stop` is called, and a `status` event is emitted with no throw.
  - `stop()` → no further events after more fake input.
- [ ] **Step 2: Run** `npm --prefix web test -- src/triggers/pipeline.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement** the samplers, the worklet and the pipeline. The worklet file uses `registerProcessor("pcm-forwarder", …)`. Add `/// <reference lib="webworker" />` or declare the minimal `AudioWorkletProcessor` globals locally so `tsc` passes.
- [ ] **Step 4: Run** the test, then `npm --prefix web run build`. Expect PASS, a clean build, and the worklet emitted as an asset.
- [ ] **Step 5: Commit** `feat(triggers): samplers and per-source pipeline`.

### Task 10: Debug view

**Files:**
- Create: `web/src/triggers/debug/TriggerDebugScreen.tsx`
- Modify: `web/src/App.tsx` (add `<Route path="debug/triggers" element={<TriggerDebugScreen />} />` inside the authenticated layout)
- Test: `web/src/triggers/debug/TriggerDebugScreen.test.tsx`

**Interfaces:**
- Consumes: `useAuth`, `useHousehold`, `db`, `SourceManager`, `firestoreSourcesRepo`, `scanDevices`, `startPipeline`, `setFileSourceInput`.
- Produces: `TriggerDebugScreen({ manager?: SourceManager; scan?: typeof scanDevices; start?: typeof startPipeline })`. The props are injectable for tests.
- Content (spec §5.8):
  - "Scan devices", and an add form (name, room, camera select, mic select, file input or URL).
  - A card per source: name · room · status, Start/Stop/Remove, a preview `<video>`, a motion score with a bar and "heartbeat in N s", and "Force heartbeat".
  - A candidate log (time, reason, fraction, thumbnail via object URL, "N frames"), an audio level meter with the floor, and an audio log (time, reason, `T3`/`T4` badge, "Play clip" → `new Audio(URL.createObjectURL(await e.clip()))`).
  - A banner "Hub tab hidden: video checks slow down" when `document.hidden`.
  - Logs keep the last 20 entries, and object URLs are revoked when they drop out.

- [ ] **Step 1: Write failing test** with a fake manager (one live source), a fake scan and a fake `start` that returns a controllable pipeline:
  - Renders the source name and room.
  - "Scan devices" lists the fake camera label.
  - Firing a fake `frame-candidate` shows a `motion` log row. A fake `audio-event` with `t3` shows a `T3` badge.
  - The add form with a name, a room and a camera calls `manager.addLocal` with those values.
- [ ] **Step 2: Run** `npm --prefix web test -- src/triggers/debug`. Expect FAIL.
- [ ] **Step 3: Implement** the screen and the route.
- [ ] **Step 4: Run** `npm --prefix web test` and `npm --prefix web run build`. Expect everything passing and a clean build.
- [ ] **Step 5: Commit** `feat(triggers): debug view at /debug/triggers`.

### Task 11: Live verification (Done-when evidence)

**Files:**
- Modify: `web/src/triggers/README.md` (create: usage for P08/P09/P11/P17, the event shapes, thresholds, the hidden-tab limit)

- [ ] **Step 1:** Start the emulators and dev server: `npx -y firebase-tools@latest emulators:start --only auth,firestore --project hearthguard-2026` (background) and `npm --prefix web run dev` (background).
- [ ] **Step 2:** In Chrome (`claude-in-chrome`), open `/debug/triggers`, sign in, and click "Scan devices". Add "Laptop cam" (room Living room, webcam + mic) and "Fire clip" (room Kitchen, file `assets/demo/fire-unattended.mp4` picked or via URL). Expect both to go `live`; the file loops.
- [ ] **Step 3:** Waving at the webcam produces a `motion` candidate with a thumbnail. Waiting about 30 s with no motion produces one `heartbeat`. A clap produces a `spike`. Play `smoke-alarm-real-1.mp3` from a phone or speaker: a `T3` badge is expected (record if not). "Play clip" plays about 5 s.
- [ ] **Step 4:** Reload. Both sources are listed again: the camera goes live after Start, and the file shows `needs-input` until a file is picked (a URL-based one stays live).
- [ ] **Step 5:** WAV acceptance: run the cloud verifier once on a WAV clip. Either use the harness page (`npm --prefix web run harness`) with a WAV made by `ffmpeg -i tools/harness/clips/audio/smoke-alarm-real-1.mp3 -ac 1 -ar 16000 /tmp/…wav`, or call `classifyAudio` from the debug page console. Expect `ok: true`. If the App Check debug token blocks this run, record it as "not verified" in the Log; do not fake it.
- [ ] **Step 6:** Write `web/src/triggers/README.md`. Note what was observed for the Log. **Commit** `docs(triggers): readme and live verification notes`.
