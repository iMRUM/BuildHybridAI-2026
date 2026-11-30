# P106 Cooldown Countdown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A countdown on the camera card's rule chip after a rule fires, until its cooldown ends.

**Architecture:** A pure helper derives seconds left from the newest event per rule and camera (`createdAt + cooldownSec`). `cardBadges` puts the number on each chip and adds a `cooling` chip state. `RuleBadges` shows it in place of the chip's "rule" caption. The hub's existing 5 s `useNow()` drives the ticks.

**Tech Stack:** TypeScript, React, Vitest + Testing Library (`web/`).

**Spec:** `docs/superpowers/specs/2026-11-30-p106-cooldown-countdown-design.md`

## Global Constraints

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P106` first.
- English UI. Only the camera card changes; no Rules drawer, router or gate changes.
- No new timer: the countdown moves on the hub's 5 s `now`.
- No live region, and no per-tick announcements.
- Run tests from `web/`: `npx vitest run <path>`; full suite `npm test`.

## Review Focus

1. A rule answered or dismissed while cooling still counts down (state `cooling`, badge Ready). Pinned in Task 1 and Task 2.
2. A cooling rule while *another* rule alerts shows `cooling`, not `grayed`, with its countdown. Pinned in Task 2.
3. A cooling chip is never folded behind "+N more". Pinned in Task 3.
4. An event with no `createdAt` yet (the server timestamp is pending) gives no countdown and no crash. Pinned in Task 1.
5. A rule with `cooldownSec: 0` never shows a countdown. Pinned in Task 1.

---

### Task 1: `cooldownLeft` helper and short duration words

**Files:**
- Modify: `web/src/ui/hub/verdict.ts` (add the helper after `coolingEvent`)
- Modify: `web/src/rules/duration.ts` (add `shortDuration`)
- Test: `web/src/ui/hub/verdict.test.ts`, `web/src/rules/duration.test.ts` (create it if missing)

**Interfaces:**
- Produces: `cooldownLeft(sourceId: string, ruleId: string, events: EventDoc[], rules: Map<string, Rule>, now: number): number | null`. It returns whole seconds left (`Math.ceil`), or `null`. It uses the newest event (events are newest first) with that `sourceId` and `ruleId`, whatever its status or ack. `null` when there is no such event, no `createdAt`, an unknown rule, or `now >= createdAt + cooldownSec*1000`.
- Produces: `shortDuration(sec: number): string`. Examples: `45 → "45 s"`, `100 → "1 min 40 s"`, `120 → "2 min"`, `3900 → "1 h 5 min"`, `3605 → "1 h 5 s"`. Parts are hours, minutes and seconds; zero parts are dropped; `0 → "0 s"`.

- [ ] **Step 1: Write failing tests**, in a `describe("cooldownLeft (P106)")` that reuses the file's `event`/`rule` fixtures. Use the cat with `cooldownSec: 120` and an event at `createdAt` 100_000 ms:
  - `now` 150_000 → `70`; `now` 150_500 → `70` (rounded up); `now` 220_000 → `null`; `now` 230_000 → `null`
  - the same event with `ack` set, or `status: "dismissed"`, at 150_000 → `70`
  - never fired (no events, or only another rule's) → `null`; an event on `s2` asked for `s1` → `null`
  - two events for the rule: the newest (first in the list) decides
  - `createdAt: null` → `null`; a rule with `cooldownSec: 0` → `null`

  In `duration.test.ts`: the `shortDuration` examples above.
- [ ] **Step 2: Run** `npx vitest run src/ui/hub/verdict.test.ts src/rules/duration.test.ts`. Expected: FAIL (not exported).
- [ ] **Step 3: Implement both.**
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(P106): cooldownLeft and shortDuration`.

### Task 2: Chips carry the countdown (`cardBadges`)

**Files:**
- Modify: `web/src/ui/hub/badges.ts`
- Test: `web/src/ui/hub/badges.test.ts`

**Interfaces:**
- Consumes: `cooldownLeft` (Task 1).
- Produces: `ChipState = "idle" | "checking" | "matched" | "cooling" | "grayed"`, and `Chip` gains `cooldownLeft: number | null`.

Rule: every chip gets `cooldownLeft` from the helper (`source.id`, `rule.id`, `events`, `byId`, `now`). If the chip's state would be `idle` or `grayed` and `cooldownLeft !== null`, its state becomes `cooling`. `matched` and `checking` keep their state (a matched chip also carries the number). Ordering: matched/checking first, then cooling, then the rest (each group keeps its existing order).

