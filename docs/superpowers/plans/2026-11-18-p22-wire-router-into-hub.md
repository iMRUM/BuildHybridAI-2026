# P22 Wire the Router into the Hub Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Production `/hub` drives P08's real router with the hub's own pipelines, so counts, latencies, Nano status and the pause/consent banner are real.

**Architecture:** A synchronous `HubRouter` adapter (`web/src/ui/hub/routerAdapter.ts`) starts P08's router in the background (hub lock → create → watch rules → start), queues `attach` calls until it is ready, and maps `StatsSnapshot` + Nano availability onto `HubRouterSnapshot`. P08's `Decision` gains `sourceId`.

**Tech Stack:** TypeScript, React 19, Vite, Vitest + Testing Library, Firebase AI Logic.

**Spec:** `docs/superpowers/specs/2026-11-18-p22-wire-router-into-hub-design.md`

## Global Constraints

- No router behaviour changes beyond adding `sourceId` to decisions.
- One router and one pipeline per source per hub (no second router, no second pipeline).
- `?fakeRouter` works only in dev builds (`import.meta.env.DEV`).
- UI copy is English. No secrets in the repo.
- Run commands from `web/`: `npm test`, `npm run build`.

## Review Focus

1. `stop()` while init is still in flight (StrictMode double mount): the lock must be released, the late-created router stopped, rules unsubscribed; no router keeps running. → Task 2 test "stop during init".
2. A second hub tab (lock not acquired): snapshot `state: "locked"`, `connected: false`, no router created. → Task 2 test "locked".
3. `attach` before ready, then `detach` before ready: the source must never reach the router. → Task 2 test "detach before ready".
4. `detach` of an unknown or already-ended source: no throw. → Task 2 test.
5. `createRouter`/`start` rejects (e.g. Remote Config fetch fails): the hub must not hang on "starting" silently; snapshot `state: "off"` with `error` text shown. → Task 2 test "init failure".

---

### Task 1: `sourceId` on P08 decisions

**Files:**
- Modify: `web/src/inference/router/stats.ts` (`Decision`), `web/src/inference/router/router.ts` (`base()` ~line 111), `web/src/inference/router/audio.ts` (both `base` objects, ~lines 60 and 131, and any decision literal with `sourceName: source.name`)
- Modify: `web/src/ui/hub/routerPort.ts:40` (drop the "no sourceId today" comment; keep the field optional for the fake/disconnected routers)
- Test: `web/src/inference/router/router.test.ts`, `web/src/inference/router/audio.test.ts`

**Interfaces:**
- Produces: `Decision.sourceId?: string`, set to the source's id on every decision about a source (frame checks, drops, confirms, vision, audio). Presence/start errors without a source leave it unset.

- [ ] **Step 1:** Add to an existing frame-check test in `router.test.ts`: `expect(router.stats.snapshot().log[0].sourceId).toBe(<attached source id>)`; and in `audio.test.ts` an audio decision has `sourceId === source.id`.
- [ ] **Step 2:** `npm test -- src/inference/router` → FAIL (`undefined`).
- [ ] **Step 3:** Add `sourceId?: string` to `Decision`; `base(c)` takes `{ sourceId; sourceName; room; at }` and copies `sourceId` (FrameCandidate already has it); audio bases add `sourceId: source.id`.
- [ ] **Step 4:** `npm test -- src/inference/router` → PASS.
- [ ] **Step 5:** Commit `feat(router): record sourceId on decisions`.

### Task 2: `createRouterAdapter`

**Files:**
- Create: `web/src/ui/hub/routerAdapter.ts`
- Modify: `web/src/ui/hub/routerPort.ts` (add `setSettings?(s: HouseholdSettings): void` to `HubRouter`; add `error?: string` to `HubRouterSnapshot`)
- Test: `web/src/ui/hub/routerAdapter.test.tsx`

**Interfaces:**
- Consumes: P08 `Router` (`stats.subscribe/snapshot`, `start`, `stop`, `attach({source, pipeline}) => detach`, `setRules`, `setSettings`, `availability`, `onAvailability`), `acquireHubLock`, `createFirebaseRouter`, `watchRules(db, hid, cb) => unsub`, `NanoPauseBanner`.
- Produces:
  ```ts
  export type AdapterDeps = {
    acquireLock: (hid: string) => Promise<{ release(): void } | null>;
    createRouter: (hid: string) => Promise<Router>;
    watchRules: (hid: string, cb: (rules: Rule[]) => void) => () => void;
  };
  export function createRouterAdapter(opts: { hid: string; deps?: Partial<AdapterDeps> }): HubRouter;
  export function toHubSnapshot(s: StatsSnapshot, a: NanoAvailability): HubRouterSnapshot;
  ```

Mapping (`toHubSnapshot`): `connected: true`; `state: s.state`; `model`: `available`→`{state:"available"}`, `downloading`→`{state:"downloading", progress:null}`, `downloadable`, `unavailable`; `device` = `s.device` minus `paused`; `cloud.audioChecks = s.cloud.audio`, `cloud.visionChecks = s.cloud.vision`, other cloud fields copied (drop `tokens`); `framesUploaded` copied; `audioClipsUploaded = s.cloud.audio`; `framesUploadedWithoutCause` copied; `queueDepth` copied; `recent = s.log` (same objects). Before ready: `emptySnapshot` with `state: "starting"` (or `"locked"`, or `"off"` + `error`). The adapter caches the mapped snapshot and recomputes only on a stats/availability notification or its own state change, then notifies subscribers.

