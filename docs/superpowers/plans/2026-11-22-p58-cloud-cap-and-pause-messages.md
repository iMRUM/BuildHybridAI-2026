# P58 Cloud cap and pause messages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The tiles, the text features (Ask, digest, rule writer) and a new hub banner say whether cloud AI is stopped by the daily limit or paused by the owner.

**Architecture:** `cap.ts` gains a `CloudStop` kind and one helper that answers "why is the cloud stopped". `CapReachedError` and the router's decision `reason` carry that kind. `verdict.ts` turns the reasons into tile text, and a small banner component reads the same helper.

**Tech Stack:** TypeScript, React, Vitest (+ Testing Library, jsdom). Run from `web/`.

**Spec:** `docs/superpowers/specs/2026-11-22-p58-cloud-cap-and-pause-messages-design.md`

## Global Constraints

- English UI copy. Use exactly these strings:
  - limit error: `Daily cloud limit reached on this laptop. It resets at midnight.`
  - paused error: `Cloud AI is paused by the owner.`
  - decision reasons: `daily cloud cap` (limit) and `cloud paused` (paused)
  - confirm tile: `Cloud limit reached, alert sent on-device` / `Cloud AI paused, alert sent on-device`
  - audio tile: `Cloud limit reached, sound not checked` / `Cloud AI paused, sound not checked`
  - vision tile: `Cloud limit reached, camera not checked` / `Cloud AI paused, camera not checked`
  - limit banner: `Daily cloud limit reached on this laptop (N cloud calls). Cloud checks resume at midnight; on-device checks keep running.`
  - paused banner: `Cloud AI is paused by the owner. On-device checks keep running.`
- Paused wins over limit when both hold.
- No changes to the limits, the counting, Remote Config keys or `firestore.rules`.
- Baseline: `npx vitest run --exclude 'test/**'` gives 127 files, 1472 passed + 1 expected fail.

## Review Focus

- The limit is reached in cloud vision mode by the **frames** cap while calls remain. The vision `capped` reason must still say "daily cloud cap", not paused. This is pinned in Task 3.
- An older router decision without a `reason` (`undecided` confirm) keeps "Cloud didn't answer". This is pinned in Task 4.
- A capped/skipped decision followed by a newer real verdict for the same tile shows the newer verdict. This is pinned in Task 4.
- **Remote Config flips the switch back on mid-session.** The banner disappears on its next re-read. This is pinned in Task 5 with fake timers.
- **The digest's error prefix.** It shows "Couldn't get an answer: Cloud AI is paused by the owner." and nothing with "tomorrow". This is pinned in Task 2.

---

### Task 1: Cloud-stop kind in `cap.ts`

**Files:**
- Modify: `web/src/inference/router/cap.ts`
- Test: `web/src/inference/router/cap.test.ts`

**Interfaces:**
- Produces:
  - `type CloudStop = "limit" | "paused"`
  - `cloudStop(caps: { canCall(atMs: number): boolean }, atMs: number): CloudStop | null`: `"paused"` when `!capLimits().enabled`, else `"limit"` when `!caps.canCall(atMs)`, else `null`
  - `STOP_REASON: Record<CloudStop, string>` = `{ limit: "daily cloud cap", paused: "cloud paused" }`
  - `class CapReachedError { readonly kind: CloudStop; constructor(kind: CloudStop = "limit") }`, with the message following the kind (Global Constraints)
  - `guardCall` throws `new CapReachedError(cloudStop(caps, now()) ?? "limit")` (widen its `caps` param to `{ tryCall; canCall }`)

- [ ] **Step 1:** Add tests to `cap.test.ts`:
  - `cloudStop` returns null under the cap; `"limit"` at 500 calls; `"paused"` after `setCapLimits({...DEFAULT_CAP_LIMITS, enabled: false})`, even at the cap. Restore the limits in `afterEach`.
  - `new CapReachedError().message` is the limit text; `new CapReachedError("paused").message` is the paused text, and `.kind === "paused"`.
  - `guardCall` with the cloud paused rejects with kind `"paused"`.
- [ ] **Step 2:** `npx vitest run src/inference/router/cap.test.ts`, which should FAIL.
- [ ] **Step 3:** Implement the interfaces above. Fix every `guardCall` caller that passes a `caps` without `canCall` (`grep -rn guardCall src`).
- [ ] **Step 4:** Run the cap tests, then `npx tsc --noEmit`, which should PASS.
- [ ] **Step 5:** Commit `feat(P58): cloud-stop kind and paused message in cap.ts`.

### Task 2: Text features name the stop

**Files:**
- Modify: `web/src/inference/text/assistant.ts:69,101`
- Test: `web/src/inference/text/assistant.test.ts`, `web/src/ui/hub/rules/writeRule.test.ts:260-268`, `web/src/ui/hub/digest/DigestCard.test.tsx`

**Interfaces:** Consumes `cloudStop`, `CapReachedError(kind)` from Task 1.

- [ ] **Step 1:** Write the tests:
  - **assistant.** The test `"with cloud_enabled=false a forced-cloud hub throws CapReachedError kind paused"` sets `setCapLimits({...DEFAULT_CAP_LIMITS, enabled:false})`, then `ask` rejects with `{ kind: "paused", message: "Cloud AI is paused by the owner." }`. It uses a fake caps whose `canCall` is false. The existing cap tests expect `kind: "limit"`.
  - **writeRule.** Update the expected limit message to the new text. Add a test: `throw new CapReachedError("paused")` gives `message: "Cloud AI is paused by the owner."`.
  - **DigestCard.** A job rejecting with `new CapReachedError("paused")` renders text containing `Couldn't get an answer: Cloud AI is paused by the owner.` and not `/tomorrow/`.
