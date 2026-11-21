# P31 Stove-left-on Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Stove left on" built-in visual rule. It fires when the hob looks on and nobody has been seen in the room for 10 minutes, and it yields to fire. Its on-device and cloud checks are scored in the harness, and it is checked live in the hub.

**Architecture:**
- Generalise the presence condition (`condition: "unattended"` plus a per-rule `unattendedForSec`) from the fire group to any built-in, inside `VisualDecider`. Add a per-source "fire matched recently" memory for `yieldsTo: "fire"`.
- Add an on-device mode to `tools/harness` that runs the hub's batched question set through Nano per frame. Add a pure scoring module for it.

**Tech Stack:** TypeScript, Vite + React, Vitest, Firebase AI Logic (`firebase/ai`), Chrome built-in Nano.

**Spec:** `docs/superpowers/specs/2026-11-20-p31-stove-left-on-design.md`

**Chain lines (from the spec):**
- Already in the item's worktree. Do not create another one.
- At finishing, run `/pick done P31` first.

## Global Constraints

- Rule values:
  - `id: "stove-left-on"`, `name: "Stove left on"`, `modality: "visual"`
  - `condition: "unattended"`, `unattendedForSec: 600`, `yieldsTo: "fire"`
  - `severity: "warning"`, `actions: [push]`, `cooldownSec: 1800`, `confirmInCloud: true`
- Fire yield window: 60 s, per source, on any fire-question device match (not only a confirmed one).
- Fire rules, `FIRE_DETECT`, the P25 latch, `DEVICE_PROMPT_VERSION` (2) and the cloud prompt v1–v4 text stay unchanged. New cloud wording goes only in a new v5.
- No `firestore.rules`, `rulesRepo.ts` or `BuiltinOverride` change.
- Media must be CC0, public domain, generated or owner-filmed, and listed in `tools/harness/clips/LICENSES.md`.
- Cloud harness spend counts against the P06 cap of $1.50, of which $0.35 is spent. Run the dry run first.
- Ship bar:
  - precision ≥ 0.8 and recall ≥ 0.67, on both the device check and the cloud check
  - Nano reports a person on ≤ 2% of the empty-kitchen frames (≥ 20 frames)
  - Otherwise `enabled: false`, and the owner decides.
- The UI and logs are in English. The full suite stays green: `npm --prefix web test`, `npm --prefix web run test:harness`, and `(cd web && npx tsc --noEmit)`.

## Review Focus

1. **A person walks in mid-window.** One `personPresent: true` must restart the stove's 10-minute clock. The event must not fire at 10 min from the first empty frame. (Task 1 test.)
2. **The fire memory expires.** A stove match 61 s after the last fire match must fire. A match at 59 s must not. A fire match on *another* source must not suppress it. (Task 2 tests.)
3. **Only stove rules active in a room.** The camera must still answer presence. Today `presenceNeeded` only looks at fire. (Task 1 test.)
4. **The household window differs from the rule's window.** The stove uses 600 s even when `unattendedWindowSec` is 120, and the fire rules still use 120. (Task 1 test.)
5. **The Nano reply leaves the stove question unanswered.** That is not a "no": the device harness counts it as an error, never as a TN. (Task 3 test.)

---

### Task 1: Stove rule and the generalised presence condition

**Files:**
- Modify: `web/src/rules/model.ts`. On `BuiltinRule`:
  - widen the `condition` doc to "any built-in"
  - add `unattendedForSec?: number` and `yieldsTo?: "fire"` (used in Task 2)
- Modify: `web/src/rules/builtins.ts`. Add the rule after `person-fallen`, with the spec's first-draft `detect` verbatim. Update the header comment.
- Modify: `web/src/inference/router/decisions.ts`:
  - the presence-gated branch in the non-fire loop
  - `skipped.outcome` gains `"attended"`
  - `localAlertText` handles unattended non-fire rules
- Modify: `web/src/inference/router/router.ts`. `presenceNeeded` returns true for any enabled rule with `condition === "unattended"` in the room, as well as for fire.
- Modify: `web/src/inference/router/stats.ts` (`Outcome`) and `web/src/ui/hub/routerPort.ts` (`HubOutcome`) to add `"attended"`. Follow the compiler to any exhaustive switch or label map.
- Test: `web/src/inference/router/decisions.test.ts`, `web/src/inference/router/router.test.ts`, and any builtins test that counts rules.

**Interfaces:**
- Produces:
  - `BuiltinRule.unattendedForSec?: number`
  - `BuiltinRule.yieldsTo?: "fire"`
  - `VisualOutcome.skipped[].outcome: "cooldown" | "no-rule" | "attended" | "yielded"`. Declare `"yielded"` now; Task 2 uses it.
  - `localAlertText(rule, room, unattended, windowSec)`: callers pass the rule's effective window.

