# P102: P38 review minors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the five P38 review minors in the demo hub's "What to watch" card, each with a test that fails first.

**Architecture:** All changes are in `web/src/demo/` (the card, `clips.ts`, `demo.css`) plus one prop passed from `web/src/ui/hub/HubScreen.tsx`. No new dependencies.

**Tech Stack:** React 19 + TypeScript, Vitest + Testing Library (`cd web && npx vitest run <file>`).

**Spec:** `docs/superpowers/specs/2026-11-30-p102-p38-review-minors-design.md`

## Global Constraints

- Copy, verbatim: "Getting ready…", "All rules fired", "Show steps", "Hide steps". Existing copy stays.
- No transitions on the spotlight (P38 ruling: token rule).
- Setup once: `cd web && npm ci` (the worktree has no `node_modules`; never symlink the root's).
- Run the whole suite at the end: `cd web && npm test` and `npx tsc --noEmit -p .`.

## Review Focus

- Card mounts already complete (reload after everything fired): the status line must still read "All rules fired" and the rows start collapsed. → Task 3 test.
- Card becomes un-complete (cannot happen today because of the latch, but `detailsOpened` resets on remount): the collapsed state must not stick and hide rows that are still waiting. → Task 3 test.
- Spotlight clicks on two different cameras: one camera's timer must not clear the other's highlight. → Task 2 test.
- Manifest load fails: the subscribers still hear that loading settled, and rows stay "No clip yet". → Task 4 test.
- Router never becomes ready (locked hub): row 1 keeps a disabled "Getting ready…" and never an empty slot. → Task 1 (same test).

---

### Task 1: Row 1 placeholder before the router is ready

**Files:**
- Modify: `web/src/demo/DemoChecklist.tsx` (Props, `Row`)
- Modify: `web/src/ui/hub/HubScreen.tsx:414-421`
- Test: `web/src/demo/DemoChecklist.test.tsx`

**Interfaces:**
- Produces: `DemoChecklist` prop `consentReady?: boolean` (default `true`, so existing callers and tests keep their behaviour).

- [ ] **Step 1: Failing test** `it("P102: row 1 shows a disabled Getting ready… until the consent control is ready")`: render with `consentReady={false}` (no nano, no cloudVision); expect `getByRole("button", { name: "Getting ready…" })` to be disabled and no "Check cameras in the cloud…" button. Rerender with `consentReady` true; expect the consent button and no "Getting ready…".
- [ ] **Step 2:** Run `npx vitest run src/demo/DemoChecklist.test.tsx` → FAIL (no such button).
- [ ] **Step 3:** In `Row` for `kind === "checks"` and state `waiting`, render `consent` when `consentReady`, else `<button type="button" className="secondary" disabled>Getting ready…</button>` (use the class the real `CloudVisionConsent` button uses so it sits the same). In `HubScreen`, pass `consentReady={snap.connected}`.
- [ ] **Step 4:** Run the file → PASS.
- [ ] **Step 5:** Commit `fix(P102): row 1 shows Getting ready… before the consent control`.

### Task 2: Spotlight timer per camera

**Files:**
- Modify: `web/src/demo/DemoChecklist.tsx` (`spotlight`)
- Test: `web/src/demo/DemoChecklist.test.tsx`

- [ ] **Step 1: Failing tests**
  - `it("P102: a repeat click restarts the full highlight")`: fake timers; click the living row; advance 1500; click again; advance 1000 → still has `tile-spotlight`; advance 1000 more → gone.
  - `it("P102: highlights on two cameras keep their own timers")`: two tiles; click living, advance 1000, click counter, advance 1000 → living gone, counter still lit; advance 1000 → counter gone.
- [ ] **Step 2:** Run → first FAILS (highlight removed at 2000 from the first click).
- [ ] **Step 3:** Module-level `const timers = new Map<string, ReturnType<typeof setTimeout>>()`, keyed by `sourceId`; `clearTimeout` the old one before setting a new one, delete on fire.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `fix(P102): repeat clicks restart the camera highlight`.

### Task 3: Live region mounted, collapse when done

**Files:**
- Modify: `web/src/demo/DemoChecklist.tsx` (card body)
- Modify: `web/src/demo/demo.css`
- Modify: `docs/superpowers/specs/2026-11-29-p38-judge-path-checklist-design.md` ("Done" bullet)
- Test: `web/src/demo/DemoChecklist.test.tsx`

**Interfaces:**
- Produces: the live region is `<p className="demo-checklist-done" role="status">`, always mounted, empty until complete.

- [ ] **Step 1: Failing tests**
  - `it("P102: the status region is there before completion and gets the text when done")`: show incomplete → `getByRole("status")` exists with empty text; rerender complete (nano + both events + details opened) → same node (`toBe`) has "All rules fired".
  - `it("P102: done collapses to one line, Show steps reopens the rows")`: complete → no row buttons (`queryByRole("button", { name: /Unattended fire/ })` null); button "Show steps" with `aria-expanded="false"`; click → rows shown, button "Hide steps" `aria-expanded="true"`; click → collapsed again. "Hide" in the header still stores `done` (existing test keeps passing).
  - `it("P102: a card that is no longer complete shows its rows again")`: complete and collapsed; rerender with `uid="g2"` (fresh latch, nothing fired) → rows visible, no "Show steps", status empty.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Always render the status `<p>`; its text is `complete ? "All rules fired" : ""`. Intro paragraph shows only when not complete. `const [showSteps, setShowSteps] = useState(false)`; rows list renders when `!complete || showSteps`; the toggle (`className="link"`, `aria-expanded`, `aria-controls` = rows list id) shows only when complete. Reset `showSteps` to false whenever `complete` goes false (derive: `const open = complete ? showSteps : true`). Empty status `<p>` takes no space (CSS `:empty { display: none }` is NOT allowed: a hidden region may not be announced; use `min-height: 0; margin: 0` and keep it in flow). Update the P38 spec's Done bullet to: "when every row is ticked the card says "All rules fired" and collapses to that line; "Show steps" reopens the rows (P102)".
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Run `/impeccable polish` on the collapsed card (look only, Lamplight tokens) and check it in the running hub or a Playwright shot.
- [ ] **Step 6:** Commit `fix(P102): announce All rules fired and collapse when done`.

### Task 4: "No clip yet" reacts to the manifest

**Files:**
- Modify: `web/src/demo/clips.ts`
- Modify: `web/src/demo/DemoChecklist.tsx`
- Test: `web/src/demo/clips.test.ts`, `web/src/demo/DemoChecklist.test.tsx`

**Interfaces:**
- Produces in `clips.ts`: `subscribeManifest(cb: () => void): () => void` and `manifestVersion(): number` (increments once when `loadManifest` settles, success or failure; `resetDemoClips` resets it to 0 and keeps no listeners firing).

- [ ] **Step 1: Failing tests**
  - clips: `it("P102: tells subscribers once the manifest load settles, even on failure")`: subscribe, `await loadManifest(failingFetch)` → cb called once, `manifestVersion()` is 1.
  - card: `it("P102: No clip yet turns to Waiting when the manifest lists a clip")`: pick a demo source with no bundled clip (find in `DEMO_SOURCES` via `clipsFor(id).length === 0` before load), show it → "No clip yet"; `await act(() => loadManifest(fetchListing(scenario)))` with no rerender → row reads "Waiting…".
- [ ] **Step 2:** Run both files → FAIL.
- [ ] **Step 3:** In `loadManifest`, after the try/catch, bump the version and call each listener. In `DemoChecklist`, `useSyncExternalStore(subscribeManifest, manifestVersion)` before the early return (hooks order).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `fix(P102): No clip yet follows the manifest load`.

### Task 5: Whole suite

- [ ] `cd web && npx tsc --noEmit -p . && npm test` → all pass; record the counts for the item Log.
