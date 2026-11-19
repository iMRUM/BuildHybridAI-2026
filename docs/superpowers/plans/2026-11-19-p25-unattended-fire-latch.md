# P25 Unattended Fire Latch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Once a room's fire resolves unattended, further fire matches there stay `unattended-fire` until no fire has been seen there for the unattended window.

**Architecture:** `VisualDecider` gets a per-room in-memory latch (`roomKey` → last unattended fire match ms). The fire branch ORs the latch into presence's `isUnattended`, refreshes it on each unattended resolution, and clears it on an attended one.

**Tech Stack:** TypeScript, Vitest (`npm --prefix web test`).

**Spec:** `docs/superpowers/specs/2026-11-19-p25-unattended-fire-latch-design.md`

## Global Constraints

- Window = `settings.unattendedWindowSec` (default 120 s). The latch is active when `at - last < unattendedWindowSec * 1000`.
- The latch is in memory only. Presence observation is unchanged.
- Do not create another worktree. When finishing, run `/pick done P25` first.

## Review Focus

- Two cameras in one room: the latch is per room (`roomKey(source.room)`), so a second Kitchen camera's fire frame with a "person" stays unattended.
- Room label case ("Kitchen" vs "kitchen") shares one latch, via `roomKey`.
- Unattended-fire rule disabled or not covering the camera: the latch is set only when `resolveFireRule` returned the unattended rule, so a disabled rule never suppresses `fire-attended`.
- A non-match or unanswered fire question neither refreshes nor clears the latch.
- Expiry boundary: exactly `window` ms after the last unattended fire match, the latch is off.

---

### Task 1: Room fire latch in VisualDecider

**Files:**
- Modify: `web/src/inference/router/decisions.ts` (class `VisualDecider`, fire branch)
- Test: `web/src/inference/router/decisions.test.ts` (new `describe("unattended fire latch (P25)")`)

**Interfaces:**
- Consumes: `roomKey` from `web/src/rules/model`, `PresenceTracker.isUnattended`, `resolveFireRule`.
- Produces: no new public API; `VisualOutcome` is unchanged.

- [ ] **Step 1: Write the failing tests** using the existing `setup()`/`run(at, personPresent, matched)`. Take `fire = BUILTINS.find(b => b.id === "unattended-fire")!`. Its `cooldownSec` is 300.
  - `"a false person sighting during an unattended fire does not flip it (P25 cause)"`: `run(120_000,false,["unattended-fire"])` → candidate `unattended-fire`. `run(142_000,true,["unattended-fire"])` → `candidates` is `[]` and `skipped` equals `[{ruleIds:["unattended-fire"],outcome:"cooldown"}]`.
  - `"latch keeps refreshing while fire is seen"`: an unattended fire at 120_000, then person+fire frames at 200_000 and 300_000 → no `fire-attended` candidate in any of them. At 430_000 (past the 300 s cooldown) with a person → candidate `unattended-fire` with `unattended: true`.
  - `"latch expires after the window without fire"`: unattended fire at 120_000. `run(200_000,false,[])` (no fire). `run(240_000,true,["unattended-fire"])` (exactly 120 s after the last fire match) → `fire-attended`.
  - `"latch is per room across cameras"`: unattended fire on `source`. Then a second source `{...source,id:"cam2",room:"kitchen"}` in the same room, with a person and fire at 130_000 → no `fire-attended`. This needs `run` to accept an optional source; add a `src` param defaulting to `source`.
  - `"person seen first, then fire → fire-attended"` (regression): already covered by the existing "fire with a person in the same frame" test; leave it.
  - `"disabled unattended-fire never latches"`: rules with `unattended-fire` `enabled:false`. `run(120_000,false,["unattended-fire"])` (no-rule), then `run(130_000,true,["unattended-fire"])` → `fire-attended`.

- [ ] **Step 2: Run** `npm --prefix web test -- decisions` → the new tests FAIL (the first shows a `fire-attended` candidate).

- [ ] **Step 3: Implement** in `VisualDecider`: add a field `private fireLatch = new Map<string, number>()`. In the fire branch, after `if (!matched) continue;`:
  - `key = roomKey(source.room)`;
  - `latched = last !== undefined && at - last < windowMs`;
  - `unattended = latched || presence.isUnattended(...)`;
  - resolve the rule;
  - if `unattended && rule` → `fireLatch.set(key, at)`; else if `!unattended` → `fireLatch.delete(key)`.
  - Update the file's header comment to mention the latch.

- [ ] **Step 4: Run** `npm --prefix web test -- decisions` → PASS. Then the full unit suite `npm --prefix web test` → all pass, and `npm --prefix web run typecheck` (or `npx --prefix web tsc -b` if there is no such script) → no errors.

- [ ] **Step 5: Commit** `fix(p25): latch unattended fire per room so a false sighting cannot flip it`.

### Task 2: Live check

- [ ] Run the hub (the hosted build from this branch, with `web/.env.local` copied from the root checkout, or the local dev server against prod config) with a fresh hub. Wait out the 2-min start floor, add `assets/demo/fire-unattended.mp4` through the file input, and let it loop for at least 3 min.
- [ ] Check Firestore (`households/<hid>/events`, createdAt after the start): there are `unattended-fire` events only, and no `fire-attended`. Record the event ids.
- [ ] Attended check: a person holding a lighter on the laptop camera, in a fresh hub → "Fire or smoke (people present)". Record the id.
- [ ] Deploying hosting from the branch needs the owner's OK. If the live check is blocked, record exactly what was and was not checked.