- [ ] **Step 1: Write the failing tests** in `decisions.test.ts`, in a new `describe("presence-gated built-ins (P31)")`, using the existing `setup()` helper pattern with the real `BUILTINS`:
  - `stove matched, room empty 600 s → one candidate "stove-left-on", unattended true, localText "Stove left on in the Kitchen, and no one has been seen there for 10 minutes."`
  - `stove matched, room empty 599 s → no candidate, skipped [{ruleIds:["stove-left-on"], outcome:"attended"}]`
  - `person seen at t=300 s restarts the clock: match at t=600 s → attended; at t=900 s → candidate` (Review Focus 1)
  - `household window 120 s: unattended fire fires at 120 s while stove at 120 s is "attended"` (Review Focus 4)
  - `stove not matched → no candidate and no skip`

  In `router.test.ts`, add `a camera in a room with only the stove rule enabled still gets a frame check (presence needed)`. Model it on the existing presenceNeeded or fire-coverage test (Review Focus 3).
- [ ] **Step 2: Run them and see them fail.**

  Run: `npm --prefix web test -- decisions router`

  Expected: the new tests FAIL (no `stove-left-on` rule, or no candidate).
- [ ] **Step 3: Implement.**
  - Add the rule and model fields.
  - In the non-fire loop, if the rule is a built-in with `condition === "unattended"`:
    - when matched, compute `win = rule.unattendedForSec ?? settings.unattendedWindowSec`
    - if `presence.isUnattended(source.room, at, win)`, call `consider(rule, true)` with that window's text
    - otherwise push `{ruleIds:[rule.id], outcome:"attended"}`

    `consider` takes the window as a parameter, so the text names the rule's own window.
  - `localAlertText`: for a non-fire rule with `unattended === true`, return `` `${rule.name} in the ${room}, and no one has been seen there for ${windowWords(windowSec)}.` ``.
  - Widen `presenceNeeded`.
- [ ] **Step 4: Run the full web suite and the type check.**

  Run: `npm --prefix web test && (cd web && npx tsc --noEmit)`

  Expected: all pass. Update any test that counts built-ins (7 → 8) or snapshots the rule list, and say so in the commit.
- [ ] **Step 5: Commit** with `feat(p31): stove-left-on built-in with its own unattended window`.

### Task 2: Stove yields to fire for 60 s

**Files:**
- Modify: `web/src/inference/router/decisions.ts`:
  - `export const FIRE_YIELD_MS = 60_000`
  - `private lastFireMatch = new Map<string, number>()`, keyed by `source.id`
- Modify: `web/src/rules/builtins.ts`: set `yieldsTo: "fire"` on `stove-left-on`.
- Test: `web/src/inference/router/decisions.test.ts`

**Interfaces:**
- Consumes: Task 1's `yieldsTo` and the `"yielded"` outcome.

- [ ] **Step 1: Write the failing tests:**
  - `fire and stove both match in one frame, room empty → only the fire candidate; skipped includes {ruleIds:["stove-left-on"], outcome:"yielded"}`
  - `fire matched at t, stove alone at t+59 s → yielded`
  - `fire matched at t, stove alone at t+61 s → stove candidate` (Review Focus 2)
  - `fire matched on source B, stove on source A in the same room → stove candidate` (Review Focus 2)
  - `the fire match that set the memory was resolved to no rule (fire rules disabled) → stove still yields`, because yield follows the device match, not the event.
- [ ] **Step 2: Run them and see them fail.**

  Run: `npm --prefix web test -- decisions`

  Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - Before the question loop, if any fire-group question in this frame `isDeviceMatch`, set `lastFireMatch[source.id] = at`.
  - In the presence-gated branch, before the presence check: if `rule.yieldsTo === "fire"` and `at - lastFireMatch.get(source.id) <= FIRE_YIELD_MS`, push `"yielded"` and continue.
  - Add `"yielded"` to `Outcome` and `HubOutcome` if Task 1 did not.
- [ ] **Step 4: Run the full suite and the type check.**

  Run: `npm --prefix web test && (cd web && npx tsc --noEmit)`

  Expected: PASS.
- [ ] **Step 5: Commit** with `feat(p31): stove yields to a fire match on the same camera for 60 s`.

### Task 3: Harness on-device mode and generic visual jobs

**Files:**
- Modify: `tools/harness/src/plan.ts`:
  - `VISUAL_RULES` adds `"stove-left-on"`
  - `planJobs` emits one job for each non-fire visual rule that is labelled and selected, generalising the hard-coded `person-fallen` branch
