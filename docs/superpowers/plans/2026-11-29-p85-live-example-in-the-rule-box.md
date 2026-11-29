# P85 Live Example in the Rule Box Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The new-rule box's placeholder shows an on-device Nano description of what a live camera sees, refreshed every 6 s, without slowing safety checks.

**Architecture:** The router gains `describeScene()`, a spare-time Nano job that runs only when no safety check is running or queued, on the newest frame a camera's pipeline already produced (no extra camera sampling). The hub adapter forwards it; a small hook in the rule box calls it every 6 s while the box is empty and puts the result in the placeholder.

**Tech Stack:** TypeScript, React, Vitest + Testing Library, Firebase AI Logic (`firebase/ai`, `InferenceMode.ONLY_ON_DEVICE`).

**Spec:** `docs/superpowers/specs/2026-11-29-p85-live-example-in-the-rule-box-design.md`

## Global Constraints

- On-device only: the scene runner uses `InferenceMode.ONLY_ON_DEVICE`; `describeScene` returns `null` in `cloud-vision` and `paused` modes. Never `PREFER_ON_DEVICE`, never `cloudVision`.
- Safety checks first: a scene call never starts while `busy` or `queue.size() > 0`; after it ends, `pump()` runs.
- The scene call records no decision, writes no event, uploads nothing, and does not touch stats counters.
- Refresh period 6 s (`LIVE_EXAMPLE_MS = 6_000`), only while the new-rule `describe` box is mounted and empty.
- Fixed fallback placeholder stays exactly `Tell me if the dog gets on the sofa…`.
- Scene: at most 10 words asked, trimmed, capped at 80 characters (`MAX_SCENE_CHARS = 80`).
- UI copy is English. Run tests from `web/`: `npx vitest run <path>`.

## Review Focus

