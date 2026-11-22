# P63 Capped/Paused Confirm Badge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A hub tile for a fire confirmation skipped at the daily cloud cap or while paused shows the "On this laptop" badge instead of "Cloud didn't answer".

**Architecture:** One branch in `decisionBadge` (`web/src/ui/hub/verdict.ts`): an undecided `confirm` whose `stopOf(d)` is non-null returns `"on-device"`. Labels in `where.ts` are unchanged.

**Tech Stack:** TypeScript, React, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-22-p63-capped-confirm-badge-design.md`

## Global Constraints

- UI copy in English; existing labels unchanged ("On this laptop", "Cloud didn't answer").
- Event timeline (`EventTimeline.tsx`, `PATH_BADGE`) is out of scope (P62).
- Work only in this worktree; no new worktree.

## Review Focus

- An undecided confirm with an unknown/other `reason` string (not a stop reason) must keep `cloud ?` — pinned by a test in Task 1.
- A capped confirm older than a newer verdict must not leak its badge — already covered by P58's "a newer verdict wins over an older cap" test; keep it passing.
- `dismissed` / `confirmed` confirms that happen to carry a `reason` keep `cloud ✗` / `cloud ✓` — pinned in Task 1.

---

### Task 1: Capped/paused confirm badge is on-device

**Files:**
- Modify: `web/src/ui/hub/verdict.ts` (`decisionBadge`)
- Test: `web/src/ui/hub/verdict.test.ts` (describe "tileVerdict at the cloud cap and when paused (P58)")
- Test: `web/src/ui/hub/components.test.tsx` (SourceTile render)

**Interfaces:**
- Consumes: `stopOf(d: HubDecision): CloudStop | null` (already in `verdict.ts`).
- Produces: no new exports.

- [ ] **Step 1: Write the failing tests** in `verdict.test.ts`:
  - Change the two P58 expectations "a confirm skipped at the cap names the limit" and "…while paused says paused" to `badge: "on-device"`.
  - Add `it("a capped or paused confirm never shows the cloud-didn't-answer badge (P63)")`: for `confirm("daily cloud cap")` and `confirm("cloud paused")`, `badge` is `"on-device"` and `whereBadge(v.badge!).label` is `"On this laptop"`, not `"Cloud didn't answer"`.
  - Add `it("an undecided confirm with an unrelated reason keeps cloud ? (P63)")`: `confirm("timeout")` → `{ text: "Cloud didn't answer", badge: "cloud ?" }`.
  - Add `it("a dismissed or confirmed confirm with a stop reason keeps its cloud badge (P63)")`: `d({ kind:"confirm", where:"cloud", outcome:"dismissed", reason:"daily cloud cap" })` → `cloud ✗`; same with `confirmed` → `cloud ✓`.
  - In `components.test.tsx`, add a SourceTile test (following the file's existing SourceTile render pattern) that a tile whose verdict comes from a capped confirm shows "On this laptop" and `queryByText("Cloud didn't answer")` is null.

- [ ] **Step 2: Run to verify failures**

Run: `npm --prefix web test -- --run src/ui/hub/verdict.test.ts src/ui/hub/components.test.tsx`
Expected: FAIL on the cap/paused badge expectations (got `cloud ?`).

- [ ] **Step 3: Implement** in `decisionBadge`: for `kind === "confirm"` with `outcome === "undecided"`, return `stopOf(d) ? "on-device" : "cloud ?"`. Add a one-line comment citing P63.

- [ ] **Step 4: Run the hub tests, then the full web suite and typecheck**

Run: `npm --prefix web test -- --run src/ui/hub` then `npm --prefix web test -- --run` and `npm --prefix web run typecheck` (or `npx --prefix web tsc -b` if no such script).
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/ui/hub/verdict.ts web/src/ui/hub/verdict.test.ts web/src/ui/hub/components.test.tsx
git commit -m "fix(P63): capped or paused fire confirm shows On this laptop badge"
```
