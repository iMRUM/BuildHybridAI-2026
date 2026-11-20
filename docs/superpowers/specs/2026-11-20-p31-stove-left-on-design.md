# P31: Stove-left-on built-in (design)

Queue item: `docs/queue/items/P31-stove-left-on-built-in-stretch.md`. Project design: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2, §5.3.

## Instructions for the chain

- You are already in this item's isolated worktree (`/home/imry/Desktop/Imry/hackathons/BuildHybridAI-2026/.worktrees/P31`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P31` first. It closes the item, then finishes the branch.
- Turbo: once the user approves this spec, invoke `super2powers:plan-execute <this spec's path>` in place of `superpowers:writing-plans`.

## Intent

A hob left on in an empty kitchen is a common, real hazard. A built-in "Stove left on" rule gives the judges a third visual hazard beyond fire and falls. It also shows the hybrid loop on a subtler visual question: Nano screens every frame, and the cloud confirms.

This is a stretch item. The owner said (2026-11-19) to build it only if time remains, and to **drop it on 2026-11-27** if it is not done.

## Goals

- A built-in visual rule `stove-left-on` that runs in the hub like the other built-ins. It fires when the hob looks on and nobody has been seen in that room for the rule's window.
- Both halves scored on labelled footage, with the results logged in the P31 item Log:
  - the on-device check (Nano, the same batched question set the hub sends)
  - the cloud check (the existing harness)
- A live check: on the emulators, the hub raises a "Stove left on" event from a staged "stove on, kitchen empty" clip.

## Non-goals

