# P93 P87 Review Minors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix P87's five deferred minors in the demo picker and the demo hub, each with a failing-first test.

**Architecture:** Three files carry the change. `useHubSources.ts` gets a pending-retry flag. `seed.ts` keeps the guest's own cameras on demo rules, queues a follow-up run for concurrent applies, and sends its writes in parallel phases. `demo.css` gets scroll padding for the sticky bar.

**Tech Stack:** TypeScript, React, Vitest (jsdom), Firestore web SDK, Playwright MCP for the visual check.

**Spec:** `docs/superpowers/specs/2026-11-30-p93-p87-review-minors-design.md`

## Global Constraints

- Rules are written before their cameras: a camera never runs without its rule.
- The first-run marker (`baby-crying` override) is written after every other first-run write (P82 resume).
- Never touch a camera the guest added themselves (non-demo, non-retired ids).
- A rule's `sources` list holds 12 ids at most (firestore.rules `isValidSourceSelector`). `"all"` is valid.
- No Firestore rules changes, no writeBatch.
- Tests: `cd web && npx vitest run <file>`; full suite `cd web && npm test`; types `cd web && npx tsc --noEmit -p .`.
- You are already in this item's isolated worktree. Do not create another worktree.

## Review Focus

- A guest rule with sources `"all"` must stay `"all"` and never be deleted when its demo cameras are unpicked (Task 2 test).
- Three or more rapid Shuffles during one restart: exactly one extra restart, not one per click (Task 1 test).
- An apply call made with the same selection as the running one joins it, with no second run (Task 3 test; the existing "joins" test).
- An apply that fails: callers waiting on the follow-up still get a settled promise, and the next call is not stuck behind it (Task 3 test).
- The first-run marker is written only after the other overrides are done, even when they run in parallel (Task 4 test).

---

### Task 1: A restart requested during a restart runs once more

**Files:**
- Modify: `web/src/ui/hub/useHubSources.ts` (`Runtime`, `track`, `retry`)
- Test: `web/src/ui/hub/useHubSources.test.tsx`

**Interfaces:** `Runtime` gains `retryPending: boolean`. `retry(id)` keeps its signature.

- [ ] **Step 1: Write the failing tests.** Rewrite "retry twice in a row starts only one new pipeline" as `"retries during a restart merge into one more restart"`: hold `a.start` on a deferred (as the webrtc-drop test does), call `retry("a")` three times while it is held, release, then expect `start` (pipeline) called exactly 3 times total (initial, the restart, one merged follow-up) after a 10 ms settle. Add `"a shuffle during a restart of a file source restarts it again"`: a `local` FakeSource, hold its second `start`, call `retry` twice, release, and expect `a.start` called 3 times.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/hub/useHubSources.test.tsx`. Expected: both new tests FAIL (start called 2 times).
- [ ] **Step 3: Implement.** In `retry`, when `rt.restarting`, set `rt.retryPending = true` and return. In the `finally`, clear `restarting`. If the runtime is still current and `retryPending` is set, or the webrtc source's status is `ended`, clear `retryPending` and call `retryRef.current(id)`. Init `retryPending: false` in `track`.
- [ ] **Step 4: Run** the same file. Expected: all PASS, the "webrtc drop during a restart" test included.
- [ ] **Step 5: Commit** `fix(P93): a restart asked for during a restart runs once more`.

### Task 2: Demo rules keep the guest's own cameras

**Files:**
- Modify: `web/src/demo/seed.ts` (`run`)
- Test: `web/src/demo/seed.test.ts`

**Interfaces:** Produces `const isGuestSource = (id: string) => !isDemoSource(id) && !RETIRED_DEMO_IDS.includes(id)` in `seed.ts`, used by Task 4.

- [ ] **Step 1: Write the failing tests** (the fake's `docData` holds the rule's `sources`):
  - `"keeps a guest's own camera on a demo rule it updates"`: `oldSeed()`, `docData.set(`${H}/rules/demo-cat-counter`, { sources: ["demo-counter", "cam-1"] })`, apply `DEFAULT_DEMO_SELECTION`. Expect the `updateCustomRule` call for `demo-cat-counter` to have sources `["cam-1", "demo-counter"]` (guest's ids first, then picked demo ids in catalog order).
  - `"unpicking a rule's demo cameras keeps the rule for the guest's camera"`: the same setup, apply `[]`. Expect no `deleteCustomRule` for `demo-cat-counter`, and an `updateCustomRule` with sources `["cam-1"]`.
  - `"a demo rule set to all cameras stays all and is kept"`: sources `"all"`, apply `[]`. Expect no delete, and apply `DEFAULT_DEMO_SELECTION` writes sources `"all"`.
- [ ] **Step 2: Run** `cd web && npx vitest run src/demo/seed.test.ts`. Expected: the three FAIL.
- [ ] **Step 3: Implement.** Read the existing rule's `sources` from its snapshot. If it is `"all"`, write `"all"`. Otherwise write `[...guestIds, ...pickedDemoIds]`, where `guestIds` are its ids passing `isGuestSource`. When a group has no picked camera and the rule exists: delete it if it has no guest ids and is not `"all"`. If it has guest ids, update its sources to them. If it is `"all"`, leave it.
- [ ] **Step 4: Run** the file. Expected: all PASS.
- [ ] **Step 5: Commit** `fix(P93): demo rules keep the guest's own cameras`.

