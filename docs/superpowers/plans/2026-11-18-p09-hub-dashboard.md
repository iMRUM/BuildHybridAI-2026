# P09 Hub Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the `/hub` placeholder with the real hub dashboard: hybrid strip, source tiles, live event timeline, wired to a typed `HubRouter` interface ready for P08.

**Architecture:** Pure selectors (`decisionPath`, `verdict`) and a `HubRouter` port live in `web/src/ui/hub`. Hooks own side effects (`useHubSources` for sources + pipelines + restart, `useEvents`/`useRuleIndex` for Firestore, `useHubRouter` for router snapshots). Presentational components (`HybridStrip`, `SourceTile`, `EventTimeline`, `AddSourcePanel`) are composed by `HubScreen`, which takes injectable deps for tests.

**Tech Stack:** React 19, TypeScript, Vite, vitest + Testing Library (jsdom), Firebase Firestore (emulator), P05 repos, P07 sources/triggers.

**Spec:** `docs/superpowers/specs/2026-11-18-p09-hub-dashboard-design.md`

> **For the chain:** You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`). When reaching `superpowers:finishing-a-development-branch`, run `/pick done P09` first.

## Global Constraints

- All new code in `web/src/ui/hub/`; the only change elsewhere is an optional `onError` on `watchEvents` in `web/src/rules/eventsRepo.ts` (Task 2).
- English UI, plain calm copy. No invented numbers: when `connected` is false, counts render as "—".
- Badges and severity carry text or shape, never colour alone.
- Fake router only behind `import.meta.env.DEV && ?fakeRouter=1`, labelled "FAKE DATA".
- Never call `manager.load()` to restart one source.
- Never use browser `alert`/`confirm`/`prompt`.
- CSS in `web/src/ui/hub/hub.css` using the tokens in `web/src/styles.css`; widen via `.container:has(.hub)`.
- Commands run from `web/`: `npm test`, `npm run build`.

## Review Focus

1. **Event with `createdAt: null`** (local pending write) must render "just now" and sort first, not crash on `.toDate()`. Test in Task 1 (`eventTime`).
2. **A tile's source is removed while its pipeline is starting** — the late pipeline must be stopped, not leaked. Test in Task 4.
3. **Retry pressed twice quickly** must not start two pipelines for one source. Test in Task 4.
4. **Router snapshot with an unknown `outcome` or `latencyMs: null`** must render "—" for latency and not overwrite the verdict. Tests in Tasks 1 and 5.
5. **`LanguageModel` global missing or `availability()` throwing** → model status `unavailable`, no uncaught error. Test in Task 3.

---

### Task 1: Hub port types and pure selectors

**Files:**
- Create: `web/src/ui/hub/routerPort.ts`, `web/src/ui/hub/decisionPath.ts`, `web/src/ui/hub/verdict.ts`, `web/src/ui/hub/format.ts`
- Test: `web/src/ui/hub/decisionPath.test.ts`, `web/src/ui/hub/verdict.test.ts`, `web/src/ui/hub/format.test.ts`

**Interfaces:**
- Produces (`routerPort.ts`): `HubOutcome`, `HubDecision`, `HubModelStatus`, `HubRouterState`, `Lat`, `HubRouterSnapshot`, `HubRouter` exactly as the spec's "The `HubRouter` interface" block (with `sourceId?`, `audioClipsUploaded`, states incl. `"locked" | "stopped" | "off"`), plus `VERDICT_OUTCOMES: ReadonlySet<HubOutcome>` = `match, no-match, confirmed, dismissed, undecided, failed, rejected` and `emptySnapshot(model: HubModelStatus): HubRouterSnapshot` (`connected:false`, `state:"off"`, zeros, `recent: []`). `HubRouter.attach(sourceId: string, pipeline: Pipeline, source: LiveSource)`.
- Produces (`decisionPath.ts`): `type PathKind = "device" | "pending" | "device-cloud-confirmed" | "dismissed" | "fail-open" | "cloud-audio" | "cloud-vision"`; `decisionPath(e: EventDoc, rule: Rule | undefined): { kind: PathKind; text: string }`.
- Produces (`verdict.ts`): `type TileVerdict = { text: string; tone: "ok" | "warning" | "critical" | "muted"; badge: "on-device" | "cloud ✓" | "cloud ✗" | "cloud vision" | "audio · cloud" | null; at: number | null; lastCheckFailed: boolean }`; `tileVerdict(source: { id: string; name: string; room: string }, decisions: HubDecision[] | null, events: EventDoc[], rules: Map<string, Rule>): TileVerdict`.
- Produces (`format.ts`): `eventTime(e: EventDoc, now: number): string` ("just now" when `createdAt` null or < 60 s; else `HH:MM` local), `ago(at: number, now: number): string` ("12 s ago", "3 min ago"), `ms(n: number | null): string` ("—" for null; "5.4 s" ≥ 1000; "820 ms").

- [ ] **Step 1: Write failing tests**

`decisionPath.test.ts` — one test per path, with an `event(partial)` helper building a full `EventDoc`:
```ts
expect(decisionPath(event({ device: dv, cloud: null, status: "confirmed" }), rule({ confirmInCloud: false })).text).toBe("on-device");
expect(decisionPath(event({ device: dv, cloud: null, status: "pending" }), r).text).toBe("on-device → checking in the cloud…");
expect(decisionPath(event({ device: dv, cloud: cv(true), status: "confirmed" }), r).text).toBe("on-device → cloud confirmed");
expect(decisionPath(event({ device: dv, cloud: cv(false), status: "dismissed" }), r).text).toBe("on-device → cloud said no (false alarm avoided)");
expect(decisionPath(event({ device: dv, cloud: null, status: "confirmed" }), rule({ confirmInCloud: true })).text).toBe("on-device → cloud didn't answer, alert sent anyway");
expect(decisionPath(event({ device: null, cloud: cv(true), modality: "audio" }), r).text).toBe("cloud (audio)");
expect(decisionPath(event({ device: null, cloud: cv(true), modality: "visual" }), r).text).toBe("cloud vision");
// unknown rule (deleted custom rule) + device only + confirmed → "on-device"
```
`verdict.test.ts`:
- `no decisions, no events → { text: "No checks yet", tone: "muted", badge: null }`
- `router decision no-match → "✓ Nothing to report", tone ok, badge "on-device"`
- `newest decision "paused" after a "match" → verdict still from the match` (housekeeping never overwrites)
- `newest decision "failed" after "no-match" → no-match text, lastCheckFailed true`
- `unknown outcome string → ignored` (cast `"weird" as HubOutcome`)
- `decision matched by sourceName+room when sourceId absent; a decision for another source with same name but other room is ignored`
- `decisions null (router disconnected) → newest event for source.id: confirmed critical → tone critical, text "⚠ <ruleName>", badge from path ("cloud ✓" for device-cloud-confirmed)`
- `dismissed event → "Cloud said no — false alarm avoided", tone muted, badge "cloud ✗"`
- `pending event → "Checking in the cloud…"`

`format.test.ts`: `eventTime` with `createdAt: null` → "just now"; `ms(null)` → "—"; `ms(5400)` → "5.4 s"; `ms(820)` → "820 ms"; `ago(now-12_000, now)` → "12 s ago".

- [ ] **Step 2: Run** `npm test -- src/ui/hub` → FAIL (modules missing).
- [ ] **Step 3: Implement** the four files. In `tileVerdict`, with decisions, pick the first (newest-first array) entry for the source whose outcome is in `VERDICT_OUTCOMES`; badge `on-device` for `where:"device"`, `cloud ✓`/`cloud ✗` for `confirm` confirmed/dismissed, `cloud vision` for `kind:"vision"`, `audio · cloud` for `kind:"audio"`; `match`/`confirmed` tone from the matched rule's severity (first `ruleIds` entry in `rules`, default `warning`).
- [ ] **Step 4: Run** `npm test -- src/ui/hub` → PASS.
- [ ] **Step 5: Commit** `feat(hub): router port types and pure selectors`.

### Task 2: Firestore hooks (events with error, rule index)

**Files:**
- Modify: `web/src/rules/eventsRepo.ts` (`watchEvents` opts gains `onError?: (e: Error) => void`, passed as `onSnapshot`'s error callback)
- Create: `web/src/ui/hub/useEvents.ts`
- Test: `web/src/ui/hub/useEvents.test.tsx`

**Interfaces:**
- Produces: `type EventsState = { status: "loading" } | { status: "ready"; events: EventDoc[] } | { status: "error"; message: string; retry: () => void }`; `useEvents(hid: string, watch?: typeof watchEvents): EventsState` (limit 50); `useRuleIndex(hid: string, watch?: typeof watchRules): Map<string, Rule>`. Both take an injectable `watch` for tests and unsubscribe on unmount / hid change.

- [ ] **Step 1: Failing tests** with a fake `watch` capturing `cb` and `opts.onError`: emits → `ready` with events; `onError(new Error("permission-denied"))` → `error` with that message; calling `retry()` re-subscribes (fake called twice, first unsubscribe called); unmount calls unsubscribe; `useRuleIndex` maps by id.
- [ ] **Step 2: Run** `npm test -- src/ui/hub/useEvents` → FAIL.
- [ ] **Step 3: Implement** the `watchEvents` option and the hooks.
- [ ] **Step 4: Run** `npm test` (whole suite, eventsRepo tests included) → PASS.
- [ ] **Step 5: Commit** `feat(hub): live events and rule index hooks`.

### Task 3: Router implementations and hook

**Files:**
- Create: `web/src/ui/hub/nanoProbe.ts`, `web/src/ui/hub/disconnectedRouter.ts`, `web/src/ui/hub/fakeRouter.ts`, `web/src/ui/hub/useHubRouter.ts`
- Test: `web/src/ui/hub/nanoProbe.test.ts`, `web/src/ui/hub/disconnectedRouter.test.ts`, `web/src/ui/hub/fakeRouter.test.ts`

**Interfaces:**
- Consumes: Task 1 `HubRouter`, `emptySnapshot`, `HubModelStatus`.
- Produces: `probeNano(g?: { LanguageModel?: { availability(): Promise<string> } }): Promise<HubModelStatus>` (default `globalThis`; maps `available|downloadable|downloading|unavailable`, anything else / missing / throw → `unavailable`); `disconnectedRouter(opts?: { probe?: () => Promise<HubModelStatus>; intervalMs?: number }): HubRouter` (probe on create and every `intervalMs` = 60_000; notifies subscribers on change; `stop()` clears the timer); `fakeRouter(opts?: { tickMs?: number; now?: () => number }): HubRouter` (`connected:true`, `state:"running"`, every `tickMs` = 3000 appends a synthetic `HubDecision` for an attached source, incrementing counts; `recent` capped at 200); `useHubRouter(router: HubRouter): HubRouterSnapshot` via `useSyncExternalStore`; `pickRouter(search: string): HubRouter` returning `fakeRouter()` only when `import.meta.env.DEV && new URLSearchParams(search).has("fakeRouter")`, else `disconnectedRouter()`; `isFake(r: HubRouter): boolean`.

- [ ] **Step 1: Failing tests**: `probeNano({})` → `{state:"unavailable"}`; throwing `availability` → unavailable; `"downloading"` → `{state:"downloading", progress:null}`; `disconnectedRouter` with fake timers: snapshot `connected:false`, model updates after probe resolves and subscriber fires, `stop()` stops polling; `fakeRouter` after `attach` + 2 ticks has 2 decisions with that `sourceId` and `device.checks` 2, `latencyMs` numbers.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** Snapshots must be referentially stable between changes (required by `useSyncExternalStore`).
- [ ] **Step 4: Run** `npm test -- src/ui/hub` → PASS.
- [ ] **Step 5: Commit** `feat(hub): disconnected and dev fake routers, nano probe`.

### Task 4: `useHubSources` — sources, pipelines, restart

**Files:**
- Create: `web/src/ui/hub/useHubSources.ts`
- Test: `web/src/ui/hub/useHubSources.test.tsx`

**Interfaces:**
- Consumes: `SourceManager` (`load`, `list`, `addLocal`, `addFile`, `provideFile`, `remove`), `startPipeline`, `LiveSource`, `Pipeline`, Task 1 `HubRouter`.
- Produces: `type HubSourceView = { source: LiveSource; status: LiveSourceStatus; error: string | null; stream: MediaStream | null; level: number | null /* dBFS */; throttled: boolean }`; `useHubSources(manager: SourceManager, router: HubRouter, start?: typeof startPipeline): { sources: HubSourceView[]; loadError: string | null; throttled: boolean; retry(id: string): void; provideFile(id: string, f: File): void; remove(id: string): Promise<void>; refresh(): void }`.
- Behaviour: on mount `manager.load()`; for each source not `needs-input`, `source.start()` → `start(source)` → `router.attach(id, p, source)`; subscribe to `source.onStatus` and pipeline `level`; poll `p.stats().throttled` every 2 s. `retry(id)`: if a restart for that id is in flight, ignore; else `pipeline.stop()`, `router.detach(id)`, `source.stop()`, then the same start sequence on the **same** object. `provideFile` → `manager.provideFile` then start the returned source. `remove` → detach, stop pipeline, `manager.remove`. Unmount: detach all, stop pipelines and sources. A pipeline that resolves after its source was removed or the hook unmounted is stopped immediately.

- [ ] **Step 1: Failing tests** with a fake manager holding fake `LiveSource`s (controllable `onStatus`, `start` returning a stub `MediaStream`) and a fake `start` returning stub pipelines with `stop` spies, and a spy router:
  - loads and attaches each live-capable source; `needs-input` source is not started
  - status `ended` emitted → view shows `ended`; `retry(id)` stops old pipeline, calls `source.stop` then `source.start` on the same object, attaches a new pipeline; `manager.load` called only once overall
  - `retry` twice synchronously → `start` called once more, not twice
  - remove while the pipeline promise is pending → when it resolves, its `stop` is called and it is never attached
  - unmount stops every pipeline and source and detaches each
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(hub): source lifecycle hook with per-source restart`.