- Detecting a stove that leaves no visible sign. An induction hob with no pan, no steam and a display that cannot be read is out of scope. This matters, because the owner's own hob is induction. That is a stated limit, and the README can say so.
- A per-rule settings UI, and any `firestore.rules` change. The window is a rule constant (`unattendedForSec`), not a user override, so the override document, its security rule and `rulesRepo.ts` stay as they are. P15 may expose it later.
- Changing how fire works (owner's choice of option B, 2026-11-20).

## Anti-goals

- A stove rule that cries wolf during normal cooking, when someone is in the kitchen. The presence condition is the whole point.
- Two alerts for one hob: a "fire" alert and a "stove" alert for the same frame.
- Any loosening of the fire rules. A real fire on a hob must still raise the siren.

## Constraints

- All the README standing constraints apply.
- Nano gets one frame and one prompt per frame. The stove rule becomes one more numbered question in the existing batched prompt (spec §5.3); it is not a second call.
- Footage must be owner-filmed, CC0, public domain or generated, and listed in `tools/harness/clips/LICENSES.md`.
- Cloud spend: harness runs count against the P06 cap of $1.50 (spent so far $0.35). Stove-only runs are small, at most a few cents.
- Cloud prompts are versioned. Never edit an old version: any rule-specific wording added to the cloud prompt goes into a new version.

## Decided

- **Option B (owner, 2026-11-20):** fire stays as it is. A gas flame on a hob is fire and keeps raising "Unattended fire" (critical, siren, escalate). `FIRE_DETECT` names "a gas burner" on purpose. The stove rule covers what fire does not catch:
  - a glowing electric coil or radiant zone
  - a pan visibly boiling, simmering or steaming on the hob
  - a hob's power display or indicator lights showing it is on
- **No double alert (my call, after the builder check):** if the fire question matched on this source within the last 60 s, the stove candidate is dropped. Fire is the more severe rule. A same-frame-only guard would let Nano's flicker on a gas hob raise fire and then stove.
- **The approach (my call, which the owner accepted, 2026-11-20):**
  - Generalise the "unattended" presence condition so any built-in can carry it.
  - Add an on-device scoring mode to `tools/harness`.

## Approaches considered

1. **Stove takes over hob flames (option A).** The fire rules learn to ignore flames on a burner, and the stove rule raises a warning instead. This means fewer false sirens from cooking, but it means retuning `FIRE_DETECT` and both fire prompts, and it risks missing a real hob fire. Rejected by the owner in favour of B.
2. **Fire unchanged, stove covers the non-flame signs (option B).** Chosen.

For scoring the on-device half:

- **Harness on-device mode (chosen).** It reuses the harness clips, frame extraction and metrics, so runs are repeatable and free.
- **Manual scoring on `/debug/router`.** No new code, but it is slow, cannot be repeated, and produces no table. Rejected.

## Design

### The rule (`web/src/rules/builtins.ts`)

```
id: "stove-left-on", name: "Stove left on", modality: "visual",
detect: <first draft below>, condition: "unattended", unattendedForSec: 600,
severity: "warning", actions: [push], cooldownSec: 1800, confirmInCloud: true,
enabled: <see "Ship decision">
```

First draft of `detect` (tuned in the harness):

> "A cooking hob or stove that is switched on: an electric coil or cooking zone glowing red or orange, a pan or pot on the hob visibly boiling, simmering or giving off steam, or the hob's display or indicator lights showing it is on. A gas flame also counts. A cold, dark hob, or a kettle or cup steaming away from the hob, does not."

Gas counts in `detect` so Nano answers honestly. The double-alert rule below stops it from adding a second alert on top of fire.

### Model (`web/src/rules/model.ts`)

- `BuiltinRule.condition` keeps `"unattended" | "attended"`. Its doc comment widens from "Fire rules" to any built-in.
- New optional `unattendedForSec?: number` on `BuiltinRule`. It is the rule's own presence window. When absent, the household `unattendedWindowSec` applies, which is what the fire rules use today.

### Decisions (`web/src/inference/router/decisions.ts`)

- The fire branch is unchanged, including the P25 latch.
- In the non-fire loop, a built-in with `condition: "unattended"` becomes a candidate only when it matched **and** `presence.isUnattended(room, at, rule.unattendedForSec ?? settings.unattendedWindowSec)` holds. The candidate carries `unattended: true`. When the room is attended, the rule is skipped with a new outcome, `"attended"`, so the hub log shows why. *(Builder's call: add it to the `skipped` outcome union and wherever it is rendered.)*
- **Double-alert guard:** the decider keeps, per source, when fire last matched (any fire question match, not only confirmed). A stove candidate on a source whose fire matched within the last 60 s, this frame included, is skipped with outcome `"yielded"`. *(Builder's call: a hard-coded id, or a rule field such as `yieldsTo: "fire"`. Prefer whichever is smaller.)*
- **Known limit, measured, not fixed here:** `FIRE_DETECT` counts "glowing embers", so Nano may call a glowing coil fire. The guard would then hold the stove back, and "Unattended fire" would fire instead. That would happen today even without P31. The harness reports the fire-question match rate on the stove positives, and the item Log records it. If it is high, it becomes new queue work for the fire rules, not a change here, because option B leaves fire alone.
- No latch for the stove. A stray `personPresent: true` resets the room's clock, which errs on the quiet side for a warning rule. The harness measures how often that happens (see "Ship decision").
- `localAlertText`: an unattended non-fire rule reads `"<Rule name> in the <room>, and no one has been seen there for <window words>."`, using the rule's own window.

### Router (`web/src/inference/router/router.ts`)

- `presenceNeeded` covers any enabled rule with `condition: "unattended"`, not just fire. Cameras in a kitchen with the stove rule on then keep answering `personPresent`.

### Device prompt

- No change. The stove rule is a non-fire visual rule, so `buildQuestions` already asks it as its own numbered question.
- `DEVICE_PROMPT_VERSION` stays at 2 unless the shared prompt text changes.

### Cloud prompt (`web/src/inference/cloud/prompts.ts`)

- Start with the live version (2). The rule's `detect` text carries the stove guidance.
- If tuning needs a rule-specific line (as fire has "steam … is not fire"), add it in a **new** version, v5, built from v2, and run both. Promote v5 to `LATEST_PROMPT_VERSION` only if it does not regress the other visual rules on the existing clips. Log the decision either way.
- Note: the fire line "Steam … is not fire" already exists, so steam from a pan never confirms fire.

### Harness on-device mode (`tools/harness`)

- A "Where" switch: **cloud** (today) or **on-device**.
- On-device:
  - For each visual clip and each extracted frame, build the hub's question set from the selected visual rules with `buildQuestions`.
  - Ask Nano once per frame through the hub's `ONLY_ON_DEVICE` runner (`deviceModel.ts`), parse with `parseDeviceReply`, and judge with `isDeviceMatch`.
  - A clip counts as a match for a rule when any of its frames matches, because the hub fires on a single matched frame.
- `peopleVisible` is checked against the clip's `unattended` label and reported as its own row ("presence"). The stove rule depends on it.
- No cost and no budget gate. The page shows a clear notice when Nano is unavailable and refuses to run.
- Metrics, markdown export and JSON download are reused, and the output is labelled `on-device`.
- *(Builder's call: the exact UI and how the runner is shared. Keep `main.ts` changes small. Put pure logic, such as the any-frame aggregation, in a tested module like `plan.ts`.)*

### Footage (`tools/harness/clips/`)

- At least 3 positives and 3 negatives for `stove-left-on`. The manifest test enforces that, as P16 did for its rules.
- Positives:
  - a glowing coil or zone
  - a pan boiling or steaming on the hob
  - a lit hob display
  - the owner's own stove switched on
- Negatives:
  - a cold, dark hob
  - a pan on a hob that is off
  - `red-kettle.jpg` and `tea-steam.jpg` (already in the manifest)
  - an empty kitchen
- Gas-flame clips are labelled `stove-left-on: true` and `unattended-fire` by condition. The guard is checked by the unit tests, not the harness.
- **The owner's hob is induction (owner, 2026-11-20).** It shows no glow and no flame, so the owner's footage can only show the stove-on signs that induction gives off: a pan simmering or steaming, and the lit power display.
- **Owner footage, about 30 s each, nobody in shot:**
  - on, with a pan steaming
  - on, with no pan (display lit)
  - off, with a cold pan
  - the empty kitchen

  The staged live-check clip is "on, with a pan steaming".
- **The owner-footage clips are positives only if the hob or pan visibly shows it is on.** "On, with no pan" counts as a positive only if its display can be read in the frame. Otherwise it is labelled a negative, and the README notes it as a limit.
- **Source the CC0 clips first** (glowing coil or radiant zone, a pan boiling on a hob, a cold hob), so the work is never blocked on filming. If the owner's footage has not arrived when the scoring needs it, the live check uses a CC0 clip of a pan steaming on a hob, and the Log says so.
- Every file goes in `LICENSES.md`. Derived files are built through `build.sh`.
- The empty-kitchen frames for the presence rate come from the negatives plus the staged clip, at least 20 frames in all.

### Live check (*Done when* 2)

- Emulators, guest hub, a video-URL source in the room "Kitchen" playing the staged clip.
- The staged clip loops for the full default window, 10 minutes, with no test-only shortcut. The expected result is a "Stove left on" event with the local text and a cloud confirmation. Unit tests cover the window logic with a fake clock.
- Repeat with a person-visible clip, or with the presence reset, to see the `"attended"` skip.
- Record both in the item Log.

### Ship decision

- The bar is the P16 bar: precision ≥ 0.8 and recall ≥ 0.67, on the cloud check and on the on-device check.
- Presence also counts. On the empty-kitchen frames, Nano must report a person on no more than 2% of frames. Above that, a 10-minute empty window rarely completes, because one stray sighting resets it. If presence misses, ship with a shorter window (300 s) and re-check. If it still misses, presence counts as a miss.
- If all pass, ship `enabled: true`. If either misses, ship `enabled: false`, log the numbers, and leave the call to the owner, as with glass-breaking and call-for-help.

### Tests

- Unit tests:
  - the stove candidate needs an unattended room, using the rule's own window
  - the `"attended"` skip
  - the fire-matched guard, both same-frame and within 60 s, and that it expires
  - `presenceNeeded` with the stove rule only
  - the local alert text
  - harness any-frame aggregation and presence scoring
  - the manifest minimums
- The full `npm --prefix web test`, `npm --prefix web run test:harness` and `tsc --noEmit` must pass.

## Left to the builder

- Exact prompt wording after harness runs.
- How the guard is expressed (an id or a field).
- The harness UI details.
- The cooldown value (1800 s is the first draft).
- Which CC0 sources to use.