- Nano answers slowly (a scene call longer than 6 s): the hook never has two calls in flight, and the router never has a scene call and a check running together.
- The user types while a scene call is in flight: the late result must not replace anything visible, and the refresh stops.
- Frames that are old (a camera that stopped, detached, or a quiet room's 30 s heartbeat): no scene from a frame older than `SCENE_FRESH_MS = 30_000`; a detached camera is forgotten.
- The same frame asked twice (quiet room, one camera): reuse the cached scene, no second Nano call.
- Router stopped or not ready (adapter before start, disconnected router, fake): `describeScene` resolves `null`, never throws into the UI.

---

## File structure

- `web/src/inference/router/scenePrompt.ts` (new): prompt, JSON schema, parser for the scene reply.
- `web/src/inference/router/deviceModel.ts`: `onDeviceSceneRunner(ai)`.
- `web/src/inference/router/router.ts`: `RouterDeps.scene?`, newest-frame memory, `describeScene()`.
- `web/src/inference/router/firebaseRouter.ts`: wires `scene: onDeviceSceneRunner(ai)`.
- `web/src/ui/hub/routerPort.ts`, `routerAdapter.tsx`, `fakeRouter.ts`: `describeScene?()` on `HubRouter`.
- `web/src/ui/hub/rules/useLiveExample.ts` (new): the 6 s hook and `formatExample`.
- `web/src/ui/hub/rules/CustomEditor.tsx`, `RulesDrawer.tsx`, `web/src/ui/hub/HubScreen.tsx`: `liveExample` prop wiring.

### Task 1: Scene prompt and on-device scene runner

**Files:**
- Create: `web/src/inference/router/scenePrompt.ts`
- Modify: `web/src/inference/router/deviceModel.ts`
- Test: `web/src/inference/router/scenePrompt.test.ts`

**Interfaces:**
- Produces: `SCENE_PROMPT: string`, `SCENE_JSON_SCHEMA: object`, `MAX_SCENE_CHARS = 80`, `parseScene(text: string): string | null`, `onDeviceSceneRunner(ai: AI): FrameRunner`.

- [ ] **Step 1: Write failing tests** in `scenePrompt.test.ts`:
  - `parseScene('{"scene":"  A mug on the kitchen counter. "}')` → `"A mug on the kitchen counter."`
  - `parseScene('{"scene":""}')`, `parseScene("not json")`, `parseScene('{"x":1}')` → `null`
  - a 200-char scene → result length ≤ 80 and ends with `…`
  - `SCENE_PROMPT` contains `"at most 10 words"`; `SCENE_JSON_SCHEMA` has `required: ["scene"]`.
- [ ] **Step 2:** `npx vitest run src/inference/router/scenePrompt.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement.** `SCENE_PROMPT`: "You are a home camera. Describe what this camera frame shows in at most 10 words, as a plain phrase like \"A mug on the kitchen counter\". Do not guess at things you cannot see. Answer with JSON only: {\"scene\": \"...\"}." Schema `{type:"object", properties:{scene:{type:"string"}}, required:["scene"], additionalProperties:false}`. `parseScene` collapses whitespace, caps at 79 chars + `…`. `onDeviceSceneRunner` mirrors `onDeviceRunner` with `promptOptions: { responseConstraint: SCENE_JSON_SCHEMA }` (a separate model object, since the constraint is fixed per model).
- [ ] **Step 4:** run the test → PASS.
- [ ] **Step 5:** commit `feat(P85): scene prompt and on-device scene runner`.

### Task 2: `describeScene()` in the router

**Files:**
- Modify: `web/src/inference/router/router.ts`, `firebaseRouter.ts`
- Test: `web/src/inference/router/scene.test.ts` (new; copy the harness shape of `router.test.ts` `setup()` with a `scene` runner added; reuse its `fakeSource`/`fakePipeline` helpers if exported, else export them from where they live)

**Interfaces:**
- Consumes: `SCENE_PROMPT`, `parseScene` (Task 1).
- Produces: `RouterDeps.scene?: FrameRunner`; `Router.describeScene(): Promise<{ sourceId: string; sourceName: string; scene: string } | null>`; exported `SCENE_TIMEOUT_MS = 10_000`, `SCENE_FRESH_MS = 30_000`.

Behaviour:
- `onCandidate` stores `{ jpeg: c.jpeg, at: c.at }` per source in a `newest` map **before** the `anyVisual()`/mode early returns. Detach deletes the source from `newest` and the scene cache.
- `describeScene()` returns `null` when: no `deps.scene`, `stopped`, `mode() !== "running"`, `busy`, or `queue.size() > 0`.
- Picks the next attached source in round-robin order whose newest frame has `now() - at <= SCENE_FRESH_MS`; none → `null`.
- If that frame is the same `Blob` the cache holds for the source, returns the cached scene without calling Nano.
- Otherwise sets `busy = true`, calls `deps.scene({ prompt: SCENE_PROMPT, jpeg, timeoutMs: SCENE_TIMEOUT_MS })` under `withDeadline(…, SCENE_TIMEOUT_MS)`, parses with `parseScene`; in `finally` sets `busy = false` and calls `pump()`. Errors and unparseable replies → `null`. Nothing recorded in stats.

- [ ] **Step 1: Write failing tests** (`describe("createRouter: describeScene (P85)")`):
  - `returns the scene for the newest frame`: attach, emit a candidate, `describeScene()` → `{ sourceId: "cam1", sourceName, scene: "A mug on the counter" }`; `scene` called once with `prompt === SCENE_PROMPT`; `device` not called by it; `router.stats.snapshot()` decision count unchanged by the scene call.
  - `null while a safety check is running`: make `device` hang (unresolved promise), emit a candidate so a check starts, then `describeScene()` → `null`, `scene` not called.
  - `null while a frame is queued` (check running for cam1 + queued frame for cam2) → `null`.
  - `a safety frame waits for the scene call, then goes next`: `scene` hangs; start `describeScene()`; emit a candidate → `device` not called yet; resolve scene → after flush `device` called once.
  - `null in cloud-vision and paused mode`: `setAvail("unavailable")` (with and without consent) → `null`; `scene` and `cloudVision` not called.
  - `same frame → cached, no second call`; `new frame → new call`.
  - `stale frame`: advance time past `SCENE_FRESH_MS` → `null`.
  - `round robin`: two cameras with fresh frames → successive calls alternate `sourceId`.
  - `runner throws or returns junk → null`, and a later candidate still gets checked (busy cleared).
  - `no scene dep → null`.
- [ ] **Step 2:** `npx vitest run src/inference/router/scene.test.ts` → FAIL.
- [ ] **Step 3:** implement per Behaviour above; add `scene: onDeviceSceneRunner(ai)` in `firebaseRouter.ts`.
- [ ] **Step 4:** `npx vitest run src/inference/router` → all PASS (existing router tests unchanged).
- [ ] **Step 5:** commit `feat(P85): router describeScene spare-time job`.

### Task 3: Hub port, adapter and fake

**Files:**
- Modify: `web/src/ui/hub/routerPort.ts`, `routerAdapter.tsx`, `fakeRouter.ts`
- Test: `web/src/ui/hub/routerAdapter.test.tsx`, `fakeRouter` test if one exists (else in `routerAdapter.test.tsx`)

**Interfaces:**
- Consumes: `Router.describeScene` (Task 2).
- Produces: `HubRouter.describeScene?(): Promise<{ sourceName: string; scene: string } | null>`.

- [ ] **Step 1: Failing tests:** adapter before ready → resolves `null`; after ready forwards the inner result (`sourceName`, `scene`); inner rejection → `null`. Fake router `describeScene()` returns a non-empty canned scene and successive calls differ.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement: adapter `describeScene() { return inner && ready ? inner.describeScene().catch(() => null) : Promise.resolve(null) }`, mapped to `{ sourceName, scene }`. Fake: rotate through 3 canned scenes ("Kitchen cam" / "A mug on the kitchen counter", etc.).
- [ ] **Step 4:** `npx vitest run src/ui/hub/routerAdapter.test.tsx` → PASS.
- [ ] **Step 5:** commit `feat(P85): hub router forwards describeScene`.

### Task 4: Live example in the rule box

**Files:**
- Create: `web/src/ui/hub/rules/useLiveExample.ts`
- Modify: `web/src/ui/hub/rules/CustomEditor.tsx`, `RulesDrawer.tsx`, `web/src/ui/hub/HubScreen.tsx`
- Test: `web/src/ui/hub/rules/useLiveExample.test.tsx`, `CustomEditor.test.tsx`

**Interfaces:**
- Consumes: `HubRouter.describeScene?` (Task 3).
- Produces: `LIVE_EXAMPLE_MS = 6_000`; `FIXED_EXAMPLE = "Tell me if the dog gets on the sofa…"`; `formatExample(r: { sourceName: string; scene: string }): string` → `` `${sourceName}: ${lowerFirst(scene)}` `` (e.g. `"Kitchen cam: a mug on the kitchen counter"`); `useLiveExample(fetch: (() => Promise<{ sourceName: string; scene: string } | null>) | undefined, active: boolean): string` (returns the placeholder text); `CustomEditor` prop `liveExample?: () => Promise<{ sourceName: string; scene: string } | null>`; `RulesDrawer` prop of the same name passed through for the new-rule editor only.

- [ ] **Step 1: Failing tests** (fake timers):
  - `useLiveExample`: no fetch → `FIXED_EXAMPLE`; first call at once when active, shows `formatExample` of it; next call after 6 s; a call that takes 10 s → no second call in flight (calls counted); `null` result keeps the last shown text (fixed if none); `active` false → no calls, and a result arriving after `active` went false is ignored; unmount clears the timer.
  - `CustomEditor`: with `liveExample` resolving `{sourceName:"Kitchen cam", scene:"A mug on the kitchen counter"}`, the `#rule-describe` placeholder becomes `"Kitchen cam: a mug on the kitchen counter"`; after typing, `liveExample` is not called again over 12 s; without `liveExample` the placeholder is `FIXED_EXAMPLE`; editing an existing rule never calls it.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement. Hook: `setTimeout` chain (schedule the next call 6 s after the previous one settles; first call immediately), an `alive`/generation ref to drop late results. `CustomEditor` passes `active = rule === null && !!writer && describe === ""`. `RulesDrawer` passes `liveExample` only to the new-rule `CustomEditor`. `HubScreen` passes `liveExample={router.describeScene ? () => router.describeScene!() : undefined}`.
- [ ] **Step 4:** `npx vitest run src/ui/hub` → PASS; then the full suite `npx vitest run` and `npx tsc -b` (or the project's typecheck script) → clean.
- [ ] **Step 5:** commit `feat(P85): live scene example in the new-rule box`.

### Task 5: Check in Chrome on the hosted demo

- [ ] Build and deploy hosting (`hosted:firebase` is not in P85's touches: deploy only with the owner's go-ahead; otherwise check on the local dev server with the demo).
- [ ] In Chrome with Nano: open the demo, open Rules → New rule; confirm the placeholder changes about every 6 s to match the playing clip, stops after typing, and the hub's decision log/counters show no cloud call from it. With `?nano=off`: the fixed example stays.
- [ ] Record results (screenshot path) for the item Log.
