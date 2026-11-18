# P08 — On-device router and hybrid loop (design)

Queue item: `docs/queue/items/P08-on-device-router-and-hybrid-loop.md`. Project design: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1, §5.2, §5.3, §8.

> **For the chain:** You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`). When reaching `superpowers:finishing-a-development-branch`, run `/pick done P08` first, which closes the item and then finishes the branch. **Turbo:** once the user approves this spec, invoke `super2powers:plan-execute <this spec path>` in place of `superpowers:writing-plans`.

## Intent and why

This is the core of the Technological Implementation score. A frame from a camera (P07 trigger) gets one on-device Gemini Nano check covering every visual rule on that camera. Serious matches are confirmed in the cloud (P06) with a few frames, and events are written through the P05 repos. Audio events go straight to the cloud. Every decision is attributed (`device` or `cloud`) with its latency and counted, so the dashboard can say "312 on-device checks · 4 cloud confirmations · 0 frames uploaded without cause". Without Nano, visual checks pause; the cloud takes over only with explicit consent and under a hard cap, so the privacy promise stays true.

## Goals

- Phase B milestone: the `fire-unattended.mp4` file source with nobody in the room → "Unattended fire" matches on-device → confirmed in the cloud → a `critical` event in Firestore (emulator).
- The same clip in a room where a person *is* present → "Fire or smoke (people present)" (`fire-attended`) instead.
- Counters (on-device and cloud: count, latency, outcomes, frames uploaded) and a recent-decision log, exposed to the UI as a subscribable store and a React hook.
- With Nano unavailable: a pause banner, an explicit consent flow for cloud vision mode, and a cap that holds.
- Audio events routed to `classifyAudio` and turned into events.

## Non-goals

- The real hub dashboard (P09). P08 ships a `/debug/router` page and exported components P09 can mount.
- Push, sirens, sounds, escalation (P10, P12, P13). P08 writes the event with its `actions`; others act on it.
- Snapshot / clip upload to Storage: `snapshotPath` and `clipPath` stay `null`.
- Remote Config override of on-device prompts (`builtin_prompts`): deferred; on-device prompts are versioned in code.
- Persisting counters across reloads to Firestore (no rules change in this item).

## Anti-goals (failure even if it works)

- Any frame reaching the cloud without either an on-device match (confirmation) or the user's cloud-vision consent under the cap.
- Using `InferenceMode.PREFER_ON_DEVICE`, which silently falls back to the cloud.
- Mocked AI in the demo path. Tests use a fake `ModelCall` / fake on-device runner; the debug page and verification use real calls.
- Alert spam: cooldowns and cloud confirmation must gate events.

## Constraints

- Firebase AI Logic only (`firebase/ai`); Nano takes single-turn text plus one JPEG, about 9k tokens, JSON output via `responseConstraint`.
- P02 numbers: cold ~10 s, warm median 5–6 s per batched check. P02 prompt lessons: say "any open flame, including a candle"; define `confidence` as P(match); ask `personPresent` once at top level.
- P05: `rulesForSource`, `resolveFireRule`, `PresenceTracker`, `StillnessTracker`, `CooldownGate`, `createEvent`, `recordCloudVerdict`. Event `status` is `pending` (rule confirms in cloud) or `confirmed` at create, then exactly one update to `confirmed` / `dismissed`.
- P06: `createCloudVerifier`, `decide`, `toCloudVerdict`; on `undecided` fail open; `usage` gives tokens.
- P07: `startPipeline` emits `frame-candidate` (`reason: motion | heartbeat`, `jpeg`, `recentFrames()`) and `audio-event` (`clip()`, `alarmPattern`); call `p.boost()` after a match.
- Develop against the emulators. `touches` is `web/src/inference/router`; small additions elsewhere are listed under "Files".

## Approaches

1. **One central scheduler (chosen).** All cameras feed one priority queue; one Nano worker drains it; cloud calls run concurrently on a separate small pool. Gives real cross-camera priority and one place to count decisions.
2. **A loop per camera sharing a Nano mutex.** Simpler per camera, but cannot put one camera's triggered frame ahead of another's heartbeat — that ordering is decided.
3. **`PREFER_ON_DEVICE` fallback.** Silently sends frames to the cloud when Nano is missing; breaks the consent and cap promise. Rejected.

The owner chose approach 1 (by accepting the recommendation) and chose the UI home: a `/debug/router` page plus exported components for P09.

## Design

### Modules (`web/src/inference/router/`)

Pure logic is separate from browser/Firebase code so it is unit-testable with fakes.

| File | Role |
|---|---|
| `devicePrompt.ts` | Build the batched prompt and JSON schema; parse and validate the reply. Pure. |
| `queue.ts` | `CheckQueue`: priority, one slot per camera, staleness. Pure, injectable clock. |
| `stats.ts` | `RouterStats`: counters, latencies, decision log ring, subscribe. Pure. |
| `cap.ts` | `CloudVisionCap` (per-camera interval + daily cap) and `CloudBudget` (daily cloud calls/tokens). Storage injected (localStorage in the app). |
| `decisions.ts` | `onDeviceResult(...)` → list of candidate events: presence, fire resolution, stillness, cooldown. Pure. |
| `deviceModel.ts` | Nano availability (`LanguageModel.availability`), download with progress, and the `ONLY_ON_DEVICE` runner. Also the `ONLY_IN_CLOUD` runner of the same prompt for cloud vision mode. |
| `router.ts` | `createRouter({...})`: wires pipelines → queue → worker → decisions → cloud verifier → event repos, updates stats. |
| `useRouter.ts` | React hooks: `useRouterStats(router)`, `useVisionMode(router)`. |
| `NanoPauseBanner.tsx`, `CloudVisionConsent.tsx`, `HybridCounter.tsx` | Exported UI pieces for P09. |
| `debug/RouterDebugScreen.tsx` | `/debug/router`: sources, Nano status, counters, decision log, banner + consent. |
| `README.md` | Usage for P09/P12/P14/P16. |

### Batched on-device prompt and schema

- **Questions, not rules.** The active visual rules on a camera become numbered questions. Rules with the same `detectGroup` (fire) collapse into one question using `FIRE_DETECT`. Each question maps back to its rule ids (`questionMap`).
- **Prompt** (version `DEVICE_PROMPT_VERSION = 1`, in code):
  > You are a home-safety camera checker. Look at the attached camera frame. For each numbered question, decide whether it is true for this frame. `confidence` is the probability (0 to 1) that the answer is yes. `personPresent` is whether any person is visible anywhere in the frame. Questions: 1. … 2. … Answer with JSON only.
- **Schema** (top-level object, so `personPresent` is asked once, per P02):
  ```json
  { "personPresent": boolean,
    "answers": [ { "q": integer, "match": boolean, "confidence": number 0..1, "note": string (≤ 12 words) } ] }
  ```
  Nano gets it as `responseConstraint` (JSON Schema). The cloud vision runner sends the same prompt with the equivalent `responseSchema` (`Schema.object(...)`).
- **Parsing.** Missing or out-of-range `q`, or an unparseable reply, counts as a failed check (`invalid_response`), logged and counted, never as "no". Duplicate `q`: first wins. A question with no answer is treated as unanswered (not matched) and logged.
- **Device match** = `match && confidence ≥ 0.5` (`DEVICE_THRESHOLD`). Builder's call: P02 saw confidences near 0 or near 1.
- A camera with no active visual rules still gets checked if any room-presence-dependent rule (fire) is active anywhere in that room, with just the presence question, so presence stays fresh. If no visual rules are active anywhere, frames are dropped and not counted.

### Queue policy and concurrency

- **One slot per camera.** A new candidate from a camera replaces its pending one (the newer frame is always better), but keeps the higher priority of the two.
- **Priority:** `motion` > `heartbeat`. Within a priority, cameras with a match in the last 2 minutes go first, then oldest-enqueued first.
- **Stale:** a pending frame older than `STALE_MS = 12_000` is dropped (counted as `dropped`). Heartbeats arrive every 20–30 s, so a heartbeat is never stale before the next one; motion bursts replace in place.
- **Concurrency:** one on-device check at a time (Nano is one model on one GPU; parallel calls only queue in Chrome). Cloud calls (confirmations, audio, cloud vision) run on their own pool of at most 2 in flight; extra cloud work waits in a FIFO (audio clips must be fetched within ~5 s of the event, so `clip()` is called immediately and the blob is queued, not the event).
- A check timeout of 30 s (cold start is ~10 s) counts as a failure and frees the worker.

### From on-device result to event

For each finished check (`at` = candidate time):

1. **Presence.** `presence.observe(room, sourceId, personPresent, at)`; then `savePresence(dirtyRooms)` and `markSaved`. On start, `restore(loadPresence())`.
2. **Fire.** If the fire question matched: `unattended = presence.isUnattended(room, at, settings.unattendedWindowSec)`; `rule = resolveFireRule(rulesForSource(rules, source), unattended)`. Builder's call: the per-camera list, so a rule's `sources` selection is respected; if a camera is covered by only one fire rule, a match in the other presence state writes nothing (logged as `no rule`). Presence for this same frame is observed first, so a person in the fire frame makes it attended.
3. **Person fallen.** `stillness.observe(sourceId, match, at)`; candidate only when `isStill(sourceId, at, stillForSec)`. Builder's call from P05's deferred minor: if the gap since this source's previous check exceeds 2 × the heartbeat interval (60 s), reset the run first.
4. **Other visual rules** (custom): matched → candidate.
5. **Cooldown.** `CooldownGate.allow(rule, sourceId, at)`; denied candidates are counted as `cooldown`, no event.
6. Any match → `p.boost()` on that source.
7. **Write.**
   - Rule with `confirmInCloud`: `createEvent(status: "pending", device, unattended, alertText: localText)`, then cloud confirm (below).
   - Otherwise: `createEvent(status: "confirmed", device, alertText: localText)`.
   - `localText` is a plain sentence built locally ("Possible fire or smoke in the Kitchen, and no one has been seen there for 2 minutes."), replaced by the cloud's text when it arrives.

### Cloud confirmation

- Frames: `recentFrames()` from the candidate (up to 5 `Blob`s, oldest first, no timestamps) converted to base64 `Frame`s. `atMs` is synthesized to keep the order: the last frame gets the candidate's `at`, earlier ones `at − k × 500 ms`. Fewer than 3 is fine (P06 accepts 1–5).
- `verifyVisual({ rule, frames, device, room, sourceName, unattended })` → `decide`:
  - `confirmed` → `recordCloudVerdict(confirmed, cloud alertText)`.
  - `dismissed` → `recordCloudVerdict(dismissed)`; counted as **false alarm avoided**.
  - `undecided` → **fail open**: update status to `confirmed` with the local alert text and no cloud verdict (a new `failOpenEvent` helper in `eventsRepo`, which the existing rules allow: status-only update from pending). Logged with the reason. Builder's call: fail open for every severity, not only critical, so no event stays `pending` forever; undecided is rare.
- Frames sent are counted as `framesUploaded`, each tagged with its cause (`confirm`).

### Audio

- On `audio-event`: dedupe by `(sourceId, at)` (an `alarm-pattern` follow-up carries the spike's `at`; keep the latest `alarmPattern` for that key). Active audio rules for the mic via `rulesForSource`; none → ignore.
- `clip()` immediately, then `classifyAudio({ rules, clip, room, sourceName })` (one call). Each result → `decide`.
- Matched → cooldown → `createEvent(status: "confirmed", device: null, cloud: verdict, alertText: cloud text)`. Audio has no device step, so the event is final at create.
- **Timing.** `clip()` is called as soon as the first event for a key arrives (it must be within ~5 s). An `alarm-pattern` event whose `at` matches an earlier level event only updates that key's pattern; an `alarm-pattern` event with its own new `at` is classified on its own.
- **Smoke-alarm hint.** A `smoke-alarm` match with no `t3`/`t4` pattern yet is held until `at + 6 s` (a timer per key) waiting for the follow-up; if none arrives it is not written and is logged as `rejected: no alarm pattern`. Other audio matches are written at once. Builder's call, from P06's harness (microwave and kettle false alarms). Verification must show `assets/demo/smoke-alarm.mp3` producing a T3; if it does not, drop this filter and note it.
- `undecided` audio: no event (there was no device step to fail open to); logged.
- Counted as cloud audio checks with latency.

### Nano unavailable: pause and cloud vision mode

- `deviceModel.availability()` → `available | downloadable | downloading | unavailable`. Checked on start and every 60 s while not available.
- Not `available` → **visual checks pause**: candidates are dropped (counted as `paused`), and the router state is `paused`. `NanoPauseBanner` says: "On-device AI isn't ready on this hub, so cameras are not being checked. [Download model] (when downloadable) [Use cloud vision…]".
- **Consent.** `CloudVisionConsent` explains plainly: frames will be sent to Google's cloud model, at most 1 frame every 10 s per camera and at most `DAILY_CLOUD_FRAMES = 300` per day; you can turn it off any time. Consent is per hub browser (localStorage `hearthguard.cloudVision`), with the time it was given, and is cleared when Nano becomes available.
- **Cloud vision mode.** The same batched prompt runs through an `ONLY_IN_CLOUD` model. `CloudVisionCap` admits a frame only if ≥ 10 s since that camera's last cloud-vision frame and the daily count (localStorage, keyed by local date) is below the cap; otherwise dropped and counted as `capped`. Decisions are attributed `where: "cloud"`, `kind: "vision"`, and frames counted as uploaded with cause `vision`; they never count as on-device checks. A match goes through presence, fire resolution, stillness and cooldown as on-device, but **no second cloud confirmation** (the decision is already a cloud one; a second upload of 5 frames would cost privacy and budget). The event is created `confirmed` with `device: null` and the vision verdict in `cloud` (without `personPresent`, which feeds presence only). Builder's call.
- **Household budget** (`CloudBudget`): at most `DAILY_CLOUD_CALLS = 500` cloud calls per hub per day, all kinds. Tokens from `usage` are summed and shown, not capped (builder's call: calls are the simpler, predictable limit). Above it, cloud calls are skipped: confirmations fail open, audio is skipped and logged. Builder's call: one hub per household, so per-hub localStorage counts as per household for now.

### One hub at a time

The router takes a Web Lock (`navigator.locks.request("hearthguard-router-<hid>", { ifAvailable: true })`). A second tab in the same browser that cannot get it does not start and shows "The hub is already running in another tab." Builder's call, against duplicate events. Two different browsers are not guarded (one hub per household).

### Attribution and counters

Each decision appended to a ring of the last 200: `{ at, where: "device" | "cloud", kind: "frame-check" | "confirm" | "audio" | "vision", sourceName, room, ruleIds, outcome, latencyMs, reason?, framesSent }`.

`RouterStats.snapshot()`:
- `device`: checks, matches, failures, dropped (stale/paused), latency `{ last, median, p95 }` over the last 100.
- `cloud`: confirmations, confirmed, dismissed (false alarms avoided), undecided, audio checks, vision checks, capped, latency `{ last, median, p95 }`.
- `framesUploaded`: `{ confirm, vision }`; `framesUploadedWithoutCause` is always 0 by construction and shown as such.
- `state`: `running | paused | cloud-vision`; `queueDepth`; `since`.
- In memory for the hub session (builder's call).

`subscribe(cb)` notifies at most every 250 ms. `HybridCounter` renders "N on-device checks · M cloud confirmations · K frames uploaded, all with cause" plus latencies.

### Debug page `/debug/router`

Signed in. Loads the household's sources with `SourceManager`, starts pipelines and the router, and shows: Nano status (with Download), banner + consent, `HybridCounter`, queue depth, a per-source tile (last frame thumbnail, last `personPresent`, last answers), and the decision log. Rules come from `watchRules`. Settings come from the household doc (`unattendedWindowSec`).

## Files outside `web/src/inference/router`

- `web/src/App.tsx`: add the `/debug/router` route.
- `web/src/rules/eventsRepo.ts`: add `failOpenEvent(db, hid, eventId, alertText)`.
- `web/src/rules/stillness.ts`: optional `maxGapMs` reset (P05 deferred minor), if not done in `decisions.ts`.

## Verification (Done when)

1. Emulators running; on `/debug/router`, a file source `fire-unattended.mp4` in room "Kitchen", no other camera in that room, unattended window set to 30 s, the minimum `firestore.rules` allows (or a local override passed to the router that never writes Firestore). Expect: on-device decision `fire` match with `personPresent: false` → event `unattended-fire` `pending` → cloud `confirmed` → event `critical`, `status: confirmed`, in the Firestore emulator.
2. Add the laptop webcam as a second source in the same room "Kitchen", with the owner in view; play the same clip. Expect `fire-attended` (warning). (Builder's call: there is no attended-fire clip yet (P04 waiting), and presence is per room, so this is the honest test.)
3. Counters on the page show device and cloud counts with latencies; unit tests cover `RouterStats`.
4. Disable Nano (launch Chrome with the Prompt API flag off, or a test toggle `?nano=off` that makes availability report `unavailable`; builder's call): banner shows, no frames are checked until consent; after consent, cloud vision checks happen no more than once per 10 s per camera (log timestamps), and a unit test proves the daily cap.
5. `npm --prefix web test` and `npm --prefix web run build` pass.

## Left to the builder

- Exact copy of the banner and consent text (plain, English, no fear-mongering; says it complements a smoke detector where relevant).
- Whether `useRouter` uses `useSyncExternalStore`.
- Internal module boundaries beyond the table above.
- Converting `Blob` → base64 helper location.