- [ ] **Step 1: Write failing tests** with a fake `Router` built on the real `RouterStats` (schedule fn runs immediately) and `vi.fn()` deps:
  - `toHubSnapshot` maps a stats snapshot with `cloud.audio: 3, cloud.vision: 2` → `audioClipsUploaded 3`, `cloud.audioChecks 3`, `cloud.visionChecks 2`, `recent === s.log`; `"downloading"` → `{state:"downloading",progress:null}`.
  - "starting then running": snapshot `state "starting"`, `connected false` right after create; after init resolves, `connected true`, `start` called once, rules from `watchRules` callback reach `router.setRules`.
  - "attach before ready is flushed": `attach("s1", p, src)` before init → after init `router.attach` called with `{source: src, pipeline: p}`.
  - "detach before ready": attach then detach before init → `router.attach` never called.
  - "detach unknown" doesn't throw; re-`attach("s1")` calls the previous detacher first.
  - "setSettings": before and after ready, the latest settings reach `router.setSettings` (before `start`).
  - "locked": `acquireLock` resolves `null` → `state "locked"`, `createRouter` not called.
  - "stop during init": `stop()` before `createRouter` resolves → when it resolves, `router.stop` called, lock released, rules unsubscribed, snapshot stays not connected.
  - "init failure": `createRouter` rejects with `Error("rc down")` → `state "off"`, `error "rc down"`, lock released.
  - "stop": calls all detachers, `router.stop`, rules unsub, lock release; subscribers notified of a state change after ready (stats emit) only while not stopped.
  - "Banner": renders nothing before ready; after ready with availability `"unavailable"` renders P08's banner text "On-device AI isn't ready on this hub".
- [ ] **Step 2:** `npm test -- src/ui/hub/routerAdapter` → FAIL (module missing).
- [ ] **Step 3:** Implement. Defaults: `acquireLock = acquireHubLock`, `createRouter = createFirebaseRouter`, `watchRules = (hid, cb) => watchRules(db, hid, cb)` (import lazily-safe; tests always inject). `Banner` is a component defined once per adapter that uses `useSyncExternalStore` on the adapter and renders `<NanoPauseBanner router={inner} />` when the inner router exists.
- [ ] **Step 4:** `npm test -- src/ui/hub/routerAdapter` → PASS.
- [ ] **Step 5:** Commit `feat(hub): adapter from P08 router to HubRouter`.

### Task 3: Use the adapter on `/hub`

**Files:**
- Modify: `web/src/ui/hub/useHubRouter.ts` (`pickRouter(search: string, hid: string): HubRouter` → fake in dev with `?fakeRouter`, else `createRouterAdapter({ hid })`)
- Modify: `web/src/ui/hub/HubScreen.tsx` (`WithHousehold` passes `uid`; an effect calls `router.setSettings?.(household.household.settings)` when ready/changed; show `snap.error` as a `banner error` "Couldn't start the hub: <error>")
- Modify: `web/src/ui/hub/HybridStrip.tsx` only if `state "starting"` has no copy yet (show "Starting…").
- Remove `disconnectedRouter.ts` + `nanoProbe.ts` only if nothing else imports them after this change; otherwise leave them.
- Test: `web/src/ui/hub/routers.test.ts`, `web/src/ui/hub/HubScreen.test.tsx`

**Interfaces:**
- Consumes: `createRouterAdapter` (Task 2), `HubRouter.setSettings?`, `HubRouterSnapshot.error?`.

- [ ] **Step 1:** Tests: `pickRouter("", "u1")` is not the fake (`isFake` false) and its snapshot starts `state "starting"` (mock `./routerAdapter` with `vi.mock` returning a stub to avoid Firebase); `pickRouter("?fakeRouter=1","u1")` is fake in dev. HubScreen: with a stub router whose snapshot has `error: "rc down"`, the text "Couldn't start the hub: rc down" is shown; a router with `setSettings` spy receives settings passed via deps (add optional `settings?: HouseholdSettings` to `Deps` and the effect in `HubBody`).
- [ ] **Step 2:** `npm test -- src/ui/hub` → new tests FAIL.
- [ ] **Step 3:** Implement as listed.
- [ ] **Step 4:** `npm test` (all) and `npm run build` → PASS, no type errors.
- [ ] **Step 5:** Commit `feat(hub): run P08's router on /hub`.

### Task 4: Live verification in Chrome (owner's Chrome, emulators)

- [ ] Start emulators (`firebase emulators:start --only firestore,auth` from repo root, as in P08's log) and `npm run dev`; use App Check debug token as P08 did.
- [ ] `/hub` with `assets/demo/fire-unattended.mp4` as a file source in "Kitchen": hybrid strip shows non-zero on-device checks with latencies and ≥1 cloud confirmation with latency; decision log rows; the tile shows a verdict.
- [ ] Nano status on `/hub` equals `/debug/router` (stop the hub tab first: one tab holds the lock).
- [ ] `/hub?nano=off`: P08 pause banner; consent → cloud-vision mode, strip state reflects it.
- [ ] Record results in the P22 item Log via `/pick done P22`.
