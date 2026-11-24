# Sources and triggers (`web/src/sources`, `web/src/triggers`)

P07. Turns hub cameras, mics and looping video files into named, room-tagged live sources, and runs cheap non-AI triggers on them. Design: `docs/superpowers/specs/2026-11-18-p07-sources-and-triggers-design.md`.

## Use from the router (P08) and the dashboard (P09)

```ts
import { db } from "../firebase/app";
import { SourceManager, firestoreSourcesRepo } from "../sources";
import { startPipeline } from "../triggers";

const manager = new SourceManager(firestoreSourcesRepo(db, user.uid)); // households/{uid}
for (const source of await manager.load()) {
  if (source.status() === "needs-input") continue; // not bound on this hub, or file must be picked again
  const p = await startPipeline(source);
  p.on("frame-candidate", (c) => {
    // c.jpeg: fresh 640 px JPEG for the on-device check (one per candidate).
    // c.recentFrames(): up to 5 JPEGs, oldest first, for cloud confirmation (P06 wants 3–5).
    // After a rule match: p.boost() — heartbeat runs every 20 s instead of 30 s for 2 min.
  });
  p.on("audio-event", async (e) => {
    // e.reason: "spike" | "sustained" | "alarm-pattern" | "heartbeat"; e.alarmPattern: "t3" | "t4" | null.
    // "heartbeat" (P77): no audio event for audioHeartbeatSec (600) and the mic is not silent;
    // e.clip() is the loudest 5 s of the ring, resolved at once. The router asks only custom audio rules.
    // The hint never suppresses anything: P08 may use it to reject cloud smoke-alarm
    // matches that come without a T3 (microwave beeps, kettles).
    const wav = await e.clip(); // audio/wav, 16 kHz mono, [at − 2 s, at + 3 s]
    // classifyAudio({ clip: wav, ... }) — P06 verifier.
  });
  p.on("status", (s) => s.status === "ended" && /* camera unplugged or peer gone */ undefined);
}
```

- `clip()` resolves once the 3 s tail is captured. It rejects with `RangeError("clip expired")` if asked more than about 10 s after the event (the ring holds 12 s).
- An `alarm-pattern` event that completes within 6 s of a level event carries that event's `at` (it is a follow-up hint for the same sound).

## Adding a source kind (P11 WebRTC, P17 RTSP)

Implement `LiveSource` (extend `StreamSource` in `sources/base.ts`: implement `open(): Promise<MediaStream>`), then `manager.registerKind("webrtc", (doc, binding) => new MySource(doc, ...))`. Nothing in `triggers/` changes. A doc whose kind has no factory loads as `needs-input`.

## Where things live

- **Source docs** (`households/{hid}/sources`): name, room, kind, modalities (P05 rules).
- **Bindings** (localStorage `hearthguard.sourceBindings`, per hub browser): which camera/mic id or file URL a doc means on this hub. A doc without a binding here is `needs-input`.
- **Detectors** are pure (`motion`, `heartbeat`, `audioLevel`, `beeps`, `pcmRing`, `engine`); **samplers** (`videoSampler`, `audioSampler` + `pcm-forwarder.worklet.ts`) are the only browser code. Moving sampling into workers later replaces only the samplers.
- Thresholds: `defaults.ts`, with the tuning notes against `tools/harness/clips/audio`.

## Limits

- **Hidden hub tab:** Chrome throttles timers to about 1/s, so motion sampling slows (audio keeps running). `stats().throttled` is true and the debug page shows a banner. Keep the hub tab visible.
- A video-file source picked from disk is `needs-input` after a reload until the file is picked again; a URL source comes back by itself.
- A cross-origin video URL must send CORS headers, or the canvas is tainted.

## Debug page

`/debug/triggers` (signed in): scan devices, add camera/mic/file sources, and watch motion scores, candidates with thumbnails, heartbeat countdown, audio level/floor, audio events with T3/T4 badges and "Play clip".
