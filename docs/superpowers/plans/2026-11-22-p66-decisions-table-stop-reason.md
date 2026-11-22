# P66 Decisions table stop reason Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The hub's "Last 10 decisions" table names the cloud limit or pause for a stopped check, and the tile badge tooltip is a readable sentence.

**Architecture:** One exported helper `decisionRow` in `web/src/ui/hub/verdict.ts` maps a `HubDecision` to the table's where/outcome cells, reusing `stopOf` and `STOP_LEAD`. `whereBadge` in `where.ts` also returns a `title` sentence that `SourceTile` uses.

**Tech Stack:** React + TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-22-p66-decisions-table-stop-reason-design.md`

## Global Constraints

- Stop wording is P58's `STOP_LEAD`: "Cloud limit reached" / "Cloud AI paused". Never the raw router reason.
- No router or decision-log changes.
- Tests run with `npm --prefix web test` from the repo root.
- Work stays in this worktree; `/pick done P66` before finishing.

## Review Focus

- A `undecided` confirm with a non-stop reason (e.g. "timeout") must still read `cloud` / `undecided` → Task 1 test "genuine failure".
- A `capped` vision with no reason (the 10 s interval) must stay `cloud` / `capped` → Task 1 test "interval cap".
- An audio `skipped` with reason "own sound playing" is not a stop → Task 1 test "own sound".
- A paused confirm names the pause, not the limit → Task 1 test "paused confirm".
- EventTimeline also calls `whereBadge`; adding `title` must not change its label → covered by the existing EventTimeline tests passing.

---

### Task 1: `decisionRow` and the decisions table

**Files:**
- Modify: `web/src/ui/hub/verdict.ts`
- Modify: `web/src/ui/hub/HybridStrip.tsx` (table row)
- Modify: `web/src/styles.css` (`.where-none` muted)
- Test: `web/src/ui/hub/verdict.test.ts`, `web/src/ui/hub/components.test.tsx`

**Interfaces:**
- Produces: `export type RowWhere = "device" | "cloud" | "none"; export function decisionRow(d: HubDecision): { where: RowWhere; whereLabel: string; outcome: string }`

- [ ] **Step 1: Failing tests** in `verdict.test.ts`, new `describe("decisionRow (P66)")`, reusing the P58 block's `confirm/audio/vision` helper shapes:
  - capped confirm (`reason: "daily cloud cap"`) → `{ where: "device", whereLabel: "on-device", outcome: "Cloud limit reached" }`
  - paused confirm (`"cloud paused"`) → outcome `"Cloud AI paused"`, where `"device"`
  - capped vision (`"daily cloud cap"`) → `{ where: "none", whereLabel: "not sent", outcome: "Cloud limit reached" }`
  - skipped audio (`"cloud paused"`) → `{ where: "none", whereLabel: "not sent", outcome: "Cloud AI paused" }`
  - genuine failure: confirm `"timeout"` → `{ where: "cloud", whereLabel: "cloud", outcome: "undecided" }`
  - interval cap: vision with no reason → `{ where: "cloud", whereLabel: "cloud", outcome: "capped" }`
  - own sound: audio `"own sound playing"` → outcome `"skipped"`, where `"cloud"`
  - plain device no-match → `{ where: "device", whereLabel: "on-device", outcome: "no-match" }`
  - In the P58 block: `it("a newer verdict wins over an older capped confirm")`: `tileVerdict(src, [d({ at: 200 }), confirm("daily cloud cap")], [], rules)` matches `{ text: "✓ Nothing to report", at: 200, badge: "on-device" }`.
  - In `components.test.tsx` HybridStrip: a snap whose `recent[0]` is a capped confirm (`where: "cloud", kind: "confirm", outcome: "undecided", reason: "daily cloud cap"`); after clicking Details the first `decision-row` contains "Cloud limit reached" and "on-device", and not "undecided".
- [ ] **Step 2:** `npm --prefix web test -- verdict components` → new tests FAIL (decisionRow not exported; row shows "undecided").
- [ ] **Step 3:** Implement `decisionRow` in `verdict.ts` (stop on `undecided` confirm → device; stop on `capped`/`skipped` → none; else `d.where` with label "on-device"/"cloud" and `d.outcome`). In `HybridStrip.tsx` the where cell is `<td className={`where-${row.where}`}>{row.whereLabel}</td>` and the outcome cell `{row.outcome}`. Add `.where-none { color: var(--muted); }` (use the muted variable the stylesheet already has).
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(P66): decisions table names the cloud limit or pause`.

### Task 2: Readable badge tooltip

**Files:**
- Modify: `web/src/ui/hub/where.ts`, `web/src/ui/hub/SourceTile.tsx:159`
- Test: `web/src/ui/hub/where.test.ts`, `web/src/ui/hub/components.test.tsx`

**Interfaces:**
- Produces: `whereBadge(b: TileBadge): { label: string; where: Where; title: string }`

- [ ] **Step 1: Failing tests:** `where.test.ts` `it.each` uses `toMatchObject({ label, where })`, plus `it("every badge has a sentence title")`: for each of the six badges, `title` ends with "." and differs from the badge code and the label. `components.test.tsx` SourceTile "live" test: the badge "On this laptop" has `title` "Decided by Gemini Nano on this laptop."
- [ ] **Step 2:** `npm --prefix web test -- where components` → FAIL.
- [ ] **Step 3:** Add `TITLE: Record<TileBadge, string>` in `where.ts`:
  - on-device: "Decided by Gemini Nano on this laptop."
  - cloud ✓: "The cloud confirmed what the laptop saw."
  - cloud ✗: "The cloud checked and found no problem."
  - cloud ?: "The cloud didn't answer, so the laptop's alert went out."
  - cloud vision: "Checked in the cloud while cloud vision mode is on."
  - audio · cloud: "This sound was checked in the cloud."
  `SourceTile` uses `title={badge.title}`.
- [ ] **Step 4:** Full suite `npm --prefix web test` → PASS; `npm --prefix web run build` (type check) → succeeds.
- [ ] **Step 5:** Commit `feat(P66): readable tile badge tooltip`.