- [ ] **Step 1: Write failing tests** (cat `cooldownSec: 120`, event at 100_000, `now` 150_000):
  - an open cat event: the badge is an alert, the cat chip is `matched` with `cooldownLeft: 70`
  - the same event acked: the badge is `ready`, the cat chip is `cooling` with `70`, and it is first in the chips
  - a fire alert open while the cat cools (acked cat event): the fire chip is `matched`, the cat chip is `cooling` (not `grayed`), and the order is fire, then cat
  - `now` 230_000: the cat chip is `idle` with `cooldownLeft: null`
  - never fired: every chip has `cooldownLeft: null`

  Update existing assertions that compare whole chip objects to include `cooldownLeft: null`.
- [ ] **Step 2: Run** `npx vitest run src/ui/hub/badges.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** in `cardBadges`'s `chips` helper.
- [ ] **Step 4: Run** `npx vitest run src/ui/hub`. Expected: PASS. Fix the `chip()` fixtures in `RuleBadges.test.tsx` so they type-check (`cooldownLeft: null` default).
- [ ] **Step 5: Commit** `feat(P106): chips carry cooldown, new cooling state`.

### Task 3: Render the countdown (`RuleBadges`) and its style

**Files:**
- Modify: `web/src/ui/hub/RuleBadges.tsx`, `web/src/ui/hub/hub.css` (chip rules near line 271)
- Test: `web/src/ui/hub/RuleBadges.test.tsx`

**Interfaces:**
- Consumes: `Chip.cooldownLeft`, state `cooling` (Task 2), `shortDuration` (Task 1), and `durationWords` (existing).

In `ChipItem`, when `cooldownLeft !== null`, the caption (still `aria-hidden`) reads `again in ${shortDuration(cooldownLeft)}` and gets the class `chip-countdown`. The `aria-label` becomes `Rule: <label>, <state>, can alert again in <durationWords(ceil to 5 s)>`. A `cooling` chip counts as lead in the fold (`shown` never hides it). CSS: `.chip-cooling` is a quiet idle-like chip (normal border, label in `--fg`); `.chip-countdown` uses tabular numerals. The final look comes from Task 4.

- [ ] **Step 1: Write failing tests:**
  - a matched chip with `cooldownLeft: 100` shows the text "again in 1 min 40 s", and its aria-label is `Rule: Cat on counter, matched, can alert again in 1 minute 40 seconds`
  - a cooling chip with `70`: the text is "again in 1 min 10 s"; the aria-label contains ", cooling, can alert again in 1 minute 10 seconds"
  - an idle chip: the caption is "rule", and the aria-label has no "again"
  - with `maxVisible={1}` and chips `[matched fire, cooling cat, idle x, idle y]`, both fire and cat are shown, and "+2 more" appears
  - no element under the card has `aria-live`, apart from the badge's `role="status"`
- [ ] **Step 2: Run** `npx vitest run src/ui/hub/RuleBadges.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement**, plus the CSS.
- [ ] **Step 4: Run** `npx vitest run src/ui/hub`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(P106): countdown text on the rule chip`.

### Task 4: Impeccable shape, critique and polish; full suite

**Files:**
- Modify: `web/src/ui/hub/RuleBadges.tsx`, `web/src/ui/hub/hub.css` (copy and style only)
- Create: `docs/design/p106-cooldown-countdown-critique.md`, screenshots in `docs/design/p106/`

- [ ] **Step 1:** Run the Impeccable skill (`impeccable:impeccable`) against the chip countdown: shape (wording, placement and look in matched/cooling states, critical/warning/info, a narrow card), then critique on the running local app (emulators or the demo household via `npm run dev`; fire the Kitchen cat), then polish. Record findings and fixes in the critique doc, with screenshots.
- [ ] **Step 2:** Adjust the tests for any copy change and re-run them.
- [ ] **Step 3: Run** `npm test` and `npx tsc -b` (or the project's typecheck script) in `web/`. Expected: all pass.
- [ ] **Step 4: Commit** `style(P106): Impeccable polish of the chip countdown`.

The hosted-demo check (Kitchen cat card) happens after landing on master and deploying from master (`/pick done` → finishing).