- Create: `tools/harness/src/device.ts`, pure, no Firebase imports.
- Create: `tools/harness/src/device.test.ts`
- Modify: `tools/harness/src/main.ts` and `tools/harness/index.html`:
  - a "Where: cloud | on-device" select
  - on-device runs skip the dry run and budget gates and show "Nano unavailable" when `nanoAvailability() !== "available"`
  - results render through `deviceStats` and `toMarkdown`, with the meta model `"on-device (Nano)"` and promptVersion = `DEVICE_PROMPT_VERSION`
  - add `"Where: on-device"` to the markdown title line via a new optional `meta.where`
- Modify: `tools/harness/src/metrics.ts`: an optional `where?: "cloud" | "on-device"` in the `toMarkdown` meta.
- Modify: `tools/harness/README.md`: one short "On-device mode" section.
- Test: `tools/harness/src/plan.test.ts`, `tools/harness/src/device.test.ts`

**Interfaces:**
- Consumes: `buildQuestions`, `buildDevicePrompt`, `parseDeviceReply`, `isDeviceMatch`, `DEVICE_PROMPT_VERSION` (`web/src/inference/router/devicePrompt.ts`); `onDeviceRunner(ai)`, `nanoAvailability`, `DEVICE_TIMEOUT_MS` (`deviceModel.ts`); `RuleStats`, `toMarkdown` (`metrics.ts`).
- Produces, in `device.ts`:
  - `type FrameReply = { ok: true; personPresent: boolean; answers: Map<number, DeviceAnswer>; latencyMs: number } | { ok: false; message: string; latencyMs: number }`
  - `type DeviceClipRow = { clipId: string; labels: Record<string, boolean>; unattended: boolean | null; questions: Question[]; frames: FrameReply[] }`
  - `function clipVerdict(row: DeviceClipRow, ruleId: string): "match" | "no-match" | "error"`. It returns "match" if any ok frame has `isDeviceMatch` for the question containing `ruleId`, "error" if no ok frame answered that question, and otherwise "no-match".
  - `function deviceStats(rows: DeviceClipRow[]): RuleStats[]`. It gives one row per labelled rule; fire labels are scored against the fire question. It adds a `"presence"` row in which the label is "a person is present" (`unattended === false`) and each ok **frame** is one sample. It also adds a `"fire-on-stove+"` row: the fire question's match on `stove-left-on: true` clips, counted as TP/FN with recall = the rate.
  - `function emptyFramePersonRate(rows: DeviceClipRow[]): { frames: number; withPerson: number }`, over ok frames of clips with `unattended === true`.

- [ ] **Step 1: Write the failing tests.**

  In `device.test.ts`:
  - `any matching frame makes the clip a match`
  - `a frame that left the stove question unanswered is not a "no": all frames unanswered → error, counted in errors, not TN` (Review Focus 5)
  - `fire label is scored against the fire question`
  - `presence row counts frames: 1 of 4 empty frames with a person → fp 1, tn 3`
  - `emptyFramePersonRate → {frames: 4, withPerson: 1}`
  - `fire-on-stove+ row counts stove positives where the fire question matched`

  In `plan.test.ts`: `a clip labelled stove-left-on plans one visual job calling stove-left-on`.
- [ ] **Step 2: Run them and see them fail.**

  Run: `npm --prefix web run test:harness`

  Expected: the new tests FAIL (no `device.ts` module).
- [ ] **Step 3: Implement** `device.ts`, the `planJobs` generalisation and the `main.ts` and `index.html` mode.
  - On-device run: `questions = buildQuestions(selected visual BUILTINS)`, one prompt per run.
  - For each visual clip that has a selected label: `extractFrames(clip.file, clip.frames)`, then the runner per frame. Time each frame and parse it into a `FrameReply`.
  - Make the calls sequentially. Expose `window.__harness.lastDeviceRun` for automation.
- [ ] **Step 4: Run the harness tests and the type check, then open the page.**

  Run: `npm --prefix web run test:harness`

  Expected: PASS. Then `npm --prefix web run harness`. The page loads, the "Where" select shows both modes, and the cloud mode still dry-runs as before.
- [ ] **Step 5: Commit** with `feat(p31): harness on-device mode and generic visual jobs`.

### Task 4: Stove footage

**Files:**
- Create: `tools/harness/clips/visual/stove-*.{jpg,mp4}`, CC0, public domain or generated.
- Modify: `tools/harness/clips/manifest.json`, `tools/harness/clips/LICENSES.md`, and `tools/harness/clips/build.sh` if anything is derived (trims, re-encodes).
- Modify: `tools/harness/src/manifest.test.ts`: add `"stove-left-on"` to the rules that need at least 3 positives and 3 negatives.

**Interfaces:** none (data).

