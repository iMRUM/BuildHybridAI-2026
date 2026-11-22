# P24 Hub Uploads Event Snapshots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After each event whose rule pushes or escalates, the hub uploads the triggering frame to Storage, without delaying the alert, and counts it in "frames that left the home".

**Architecture:**
- Visual paths already carry `FrameCandidate.jpeg` into `write()`.
- Audio events gain a `frame` that the pipeline captures from the camera ring at emit time.
- The router gets an optional `uploadSnapshot` dependency. It calls it fire-and-forget after `createEvent`, and records each result as a `snapshot` decision.
- `createFirebaseRouter` wires that dependency to P10's `uploadEventSnapshot`.

**Tech Stack:** TypeScript, Vite + React, Vitest, Firebase JS SDK 13 (Firestore, Storage), Firebase emulators.

**Spec:** `docs/superpowers/specs/2026-11-18-p24-hub-uploads-event-snapshots-design.md`

## Global Constraints

- Write order: `createEvent`, then `uploadEventSnapshot(deps, hid, eventId, rule.actions, blob)`. The helper sets `snapshotPath`.
- Upload only when `shouldUploadSnapshot(rule.actions)` is true (push or escalate). Never work around the helper or `storage.rules`.
- An upload never blocks or delays `createEvent`, `recordCloudVerdict` or `failOpenEvent`. A failure is logged, never retried, never thrown.
- Snapshot decisions: `where: "cloud"`, `kind: "snapshot"`, `latencyMs: null`, `framesSent: 1` on success (outcome `confirmed`), `0` on failure (outcome `error`, reason `snapshot: <message>`).
- Commands run from `web/`: `npm test` (unit), `npm run test:rules` (emulators, isolated ports), `npm run build` (typecheck + build).
- Commit trailer on every commit:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_015CvHAabpDiDegPCddhhdAe`

## Review Focus

1. **A snapshot decision must not change a camera tile's verdict.** Its `confirmed` or `error` outcome would otherwise show as "⚠ rule" or "Last check failed". Pinned in Task 2 (`tileVerdict` ignores `kind: "snapshot"`).
2. **A pending event whose cloud check is dismissed or fails open still keeps its single upload.** Exactly one upload, no second one from the confirm path. Pinned in Task 3.
3. **An audio event whose ring is empty (camera just started) or whose source has no video** uploads nothing and logs nothing. Pinned in Tasks 1 and 3.
4. **A smoke-alarm write held for its beep pattern uploads only if the write happens.** A rejected alarm uploads nothing. Pinned in Task 3.
5. **A `createEvent` that rejects** produces no upload. Pinned in Task 3.

---

### Task 1: Audio events carry the camera frame nearest the sound

**Files:**
- Modify: `web/src/triggers/frameRing.ts`, `web/src/triggers/pipeline.ts`
- Test: `web/src/triggers/frameRing.test.ts`, `web/src/triggers/pipeline.test.ts`
- Fix fixtures for the new required field: `web/src/inference/router/audio.test.ts`, `web/src/inference/router/router.test.ts`, `web/src/triggers/debug/TriggerDebugScreen.test.tsx` (add `frame: null`)

**Interfaces:**
- Produces: `FrameRing.nearest(at: number): Blob | null`, the ring frame with the smallest `|f.at - at|` (ties go to the earlier frame), or `null` when the ring is empty.
- Produces: `AudioTriggerEvent.frame: Blob | null`, set once at emit time. It is `ring.nearest(ev.at)` when the source has video, else `null`.

- [ ] **Step 1: Write the failing tests**
  - `frameRing.test.ts`, "nearest picks the frame closest to the time": push `a@1000`, `b@2000`, `c@3000`, then expect `nearest(2100)` to be `b`, `nearest(2500)` to be `b` (tie goes earlier), `nearest(9000)` to be `c`, and `nearest` on an empty ring to be `null`.
  - `pipeline.test.ts`, "an audio event carries the ring frame nearest the sound": use the existing T3/spike setup, with grey frames emitted first so the ring holds JPEGs. Expect `audio[0].frame` to be a `Blob` of type `image/jpeg`.
  - `pipeline.test.ts`, "an audio-only source's audio event has no frame": `modalities: ["audio"]`, no video sampler. Expect `audio[0].frame` to be `null`.
- [ ] **Step 2: Run** `cd web && npx vitest run src/triggers`. Expected: FAIL (`nearest` is not a function, and `frame` is undefined).
- [ ] **Step 3: Implement** `nearest` in `FrameRing`. In `pipeline.ts`, add `frame` to the `AudioTriggerEvent` type and set `frame: video ? ring.nearest(ev.at) : null` in the `audio-event` emit. Add `frame: null` to the three fixture files.
- [ ] **Step 4: Run** `cd web && npm test && npx tsc --noEmit`. Expected: all pass, no type errors.
- [ ] **Step 5: Commit** `feat(p24): audio events carry the camera frame nearest the sound`

### Task 2: A `snapshot` decision kind, counted as frames that left the home

**Files:**
- Modify: `web/src/inference/router/stats.ts`, `web/src/ui/hub/routerPort.ts`, `web/src/ui/hub/routerAdapter.tsx`, `web/src/ui/hub/fakeRouter.ts`, `web/src/ui/hub/HybridStrip.tsx`, `web/src/ui/hub/verdict.ts`
- Test: `web/src/inference/router/stats.test.ts`, `web/src/ui/hub/routerAdapter.test.tsx`, `web/src/ui/hub/verdict.test.ts` (the existing verdict test file; create it if there is none), and the existing `HybridStrip` test if there is one

**Interfaces:**
- Produces: `DecisionKind` and `HubDecision["kind"]` include `"snapshot"`.
- Produces: `StatsSnapshot.framesUploaded` and `HubRouterSnapshot.framesUploaded` are `{ confirm: number; vision: number; snapshot: number }`.
- Produces: `RouterStats.record` adds `framesSent` to `frames.snapshot` for `kind === "snapshot"`, and touches no `cloud.*` counter or latency for that kind.

- [ ] **Step 1: Write the failing tests**
  - stats, "snapshot decisions count as frames that left the home and nothing else": record `{ where: "cloud", kind: "snapshot", outcome: "confirmed", framesSent: 1, latencyMs: null, … }` twice, plus one with outcome `error` and `framesSent: 0`. Expect `framesUploaded` to equal `{ confirm: 0, vision: 0, snapshot: 2 }`, and `cloud.confirmations`, `cloud.confirmed`, `cloud.audio`, `cloud.vision` and `cloud.latency.median` to be unchanged (0 or null).
  - routerAdapter: update the existing expectation to `{ confirm: 0, vision: 2, snapshot: 0 }`.
  - verdict, "a snapshot decision never changes the tile verdict": decisions, newest first, are `[snapshot confirmed, snapshot error, frame-check no-match]` for the same source. Expect text `✓ Nothing to report` and `lastCheckFailed: false`.
  - HybridStrip, "frames sum confirm, vision and snapshot": `framesUploaded { confirm: 1, vision: 1, snapshot: 1 }` renders "3 frames left the home, all with a reason".
- [ ] **Step 2: Run** `cd web && npm test`. Expected: the new tests fail.
- [ ] **Step 3: Implement.**
  - Add `"snapshot"` to both kind unions and `snapshot: 0` to the initial and empty snapshots (`stats.ts`, `emptySnapshot`, `fakeRouter.ts`).
  - In `RouterStats.record`, handle `kind === "snapshot"` before the `where === "cloud"` branch, so no cloud counter or latency moves.
  - `HybridStrip` sums all three.
  - `tileVerdict` skips `d.kind === "snapshot"` (a `continue` before the failed check).
  - Update the `framesUploaded` doc comment in `routerPort.ts` to "Video frames that left the home: cloud confirmation, cloud vision, alert snapshots".
- [ ] **Step 4: Run** `cd web && npm test && npx tsc --noEmit`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(p24): count alert snapshots as frames that left the home`

