# P80 Spacing Is Not a Cloud Limit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Count and label vision frames held back by the 10 s per-camera spacing apart from frames refused by the daily cloud cap or pause.

**Architecture:** The router already marks cap/pause refusals with `reason` (`STOP_REASON`); spacing refusals have none. `RouterStats` splits its counter on that, the hub snapshot carries a new `cloud.spaced`, and the panel and decisions table use the clarified words.

**Tech Stack:** TypeScript, React, Vitest + Testing Library (`cd web && npm test`).

**Spec:** `docs/superpowers/specs/2026-11-29-p80-spacing-is-not-a-cloud-limit-design.md`

## Global Constraints

- Exact copy (Impeccable clarify): "Frames held back: one per camera every 10 s"; "Frames not sent: daily cloud limit reached or cloud paused"; decision row Result "Held back (one frame per 10 s)", Where "Not sent".
- No router or outcome-union change; no layout change.
- English UI.

## Review Focus

- A vision `capped` row with a non-stop `reason` (none exist today) is treated as spacing: covered by `stopOf` returning null; no extra test.
- The old string "Over the cloud limit" must not appear for spacing rows: Task 2 asserts `not.toHaveTextContent(/over the cloud limit/i)`.
- Fake router / initial snapshot must carry `spaced: 0` so the panel never shows `undefined`: Task 2's type change forces it at compile time (`npx tsc --noEmit`).
- Tile verdicts must stay unchanged for spacing rows: existing verdict test "skipped or capped with no stop reason stays ignored" keeps passing.

---

### Task 1: Stats split `capped` into `capped` and `spaced`

**Files:**
- Modify: `web/src/inference/router/stats.ts` (StatsSnapshot.cloud, private `cloud`, `record`)
- Modify: `web/src/inference/router/debug/RouterDebugScreen.tsx:134` (show `· {stats.cloud.spaced} held back`)
- Test: `web/src/inference/router/stats.test.ts`

**Interfaces:**
- Produces: `StatsSnapshot.cloud.spaced: number`; `cloud.capped` now counts only vision `capped` with `reason` equal to `STOP_REASON.limit` or `STOP_REASON.paused` (import from `./cap`).

- [ ] **Step 1: Failing test** `"vision frames held back by spacing count apart from the cap (P80)"`: record vision `capped` with no reason, one with `reason: "daily cloud cap"`, one with `reason: "cloud paused"`; expect `cloud.spaced === 1`, `cloud.capped === 2`, `cloud.vision === 3`. Update the existing "vision decisions count as cloud" test: its reason-less capped row now expects `capped 0`, `spaced 1`.
- [ ] **Step 2:** `cd web && npx vitest run src/inference/router/stats.test.ts` → FAIL.
- [ ] **Step 3:** Implement the split in `record`.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(P80): stats count spacing apart from the cloud cap`.

### Task 2: Hub snapshot, panel rows and decision words

**Files:**
- Modify: `web/src/ui/hub/routerPort.ts` (HubRouterSnapshot `cloud.spaced: number`; initial snapshot `spaced: 0`), `web/src/ui/hub/routerAdapter.tsx` (passes through via spread; check), `web/src/ui/hub/fakeRouter.ts` if it builds `cloud`
- Modify: `web/src/ui/hub/HybridPanel.tsx:201-202` (two rows, copy above)
- Modify: `web/src/ui/hub/verdict.ts` `decisionWords`: `d.kind === "vision" && d.outcome === "capped" && !stop` → `row("none", "Held back (one frame per 10 s)")`
- Test: `web/src/ui/hub/verdict.test.ts`, `web/src/ui/hub/components.test.tsx`, `web/src/ui/hub/routerAdapter.test.tsx` if it asserts the cloud shape

**Interfaces:**
- Consumes: `StatsSnapshot.cloud.spaced` (Task 1).

- [ ] **Step 1: Failing tests**
  - verdict.test `decisionWords`: `"spacing-held vision: not sent, held back (P80)"` → `decisionWords(vision())` matches `{ where: "none", whereLabel: "Not sent", result: "Held back (one frame per 10 s)" }`.
  - components.test `"details label spacing and the cloud limit apart (P80)"`: render `HybridPanel` with `cloud: { ...s.cloud, spaced: 7, capped: 2 }`, open details; the `dt` "Frames held back: one per camera every 10 s" is followed by `dd` "7", "Frames not sent: daily cloud limit reached or cloud paused" by "2"; `screen.queryByText(/over the cloud limit/i)` is null. Add a spacing-held vision row to `recent` and assert its row shows "Held back (one frame per 10 s)" and "Not sent".
- [ ] **Step 2:** `cd web && npx vitest run src/ui/hub` → FAIL.
- [ ] **Step 3:** Implement the type, adapter, panel and words changes.
- [ ] **Step 4:** `cd web && npx tsc --noEmit -p . && npm test` → all PASS.
- [ ] **Step 5:** Commit `feat(P80): panel labels spacing apart from the cloud limit`.
