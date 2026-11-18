# P09 — Hub dashboard (design)

Queue item: `docs/queue/items/P09-hub-dashboard.md`. Project design: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1, §5.3, §5.5. Router contract: P08's spec `docs/superpowers/specs/2026-11-18-p08-on-device-router-and-hybrid-loop-design.md` (in progress on branch `P08-on-device-router-and-hybrid-loop-items-p`).

> **For the chain:** You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`). When reaching `superpowers:finishing-a-development-branch`, run `/pick done P09` first, which closes the item and then finishes the branch. **Turbo:** once the user approves this spec, invoke `super2powers:plan-execute <this spec path>` in place of `superpowers:writing-plans`.

## Intent and why

`/hub` on the laptop is the screen judges look at most (in the video and in "Try the demo"). It must read as a finished product (Design) and make the hybrid design visible at a glance (Technological Implementation, the tie-breaker). Today `/hub` is a placeholder paragraph.

## Goals

- **Source tiles** with a live preview, the last verdict, and an on-device / cloud badge, plus a clear state for every source status.
- **Event timeline** live from Firestore (`watchEvents`), newest first, showing how each event was decided.
- **Hybrid strip**: the counter ("N on-device checks · M cloud confirmations · K frames left the home, all with a reason", broken down by reason) and the **model status** (Nano available / downloading / unavailable / paused / cloud vision).
- Everything above wired to the P08 router through a typed interface; real router data as soon as P08 is merged.
- Works at laptop sizes (1366×768 and 1440×900), checked in Chrome.

## Non-goals

- The rules editor (P15). The hub links to nothing for rules yet.
- Router logic, Nano download flow, cloud-vision consent logic (P08). P09 mounts P08's `NanoPauseBanner` / `CloudVisionConsent` once they exist.
- Phone node pairing / QR (P11), sounds (P12), acknowledgement UI beyond showing ack state (alerts view is P10).
- Shell/header changes (P21).
- Final visual polish pass (P15 "design polish"); P09 ships a clean, coherent first version.

## Anti-goals

- Fake numbers or verdicts in the production path. The counter shows "—" / "router not connected" rather than invented values. (A dev-only fake is allowed for layout work, see below.)
- The dashboard implying frames left the home when they did not, or hiding when they did.
- A hub that silently stops: an ended camera or a hidden tab must be visible on screen.

## Constraints

- Touches `web/src/ui/hub` (all new code lives there, incl. its CSS file). Small additions elsewhere are listed under "Files".
- Data layer from P05 (`watchEvents`, `watchRules`, `EventDoc`), sources from P07 (`SourceManager`, `startPipeline`, `LiveSource` statuses). P07 handoff: the manager does not restart an ended source (P09 owns restart); a picked-file source is `needs-input` after reload; the hub tab must stay visible (sampling slows when hidden).
- One web app, React + Vite, existing CSS tokens in `styles.css` (light + dark).
- English UI; plain, calm copy.

## Approaches

1. **Typed hub data interface, adapters behind it (chosen).** The screen depends on a `HubRouter` interface defined in `ui/hub`, shaped like P08's `RouterStats` snapshot and decision log. Now: a `disconnectedRouter` (no counts, model status from a read-only Nano probe). After P08 merges: a ~30-line adapter over `createRouter`. Unblocks P09 now and keeps one source of truth.
2. **Wait for P08 and import it directly.** Simplest code, but blocks the item for a day or more.
3. **Copy P08's components into the hub.** Two versions that drift. Rejected.

The owner picked "cameras lead, thin hybrid strip on top" and handed the remaining how to the builder.

## Design

### Layout (laptop, ≥ 1200 px wide)

```
┌─ header (shell, unchanged) ──────────────────────────────────────────────┐
├─ hybrid strip ───────────────────────────────────────────────────────────┤
│ ● Gemini Nano ready   312 on-device checks · 4 cloud confirmations ·     │
│                       5 frames left the home (5 to confirm, 0 cloud vision)│
│                       on-device 5.4 s median · cloud 1.8 s median   [▾]  │
├─ banners (only when relevant): Nano paused / tab hidden / router off ───┤
├──────────────────────────────────────────────┬───────────────────────────┤
│ Cameras & mics                    [+ Add]    │ Events                    │
│ ┌──────────────┐ ┌──────────────┐            │ 14:02 ▲ Unattended fire   │
│ │  live video  │ │  live video  │            │   Kitchen · on-device →   │
│ │ Kitchen      │ │ Living room  │            │   cloud confirmed         │
│ │ ✓ Nothing    │ │ ⚠ Fire? …    │            │   "Smoke near the stove…" │
│ │ [on-device]  │ │ [cloud ✓]    │            │ 13:55 · Cat on counter    │
│ └──────────────┘ └──────────────┘            │   … (scrolls, 50 max)     │
└──────────────────────────────────────────────┴───────────────────────────┘
```

- Hub-wide container: the shell's `.container` is 48 rem; the hub widens itself via `.container:has(.hub)` in `hub.css` (max-width ~ 90 rem), so shell code is untouched.
- Grid: tiles area `1fr`, timeline column `22rem`, sticky and internally scrolling to fit 768 px height. Tiles `repeat(auto-fill, minmax(18rem, 1fr))`, 16:9 previews.
- Below 900 px: one column (strip, tiles, timeline). Not a phone target, just doesn't break.
- `[▾]` on the strip expands a details row: per-reason breakdown, dropped / capped / failures counts, false alarms avoided, queue depth, p95 latencies, and the last 10 decisions (`where`, kind, source, outcome, latency).

### Information hierarchy

1. Is anything wrong right now? → newest unacknowledged critical/warning event is highlighted at the top of the timeline and its tile gets a severity border.
2. What does each camera see? → tiles.
3. Is the hybrid working and is privacy kept? → strip (always visible, one line).

### Source tile states

Every tile: name, room, kind icon (camera / mic / file), and status.

| Status | Shows | Action |
|---|---|---|
| `starting` / `idle` | dark placeholder, "Connecting…" | — |
| `live` (video) | `<video muted autoplay playsinline>` bound to the source's `MediaStream`; verdict line; badge | Remove (in a ⋯ menu) |
| `live` (audio-only) | mic glyph + a simple level bar from the pipeline `level` event; verdict line | Remove |
| `needs-input` (file picked from disk) | "Pick the video file again to resume" | **Pick file** (`manager.provideFile`) |
| `needs-input` (not bound on this hub) | "This source isn't set up on this laptop" | Remove |
| `error` | error text | **Retry**: stop that source's pipeline, `source.stop()` (moves `ended`/`error` → `idle`), `source.start()` again on the same object, start a new pipeline, re-`attach`. Never `manager.load()`, which rebuilds every source. |
| `ended` | "Camera disconnected" / "Video ended" | **Reconnect** (same as Retry) |

- **Verdict line** (last decision for this source): "✓ Nothing to report · 12 s ago", "⚠ Unattended fire — confirmed", "Cloud said no — false alarm avoided", "Checking in the cloud…". Source of truth:
  - with router: the newest decision-log entry for this source (by `sourceId` if present, else `sourceName` + `room`) whose outcome is a verdict: `match`, `no-match`, `confirmed`, `dismissed`, `undecided`, `failed`, `rejected`. Housekeeping outcomes (`dropped`, `paused`, `capped`, `cooldown`, `no-rule`, `skipped`, `error`) never overwrite the verdict; `paused` is shown by the strip, and `failed`/`error` add a small "last check failed" note under the verdict;
  - without router: the newest event for this `sourceId` (from the timeline subscription), else "No checks yet".
- **Badge**: `on-device` (Nano decided, nothing left the home), `cloud ✓` / `cloud ✗` (cloud confirmed / dismissed), `cloud vision` (consented cloud mode), `audio · cloud` for audio. Distinct shape + text, not colour alone.
- **Severity border**: a tile whose latest event is unacknowledged and `warning`/`critical` within the last 10 min gets the severity colour.
- Pipelines: the hub starts `startPipeline` for every `live`-capable source and stops all sources and pipelines on unmount, like the P07 debug page. When P08's router is present the same pipelines are handed to it.

### Event timeline

- `watchEvents(db, hid, cb, { limit: 50, onError })`. Row: time (local, "14:02"; "just now" while `createdAt` is null), severity glyph, rule name, room · source, the decision path, alert text, ack state ("Seen by you" / "Marked false alarm").
- **Decision path** (the hybrid story in one line, derived from the event doc):
  - `device` set, `cloud` null, `status: confirmed`, rule (from `watchRules` by `ruleId`) has `confirmInCloud` → "on-device → cloud didn't answer, alert sent anyway" (P08 fail-open: frames did leave the home, so it must not read as on-device only)
  - `device` set, `cloud` null, `status: confirmed`, otherwise → "on-device"
  - `status: pending` → "on-device → checking in the cloud…"
  - `device` + `cloud` confirmed → "on-device → cloud confirmed"
  - `status: dismissed` → "on-device → cloud said no (false alarm avoided)", greyed
  - `device` null + `cloud` set → "cloud (audio)" for audio, "cloud vision" for visual
- Empty state: "No events yet. When a rule matches, it shows up here." Error state: message + Retry (resubscribe).
- New rows animate in briefly (respecting `prefers-reduced-motion`).

### Hybrid strip and model status

- **Model status pill**: `Gemini Nano ready` (green) / `Downloading model… 42%` / `On-device AI unavailable — cameras paused` / `Cloud vision mode (you agreed at 14:00)`. With router: from router state + availability. Without router: a read-only probe `LanguageModel.availability()` (guarded: missing API → `unavailable`), polled every 60 s; no download button (that is P08's flow).
- **Counter** text: "N on-device checks · M cloud confirmations · K frames left the home, all with a reason · J sound clips checked in the cloud". K = `framesUploaded.confirm + framesUploaded.vision` (video frames only); J = `audioClipsUploaded`. Details: K by reason (to confirm / cloud vision), J, false alarms avoided, tokens. `framesUploadedWithoutCause` shown as "0 without a reason" when the router reports it.
- Without router: the counter reads "Router not connected yet — counts appear when the hybrid loop is running." No invented numbers.
- When P08's `NanoPauseBanner` and `CloudVisionConsent` exist, they mount in the banners row; until then the row shows the hub's own one-line paused notice from the probe.
- **Tab-hidden banner** (any pipeline `stats().throttled` or `document.hidden`): "Keep this tab visible — camera checks slow down when it's hidden."

### The `HubRouter` interface (`ui/hub/routerPort.ts`)

Shaped after P08's spec so the adapter is a mapping, not a translation:

```ts
export type HubOutcome = "match" | "no-match" | "confirmed" | "dismissed" | "undecided" | "failed"
  | "dropped" | "paused" | "capped" | "cooldown" | "no-rule" | "rejected" | "error" | "skipped"; // = P08 Outcome
