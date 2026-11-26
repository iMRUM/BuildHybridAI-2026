# P76: P75 review minors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the six minors from P75's final review, each with a test that failed first or a recorded reason.

**Architecture:** Five small, independent fixes in the web app (router, hub tile, hub CSS, alert caption, rules comment) and one in the harness dev server. No prompt, schema, call or rules-logic change.

**Tech Stack:** TypeScript, React, Vitest (+ Testing Library), Firestore rules emulator, Vite dev middleware.

**Spec:** `docs/superpowers/specs/2026-11-23-p76-p75-review-minors-design.md`

## Global Constraints

- No change to prompts, schemas, cloud calls, event writes or `firestore.rules` logic. No rules deploy.
- With boxes off, the demo is unchanged.
- UI copy, exactly: hub caption `cloud · <labels> · <ago>`; alert caption `Boxes from the cloud check: <labels>`; `<labels>` = box labels in box order, duplicates dropped, joined by `", "`.
- Work in `.worktrees/P76`; do not create another worktree. Web tests: `npm --prefix web test -- --run <file>`; harness: `npm --prefix tools/harness test -- --run <file>` (check `package.json` scripts if these names differ).

## Review Focus

1. Toggle switched off while a cloud call is in flight: no latest boxes recorded (Task 1 test).
2. Boxes with an empty label list (`[]` from the cloud): hub caption must not read `cloud ·  · 4 s ago`; with no boxes, caption is `cloud · <ago>` (Task 3 test).
3. Two boxes with the same label: said once (Task 3 helper test).
4. A malformed `%` escape in `/repo`: falls through (`next()`), never throws (Task 5 test).
5. Audio-only tile on a narrow hub keeps its source name (Task 2 CSS test).

---

### Task 1: Router re-checks the box toggle when recording

**Files:**
- Modify: `web/src/inference/router/router.ts` (cloud-vision record ~line 393; confirm record ~line 492)
- Test: `web/src/inference/router/router.test.ts` (next to "forgets a source's latest boxes when it detaches (P75)")

**Interfaces:** none new.

- [ ] **Step 1: Write the failing tests**
  - `it("a confirm still running at detach records no boxes (P76)")`: boxes on, a `verifyVisual` that returns a deferred promise; emit the candidate, flush, `detach()`, resolve the verifier with the boxed result, flush. Expect `latestBoxes` to equal `{}`.
  - `it("a cloud-vision check still running at detach records no boxes (P76)")`: the same on the cloud-vision path (use the `visionRun` setup, with a deferred `cloudVision`).
  - `it("toggle off mid-call records no boxes (P76)")`: as the confirm test, but `setBoxes("cam1", false)` instead of detach.
- [ ] **Step 2: Run them, expect FAIL** (`latestBoxes.cam1` present).
- [ ] **Step 3: Implement.** At each record site, the `boxes` spread also requires `boxSources.has(source.id)` at that moment. The confirm path's event write (`encoded`) stays keyed on `wantBoxes` (call-start decision; spec point 1).
- [ ] **Step 4: Run `router.test.ts`, expect PASS.**
- [ ] **Step 5: Commit** `fix(P76): drop boxes from a call that outlives its source or toggle`.

### Task 2: Narrow-tile rule only on tiles with the toggle, plus the rules comment

**Files:**
- Modify: `web/src/ui/hub/hub.css:129-135`, `firestore.rules:80`
- Test: `web/src/ui/hub/hubCss.test.ts`

- [ ] **Step 1: Write the failing test** `it("under 360 px only a tile with the boxes toggle hides its name (P76)")`: extract the `@container tile-info (max-width: 360px)` block; expect it to match `/\.tile-title:has\(\.tile-boxes-toggle\)\s+\.tile-name\s*\{[^}]*display:\s*none/` and not to match `/(^|\n)\s*\.tile-title \.tile-name\s*\{/`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** Prefix every selector in that container block with `.tile-title:has(.tile-boxes-toggle)` (the `.tile-title` rule itself becomes `.tile-title:has(.tile-boxes-toggle)`). In `firestore.rules` line 80, change "coordinates 0..1000" to "coordinates 0..1000 with no leading zero" (comment only; no test, no deploy).
- [ ] **Step 4: Run `hubCss.test.ts`, expect PASS.**
- [ ] **Step 5: Commit** `fix(P76): narrow-tile rule only for tiles with the boxes toggle; rules comment`.

### Task 3: Captions name the boxes, and the unmeasured-video tile test

**Files:**
- Modify: `web/src/ui/hub/boxes.ts`, `web/src/ui/hub/SourceTile.tsx` (caption ~line 196), `web/src/ui/alerts/AlertDetail.tsx:232`
- Test: `web/src/ui/hub/boxes.test.ts` (create if absent), `web/src/ui/hub/BoxOverlay.test.tsx` (SourceTile box tests live here), `web/src/ui/alerts/alerts.test.tsx`

