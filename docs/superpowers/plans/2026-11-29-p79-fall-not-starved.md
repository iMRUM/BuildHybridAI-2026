# P79 Fall is not starved by a busy fire camera Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Person fallen fires within 90 s on the hosted demo, and no camera whose matches only hit its cooldown can starve another camera's checks.

**Architecture:** Three changes in `web/src/inference/router/`: the check queue becomes fair (cooldown-only matches get no priority; least-recently-served first), cloud-vision checks get their own lane (one per camera, 4 at once) instead of the single Nano slot, and an open still run gets a forced check when its stillForSec is up.

**Tech Stack:** TypeScript, Vitest (`cd web && npx vitest run <path>`).

**Spec:** `docs/superpowers/specs/2026-11-29-p79-fall-not-starved-design.md`

## Global Constraints

- Cloud cost unchanged: `VISION_INTERVAL_MS` 10 s per camera, `DAILY_CLOUD_FRAMES` 300, `DAILY_CLOUD_CALLS` 500 and the kill switch stay as they are.
- No change to rule logic: stillForSec 30, `STILL_GAP_MS` 60 s, cooldowns, fire latch.
- No UI change, no demo clip or catalogue change.
- Nano checks keep the single slot (one at a time).
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P79` first.

## Review Focus

1. Mode change (consent revoked, Nano arrives) while vision checks are in flight: the late results are dropped as `cleared`, nothing is decided, and the in-flight bookkeeping is released (next frames for those cameras still run). Test in Task 2.
2. Detach or `stop()` while a timed still check is pending: no `forceHeartbeat` call afterwards. Test in Task 3.
3. A vision check that times out or throws still frees its camera's lane. Test in Task 2.
4. The P85 scene fair turn (`sceneWaiting`, `takeSlot`) keeps working in Nano mode; scene runs only in Nano mode, so the vision lane must not touch `busy`. Existing scene tests must stay green (Task 2 full-file run).
5. A camera whose match produced a new event in the same check as a cooldown-held one still gets "recent match" priority. Test in Task 1.

---

### Task 1: Fair queue

**Files:**
- Modify: `web/src/inference/router/queue.ts`
- Modify: `web/src/inference/router/router.ts:538-541` (when to call `markMatch`)
- Test: `web/src/inference/router/queue.test.ts`, `web/src/inference/router/router.test.ts`

**Interfaces:**
- Produces: `CheckQueue.next(skip?: (sourceId: string) => boolean): QueueItem<T> | null`. Slots whose source `skip` returns true are neither served nor removed (stale drop still applies to them). Task 2 uses it.
- Produces: the queue's key tie-break is "served longest ago first" (never served counts as 0), then `seq`.

- [ ] **Step 1: Write failing queue tests** in `queue.test.ts`:
  - `"least recently served goes first among equal rank"`: `setup(1000)`; push A, B heartbeats; `next()` → A (served at 1000); `set(2000)`, `next()` → B (served at 2000); `set(3000)`, push B then A (B now has the lower seq); `next()?.sourceId` is `"A"`, because A was served longer ago. Today's seq order gives B, so this fails before the fix.
  - `"next skips sources the caller excludes and keeps their slot"`: push A motion, B heartbeat; `next((id) => id === "A")?.sourceId` is `"B"`; `size()` is 1; `next()?.sourceId` is `"A"`.
- [ ] **Step 2: Run** `cd web && npx vitest run src/inference/router/queue.test.ts`. Expected: the two new tests FAIL.
- [ ] **Step 3: Implement** in `queue.ts`: a `lastServed: Map<string, number>` set to `now()` when `next()` returns a slot; key becomes `[promoted, promoted ? since : 0, rank, recent, lastServed ?? 0, seq]`; the `skip` filter. Update the file's header comment.
- [ ] **Step 4: Run** the queue tests. Expected: all PASS (existing ones too).
- [ ] **Step 5: Write failing router tests** in `router.test.ts` (`describe("createRouter: fair queue (P79)")`, Nano mode):
  - `"a camera whose matches are all held by cooldown gets no recent-match priority"`: rules `[...BUILTINS]`, two sources "fire" and "hall" in different rooms. Get an unattended-fire event on "fire" (past `WINDOW_MS` twice, as the cloud-vision test does), so its rule is in cooldown. Then block the device on a "fire" check, queue a "hall" heartbeat first and a "fire" heartbeat second, release: the order served is hall before fire. (Before the fix, fire's recent match puts it first.)
  - `"a check that writes a new event keeps recent-match priority"` (Review Focus 5): the same check on "fire" that writes the event leads to `markMatch`, so a later fire heartbeat queued after a hall heartbeat still goes first.
- [ ] **Step 6: Run** `cd web && npx vitest run src/inference/router/router.test.ts -t "P79"`. Expected: the first test FAILS.
- [ ] **Step 7: Implement** in `router.ts` `check()`: keep `a.pipeline.boost()` on `out.anyMatch`; call `queue.markMatch(source.id, now())` only when `out.candidates.length > 0`, or when a matched question's rule was not cooldown-held (`anyMatch` and not every matched rule is in `heldRuleIds`). The simplest correct rule: `out.candidates.length > 0 || (out.anyMatch && heldRuleIds.length === 0)`.
- [ ] **Step 8: Run** the full router and queue tests. Expected: all PASS.
- [ ] **Step 9: Commit** `feat(P79): fair check queue - cooldown-only matches get no priority, least recently served first`.

### Task 2: Own lane for cloud vision

**Files:**
- Modify: `web/src/inference/router/router.ts` (`pump()`, `check()`, new constant)
- Test: `web/src/inference/router/router.test.ts`

**Interfaces:**
- Consumes: `CheckQueue.next(skip)` from Task 1.
- Produces: `export const VISION_CONCURRENCY = 4` in `router.ts`.

- [ ] **Step 1: Write failing tests** (`describe("createRouter: cloud vision lane (P79)")`, `avail: "unavailable"`, consent given):
  - `"vision checks of different cameras run at the same time"`: 3 cameras; `cloudVision` blocks until released; emit one candidate each; after `flush()`, `cloudVision` has been called 3 times.
  - `"at most VISION_CONCURRENCY vision checks run at once"`: 6 cameras, all blocked; 4 calls; release one → 5 calls.
  - `"one vision check per camera at a time"`: camera "a" blocked; emit a second "a" candidate 10 s later (past spacing); still 1 call; release → 2 calls.
  - `"a vision check that throws frees its camera"` (Review Focus 3): first call rejects; a later candidate for that camera is checked.
  - `"a mode change drops in-flight vision results and frees the lane"` (Review Focus 1): block two vision checks, `consent.revoke()`, release; no events, two decisions with `outcome: "dropped"` and `reason: "cleared"`; `consent.give()` again and a new candidate on one of those cameras is checked.
- [ ] **Step 2: Run** `cd web && npx vitest run src/inference/router/router.test.ts -t "lane"`. Expected: FAIL.
- [ ] **Step 3: Implement** in `router.ts`:
  - `visionInFlight: Set<string>`.
  - `pump()`: in cloud-vision mode, loop `while (visionInFlight.size < VISION_CONCURRENCY)` taking `queue.next((id) => visionInFlight.has(id))`; for each item add its source to the set and run `check(item.payload)` with `.finally` deleting it and calling `pump()`. `busy` and `sceneWaiting` are untouched in that branch. Nano mode keeps today's path.
  - `check()`: after the awaited call, if `itemMode !== mode()`, record it as dropped (`queue.onDrop(..., "cleared")`) and return without deciding. Keep the existing pre-call check.
  - `stop()` clears nothing extra (in-flight checks see `stopped` / mode and return); make `check()` return early after the call when `stopped`.
- [ ] **Step 4: Run** the full `router.test.ts`. Expected: all PASS, including the P85 scene tests and "after consent runs cloud vision at most once per 10 s per camera".
- [ ] **Step 5: Commit** `feat(P79): cloud vision runs in its own lane, one per camera, 4 at once`.

### Task 3: Timed still check

**Files:**
- Modify: `web/src/rules/stillness.ts` (add `runStart`)
- Modify: `web/src/inference/router/router.ts` (timer per source)
- Modify: `web/src/inference/router/cap.ts` (read-only `lastVisionAt`)
- Test: `web/src/rules/stillness.test.ts` (create if absent), `web/src/inference/router/router.test.ts`, `web/src/inference/router/README.md`

**Interfaces:**
- Produces: `StillnessTracker.runStart(sourceId: string): number | undefined`.
- Produces: `CloudCaps.lastVisionAt(sourceId: string): number | undefined`.
- Consumes: `Pipeline.forceHeartbeat(): Promise<void>` (exists in `web/src/triggers/pipeline.ts`). The router test's `fakePipeline()` gains `forceHeartbeat: vi.fn(async () => {})`, returned as `force`.

- [ ] **Step 1: Write failing tests**:
  - `stillness.test.ts`: `"runStart is the first match of the run and clears on a no-match"`.
  - `router.test.ts` (`describe("createRouter: timed still check (P79)")`, Nano mode, `fallOnly` reply): a fall match at `T`; a timer is set; `advance(T + 30_000)` → `pipe.force` called once; emitting the resulting heartbeat candidate at `T + 30_000` with `fallOnly` writes a `person-fallen` event.
  - `"no forced check after the run resets"`: a match at `T`, then a no-match at `T + 10_000`; `advance(T + 30_000)` → `force` not called.
  - `"no forced check after detach or stop"` (Review Focus 2): a match at `T`, detach (and in a second case `stop()`); `advance(T + 30_000)` → `force` not called.
  - `"in cloud vision the forced check waits for the camera's spacing"`: vision mode; match at `T`, another match at `T + 25_000` (passes spacing); the timer fires no earlier than `T + 35_000` (`max(runStart + 30 s, lastVision + 10 s)`); at that time the forced candidate is not capped.
- [ ] **Step 2: Run** `cd web && npx vitest run src/rules/stillness.test.ts src/inference/router/router.test.ts -t "still"`. Expected: FAIL.
- [ ] **Step 3: Implement**:
  - `stillness.ts`: `runStart(sourceId)` returns the stored run start.
  - `cap.ts`: `lastVisionAt(sourceId)` returns `lastVision.get(sourceId)`.
  - `router.ts`: `stillTimers: Map<string, ReturnType<typeof setTimeout>>`. The router needs its own `StillnessTracker` reference (create it before the `VisualDecider` and pass it in). After `decider.decide(...)` in `check()`: clear the source's timer. If the source has an enabled builtin rule with `stillForSec`, and `stillness.runStart(source.id)` is defined, and the run is not yet still at `c.at`, set a timer for `max(start + stillForSec*1000, vision ? (caps.lastVisionAt(id) ?? 0) + VISION_INTERVAL_MS : 0) - now()` (floor 0). On fire: delete the timer and, if the source is still attached and not `stopped`, call `void a.pipeline.forceHeartbeat?.()`. Clear the source's timer on detach and all timers on `stop()`.
- [ ] **Step 4: Run** the full web suite `cd web && npx vitest run --exclude 'test/**'` and `npx tsc --noEmit -p .`. Expected: all PASS, no type errors.
- [ ] **Step 5: Update** `web/src/inference/router/README.md` "How a frame is handled" step 2 and "Without Nano": the fair queue, the vision lane (`VISION_CONCURRENCY` 4, one per camera), the timed still check.
- [ ] **Step 6: Commit** `feat(P79): open still run gets a check when its 30 s are up`.

### Task 4: Hosted verification

**Files:**
- Create: `docs/evidence/p79/` (screenshots, a short `README.md` with the timings)

- [ ] **Step 1: Build and deploy Hosting from this branch**: `cd web && npm run build`, then `npx -y firebase-tools@latest deploy --only hosting --project hearthguard-2026` from the repo root. Tell the owner before deploying (it replaces what judges see until master is redeployed). Expected: "Deploy complete!".
- [ ] **Step 2: Fresh-profile check**: Playwright Chromium (no Nano), storage cleared, hosted URL, "Try the demo" with the default home selection, the consent click. Note the clock at consent; watch the events list until Person fallen appears or 180 s pass. Record each rule's seconds after consent.
- [ ] **Step 3: Check the result**: Person fallen at or under 90 s, with the Living room fire camera matching (its tile or decision log shows fire matches held by cooldown). If over 90 s, stop and debug with `superpowers:systematic-debugging` before going on.
- [ ] **Step 4: Save** screenshots and the timing table in `docs/evidence/p79/`, then commit `docs(P79): hosted fresh-profile check - fall at <N> s`.
