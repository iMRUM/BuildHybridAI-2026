# P26 Escalation Clip Upload Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Events whose rule has an `escalate` action upload a ~5 s `clip.webm`, recorded from the trigger, once the event is confirmed; the alert detail screen plays it.

**Architecture:** A per-source `ClipRecorder` (MediaRecorder on the source's MediaStream) is started by the router when a trigger arrives on a source covered by an enabled escalate rule. When the event is confirmed (or fails open), the router claims that recording and uploads it fire-and-forget through `uploadEventClip`, which sets `clipPath`. Storage rules gain an escalate-only `clip.webm` branch. AlertDetail loads and plays it.

**Tech Stack:** TypeScript, React 19, Vite, Vitest (+ jsdom), Firebase JS SDK 13 (Storage, Firestore), `@firebase/rules-unit-testing` emulator tests.

**Spec:** `docs/superpowers/specs/2026-11-20-p26-escalation-clip-upload-design.md`

## Global Constraints

- Clip path: `households/{hid}/events/{eventId}/clip.webm`; content type `video/webm` (may carry a codecs suffix).
- `CLIP_MS = 5000`, `CLIP_KEEP_MS = 30_000`, `videoBitsPerSecond: 1_000_000`, Storage size cap `< 5 * 1024 * 1024`.
- Clip only when the rule's actions contain `{ type: "escalate" }`. Never for `dismissed` events. Never blocks event creation or push.
- Upload failures are logged as a `clip` decision and never retried.
- Chrome only; UI copy in English.
- All commands run from `web/` in the worktree; first run `npm ci` there (the worktree has no `node_modules`).
- Unit: `npm test`. Emulator: `npm run test:rules`. Type check + build: `npm run build`.

## Review Focus

1. A trigger on a source with no video track (audio-only mic): the recorder must resolve `null`, never throw into the router. Test in Task 2.
2. A second escalate event on the same source within 30 s after the first claimed the clip: it gets no clip (a claimed recording is not reused for upload), and a fresh trigger starts a new one. Test in Task 2.
3. The cloud dismisses an escalate event: no clip upload, recording is just left to expire. Test in Task 3.
4. A recording larger than the cap: `uploadEventClip` refuses it client-side (returns null) instead of a Storage error. Test in Task 1.
5. A clip-recording failure (MediaRecorder throws) must not affect the snapshot or the event. Test in Task 3.

---

### Task 1: Storage rules and clip helpers

**Files:**
- Modify: `storage.rules`
- Create: `web/src/alerts/clips.ts`, `web/src/alerts/clips.test.ts`
- Modify: `web/test/storage.rules.test.ts`, `web/test/snapshots.emulator.test.ts` (or new `web/test/clips.emulator.test.ts` modelled on it)

**Interfaces:**
- Produces (`web/src/alerts/clips.ts`):
  - `export const CLIP_MAX_BYTES = 5 * 1024 * 1024`
  - `export function shouldUploadClip(actions: Action[]): boolean` (escalate present)
  - `export function clipPath(hid: string, eventId: string): string`
  - `export async function uploadEventClip(deps: { db: Firestore; storage: FirebaseStorage }, hid: string, eventId: string, actions: Action[], blob: Blob): Promise<string | null>` (null when not escalate, or `blob.size >= CLIP_MAX_BYTES`; else uploads with `contentType: "video/webm"`, then `updateDoc(... { clipPath })`)
  - `export type ClipState = { kind: "loaded"; url: string } | { kind: "uploading" } | { kind: "none" } | { kind: "expired" } | { kind: "error"; message: string }`
  - `export function clipPlaceholder(ev: EventDoc, now: number): "uploading" | "none"` (escalate and fresh < 30 s, or `createdAt === null` → uploading; else none)
  - `export async function loadClip(storage: FirebaseStorage, path: string): Promise<ClipState>` (same shape as `loadSnapshot`)

- [ ] **Step 1: Failing unit tests** in `clips.test.ts`: `shouldUploadClip([{type:"push"}])===false`, `shouldUploadClip([{type:"push"},{type:"escalate"}])===true`; `clipPath("h","e1")==="households/h/events/e1/clip.webm"`; `uploadEventClip` with push-only actions returns `null` without touching storage (pass stub deps whose methods throw); with escalate and a `new Blob([new Uint8Array(CLIP_MAX_BYTES)])` returns `null`; `clipPlaceholder` returns `"uploading"` for an escalate event created 10 s ago, `"none"` for 40 s ago and for push-only.
- [ ] **Step 2:** `npm test -- src/alerts/clips.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `clips.ts` per Interfaces.
- [ ] **Step 4:** `npm test -- src/alerts/clips.test.ts` → PASS.
- [ ] **Step 5: Failing rules tests** in `storage.rules.test.ts`, `describe("clip storage rules")`, with `webm = new Uint8Array([0x1a,0x45,0xdf,0xa3])`, meta `{ contentType: "video/webm" }`, and `clip.webm` added to the beforeEach cleanup list:
  - primary uploads `clip.webm` for `eEsc` → succeeds
  - `video/webm;codecs=vp8` content type for `eEsc` → succeeds
  - `clip.webm` for `ePush` → fails (escalate only)
  - `clip.webm` for `eSound` → fails
  - second write of `clip.webm` for `eEsc` → fails
  - secondary (`bob`) writes → fails; non-member → fails
  - `image/jpeg` content type → fails
  - 5 MB body (`new Uint8Array(5 * 1024 * 1024)`) → fails
  - `clip.mp4` → fails; a member can read `clip.webm`
- [ ] **Step 6:** `npm run test:rules` → the new clip tests FAIL.
- [ ] **Step 7:** In `storage.rules` add `function escalates(hid, eid)` (event exists and `{"type": "escalate"} in actions`) and change `allow create` to `isPrimary(hid) && resource == null && (snapshotOk || clipOk)` where `clipOk` = `file == 'clip.webm' && escalates(hid, eid) && request.resource.size < 5 * 1024 * 1024 && request.resource.contentType.matches('video/webm.*')`. Update the header comment.
- [ ] **Step 8: Emulator round trip** (`clips.emulator.test.ts`, modelled on `snapshots.emulator.test.ts`): `uploadEventClip` for an escalate event sets `clipPath` on the event doc and the object's `getMetadata().contentType` starts with `video/webm`; for a push-only event returns null and leaves `clipPath` null.
- [ ] **Step 9:** `npm run test:rules` → all PASS (existing snapshot tests still pass).
- [ ] **Step 10:** Commit `feat(p26): clip.webm storage rules and upload helpers`.

### Task 2: ClipRecorder

**Files:**
- Create: `web/src/inference/router/clipRecorder.ts`, `web/src/inference/router/clipRecorder.test.ts`

**Interfaces:**
- Produces:
  - `export const CLIP_MS = 5000; export const CLIP_KEEP_MS = 30_000;`
  - `export type RecorderLike = { start(timesliceMs?: number): void; stop(): void; state: string; ondataavailable: ((e: { data: Blob }) => void) | null; onstop: (() => void) | null; onerror: ((e: unknown) => void) | null }`
  - `export type ClipRecorder = { start(source: LiveSource, at: number): void; claim(sourceId: string): Promise<Blob | null>; stop(): void }`
  - `export function createClipRecorder(opts?: { createRecorder?: (stream: MediaStream) => RecorderLike; now?: () => number; setTimer?: typeof setTimeout; clearTimer?: typeof clearTimeout }): ClipRecorder`
- Behaviour:
  - `start`: if the source has an unclaimed recording started within `CLIP_KEEP_MS` of `at`, do nothing. Otherwise `await source.start()`; if the stream has no video track resolve `null`; else create the recorder (default: `new MediaRecorder(stream, { mimeType: first supported of "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"; videoBitsPerSecond: 1_000_000 })`), `start(1000)`, stop after `CLIP_MS`, resolve `new Blob(chunks, { type: "video/webm" })` on `onstop`. Any throw or `onerror` resolves `null`.
  - Each recording is dropped from the map `CLIP_KEEP_MS` after it started (timer), and on `stop()` (which also stops live recorders).
  - `claim`: returns the recording's promise once and marks it claimed; a claimed or missing recording returns `Promise.resolve(null)`. After a claim, the next `start` begins a new recording.

- [ ] **Step 1: Failing tests** with a fake source (`start()` resolves a fake stream exposing `getVideoTracks()`) and a fake `RecorderLike` plus fake timers (same pattern as `router.test.ts` setup):
  - `start` then advance `CLIP_MS` → `claim("cam1")` resolves a Blob of type `video/webm` with the emitted chunks
  - second `claim("cam1")` → `null`
  - `start` twice within 30 s → `createRecorder` called once
  - after a claim, `start` again → `createRecorder` called twice
  - after `CLIP_KEEP_MS` with no claim → `claim` returns `null`
  - stream without video tracks → `claim` resolves `null`, no recorder created
  - `createRecorder` throws → `claim` resolves `null`
  - `stop()` stops a live recorder (`fake.stop` called)
- [ ] **Step 2:** `npm test -- clipRecorder` → FAIL.
- [ ] **Step 3:** Implement `clipRecorder.ts`.
- [ ] **Step 4:** `npm test -- clipRecorder` → PASS.
- [ ] **Step 5:** Commit `feat(p26): per-source clip recorder`.

### Task 3: Router wiring and stats

**Files:**
- Modify: `web/src/inference/router/router.ts`, `web/src/inference/router/stats.ts`, `web/src/inference/router/index.ts` (export the recorder), `web/src/inference/router/firebaseRouter.ts`
- Test: `web/src/inference/router/router.test.ts`, `web/src/inference/router/stats.test.ts`

**Interfaces:**
- Consumes: `ClipRecorder` (Task 2), `shouldUploadClip`, `uploadEventClip` (Task 1).
- Produces:
  - `RouterDeps.clips?: ClipRecorder` and `RouterDeps.uploadClip?: (eventId: string, actions: Action[], blob: Blob) => Promise<string | null>`
  - `DecisionKind` gains `"clip"`; `StatsSnapshot.videoClipsUploaded: number` (count of `clip` decisions with outcome `confirmed`; a clip decision does not touch `framesUploaded` or cloud counters).

- [ ] **Step 1: Failing router tests**, `describe("createRouter: escalation clips (P26)")`, extending `setup()` with optional `clips` (a fake `ClipRecorder` with `vi.fn` `start`/`claim` where `claim` resolves a `new Blob(["v"], {type:"video/webm"})`) and `uploadClip` (default resolves the path):
  - unattended fire (BUILTINS, escalate), device match then cloud confirmed → `clips.start` called with the source at the candidate's `at` (before the device check), `uploadClip` called once with `("e1", rule.actions, blob)` after `recordCloudVerdict`; stats `videoClipsUploaded === 1`
  - cloud dismisses → `uploadClip` not called
  - cloud fails / daily cap (fail-open) → `uploadClip` called once
  - a push-only rule set (`fire-attended` with `[{type:"push"}]`, other escalate rules disabled) → `clips.start` and `uploadClip` never called
  - audio escalate (`calling-for-help`, classifier returns match for it) on a source whose `modalities` include video → `clips.start` called on the audio event, `uploadClip` called after the confirmed event; a sound-only rule never calls either
  - `claim` resolves `null` → `uploadClip` not called, nothing logged as confirmed
  - `uploadClip` rejects → a `clip` decision with outcome `error` is logged; the snapshot upload and event are unaffected
  - `clips.start` throws → event and snapshot still happen
- [ ] **Step 2:** `npm test -- router.test` → new tests FAIL.
- [ ] **Step 3:** Implement in `router.ts`:
  - `const escalatesOn = (source: Source, modality: "visual" | "audio") => rulesForSource(rules, source).some((r) => r.enabled && r.modality === modality && shouldUploadClip(r.actions))`
  - `onCandidate`: just before `queue.push`, `if (escalatesOn(toSource(a.source), "visual")) safeStart(a.source, c.at)`.
  - `attach` audio handler: before `audio.handle`, `if (a.source.modalities.includes("video") && escalatesOn(toSource(a.source), "audio")) safeStart(a.source, e.at)`.
  - `safeStart` wraps `deps.clips?.start` in try/catch.
  - `clip(eventId, rule, source)`: if `deps.clips && deps.uploadClip && shouldUploadClip(rule.actions)`, `claim(source.id)` then upload when non-null; record `{ kind: "clip", where: "cloud", framesSent: 0, latencyMs: null, outcome: "confirmed" | "error" }`. Fire-and-forget.
  - Call `clip(...)` where an event becomes confirmed: the vision and `!confirmInCloud` branches of `write`, the audio `write`, after `recordCloudVerdict(..., "confirmed", ...)` in `confirm`, and after every `failOpenEvent` (cap path, `!r.ok`/undecided path, and the `.catch` fallback in `write`).
  - `stop()` calls `deps.clips?.stop()`.
- [ ] **Step 4:** In `stats.ts` add `"clip"` to `DecisionKind`, a `videoClips` counter incremented on `kind === "clip" && outcome === "confirmed"`, and `videoClipsUploaded` in the snapshot. Add a stats test for it.
- [ ] **Step 5:** In `firebaseRouter.ts` pass `clips: createClipRecorder()` and `uploadClip: (id, actions, blob) => uploadEventClip({ db, storage }, hid, id, actions, blob)`.
- [ ] **Step 6:** `npm test` → all PASS (existing P24 snapshot tests unchanged).
- [ ] **Step 7:** Commit `feat(p26): router records and uploads escalation clips`.

### Task 4: Hub counter

**Files:**
- Modify: `web/src/ui/hub/routerPort.ts`, `web/src/ui/hub/routerAdapter.tsx`, `web/src/ui/hub/HybridStrip.tsx`, `web/src/ui/hub/fakeRouter.ts`
- Test: `web/src/ui/hub/routerAdapter.test.tsx`, `web/src/ui/hub/components.test.tsx`

**Interfaces:**
- Consumes: `StatsSnapshot.videoClipsUploaded` (Task 3).
- Produces: `HubRouterSnapshot.videoClipsUploaded: number` (default 0).

- [ ] **Step 1: Failing tests:** adapter maps `videoClipsUploaded` through; HybridStrip details show a row "Video clips sent to backup contacts" with the count; the summary line appends "· 1 video clip left the home" only when the count is > 0 ("N video clips left the home" for many).
- [ ] **Step 2:** `npm test -- src/ui/hub` → FAIL.
- [ ] **Step 3:** Implement; give `fakeRouter` and fixtures the new field.
- [ ] **Step 4:** `npm test -- src/ui/hub` → PASS.
- [ ] **Step 5:** Commit `feat(p26): hub counts escalation clips`.

### Task 5: Alert detail plays the clip

**Files:**
- Modify: `web/src/ui/alerts/AlertDetail.tsx`, `web/src/ui/alerts/alerts.css`
- Test: `web/src/ui/alerts/alerts.test.tsx`

**Interfaces:**
- Consumes: `loadClip`, `clipPlaceholder`, `ClipState` (Task 1).
- Produces: `DetailDeps.loadClip?: (path: string) => Promise<ClipState>`.

- [ ] **Step 1: Failing tests:**
  - event with `clipPath` and a `loadClip` stub returning `{kind:"loaded", url:"blob:clip"}` → a `<video>` with `src="blob:clip"`, `controls`, `muted`, `loop`, `playsInline`, labelled "Clip: <rule> in <room>", whose `poster` is the loaded snapshot URL
  - escalate event, no `clipPath`, created 5 s ago → "Clip uploading…"
  - push-only event → no clip text and no video
  - `loadClip` → `{kind:"expired"}` → "Clip expired (deleted after 7 days)."
- [ ] **Step 2:** `npm test -- src/ui/alerts` → FAIL.
- [ ] **Step 3:** Generalise `useSnapshot` into `useStoredMedia<S>(path: string | null, load, placeholder: S): S | {kind:"uploading"}` (keep its object-URL revoke logic) and use it for both. Render the clip block under the snapshot. Style `video` like the snapshot image (max-width 100%).
- [ ] **Step 4:** `npm test` → PASS; `npm run build` → no type errors.
- [ ] **Step 5:** Commit `feat(p26): alert detail plays the escalation clip`.

### Task 6: Live check on hearthguard-2026

- [ ] **Step 1:** `npm test && npm run test:rules && npm run build` → all pass; record counts.
- [ ] **Step 2:** Deploy Storage rules and hosting from this branch: `cd .. && npx -y firebase-tools@latest deploy --only storage,hosting --project hearthguard-2026` (the `hosted:firebase` touch). This is outward-facing: confirm with the user first.
- [ ] **Step 3:** On the hub, trigger an unattended fire (lighter or demo fire clip, nobody in the room). Check that the event's `clipPath` is set and `clip.webm` exists in Storage.
- [ ] **Step 4:** Open the alert on the Pixel 7a; the clip plays. A push-only or sound-only rule produces no `clip.webm`.
- [ ] **Step 5:** Record the results for the `/pick done P26` Log entry.

## Finishing

- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P26` first, which closes the item and then finishes the branch.
- Already in this item's worktree; do not create another worktree.
