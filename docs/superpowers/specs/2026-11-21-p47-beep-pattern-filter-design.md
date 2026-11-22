# P47: Beep-pattern filter for smoke alarms (short design)

Queue item: `docs/queue/items/P47-beep-pattern-pre-filter-for-smoke-alarms.md`. Approved by the owner on 2026-11-21: robustness plus eval, approach A.

## Intent

In P32, microwave beeps and a kettle whistle matched `smoke-alarm` on every repeat, whatever the model or prompt. Real smoke alarms beep in the standard three-beeps-then-pause pattern at about 3 kHz, which plain signal processing can check. This item must show that the check never drops a real alarm, including distant ones. It must also make the eval report smoke-alarm accuracy the way the hub actually behaves.

## What exists (found while brainstorming)

- **Detector (P07):** `web/src/triggers/beeps.ts` measures energy in the 2.7–3.6 kHz band (`bandRatio`, Goertzel), finds beeps (`BeepTracker`) and matches the smoke and CO beep patterns (`matchAlarmPattern`).
- **All 28 harness audio clips:** each was run through `TriggerEngine` with 4 s of room tone first, as in `realClips.test.ts`.
  - All 4 smoke-alarm positives carry `t3`: `smoke-alarm-t3`, `-real-1`, `-real-2`, `-t3-noisy`.
  - None of the 24 negatives carries a pattern. This includes microwave-beeps, kettle-whistle, cat-meow and tv-dialogue.
  - In every positive, the pattern arrives as a follow-up `alarm-pattern` event attached to the opening spike.
- **Hub:** `web/src/inference/router/audio.ts` already holds a cloud `smoke-alarm` match for up to 6 s (`ALARM_HOLD_MS`) waiting for a pattern, and otherwise logs it as rejected with "no alarm pattern". The filter runs after the cloud call, not before it.
- **Eval tool:** `tools/harness` scores the raw model answer, so it reports smoke-alarm precision of 67% and ignores the hub's filter.

## Goals

1. Stress-test the detector on generated hard cases and tune it only if they show a real alarm being lost. Recall on smoke-alarm positives stays at 100%.
2. The eval tool applies the same filter as the hub and reports smoke-alarm precision and recall both raw and filtered.

## Non-goals

- **Live pre-filter:** the hub does not stop sending `smoke-alarm` to the cloud. The owner chose this on 2026-11-21: it saves very little, because the same call covers the other sound rules.
- **No ML:** the detector stays plain signal processing.
- **CO patterns:** the T4 pattern is not tuned. There are no CO clips.

## Anti-goals

Any change that makes a real smoke-alarm clip fail to show T3, including the generated distant ones, is a failure, even if it improves precision.

## Approaches considered

- **A (picked): the eval page runs the filter itself.** It decodes each audio clip in the browser and runs it through the hub's own detector. A smoke-alarm "match" without a pattern is scored as rejected. This mirrors the app, including Chrome's audio decoding.
- **B: a pre-computed answer sheet.** A Node test would write `alarmPatterns.json` and the eval would read it. Rejected: it is a second file to keep in step with the clip list.
- **C: no eval-tool change.** A one-off script would filter a saved run. Rejected: the eval would keep reporting the raw 67%.

## Design

### Part 1: detector and stress tests (`web/src/triggers`)

Part 1 does not depend on P46 and is done first.

- **New helper:** `detectAlarmPattern(pcm: Float32Array, rate: number): "t3" | "t4" | null`, exported from `beeps.ts` and the triggers index. It feeds `BeepTracker` over the whole buffer in the engine's analysis windows and returns the first pattern `matchAlarmPattern` finds. The engine and the eval both use it. (Builder's call: whether `TriggerEngine` also uses it internally.)
- **Stress tests** go in a node-environment test next to `realClips.test.ts`, skipped without ffmpeg, as that test is. They are generated in code from the real clips and from synthetic tones:
  - Each real alarm clip made distant: gain 0.25 and 0.1, mixed with pink noise at a few levels, with a simple echo (a delayed, attenuated copy). Each must still show T3.
  - Appliance-like 3 kHz beeps that must show no pattern:
    - continuous 1–2 s tones (kettle-like)
    - fast 0.1–0.2 s chirps (microwave or keypad)
    - two long beeps
    - beeps at 1 s on, 1 s off
  - **Documented limit:** a tone that copies T3 exactly (three 0.5 s beeps at 3 kHz with 0.5 s gaps) does show T3. It is kept as a test asserting that it passes, with a comment saying rhythm and pitch cannot tell it apart. This is the honest limit of the filter.
- **Tuning:** only if a distant or echo variant loses T3, loosen the smallest constant that brings it back. The constants are `beepBandRatio`, `MIN_BEEP_DBFS`, `BEEP_BELOW_PEAK_DB` and the T3 windows. Re-check that every negative clip still shows no pattern, and record each change and its reason in `defaults.ts` or `beeps.ts`.
- **P45 clips:** if P45 has merged by then, its new smoke-alarm and appliance clips join the real-clip assertions.

### Part 2: the eval tool applies the filter (`tools/harness/src`)

Part 2 is built on master after P46 merges. Until then the branch waits, and the item's `touches` gains `tools/harness/src`.

- **Decoding:** `media.ts` gains a browser decode of a clip to 16 kHz mono (`OfflineAudioContext`).
- **Filtering:** for each audio clip, the page runs `detectAlarmPattern` once per run and caches the result by clip id. When a `smoke-alarm` result says "match" and the clip has no pattern, a pure function in `metrics.ts` scores it as filtered: the hub would have rejected it. This mirrors the hub's after-the-call filter. The cloud call itself is unchanged.
- **Report:** smoke-alarm precision and recall appear both raw and filtered, and each clip's row shows its pattern (`t3`, `t4` or `-`). Unit tests cover the scoring function.
- **Check:** one emulator or quota-project run of the audio rules. Smoke-alarm filtered precision is expected near 100% with recall at 100%. Record the numbers in the item Log. Heavy runs go to the quota project `fbailogic26vrt-3058` before Mon 2026-11-23 23:59 PT.

## Change to *Done when*

"microwave-beeps and kettle-whistle do not reach the cloud" becomes "are never confirmed as smoke-alarm (filtered in the eval and on the hub)". The reason is the owner's 2026-11-21 choice to keep the hub's filter after the cloud call. Record this in the item Log when the item closes.

## Left to the builder

- The exact noise levels and echo delays for the stress tests.
- Whether `TriggerEngine` uses the new helper internally.
- How the report shows the two sets of numbers.

## Process lines

- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P47` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-21-p47-beep-pattern-filter-design.md` in place of `superpowers:writing-plans`.
