# P38 Judge-path checklist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A skippable "What to watch" checklist card in the demo hub that leads with the cloud-consent step and ticks as each picked demo camera's rule fires.

**Architecture:** A pure row model (`web/src/demo/checklist.ts`) turns hub facts (sources, events, model/route state, details opened) into rows; a `DemoChecklist` component renders them in the hub's left column when `demo` is true. The hybrid "How it decided" panel opens and reports opening through two window events, so the checklist needs no shared state with it.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library, Vite. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-29-p38-judge-path-checklist-design.md`

## Global Constraints

- UI copy in English; the hub's Lamplight look (`web/src/ui/hub/hub.css` tokens such as `var(--s4)`).
- Demo household only (`demo` prop of `HubBody`); signed-in hubs never render the card.
- No new dependencies, no Firestore fields; state in `localStorage` keyed by uid.
- No page-blocking overlay or modal.
- The `getIceServers` guest call is already gone (P81, `HubScreen.tsx:142`); only verify it in the check.
- Hosting deploys only from master, after the branch lands, with owner approval.
- You are already in this item's isolated worktree; do not create another. At finishing, run `/pick done P38` first. Ask choices and approvals with `AskUserQuestion`.

## Review Focus

- A picked camera with no clips (Lab, Classroom, Hillside have `clips: []` in the catalog until the manifest supplies some): its row still renders, shows "No clip yet" and does not block "All rules fired". (Task 1 test `clipless camera is excluded from completion`.)
- A guest who removes a demo camera or adds their own camera: rows follow `sources` that are in `DEMO_SOURCES` only; non-demo sources get no row. (Task 1 test `own camera gets no row`.)
- The calm camera alerting (a false alarm): its row says "Alerted" honestly, never a tick, and never blocks completion. (Task 1 test `calm camera alerting is shown, not ticked`.)
- Nano available but cloud-vision state flips: the checks row is done when the model is available OR the route is cloud-vision. (Task 1 test `checks row done with nano or consent`.)
- `localStorage` throwing (private mode quotas): the card still renders and Skip still hides it for the session. (Task 2 test `storage failure falls back to memory`.)

---

### Task 1: Row model

**Files:**
- Create: `web/src/demo/checklist.ts`
- Test: `web/src/demo/checklist.test.ts`

**Interfaces:**
- Consumes: `DEMO_SOURCES`, `DemoSource` from `./catalog`; `EventDoc`, `Source` from `../rules/model`.
- Produces:
  ```ts
  export type RowState = "done" | "waiting" | "quiet" | "alerted" | "no-clip";
  export type ChecklistRow =
    | { kind: "checks"; state: "done" | "waiting"; nano: boolean }
    | { kind: "camera"; sourceId: string; title: string; room: string; state: RowState }
    | { kind: "details"; state: "done" | "waiting" };
  export type ChecklistInput = { sources: Source[]; events: EventDoc[]; nano: boolean; cloudVision: boolean; detailsOpened: boolean };
  export function checklistRows(input: ChecklistInput): ChecklistRow[];
  export function checklistComplete(rows: ChecklistRow[]): boolean;
  ```

- [ ] **Step 1: Write the failing tests** in `checklist.test.ts`:
  - `rows in order`: sources `demo-living`, `demo-counter` → kinds `["checks","camera","camera","details"]`, camera order follows `sources` order, titles `"Unattended fire"` / `"Cat on the counter"`, rooms `"Living room"` / `"Kitchen"`.
  - `checks row done with nano or consent`: `{nano:true,cloudVision:false}` → done, `nano:true`; `{nano:false,cloudVision:true}` → done; `{nano:false,cloudVision:false}` → waiting.
  - `camera ticks on its first event`: an event with `sourceId:"demo-living"` → that row `done`, the other `waiting`.
  - `calm camera alerting is shown, not ticked`: `demo-waves-calm` with no event → `quiet`; with an event → `alerted`.
  - `clipless camera is excluded from completion`: a `DemoSource` with `clips: []` (e.g. `demo-lab`) and no event → `no-clip`; `checklistComplete` true when every other row is done.
  - `own camera gets no row`: a source with id `"cam-1"` → no camera row.
  - `complete only when all required rows done`: details waiting → false; all done → true.
