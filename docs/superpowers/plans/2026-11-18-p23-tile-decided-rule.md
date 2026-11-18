# P23 Tile Shows the Decided Rule — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The hub tile names the rule the router decided for a frame-check match, so it agrees with the event timeline.

**Architecture:** The router runs `VisualDecider.decide` before recording the frame-check decision and stores `decidedRuleIds` on it. The hub's `fromDecision` names `decidedRuleIds[0]`, or shows "Watching…" when a match decided nothing.

**Tech Stack:** TypeScript, React, Vitest (`web/`).

**Spec:** `docs/superpowers/specs/2026-11-18-p23-tile-decided-rule-design.md`

You are already in this item's worktree (`.worktrees/P23`): do not create another. When reaching `superpowers:finishing-a-development-branch`, run `/pick done P23` first.

## Global Constraints

- `ruleIds` keeps its meaning (rules the check asked about); `decidedRuleIds` is optional and additive.
- No Firestore, rules-engine or timeline changes.
- UI copy is English. Empty-decision copy: `Watching…`, tone `muted`, badge `on-device` (or `cloud vision` for vision checks, via the existing `decisionBadge`).

## Review Focus

- A camera with fire + fall rules where only the fall question matches (not yet still): tile must not say "Unattended fire" → Task 2 test "fall match on a fire camera".
- Cooldown-held fire match: the tile names the resolved (cooldown) rule, not the other fire rule → Task 1 test.
- Cloud-vision checks (no Nano) go through the same path and get `decidedRuleIds` → Task 1 test.
- Old decisions without `decidedRuleIds` (fake router, disconnected router fixtures) keep today's behaviour → Task 2 test.
- Side-effect order (presence save, boost, skip records, event writes) unchanged → existing router tests stay green.

---

### Task 1: Router records `decidedRuleIds`

**Files:**
- Modify: `web/src/inference/router/stats.ts` (`Decision` type)
- Modify: `web/src/inference/router/router.ts:273-288` (frame-check record after parse)
- Test: `web/src/inference/router/router.test.ts`

**Interfaces:**
- Produces: `Decision.decidedRuleIds?: string[]`, set only on frame-check / vision decisions with a parsed reply (match, no-match, or unanswered). Value: `[...out.candidates.map(c => c.rule.id), ...out.skipped.filter(s => s.outcome === "cooldown").flatMap(s => s.ruleIds)]`, deduplicated, in that order.

- [ ] **Step 1: Write failing tests** in a new `describe("createRouter: decided rule on the decision", ...)`. Helper: `const checkDecision = (t) => t.router.stats.snapshot().log.find((d) => d.kind === "frame-check" || d.kind === "vision")!`.
  - `"start floor: a fire match decides fire-attended"`: start, attach, `setReply(reply(true, false))`, emit at `getNow()` (no window advance), flush → `checkDecision(t)` has `outcome: "match"`, `decidedRuleIds: ["fire-attended"]`; `t.events[0].ruleId === "fire-attended"`.
  - `"after the window with nobody seen: decides unattended-fire"`: as above but `setNow(getNow() + WINDOW_MS)` first → `decidedRuleIds: ["unattended-fire"]`.
  - `"cooldown-held fire match still names the resolved rule"`: two matching emits past the window 10 s apart → newest frame-check decision has `decidedRuleIds: ["unattended-fire"]`, `t.events` length 1.
  - `"a fall match that is not still yet decides nothing"`: reply with q1 false, q2 (`person-fallen`) true → `outcome: "match"`, `decidedRuleIds: []`, no events.
  - `"no-match records an empty decided list"`: `reply(false,false)` → `decidedRuleIds: []`.
  - `"cloud vision checks carry decidedRuleIds"`: follow the existing "after consent runs cloud vision" test's setup, fire reply past the window → the `kind: "vision"` decision has `decidedRuleIds: ["unattended-fire"]`.

- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/router/router.test.ts` → the new tests FAIL (`decidedRuleIds` undefined).

- [ ] **Step 3: Implement.** Add the optional field with a doc comment to `Decision`. In `router.ts`, move `decider.decide(...)` above the frame-check `record(...)` and pass `decidedRuleIds` into that record; keep `lastFrames.set`, `savePresence()`, boost, skip records and writes after it in their current order.

- [ ] **Step 4: Run** `npm --prefix web test -- src/inference/router` → all PASS.

- [ ] **Step 5: Commit** `feat(p23): router records the decided rule on frame checks`.

### Task 2: Tile names the decided rule

**Files:**
- Modify: `web/src/ui/hub/routerPort.ts` (`HubDecision` type)
- Modify: `web/src/ui/hub/verdict.ts` (`fromDecision`)
- Test: `web/src/ui/hub/verdict.test.ts`

**Interfaces:**
- Consumes: `decidedRuleIds?: string[]` from Task 1 (passed through unchanged by `toHubSnapshot`, which spreads `s.log`).
- Produces: `HubDecision.decidedRuleIds?: string[]`.

- [ ] **Step 1: Write failing tests** in `verdict.test.ts`, with a rules map built from `BUILTINS` (`new Map(BUILTINS.map(r => [r.id, r]))`):
  - `"start floor: shows the attended fire rule the router decided"`: decision `ruleIds: ["unattended-fire","fire-attended","person-fallen"]`, `decidedRuleIds: ["fire-attended"]`, `outcome: "match"` → `text: "⚠ Fire or smoke (people present)"`, and `text` not containing `"Unattended"`; tone from that rule's severity.
  - `"fall match on a fire camera with nothing decided shows Watching…"`: same `ruleIds`, `decidedRuleIds: []` → `{ text: "Watching…", tone: "muted", badge: "on-device" }`.
  - `"decided unattended fire shows the critical alarm"`: `decidedRuleIds: ["unattended-fire"]` → `text: "⚠ Unattended fire"`, `tone: "critical"`.
  - Existing `"housekeeping outcomes never overwrite the verdict"` (no `decidedRuleIds`) stays as is: proves the fallback.

- [ ] **Step 2: Run** `npm --prefix web test -- src/ui/hub/verdict.test.ts` → new tests FAIL.

- [ ] **Step 3: Implement.** Add the optional field to `HubDecision`. In `fromDecision`, for `match`: if `d.decidedRuleIds` is an empty array return the Watching… verdict; otherwise the rule is `rules.get((d.decidedRuleIds ?? d.ruleIds)[0] ?? "")`. `confirmed` keeps using `ruleIds`.

- [ ] **Step 4: Run** `npm --prefix web test` and `npm --prefix web run build` → both pass.

- [ ] **Step 5: Commit** `feat(p23): hub tile names the rule the router decided`.

### Task 3: Live check on the emulators

- [ ] **Step 1:** Start the emulators and the dev server the way the P22 log entry describes (`docs/queue/items/P22-*.md` Log / `web/src/inference/router/README.md`), open the hub in Chrome, add `fire-unattended.mp4` as a file source in a Kitchen room.
- [ ] **Step 2:** In the first 2 minutes, screenshot: the Kitchen tile and the newest timeline event both name "Fire or smoke (people present)" (or the tile shows Watching… / Nothing to report with no fire event). After 2 minutes: both say "Unattended fire".
- [ ] **Step 3:** Record what was seen (times, texts) for the item Log. If the live check cannot be run (no Nano/Chrome), say so explicitly; do not claim it.