### Task 3: The router uploads the triggering frame after each event

**Files:**
- Modify: `web/src/inference/router/router.ts`, `web/src/inference/router/audio.ts`
- Test: `web/src/inference/router/router.test.ts` (new `describe("createRouter: snapshots")`), `web/src/inference/router/audio.test.ts`

**Interfaces:**
- Consumes: `AudioTriggerEvent.frame` (Task 1), and `kind: "snapshot"` with `framesUploaded.snapshot` (Task 2).
- Produces: `RouterDeps.uploadSnapshot?: (eventId: string, actions: Action[], blob: Blob) => Promise<string | null>`.
- Produces: `AudioWrite` gains `frame: Blob | null`. The coordinator copies `e.frame` into it when it builds `w`.

Router behaviour:
- After each successful `createEvent` on every path, call `snap(id, rule, source, at, blob)` without awaiting it:
  - the cloud-vision write
  - the device-only write
  - the pending write, before `runCloud`
  - the audio write
- `snap` returns at once when `deps.uploadSnapshot` is unset, `blob` is null, or `!shouldUploadSnapshot(rule.actions)` (import from `../../alerts/snapshots`).
- Otherwise it records a `snapshot` decision for that `sourceId`/`ruleIds: [rule.id]`: `confirmed`/`framesSent: 1` when the promise resolves to a path, and `error`/`reason: "snapshot: " + message`/`framesSent: 0` when it rejects. A resolved `null` records nothing.
- Visual blob: `c.jpeg`. Audio blob: `w.frame`.

