# P103 Shared Card Lead Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The hub camera card's badge and verdict line pick their leading event with one shared function, so they never disagree.

**Architecture:** Add `leadEvent()` to `web/src/ui/hub/verdict.ts`; `tileVerdict` and `cardBadges` (`badges.ts`) both call it before falling back to router decisions. `fromEvent` reads any pending event as "Checking in the cloud…".

**Tech Stack:** TypeScript, Vitest (`cd web && npx vitest run`).

**Spec:** `docs/superpowers/specs/2026-11-30-p103-shared-card-lead-design.md`

## Global Constraints

- `coolingEvent` stays unchanged (P99).
- Order: newest open critical alert that is not pending; else newest of pending-unanswered, open alert, or cooling (cooling only when `now` given); else none.
- UI copy in English; existing strings unchanged ("Checking in the cloud…", "⚠ <rule name>").
- You are already in this item's isolated worktree. Do not create another worktree. When you reach `superpowers:finishing-a-development-branch`, run `/pick done P103` first. Ask choices and approvals with `AskUserQuestion`.

## Review Focus

1. Pending critical event alone: badge `checking`, line "Checking in the cloud…" (must not become an alert badge). Test in Task 2.
2. Pending event with `createdAt: null` sorts first (unsaved) and still leads both. Test in Task 2.
3. Another source's pending or open events never lead. Covered by existing "another source's alert" test plus `leadEvent` test in Task 1.
4. Answered (`ack` set) pending event does not lead. Test in Task 1.
5. Disconnected hub (`decisions` null) with an open warning older than an info event: line follows `leadEvent`, not just the newest event. Test in Task 1.

---

### Task 1: `leadEvent` and the verdict line

**Files:**
- Modify: `web/src/ui/hub/verdict.ts` (`fromEvent`, `tileVerdict`, new `leadEvent`)
- Test: `web/src/ui/hub/verdict.test.ts`

**Interfaces:**
- Produces: `export function leadEvent(sourceId: string, events: EventDoc[], rules: Map<string, Rule>, now?: number): EventDoc | undefined`

- [ ] **Step 1: Write failing tests** in `verdict.test.ts` (new `describe("what leads the card (P103)")`, using the file's `src`, `rules`, `d`, `event`):
  - flip existing "an open warning does not override" → named "an open warning leads over a newer no-match (P103)", expects `{ text: "⚠ Unattended fire", tone: "warning" }` (open with `severity: "warning"`).
  - "a pending cloud-vision event reads Checking": `event({ status: "pending", device: null, modality: "visual" })` with decisions `[d({ at: 300 })]` → text `"Checking in the cloud…"`.
  - "a pending event with no server time leads": `event({ status: "pending", createdAt: null })` → text `"Checking in the cloud…"`.
  - "an old open fire alarm is not hidden by a newer pending check": events `[event({ id: "p", status: "pending", severity: "warning", ruleName: "Cat" }), event({ id: "f", severity: "critical", ruleName: "Unattended fire", status: "confirmed" })]` → text `"⚠ Unattended fire"`, tone `"critical"`.
  - "an old stuck pending loses to a newer cooling match": cat rule (info, cooldown 120 s) from the P99 block; events `[ev() /* createdAt 100_000 */, event({ id: "stuck", status: "pending", createdAt: Timestamp.fromMillis(50_000) })]`, now `150_000` → text `"⚠ Cat on the kitchen counter"`.
  - "an answered pending event does not lead": pending with `ack` set, decisions `[d({})]` → `"✓ Nothing to report"`.
  - "disconnected: an open warning leads over a newer info event": `decisions` null, events `[event({ id: "i", severity: "info", ruleName: "Cat" }), event({ id: "w", severity: "warning", ruleName: "Door" })]` → text `"⚠ Door"`.
  - `leadEvent("s2", ...)` of s1's events → `undefined`.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/hub/verdict.test.ts` — Expected: new tests FAIL.
- [ ] **Step 3: Implement** `leadEvent` per the order in Global Constraints (reuse `isOpenAlert` and `coolingEvent`'s predicate — extract a private `isCooling(e, rules, now)` that `coolingEvent` calls via `events.find`, behaviour identical). In `tileVerdict`, replace the alarm and cooling lines with `const lead = leadEvent(source.id, events, rules, now); if (lead) return fromEvent(lead, rules);`. In `fromEvent`, check `e.status === "pending"` before the path's other kinds: text "Checking in the cloud…", tone `severityTone(e.severity)`, badge from the path.
- [ ] **Step 4: Run** the same command — Expected: all PASS.
- [ ] **Step 5: Commit** `feat(P103): shared leadEvent leads the verdict line`.

### Task 2: the badge uses `leadEvent`; agreement tests

**Files:**
- Modify: `web/src/ui/hub/badges.ts` (the `mine`/`live`/`open`/`cooling` block of `cardBadges`)
- Test: `web/src/ui/hub/badges.test.ts`

**Interfaces:**
- Consumes: `leadEvent` from Task 1.

- [ ] **Step 1: Write failing tests** in `badges.test.ts`, a `describe("badge and line agree (P103)")` with a helper `agree(events, decisions, now)` asserting: badge `checking` ⇔ line text `"Checking in the cloud…"`; badge `alert` ⇔ line text starts with `"⚠"` and the alert's severity equals the line's tone mapping (`info`→`ok`, else same). Cases:
  - open warning `ev({ severity: "warning" })` + newer `dec({ at: 9_000 })` no-match → both alert/warning.
  - pending `ev({ status: "pending" })`, and pending with `createdAt: null` → both checking.
  - pending critical alone `ev({ status: "pending", severity: "critical", ruleId: "unattended-fire" })` → both checking.
  - old stuck pending `ev({ id: "old", status: "pending", createdAt: 50_000 })` + newer info cooling `ev({ id: "new", severity: "info", createdAt: 100_000 })`, now 110_000 → both alert info "Cat on counter".
  - newer pending `ev({ id: "p", status: "pending" })` over older open fire `ev({ id: "f", ruleId: "unattended-fire", severity: "critical" })` → both alert critical.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/hub/badges.test.ts` — Expected: stuck-pending and newer-pending-over-fire cases FAIL.
- [ ] **Step 3: Implement**: replace the block with `const lead = leadEvent(source.id, events, byId, now);` → pending lead returns `checking` (its chip `checking`), else `alert([lead.ruleId], lead.severity, rule ? ruleLabel(rule) : lead.ruleName)`. Drop the now-unused `isOpenAlert`/`coolingEvent` imports.
- [ ] **Step 4: Run** `cd web && npx vitest run` and `cd web && npx tsc -b --noEmit` (or the project's typecheck script) — Expected: all PASS, no type errors.
- [ ] **Step 5: Commit** `feat(P103): the badge leads with the shared leadEvent`.