export type HubDecision = {
  at: number; where: "device" | "cloud"; kind: "frame-check" | "confirm" | "audio" | "vision";
  sourceId?: string; // P08's Decision has no sourceId today; match tiles by sourceId if present, else sourceName + room
  sourceName: string; room: string; ruleIds: string[];
  outcome: HubOutcome; latencyMs: number | null; reason?: string; framesSent: number;
};
export type HubModelStatus =
  | { state: "available" } | { state: "downloading"; progress: number | null }
  | { state: "downloadable" } | { state: "unavailable" };
export type HubRouterSnapshot = {
  connected: boolean;
  state: "starting" | "running" | "paused" | "cloud-vision" | "locked" | "stopped" | "off"; // P08 RouterState + "off" (no router)
  model: HubModelStatus;
  device: { checks: number; matches: number; failures: number; dropped: number; latency: Lat };
  cloud: { confirmations: number; confirmed: number; dismissed: number; undecided: number;
           audioChecks: number; visionChecks: number; capped: number; latency: Lat };
  framesUploaded: { confirm: number; vision: number }; // video frames only, as P08
  audioClipsUploaded: number; // = P08 cloud.audio; shown separately, never folded into "frames"
  framesUploadedWithoutCause: number;
  queueDepth: number;
  recent: HubDecision[]; // newest first, ≤ 200
};
type Lat = { last: number | null; median: number | null; p95: number | null };
export interface HubRouter {
  snapshot(): HubRouterSnapshot;
  subscribe(cb: () => void): () => void;  // used with useSyncExternalStore
  attach(sourceId: string, pipeline: Pipeline, source: LiveSource): void;
  detach(sourceId: string): void;
  stop(): void;
  /** Optional UI slots from P08 (banner, consent); absent → hub's own minimal notice. */
  Banner?: React.ComponentType;
}
```

- **Pipeline ownership (builder's call):** the hub owns sources and pipelines (it needs them for previews, levels and restart) and hands each one to the router via `attach`/`detach`. P08's `createRouter` is not written yet; if it ends up starting pipelines itself, the adapter passes the hub's pipelines into it, and if that is impossible the adapter lets the router own them and the hub reads previews from the same `LiveSource` objects. The `HubRouter` interface does not change either way.
- `state: "locked"` shows a full-width notice: "The hub is already running in another tab." Tiles still preview; no checks run here.
- `disconnectedRouter(probe)`: `connected: false`, all counts 0 but **rendered as "—"** because `connected` is false; `model` from the probe; `attach`/`detach` no-ops.
- `HubScreen` takes an optional `router` factory prop (tests, and the P08 adapter).
- If P08's actual exports differ from its spec, the adapter absorbs it; the interface above stays the hub's contract.
- **Dev-only fake** `fakeRouter()` (synthetic decisions every few seconds) behind `?fakeRouter=1` **and** `import.meta.env.DEV`, for layout checks before P08 lands. Never bundled into production paths (tree-shaken by the `DEV` guard) and visibly labelled "FAKE DATA" in the strip.

### Merge order with P08

- **If P08 merges first** (expected): this branch merges master in, adds `routerAdapter.ts` mapping `createRouter` + its stats/hooks onto `HubRouter`, mounts its banner/consent, and verifies against real data.
- **If P09 merges first:** it lands with `disconnectedRouter`; the knowledge-log entry names the follow-up ("wire `routerAdapter.ts`"), which P08's session or a small new item does.

### Adding sources

`[+ Add]` opens an inline panel in the tiles header: Scan devices → camera / mic selects, or a video file / URL; Name, Room. Same calls as the P07 debug page (`manager.addLocal` / `addFile`), re-implemented in `ui/hub/AddSourcePanel.tsx` (the debug page stays as is). Remove lives in each tile's ⋯ menu, with a confirm step inline (no browser `confirm()`).

## Files

- New in `web/src/ui/hub/`: `HubScreen.tsx` (rewritten), `hub.css`, `routerPort.ts`, `disconnectedRouter.ts`, `nanoProbe.ts`, `fakeRouter.ts` (dev), `useHubSources.ts` (manager + pipelines + restart), `useEvents.ts`, `SourceTile.tsx`, `EventTimeline.tsx`, `HybridStrip.tsx`, `AddSourcePanel.tsx`, `decisionPath.ts` (pure event → path text), `verdict.ts` (pure last-verdict selection), tests next to them.
- Later (after P08): `routerAdapter.ts`.
- Request to P08 (recorded in the knowledge log, not changed here): add `sourceId` to `Decision`, so tile verdicts never rely on name + room.
- Outside the touch area: `web/src/rules/eventsRepo.ts` — add an optional `onError` to `watchEvents` (P05 deferred minor; additive, no caller changes).

## Verification (Done when)

1. Unit tests (vitest + Testing Library): `decisionPath` for every event shape; `verdict` selection with and without router decisions; `SourceTile` renders each status and its action; `EventTimeline` empty / rows / error-retry; `HybridStrip` shows "—"/"not connected" when disconnected and real numbers from a stub `HubRouter`.
2. Emulators + `npm --prefix web run dev`, signed in, `/hub` in Chrome at 1366×768 and 1440×900: the laptop webcam and `fire-unattended.mp4` (URL source) show live previews; an event written into the emulator (by P08's router if merged, otherwise via the emulator UI / a seed script) appears in the timeline within a second and updates the tile's verdict and badge; unplugging/stopping a camera shows Reconnect and Reconnect works; hiding the tab shows the banner on return.
3. If P08 is merged: the strip shows real on-device and cloud counts and latencies while the fire clip plays, and Nano status matches `/debug/router`.
4. Screenshots of both sizes (light and dark) saved for the item Log.
5. `npm --prefix web test` and `npm --prefix web run build` pass.

## Left to the builder

- Exact copy, icons (inline SVG or Unicode), and colours within the existing tokens.
- Component boundaries beyond the file list; whether a tiny store or plain hooks hold hub state.
- The seed script for verification without P08 (if needed), kept under `web/src/ui/hub/dev/` or `tools/`.
- Polling interval tweaks, animation details.