- [ ] **Step 1: Write the failing tests.** Add `uploadSnapshot` to `setup()` as a `vi.fn` that resolves `"path"` by default, and let the options override it.
  - "device-only push rule uploads the checked frame once": a custom visual rule with `actions: [{ type: "push" }]` and `confirmInCloud: false`. Expect `uploadSnapshot` called once, with `("e1", rule.actions, <the candidate's jpeg>)`, after `createEvent` (check `mock.invocationCallOrder`). Expect `framesUploaded.snapshot` to be 1.
  - "pending fire event uploads once, then the cloud dismisses it": a fire candidate with the cloud returning `match: false`. Expect one upload for `e1` and the verdict `dismissed`.
  - "fail-open keeps a single upload": the cloud returns `cloudFail`. Expect one upload and one `failOpenEvent`.
  - "cloud-vision push event uploads the judged frame": the cloud-vision mode test pattern, with an expected upload of `c.jpeg`.
  - "sound-only rule uploads nothing": a visual rule with `actions: [{ type: "sound", sound: "bark", on: "detecting" }]`. The event is written and `uploadSnapshot` is never called.
  - "audio push rule uploads the event's frame": a baby-crying audio event with `frame: jpeg("crib")`. Expect `uploadSnapshot("e1", …, crib)`.
  - "audio event without a frame uploads nothing": `frame: null`. The event is written and nothing is uploaded.
  - "upload failure is logged and the event still confirms": `uploadSnapshot` rejects `new Error("storage/unauthorized")` on a device-only push rule. The event is written with status `confirmed`. `stats.snapshot().log` has one `{ kind: "snapshot", outcome: "error", reason: "snapshot: storage/unauthorized" }`, and `framesUploaded.snapshot` is 0.
  - "a pending event's upload failure does not stop the cloud verdict": the same rejection on the fire path. `recordCloudVerdict` is still called with `confirmed`.
  - "createEvent rejecting means no upload": `createEvent` rejects once. `uploadSnapshot` is not called.
  - `audio.test.ts`, "a smoke alarm rejected for no pattern never writes, so it carries no frame upload": assert that `write` is not called. Then add a sibling test where the pattern arrives and `write` gets `w.frame` equal to the event's frame.
- [ ] **Step 2: Run** `cd web && npx vitest run src/inference/router`. Expected: the new tests fail.
- [ ] **Step 3: Implement** as described above, in `router.ts` (`snap` sits next to `eventBase`) and `audio.ts` (`frame: e.frame` in `AudioWrite`).
- [ ] **Step 4: Run** `cd web && npm test && npx tsc --noEmit`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(p24): router uploads the triggering frame after each alerting event`

### Task 4: Wire the real upload, prove it against the emulators

**Files:**
- Modify: `web/src/inference/router/firebaseRouter.ts`
- Test: `web/test/snapshots.emulator.test.ts` (add a `describe("router → Storage")`)

**Interfaces:**
- Consumes: `RouterDeps.uploadSnapshot` (Task 3), `uploadEventSnapshot` from `web/src/alerts/snapshots.ts`, and `storage` from `web/src/firebase/app.ts`.

- [ ] **Step 1: Write the failing emulator tests.**
  - Build a `createRouter` with real `createEvent` from `web/src/rules/eventsRepo.ts`, running on the emulator `db` of an authenticated primary for `alice`.
  - Set `uploadSnapshot: (id, actions, blob) => uploadEventSnapshot({ db, storage }, "alice", id, actions, blob)`.
  - Use fake device, verifier and availability as in `router.test.ts`, keeping only what the test needs. Seed the household doc as the existing tests do.
  - "a push rule's event ends with its snapshot in Storage": a device-only custom visual push rule matches a candidate whose `jpeg` is a small JPEG blob. After settling, the event's `snapshotPath` is `households/alice/events/<id>/snapshot.jpg`, and `getBlob` on it succeeds.
  - "a cat → bark event uploads nothing": the same, with actions `[{ type: "sound", sound: "bark", on: "detecting" }]`. `snapshotPath` is `null`, and `listAll` under the event dir is empty.
  - Add the new event ids to the `beforeEach` cleanup list.
- [ ] **Step 2: Run** `cd web && npm run test:rules`. Expected: PASS, because Task 3 already provides the dependency. These tests pin the router and helper against the real rules. To check that they can fail, temporarily pass a no-op `uploadSnapshot`: the push test must then fail.
- [ ] **Step 3: Wire** `uploadSnapshot` in `createFirebaseRouter(hid)`, exactly as the spec's Design §5 says.
- [ ] **Step 4: Run** `cd web && npm test && npm run test:rules && npm run build`. Expected: all pass, and the build succeeds.
- [ ] **Step 5: Commit** `feat(p24): hub wires snapshot uploads to Storage`