### Task 5: Presentational components

**Files:**
- Create: `web/src/ui/hub/HybridStrip.tsx`, `web/src/ui/hub/SourceTile.tsx`, `web/src/ui/hub/EventTimeline.tsx`
- Test: `web/src/ui/hub/HybridStrip.test.tsx`, `web/src/ui/hub/SourceTile.test.tsx`, `web/src/ui/hub/EventTimeline.test.tsx`

**Interfaces:**
- Consumes: Tasks 1–4 types and selectors.
- Produces: `HybridStrip({ snap: HubRouterSnapshot; fake?: boolean })`; `SourceTile({ view: HubSourceView; verdict: TileVerdict; alert: Severity | null; onRetry(): void; onPickFile(f: File): void; onRemove(): void })`; `EventTimeline({ state: EventsState; rules: Map<string, Rule>; now?: number })`.
- Copy (exact):
  - Model pill: `Gemini Nano ready` / `Downloading model…` (+ ` 42%` when progress) / `On-device AI unavailable — cameras paused` / `Gemini Nano can be downloaded` / state `cloud-vision` → `Cloud vision mode`.
  - Counter connected: `{N} on-device checks · {M} cloud confirmations · {K} frames left the home, all with a reason · {J} sound clips checked in the cloud`; latencies `on-device {ms(median)} median · cloud {ms(median)} median`.
  - Counter disconnected: `Router not connected yet — counts appear when the hybrid loop is running.`
  - Locked: `The hub is already running in another tab.`
  - Tab hidden: `Keep this tab visible — camera checks slow down when it's hidden.`
  - Tile states per spec table: `Connecting…`, `Pick the video file again to resume` + **Pick file**, `This source isn't set up on this laptop`, error text + **Retry**, `Camera disconnected` (video) / `Video ended` (file) / `Microphone disconnected` (audio-only) + **Reconnect**.
  - Timeline empty: `No events yet. When a rule matches, it shows up here.`; error: message + **Retry**.
  - Ack: `Seen` / `Marked false alarm`.