- [ ] **Step 2:** Run those three files, which should FAIL (assistant kind and writeRule text).
- [ ] **Step 3:** In `assistant.ts`, throw `new CapReachedError(cloudStop(caps, now()) ?? "limit")` at both sites. Widen its `Caps` type to include `canCall` if needed.
- [ ] **Step 4:** Run the three files, which should PASS.
- [ ] **Step 5:** Commit `feat(P58): Ask, digest and rule writer say paused or limit`.

### Task 3: Router records which stop

**Files:**
- Modify: `web/src/inference/router/router.ts:195,315,456`, `web/src/inference/router/audio.ts:24,77`
- Test: `web/src/inference/router/router.test.ts`, `web/src/inference/router/audio.test.ts`

**Interfaces:**
- Consumes `cloudStop`, `STOP_REASON`.
- Produces two things later tasks rely on:
  - decisions carry `reason: STOP_REASON[kind]` on vision `capped`, confirm `undecided` (cap path) and audio `skipped`
  - the audio deps gain `stop: (at: number) => CloudStop | null`

- [ ] **Step 1:** Write the tests:
  - **audio.** Setup `{ tryCall: () => false, stop: () => "paused" }` logs `reason: "cloud paused"`. The existing test passes `stop: () => "limit"` and keeps `"daily cloud cap"`.
  - **router, confirm.** With `setCapLimits({...DEFAULT_CAP_LIMITS, enabled:false})`, the confirm decision has `reason: "cloud paused"` and the event still fails open.
  - **router, vision `capped`.** It has `reason: "daily cloud cap"` when the frames count is at 300 with calls left, and `reason: "cloud paused"` when paused. Restore the limits in `afterEach`.
- [ ] **Step 2:** Run router and audio tests, which should FAIL.
- [ ] **Step 3:** Set the reasons from `STOP_REASON[cloudStop(caps, at) ?? "limit"]`. On the vision path, a frames-only cap yields `cloudStop === null`, so `"limit"`. Wire `stop` into the audio deps at `router.ts:195`.
- [ ] **Step 4:** Run the router and audio tests, which should PASS.
- [ ] **Step 5:** Commit `feat(P58): router records cloud paused vs daily cap`.

### Task 4: Tiles name the stop

**Files:**
- Modify: `web/src/ui/hub/verdict.ts`
- Test: `web/src/ui/hub/verdict.test.ts`

**Interfaces:**
- Consumes the reasons from Task 3 (string values `"daily cloud cap"` / `"cloud paused"`; import `STOP_REASON`).
- Produces `tileVerdict` with the same signature.

- [ ] **Step 1:** Write the tests (tone `warning`, using the Global Constraints copy):
  - **Confirms.** A confirm `undecided` with reason `daily cloud cap` gives the limit confirm text and badge `"cloud ?"`. With `cloud paused`, the paused confirm text and badge `"cloud ?"`. With no reason, still `"Cloud didn't answer"`, and the badge is also `"cloud ?"`.
  - **Audio `skipped`.** It gives the audio texts with badge `"audio · cloud"`.
  - **Vision `capped`.** It gives the vision texts with badge `"cloud vision"`.
  - **Newest first.** A `capped` decision older than a newer `no-match` gives "✓ Nothing to report". A `skipped` with no reason stays ignored, as today.
- [ ] **Step 2:** `npx vitest run src/ui/hub/verdict.test.ts`, which should FAIL.
- [ ] **Step 3:** In `tileVerdict`, treat a `capped`/`skipped` decision whose `reason` is a stop reason as a verdict. In `fromDecision`, map the undecided/capped/skipped cases to the copy. `decisionBadge` returns `"cloud ?"` for an undecided confirm.
- [ ] **Step 4:** Run the verdict tests, plus `src/ui/hub` (tile/HubScreen tests), which should PASS.
- [ ] **Step 5:** Commit `feat(P58): tiles say cloud limit reached or paused`.

### Task 5: Hub banner

**Files:**
- Create: `web/src/ui/hub/CloudStopBanner.tsx`
- Modify: `web/src/ui/hub/HubScreen.tsx` (inside `.hub-banners`, after the Nano banner line)
- Test: `web/src/ui/hub/CloudStopBanner.test.tsx`

**Interfaces:**
- Consumes `cloudStop`, `capLimits`, `CloudCaps`, `browserKV`.
- Produces `CloudStopBanner(props: { caps?: { canCall(atMs: number): boolean }; now?: () => number; tick?: unknown })`:
  - `caps` defaults to `new CloudCaps(browserKV())`, created once.
  - It re-reads on a 30 000 ms interval and whenever `tick` changes. HubScreen passes `snap.recent`.
  - It renders `<p role="status" className="banner warn">` with the limit or paused copy, using `N = capLimits().dailyCalls`, or `null`.

- [ ] **Step 1:** Write the tests:
  - **Each state.** Nothing is rendered under the cap. The limit text appears with "500 cloud calls" when `canCall` is false. The paused text appears when the limits are disabled.
  - **Switch back on.** With fake timers, re-enabling the limits and advancing 30 s removes the banner.
- [ ] **Step 2:** Run it, which should FAIL (no module).
- [ ] **Step 3:** Implement it and mount it in HubScreen.
- [ ] **Step 4:** Run the banner tests, then the full suite `npx vitest run --exclude 'test/**'`, `npx tsc --noEmit`, and `npx eslint src` if it is configured (otherwise skip and say so). Everything should PASS, at 1472 tests or more.
- [ ] **Step 5:** Commit `feat(P58): hub banner when cloud AI is limited or paused`.