**Interfaces:**
- Produces: `boxLabels(boxes: Box[]): string` in `web/src/ui/hub/boxes.ts`: labels in order, duplicates dropped, joined by `", "`; `""` for no boxes.

- [ ] **Step 1: Write the failing tests**
  - `boxLabels([flame, person, person2])` → `"flame, person"`; `boxLabels([])` → `""`.
  - Tile: `it("names the boxes in the caption (P76)")`: boxes `[flame, person]` at 8 000, now 20 000 → caption text is exactly `cloud · flame, person · 12 s ago` (check `ago()` output format in `format.ts` and use it).
  - Tile: `it("an empty box list says only where and when (P76)")`: boxes `[]` → caption `cloud · 12 s ago`.
  - Tile: `it("a live video that never reports its size draws no box but keeps the caption (P76)")`: the `<video>` keeps `videoWidth` 0; boxes on and fresh → no `.box` element; caption starts `cloud · ` and ends `s ago`. (Pins current behaviour; note in the commit if it passes first time.)
  - Alerts: update the existing `"Boxes from the cloud check"` expectations to `"Boxes from the cloud check: flame"` (or whatever labels that fixture carries); add one with two same-label boxes said once.
- [ ] **Step 2: Run, expect FAIL** (except possibly the unmeasured-video test).
- [ ] **Step 3: Implement** `boxLabels`; hub caption = `["cloud", boxLabels(shown.boxes), ago(...)].filter(Boolean).join(" · ")`; alert caption = `` `Boxes from the cloud check: ${boxLabels(boxes)}` ``. Overlay stays `aria-hidden`.
- [ ] **Step 4: Run the three test files, expect PASS.**
- [ ] **Step 5: Commit** `feat(P76): captions name the boxes for everyone, screen readers included`.

### Task 4: Harness `/save` decodes the path safely

**Files:**
- Modify: `tools/harness/src/saveName.ts`, `tools/harness/vite.config.ts:29`
- Test: `tools/harness/src/saveName.test.ts`

**Interfaces:**
- Produces: `parseRunName(url: string | undefined): string | null` in `saveName.ts`: strip query, `decodeURIComponent` in try/catch (null on throw), strip leading slashes, then `safeRunName`.

- [ ] **Step 1: Write the failing tests:** `parseRunName("/run-1.json?x=1")` → `"run-1.json"`; `parseRunName("/%E0.json")` → `null`; `parseRunName(undefined)` → `null`; `parseRunName("/..%2Fx.json")` → `null`.
- [ ] **Step 2: Run, expect FAIL** (not exported).
- [ ] **Step 3: Implement** and use it in the `/save` middleware in place of the inline decode (400 "bad name" on null, as today).
- [ ] **Step 4: Run `saveName.test.ts`, expect PASS.**
- [ ] **Step 5: Commit** `fix(P76): harness /save refuses a malformed path instead of throwing`.

### Task 5: Harness `/repo` decodes the path safely

**Files:**
- Create: `tools/harness/src/repoPath.ts`, `tools/harness/src/repoPath.test.ts`
- Modify: `tools/harness/vite.config.ts:77`

**Interfaces:**
- Produces: `repoPath(url: string | undefined): string | null`: query stripped, decoded in try/catch (null on throw), leading slashes stripped. The allow-list check stays in the middleware.

- [ ] **Step 1: Write the failing tests:** `repoPath("/assets/a.mp4?t=1")` → `"assets/a.mp4"`; `repoPath("/assets/a%20b.mp4")` → `"assets/a b.mp4"`; `repoPath("/%E0")` → `null`; `repoPath(undefined)` → `null`.
- [ ] **Step 2: Run, expect FAIL** (module missing).
- [ ] **Step 3: Implement**; in the middleware, `null` → `return next()`.
- [ ] **Step 4: Run the harness suite, expect PASS.**
- [ ] **Step 5: Commit** `fix(P76): harness /repo falls through on a malformed path`.

### Task 6: Full verification

- [ ] Web suite: `npm --prefix web test -- --run` → all pass (P75 baseline 1852 + 1 expected fail, plus the new tests).
- [ ] Harness suite: `npm --prefix tools/harness test -- --run` → all pass (baseline 136 + 1 skipped, plus new).
- [ ] Rules emulator suite (the repo's rules test script; `--hookTimeout 60000` under `emulators:exec` if `beforeAll` times out) → 175 pass.
- [ ] `npm --prefix web run typecheck` (or `tsc -b`) and lint clean.
- [ ] The alert-page test that draws boxes over the snapshot still passes (`alerts.test.tsx`).