- Timeline: the newest event with `ack == null`, status not `dismissed`, severity `warning|critical` gets class `highlight` (test: it is the only highlighted row).
- Details toggle (`[▾]`, a `<button aria-expanded>`) on the strip reveals: frames by reason (`to confirm`, `cloud vision`), sound clips, false alarms avoided (`cloud.dismissed`), dropped, capped, failures, queue depth, p95s, last 10 decisions (time, where, kind, source, outcome, latency).
- Video tile: `<video muted autoPlay playsInline>` with `srcObject` set in an effect; audio-only tile: a `<meter>` mapped from dBFS −80…0.

- [ ] **Step 1: Failing tests**: strip disconnected shows the not-connected copy and no digits in the counter; strip with a stub snapshot (checks 312, confirmations 4, frames 3+2, audio 1, `latency.median` null for cloud) shows `312 on-device checks · 4 cloud confirmations · 5 frames left the home, all with a reason · 1 sound clips checked in the cloud` and `cloud — median`; `fake` shows `FAKE DATA`; `locked` shows the notice; details toggle reveals `last 10` rows. Tile: one test per status for copy and button; clicking Reconnect calls `onRetry`; badge text present; Remove requires a second inline "Remove this source?" → **Yes** click. Timeline: loading, empty, rows (rule name, room · source, decision path text, alert text, "just now"), error → Retry calls `state.retry`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(hub): strip, tile and timeline components`.

### Task 6: Hub screen, add-source panel, layout CSS

**Files:**
- Create: `web/src/ui/hub/AddSourcePanel.tsx`, `web/src/ui/hub/hub.css`
- Modify: `web/src/ui/hub/HubScreen.tsx` (rewrite)
- Test: `web/src/ui/hub/HubScreen.test.tsx`

**Interfaces:**
- Consumes: everything above; `useAuth`, `useHousehold`, `db`, `SourceManager`, `firestoreSourcesRepo`, `scanDevices`.
- Produces: `HubScreen(props: { deps?: { manager: SourceManager; router: HubRouter; hid: string; start?: typeof startPipeline; watchEvents?: typeof watchEvents; watchRules?: typeof watchRules; scan?: typeof scanDevices } })`. Without `deps` it resolves household (`hid = user.uid`, like the debug page) and builds `SourceManager(firestoreSourcesRepo(db, uid))` and `pickRouter(location.search)`; shows `Loading household…` / household error like `TriggerDebugScreen`. `AddSourcePanel({ manager, scan, onAdded(), onError(msg) })` — Scan devices, camera/mic selects, file input or URL, Name (≤ 60), Room (≤ 40), same calls as the P07 debug page's `AddSource`.
- Layout: root `<div className="hub">` → strip, banners row, then `.hub-main` grid (`grid-template-columns: 1fr 22rem`, timeline column `position: sticky; top: 0; max-height: calc(100vh - <header+strip>); overflow: auto`); tiles `repeat(auto-fill, minmax(18rem, 1fr))`, previews `aspect-ratio: 16/9`; `@media (max-width: 900px)` single column; `.container:has(.hub) { max-width: 90rem }`; severity border classes `.tile.alert-warning` / `.tile.alert-critical`; new timeline row fade-in disabled under `prefers-reduced-motion`.
- Tile `alert`: severity of the newest event for that `sourceId` with `ack == null`, status not `dismissed`, severity `warning|critical`, `createdAt` within 10 min (null counts as now).
- Router lifecycle: `router.stop()` on unmount.
- Banners row: tab-hidden copy when `useHubSources().throttled || document.hidden` (listen to `visibilitychange`); when `snap.model.state !== "available"` and `snap.state` is not `cloud-vision`, the one-line notice `On-device AI isn't ready on this hub, so cameras are not being checked.`; P08's `router.Banner` rendered instead when present.

