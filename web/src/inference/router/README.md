# Hybrid router (`web/src/inference/router`)

P08. The hybrid core: trigger → one batched on-device Gemini Nano check per frame → cloud confirmation for `confirmInCloud` rules → event. Audio goes straight to the cloud. Design: `docs/superpowers/specs/2026-11-18-p08-on-device-router-and-hybrid-loop-design.md`.

## Use from the hub (P09)

```ts
import { createFirebaseRouter } from "../inference/router/firebaseRouter";
import { acquireHubLock } from "../inference/router/hubLock";
import { HybridCounter } from "../inference/router/HybridCounter";
import { NanoPauseBanner } from "../inference/router/NanoPauseBanner";

const lock = await acquireHubLock(hid);          // null → another tab is the hub; show that and stop
const router = await createFirebaseRouter(hid);
watchRules(db, hid, (rules) => router.setRules(rules));
router.setSettings(household.settings);
await router.start();                              // restores presence, checks Nano
for (const s of sources) router.attach({ source: s, pipeline: await startPipeline(s) });

<NanoPauseBanner router={router} />                // pause banner + cloud vision consent
<HybridCounter router={router} />                  // "N on-device checks · M cloud confirmations · K frames uploaded, all with cause"
```

`useRouterStats(router)` gives the full `StatsSnapshot` (counts, latency median/p95, the last 200 decisions, state). `router.lastFrame(sourceId)` gives the last answer per camera. On leaving the page: `router.stop()`, stop the pipelines, `lock.release()`.

## How a frame is handled

1. Every enabled visual rule on the camera becomes one numbered question; both fire rules share one (`FIRE_DETECT`). `personPresent` is asked once. Prompt and schema: `devicePrompt.ts` (`DEVICE_PROMPT_VERSION`).
2. Queue (`queue.ts`): one pending frame per camera (the newest), motion before heartbeat, cameras with a match in the last 2 min first, then the camera served longest ago (P79), frames older than 12 s dropped. A match held only by its rule's cooldown (an event already open) earns no priority, so a busy fire camera cannot starve the others. One Nano check at a time, 30 s timeout. Cloud calls run 2 at a time.
3. Decisions (`decisions.ts`): presence first (this frame counts), fire → unattended / attended by room presence, person-fallen needs 30 s of unbroken matches (reset after a 60 s gap), then the cooldown. A match boosts the camera's heartbeat. While a still run is open, the router asks the camera for a frame (`forceHeartbeat`) when its 30 s are up, so the fall fires without waiting for the next heartbeat (P79).
4. `confirmInCloud` rules: event `pending` → P06 `verifyVisual` with the camera's recent frames → `confirmed` / `dismissed` (false alarm avoided). If the cloud can't answer, or the daily cap is reached, the event is confirmed on the device result (fail open). Other rules: event `confirmed` at once.

## Audio

One `classifyAudio` call per sound with every active audio rule on that mic. A smoke-alarm match is written only with a T3/T4 beep pattern (held up to 6 s for the follow-up event); otherwise it is logged `rejected: no alarm pattern`. Audio `undecided` writes nothing.

## Without Nano

Visual checks pause and the banner says so. Cloud vision runs only after the user allows it (stored per hub browser, `hearthguard.cloudVision`), at most 1 frame per 10 s per camera and 300 frames a day. Cloud-vision checks do not wait for the Nano slot: one per camera at a time, up to `VISION_CONCURRENCY` (4) at once (P79). All cloud calls are capped at 500 a day per hub (`hearthguard.cloudCaps`). Cloud vision matches are written `confirmed` with `device: null`, without a second confirmation. When Nano becomes available, consent is cleared and checks go back on-device. Test it with `?nano=off` in the URL.

## Limits

- Counters are in memory for the hub session.
- No snapshots or clips are uploaded (`snapshotPath`/`clipPath` stay null).
- Rooms count as attended for the first unattended window after the hub starts (P05 start floor).
- On-device prompts are versioned in code; the Remote Config override (`builtin_prompts`) is not built.

## Debug page

`/debug/router` (signed in): Nano status, banner and consent, counter, per-camera last answer with **Check now**, and the decision log. Add sources on `/debug/triggers`.
