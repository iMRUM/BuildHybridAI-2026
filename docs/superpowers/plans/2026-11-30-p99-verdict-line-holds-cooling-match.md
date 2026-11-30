# P99 Verdict line holds a cooling match Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While a matched rule cools down, the hub camera card's verdict line keeps showing that match, in agreement with the P91 badge.

**Architecture:** Move the badge's event-based cooling hold out of `cardBadges` (`badges.ts`) into an exported `coolingEvent` in `verdict.ts`. `tileVerdict` gets an optional `now` and uses the same helper right after its open-critical check. `HubScreen` passes `now`.

**Tech Stack:** TypeScript, React, Vitest (`web/`).

**Spec:** `docs/superpowers/specs/2026-11-30-p99-verdict-line-holds-cooling-match-design.md`

## Global Constraints

- You are already in this item's isolated worktree (`.worktrees/P99`). Do not create another worktree.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P99` first.
- The hold applies to an event for the source with `ack === null`, with status not `dismissed`, with a known rule, and with `now < createdAt + rule.cooldownSec * 1000`. These are the same conditions as today's badge hold.
- An open critical alarm still comes first in `tileVerdict`. Audio's P57 path (`leftOutCooling`) and `verdictDecision` stay unchanged.
- The UI copy is English. The verdict text for a held match is what `fromEvent` already writes: `⚠ <event.ruleName>`.

## Review Focus

- **An event with no `createdAt` (a pending server timestamp):** it never holds, and nothing crashes. Test in Task 1.
- **An event for a deleted rule** (no rule in the map): it never holds. Test in Task 1.
- **A held match whose event is still `pending`:** the line shows "Checking in the cloud…" (through `fromEvent`) and the badge shows "Checking…". Both say a check is in progress. This is covered by the existing `fromEvent` and badge paths, so it needs no new test.
- **`tileVerdict` called without `now`** (existing tests, `components.test.tsx`): there is no hold and today's behaviour is unchanged. All existing tests pass unmodified.
- **Two cooling events on one camera:** the newest one (events are newest first) wins in both the line and the badge. Test in Task 2.

---

### Task 1: `coolingEvent` and the verdict line hold

**Files:**
- Modify: `web/src/ui/hub/verdict.ts`
- Test: `web/src/ui/hub/verdict.test.ts`

**Interfaces:**
- Produces: `export function coolingEvent(sourceId: string, events: EventDoc[], rules: Map<string, Rule>, now: number): EventDoc | undefined`
- Produces: `tileVerdict(source, decisions, events, rules, now?: number): TileVerdict`. When `now` is undefined there is no cooling hold.

- [ ] **Step 1: Write the failing tests.** Add a `describe("a match held while its rule cools (P99)")` block to `verdict.test.ts`. Use the rule `rule({ id: "cat", name: "Cat on the kitchen counter", severity: "info", cooldownSec: 120 })`, the event `event({ ruleId: "cat", ruleName: "Cat on the kitchen counter", severity: "info", status: "confirmed", createdAt: Timestamp.fromMillis(100_000) })`, and the decision `d({ ruleIds: ["cat"], outcome: "no-match", at: 110_000 })` (the frame asked about the cat, and Nano said no):
  - `now = 150_000`: the result matches `{ text: "⚠ Cat on the kitchen counter", tone: "ok", at: 100_000 }`.
  - `now = 221_000` (past 120 s): the result matches `{ text: "✓ Nothing to report", at: 110_000 }`.
  - `now` omitted: the result matches `{ text: "✓ Nothing to report" }`.
  - An acked event (`ack: { by: "u", at: {} as Timestamp, kind: "seen" }`) or `status: "dismissed"` at `now = 150_000`: "✓ Nothing to report".
  - An event with `createdAt: null`, or `ruleId: "gone"`, at `now = 150_000`: "✓ Nothing to report".
  - `coolingEvent("s1", [ev], rulesWithCat, 150_000)` returns that event, and the same call with `"s2"` returns `undefined`.
- [ ] **Step 2: Run them and see them fail.** Run `cd web && npx vitest run src/ui/hub/verdict.test.ts`. The new tests should fail because `coolingEvent` is not exported and the held text does not appear.
- [ ] **Step 3: Implement.** Add `coolingEvent` (the predicate moved from `badges.ts`, matched on `e.sourceId === sourceId`, and returning the first event that matches). In `tileVerdict`, after the `alarm` early return: `if (now !== undefined) { const held = coolingEvent(source.id, events, rules, now); if (held) return fromEvent(held, rules); }`. Update the doc comment.
- [ ] **Step 4: Run the tests and see them pass.** Run the same command. All of them should pass, the old tests included.
- [ ] **Step 5: Commit.** Run `git add web/src/ui/hub/verdict.ts web/src/ui/hub/verdict.test.ts && git commit -m "fix(P99): verdict line holds a match while its rule cools"`.

### Task 2: the badge uses the shared hold, and the hub passes `now`

**Files:**
- Modify: `web/src/ui/hub/badges.ts` (replace the `cooling` block)
- Modify: `web/src/ui/hub/HubScreen.tsx:488` (pass `now` as the fifth argument of `tileVerdict`)
- Modify: `web/src/ui/hub/badges.test.ts` (fix the test title's false premise, and add a test that checks the badge and the line agree)

**Interfaces:**
- Consumes: `coolingEvent` and `tileVerdict(..., now)` from Task 1.

- [ ] **Step 1: Write the failing test.** In `badges.test.ts`, add "badge and verdict line agree while a matched rule cools (P99)". Reuse the cooling cat setup, with a newer no-match decision. For `now` set to 120_000 and to 131_000, assert that `run(...).badge.kind === "alert"` exactly when `tileVerdict(src, decisions, events, byId, now).text.startsWith("⚠")`. Add a second case with two cooling events, `[newer (ruleId "cat", at 115_000), older]`: the badge label is the newer event's rule label, and the line's `at` is 115_000. Rename the existing test "a match stays lit while its rule cools down: the router does not ask about it then" to "...: a no-match during the cooldown does not clear it (P99)". Fix its inline comment the same way.
- [ ] **Step 2: Run it and see it fail.** Run `cd web && npx vitest run src/ui/hub/badges.test.ts`. If the agreement test passes before the refactor (it can, once Task 1 is in), say so and go on. It is a guard against regressions.
- [ ] **Step 3: Implement.** In `cardBadges`, replace the inline `mine.find(...)` cooling block with `const cooling = coolingEvent(source.id, events, byId, now);`, and keep the `alert(...)` return. Import `coolingEvent` from `./verdict`. In `HubScreen.tsx`, pass `now` to `tileVerdict`.
- [ ] **Step 4: Verify.** Run `cd web && npx vitest run && npx tsc -b --noEmit` (or the project's typecheck script in `web/package.json`). Every test should pass, with no type errors.
- [ ] **Step 5: Commit.** Run `git add web/src/ui/hub/badges.ts web/src/ui/hub/badges.test.ts web/src/ui/hub/HubScreen.tsx && git commit -m "refactor(P99): badge and verdict line share one cooling hold"`.