### Task 3: A later apply wins over a running one

**Files:**
- Modify: `web/src/demo/seed.ts` (`applyDemoSelection`, `inFlight`)
- Test: `web/src/demo/seed.test.ts`

**Interfaces:** `applyDemoSelection(db, hid, ids): Promise<void>` is unchanged.

- [ ] **Step 1: Write the failing tests.**
  - `"a second apply with a different pick runs after the first, and its pick wins"`: `await Promise.all([apply(DEFAULT_DEMO_SELECTION), apply(["demo-lab"]), apply(["demo-hillside"])])`. Expect the final sources to be exactly `["demo-hillside"]` (`currentDemoSelection`), and the run count 2, not 3 (the middle pick is skipped: `updateSettings` once, `saveSource` never called with `demo-lab`).
  - `"a failed run does not stick: the queued pick still runs and later calls start fresh"`: make `saveSource` reject once, start two different applies together, expect the first to reject and the second to resolve with its pick applied. Then a third call resolves.
  - Keep the existing `"joins a call already running for the same household"` (same pick, one run).
- [ ] **Step 2: Run** the file. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Per household, keep `{ running: Promise<void>, ids: string[], next?: { ids: string[], promise: Promise<void> } }`. A call with the running ids (same set) and no `next` returns `running`. Otherwise it sets or replaces `next.ids` with its ids and returns `next.promise`. That promise is created once, chains after `running` settles (either way), and runs with `next.ids` as read at that moment. When a run settles and nothing is queued, the entry is removed.
- [ ] **Step 4: Run** the file. Expected: all PASS.
- [ ] **Step 5: Commit** `fix(P93): a later demo pick wins over a running apply`.

### Task 4: Setup writes go out in parallel phases

**Files:**
- Modify: `web/src/demo/seed.ts` (`run`, `firstRun`)
- Test: `web/src/demo/seed.test.ts`

- [ ] **Step 1: Write the failing tests.**
  - `"all picked cameras are saved at once"`: replace `saveSource`'s mock for this test with one that records calls and resolves only when a test-held gate opens. Start `applyDemoSelection` with all 13 `DEMO_SOURCES` ids, wait until `saveSource` has 13 calls (`vi.waitFor`), then open the gate and await. Expect 13 calls made before any resolved.
  - `"rules are all written before any camera is saved"`: record call order across `createCustomRule`/`updateCustomRule` and `saveSource`. Expect every rule write's index to come before the first `saveSource`.
  - `"the first-run marker is written after the other overrides finish"`: hold `setBuiltinOverride` for ids other than `baby-crying` on a gate. Expect `baby-crying` not called until the gate opens.
  - Keep the P82 resume tests passing unchanged.
- [ ] **Step 2: Run** the file. Expected: the first new test FAILS (one save at a time). The order tests may already pass; they pin the order.
- [ ] **Step 3: Implement** with `Promise.all` per phase:
  1. `firstRun`: settings, presence and the non-marker overrides together, then the marker. On an existing household, the missing-override checks and writes run together.
  2. Every rule group's read and write run together (Task 2's logic per group).
  3. Every missing picked camera is saved together.
  4. Unpicked camera deletes and unpicked rule deletes or updates run together.
- [ ] **Step 4: Run** the file, then `cd web && npm test` and `npx tsc --noEmit -p .`. Expected: all PASS, no type errors.
- [ ] **Step 5: Commit** `perf(P93): demo setup writes go out in parallel phases`.

### Task 5: The picker's sticky bar never covers a card

**Files:**
- Modify: `web/src/demo/demo.css`
- Test: create `web/src/demo/pickerScroll.test.ts` (`// @vitest-environment node`, reads `demo.css` like `ui/shell/focus.test.ts`)

- [ ] **Step 1: Write the failing test** `"the page scroll stops above the picker's sticky bar"`: expect the CSS to match `/html:has\(\.demo-picker\)\s*\{[^}]*scroll-padding-bottom:/`, and the `max-width: 30rem` block to set its own `scroll-padding-bottom` on `html:has(.demo-picker)`.
- [ ] **Step 2: Run** `cd web && npx vitest run src/demo/pickerScroll.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `html:has(.demo-picker) { scroll-padding-bottom: 7.5rem; }` and, on phones (`max-width: 30rem`), `9rem` (the note wraps above the buttons). Measure the bar's real height in Playwright at 1280 and 390 wide and set each value to that height plus `var(--s3)`, rounded up.
- [ ] **Step 4: Verify.** The test passes. Then in Playwright, open `/demo` as a guest on the dev server at 1280×800 and 390×844, Tab to a card in the last row, and check that the card's `getBoundingClientRect().bottom` is at or above the bar's `top`. Run Impeccable's fitting command (polish) on the picker's bar area per the owner rule.
- [ ] **Step 5: Commit** `fix(P93): the picker's sticky bar never covers a focused card`.

### Task 6: Hosted timing (after landing)

- [ ] After the branch lands on master and hosting is deployed from master, time a fresh guest's Select all → Start on the hosted demo (Playwright, fresh context): from the click to the `/hub` navigation. Record it in the item Log. If it is over 3 s, add a progress label ("Setting up 5 of 13…") on the Start button in this item (Done when needs one or the other), and land it the same way.