- [ ] **Step 2: Run** `cd web && npx vitest run src/demo/checklist.test.ts` — expected FAIL (module missing).
- [ ] **Step 3: Implement** `checklistRows` / `checklistComplete`. A camera row is `no-clip` when `clipsFor(sourceId).length === 0` (`./clips`, synchronous; merges the published manifest once loaded) and it has no event. Tests call `resetDemoClips()` in `beforeEach`. `checklistComplete` requires `done` for rows whose state is not `quiet`, `alerted` or `no-clip`.
- [ ] **Step 4: Run** the same command — expected PASS.
- [ ] **Step 5: Commit** `feat(P38): checklist row model`.

### Task 2: Dismiss state

**Files:**
- Create: `web/src/demo/checklistStore.ts`
- Test: `web/src/demo/checklistStore.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type ChecklistStatus = "open" | "skipped" | "done";
  export function useChecklistStatus(uid: string, storage?: Storage): [ChecklistStatus, (s: ChecklistStatus) => void];
  ```
  Key: `hearthguard.p38.checklist.<uid>`.

- [ ] **Step 1: Failing tests:** `default open`; `skip persists per uid` (set `"skipped"`, re-render with same uid → skipped; different uid → open); `storage failure falls back to memory` (a storage whose `getItem`/`setItem` throw → starts open, set skipped → returns skipped, no throw).
- [ ] **Step 2: Run** `npx vitest run src/demo/checklistStore.test.ts` — FAIL.
- [ ] **Step 3: Implement** with `useState` initialised from storage in a try/catch.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(P38): checklist dismiss state`.

### Task 3: Hybrid details open by event

**Files:**
- Modify: `web/src/ui/hub/HybridPanel.tsx` (the `open` state near line 101, toggle at line 176)
- Test: `web/src/ui/hub/HybridPanel.test.tsx` (create if absent; else add to `components.test.tsx`)

**Interfaces:**
- Produces (exported from `HybridPanel.tsx`):
  ```ts
  export const OPEN_HYBRID_DETAILS = "hearthguard:open-hybrid-details";
  export const HYBRID_DETAILS_OPENED = "hearthguard:hybrid-details-opened";
  ```
  The panel listens on `window` for `OPEN_HYBRID_DETAILS` (sets open, scrolls itself into view) and dispatches `HYBRID_DETAILS_OPENED` on `window` whenever it goes from closed to open (by toggle or by event).

- [ ] **Step 1: Failing tests:** `opens on the window event` (dispatch `OPEN_HYBRID_DETAILS` → toggle `aria-expanded="true"`); `announces opening` (click "How it decided" → a listener for `HYBRID_DETAILS_OPENED` called once).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** with a `useEffect` listener and dispatch in the open transition. Guard `scrollIntoView` with optional chaining (jsdom).
- [ ] **Step 4: Run** `npx vitest run src/ui/hub` — PASS, no existing hub test broken.
- [ ] **Step 5: Commit** `feat(P38): hybrid details open and report by window event`.

### Task 4: DemoChecklist card in the hub

**Files:**
- Create: `web/src/demo/DemoChecklist.tsx`, add styles to `web/src/demo/demo.css`
- Modify: `web/src/ui/hub/SourceTile.tsx:213` (add `data-source-id={s.id}` to the `<article>`), `web/src/ui/hub/HubScreen.tsx` (render at the top of `.hub-rules-col` when `demo && !empty`)
- Test: `web/src/demo/DemoChecklist.test.tsx`, one case in `web/src/ui/hub/HubScreen.test.tsx`

**Interfaces:**
- Consumes: Task 1 `checklistRows`, `checklistComplete`; Task 2 `useChecklistStatus`; Task 3 `OPEN_HYBRID_DETAILS`, `HYBRID_DETAILS_OPENED`; `CloudVisionConsent` from `../inference/router/CloudVisionConsent`.
- Produces:
  ```tsx
  export function DemoChecklist(props: { uid: string; router: Router; sources: Source[]; events: EventDoc[]; nano: boolean; cloudVision: boolean; storage?: Storage }): JSX.Element | null;
  ```

Copy (starting point; Task 5 may refine through Impeccable clarify):
- Title "What to watch"; button "Skip".
- Checks row: waiting → "Start the cloud checks" plus `<CloudVisionConsent router={router} />`; done with nano → "Checks run on this laptop (Gemini Nano)"; done without → "Cloud checks are on".
- Camera row: "<title> · <room>"; states: waiting "Waiting…", done "Fired", quiet "Should stay quiet", alerted "Alerted", no-clip "No clip yet".
- Details row: "See what stayed on this laptop" (a button).
- Complete: "All rules fired" with a "Hide" button (sets status `done`).

- [ ] **Step 1: Failing tests** in `DemoChecklist.test.tsx` (use the hub's `fakeRouter` and `fixtures.test-util.ts`):
  - `consent row without nano`: `nano:false,cloudVision:false` → text "Start the cloud checks" and a button "Check cameras in the cloud…".
  - `nano row`: `nano:true` → "Checks run on this laptop (Gemini Nano)", no consent button.
  - `camera row ticks`: events for `demo-living` → its row has "Fired".
  - `row click highlights the camera`: a `<article data-source-id="demo-living">` in the document; click the row → element gets class `tile-spotlight` and `scrollIntoView` called.
  - `details row dispatches open`: click → `OPEN_HYBRID_DETAILS` listener called; dispatch `HYBRID_DETAILS_OPENED` → details row done.
  - `skip hides it`: click Skip → renders nothing; status stored.
  - `complete shows all fired`: all done → "All rules fired".
  - In `HubScreen.test.tsx`: `demo hub shows the checklist, owner hub does not`.
- [ ] **Step 2: Run** `npx vitest run src/demo/DemoChecklist.test.tsx src/ui/hub/HubScreen.test.tsx` — FAIL.
- [ ] **Step 3: Implement.** Highlight: add `tile-spotlight` for 2000 ms then remove; respects reduced motion through the existing reduced-motion block. Details opened is component state set by the `HYBRID_DETAILS_OPENED` listener. Pass `nano={snap.model.state === "available"}`, `cloudVision={snap.state === "cloud-vision"}`, `sources={hub.sources.map(v => v.source)}`, `events={evs}`, `uid={hid}`.
- [ ] **Step 4: Run** the same — PASS; then `cd web && npm test` — all pass (record the count).
- [ ] **Step 5: Commit** `feat(P38): What to watch checklist in the demo hub`.

### Task 5: Look and copy (Impeccable) and emulator check

**Files:** `web/src/demo/demo.css`, `web/src/demo/DemoChecklist.tsx` (copy only); screenshots in `docs/evidence/p38/`.

- [ ] **Step 1:** Run the Impeccable skill (`impeccable` craft on the card, then clarify on its copy) against the running dev app on the emulators; apply its material fixes; keep tests green (update copy assertions if wording changes).
- [ ] **Step 2:** `cd web && npm test && npm run build` — PASS.
- [ ] **Step 3:** Emulator E2E in Playwright Chromium (no Nano), fresh storage: Try the demo → default picks + waves pair → Start → checklist visible at top-left → consent from the checklist → rows tick (fire, cat, fall, baby; waves alert, calm stays quiet) → details row opens "How it decided" → "All rules fired". Screenshots `docs/evidence/p38/emu-*.png`; console has no errors other than known reCAPTCHA CSP report-only.
- [ ] **Step 4:** Also at 390 px width: the card stacks first and does not add sideways scroll beyond what P97 already queues.
- [ ] **Step 5: Commit** `feat(P38): checklist look and copy, emulator evidence`.

### Task 6 (after landing on master): hosted fresh-profile check

- [ ] **Step 1:** Ask the owner to approve `firebase deploy --only hosting --project hearthguard-2026` from master; deploy; confirm the live bundle contains "What to watch".
- [ ] **Step 2:** Without Nano: Playwright Chromium, fresh context, `https://hearthguard-2026.web.app` → the Task 5 Step 3 path; record timings, console (no `getIceServers` 403), screenshots `docs/evidence/p38/hosted-nonano-*.png`.
- [ ] **Step 3:** With Nano: a fresh Chrome profile on a Chrome with Nano (owner may open it); same path; check Chrome's LanguageModel warnings in Playwright where possible. Screenshots `docs/evidence/p38/hosted-nano-*.png`.
- [ ] **Step 4:** Write the checklist and results in P38's Log; fix or queue bugs found.