- [ ] **Step 1: Add the failing minimum.** Add `"stove-left-on"` to the list in the "at least 3 positives and 3 negatives" test.

  Run: `npm --prefix web run test:harness`

  Expected: FAIL on `stove-left-on`.
- [ ] **Step 2: Source the footage.** Use Wikimedia Commons (CC0 or PD only; check each file page), or generated stills.
  - Positives, at least 3: a glowing electric coil or radiant zone; a pan boiling or steaming on a hob; a lit hob display, where one exists.
  - Negatives, at least 3: a cold, dark hob; a pan on a hob that is off; an empty kitchen. Also add the label `stove-left-on: false` to the existing `red-kettle` and `tea-steam` entries.
  - Every stove clip is `room: "Kitchen"`. Set `unattended` true when nobody is in the frame.
  - At least one positive should be a video of a pan steaming with nobody in the frame, at least 30 s long. It is the fallback staged clip for Task 6.
  - Together, the empty-kitchen frames (`unattended: true`, frames × clips) must reach 20 or more.
- [ ] **Step 3: Owner footage.** If the owner's induction clips are in `assets/` or handed over by then, add them:
  - on, with a pan steaming
  - on, with no pan
  - off, with a cold pan
  - the empty kitchen

  Label "on, no pan" positive only if the display is readable in the extracted frames. Otherwise label it negative and note the limit. List each clip in `LICENSES.md` as "owner-filmed".
- [ ] **Step 4: Run the tests.**

  Run: `npm --prefix web run test:harness`

  Expected: PASS. Every file exists and is listed.
- [ ] **Step 5: Commit** with `test(p31): stove clips for the harness`.

### Task 5: Score both halves and decide the ship flag

This task is run by the controller in Chrome, not by a subagent. It needs Nano, App Check and the owner's budget.

**Files:**
- Modify (only if tuning needs it):
  - the `detect` text in `web/src/rules/builtins.ts`
  - a new `v5` in `web/src/inference/cloud/prompts.ts`, built from v2 plus one stove line (do not change `LATEST_PROMPT_VERSION` unless the existing visual clips do not regress)
  - `enabled` on `stove-left-on`
- Modify: `docs/queue/items/P31-stove-left-on-built-in-stretch.md`, the Log: the result tables.

- [ ] **Step 1: Run the device harness.** Mode on-device, rules = every visual built-in (as in the hub), 2 repeats. Copy the markdown. Record:
  - the stove P and R
  - the presence row
  - `emptyFramePersonRate`
  - the fire-on-stove+ rate
- [ ] **Step 2: Run the cloud harness.** Mode cloud, `stove-left-on` only, model `gemini-3.5-flash-lite`, prompt v2, 2 repeats. Dry run first and confirm it fits the cap. Copy the markdown and the cost.
- [ ] **Step 3: Tune if a half misses the bar.** At most 2 rounds.
  - **Device:** reword `detect`, then re-run step 1.
  - **Cloud:** add v5, then run v2 and v5 on the stove clips **and** the existing visual clips.
  - Log every round. Each `detect` change also re-runs the unit suite.
- [ ] **Step 4: Decide.**
  - Presence over 2% at 600 s: set `unattendedForSec: 300` and re-check against the bar. If it still misses, presence counts as a miss.
  - All bars pass: `enabled: true`. Otherwise `enabled: false`, with a header comment as for glass-breaking.
  - Run: `npm --prefix web test && npm --prefix web run test:harness && (cd web && npx tsc --noEmit)`

    Expected: PASS.
- [ ] **Step 5: Commit** with `feat(p31): stove-left-on scored, ships <enabled|disabled>`, and add the Log tables.

### Task 6: Live check in the hub

Run by the controller.

**Files:**
- Modify: the P31 item Log.

- [ ] **Step 1: Prepare the hub.** Start the emulators and the web dev server as in `docs/firebase.md`, and sign in as a guest hub. If the rule shipped disabled, enable `stove-left-on` for this check through the Rules UI or override, and say so in the Log.
- [ ] **Step 2: Positive case.** Add a video-URL source "Kitchen cam" in room "Kitchen" playing the staged clip on loop. This is the owner's "on, with a pan steaming" clip, or the CC0 fallback. Wait more than 10 minutes with nobody in frame.

  Expected: a "Stove left on" event appears, with the text "Stove left on in the Kitchen, and no one has been seen there for 10 minutes.", followed by a cloud confirmation. Screenshot it.
- [ ] **Step 3: Negative case.** Show a person-visible clip, or walk into the laptop camera if the room is shared, then the stove clip.

  Expected: the hub log shows the `attended` outcome and no stove event.
- [ ] **Step 4: Record it.** Write the times, event ids and screenshots path into the Log, and restore the rule's shipped `enabled` value. Commit with `docs(p31): live check`.