- [ ] **Step 1: Failing test** `HubScreen.test.tsx` with injected deps (fake manager with one live and one `needs-input` source, spy router = `disconnectedRouter({ probe: async () => ({state:"available"}) })`, fake `watchEvents` emitting one critical confirmed event for the live source): shows `Gemini Nano ready`, the not-connected counter copy, two tiles, the event row with `on-device`, the live tile has class `alert-critical`, `+ Add` toggles the panel.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npm test` and `npm run build` → PASS.
- [ ] **Step 5: Commit** `feat(hub): hub dashboard screen and layout`.

### Task 7: Browser verification

**Files:** none (screenshots go to the scratchpad and are referenced in the item Log at `/pick done`).

- [ ] **Step 1:** Start emulators and dev server (`npx -y firebase-tools@latest emulators:start --project hearthguard-2026 --only firestore,auth` from repo root, `npm run dev` from `web/`, both background). Sign in as guest, open `/hub` in a new Chrome tab.
- [ ] **Step 2:** Add the laptop webcam (owner clicks Allow) and a URL source for `fire-unattended.mp4` (serve `assets/demo` with CORS per P07 gotcha) → both previews live.
- [ ] **Step 3:** Create an event doc in the emulator (Firestore emulator REST/UI, `households/{uid}/events`, fields per `EventInput` plus `createdAt`) → appears in the timeline within a second; tile verdict/badge update; critical border shows.
- [ ] **Step 4:** Stop the webcam track (DevTools `javascript_tool`: stop the stream's tracks) → `Camera disconnected` + Reconnect; click Reconnect → live again, other tile unaffected.
- [ ] **Step 5:** `?fakeRouter=1` → strip counts tick, FAKE DATA label, details panel populated.
- [ ] **Step 6:** Resize to 1366×768 and 1440×900; screenshot both, light and dark; no horizontal scroll, timeline scrolls internally.
- [ ] **Step 7:** If P08 has merged into master by now: merge master, add `routerAdapter.ts` mapping P08's router onto `HubRouter`, re-verify the strip against `/debug/router`. Otherwise record the follow-up for the knowledge log.
