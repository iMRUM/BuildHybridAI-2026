# P55 — Audio clip window 2 s before + 3 s after the trigger (short design)

Item: `docs/queue/items/P55-audio-clip-window-2-s-before-3-s-after-t.md`

## Intent

The P46 sweep found that the hub's audio clip (4 s before + 1 s after the trigger) holds only about 1 s of the event. The owner decided (2026-11-21) to ship 2 s before + 3 s after: same price, smoke-alarm recall 75 → 97%, baby crying 63 → 94%, glass false alarms 18/6 repeats → 1/8 (glass recall 60 → 45%). An audio alert now reaches the cloud about 2 s later; that is accepted.

## Goals / non-goals

- Goal: the app records, sends and documents the 2 s + 3 s window; the harness's "live" config matches the app again.
- Non-goal: changing the model or prompt (`gemini-3.5-flash-lite`, v5), the alarm-pattern logic, or the trigger thresholds.
- Anti-goal: a smoke-alarm match accepted or dropped differently from today because of the later cloud verdict.

## Approaches

1. **Change the two defaults and derive the router's duration from them (chosen).** `clipBeforeMs` 2000, `clipAfterMs` 3000 in `web/src/triggers/defaults.ts`; `audio.ts` takes `durationMs` from `clipBeforeMs + clipAfterMs` instead of its own `CLIP_MS = 5_000`, so the two cannot drift apart.
2. Change only the defaults and leave `CLIP_MS` at 5000: works today (2 + 3 = 5) but leaves two numbers to keep in step.
3. Compute `durationMs` from each WAV's byte length: exact even for the short clips of the first seconds, but more code for a number the prompt only uses as "about N seconds".

## Answers to the open question

- **`ALARM_HOLD_MS` (6 s):** acceptance is unchanged. A cloud smoke-alarm match is still accepted only if the T3/T4 pattern is heard within 6 s of the trigger (`PATTERN_FOLLOWUP_MS` in the engine is also 6 s). The clip now finishes at trigger + 3 s, so the verdict arrives at about trigger + 5 s and the hold waits about 1 s instead of about 3.5 s. If the cloud is slow (verdict after trigger + 6 s), the hold fires at once, and by then the follow-up window has closed too, so the outcome is the same. A test covers a verdict arriving after the 3 s tail, with and without a late pattern.
- **`pcmRingSec` (12 s):** still enough. The latest follow-up comes 6 s after the trigger and asks for [trigger − 2 s, trigger + 3 s], 8 s back (was 10 s). Keep 12 s; fix the comment.

## Changes

- `web/src/triggers/defaults.ts`: 2000 / 3000, a P55 note in the header, ring comment.
- `web/src/inference/router/audio.ts`: duration from the defaults.
- Comments naming "[at − 4 s, at + 1 s]": `engine.ts`, `pipeline.ts`, `web/src/triggers/README.md`.
- Tests: engine `clip()` waits for the 3 s tail (not resolved at +1.2 s, resolved after +3 s, 5 s WAV); the late follow-up still gets its clip; router smoke-alarm hold with the later verdict; router sends `durationMs` 5000.
- Harness: `LIVE_CONFIG` and the single-run settings (`tools/harness/src/sweep.ts`, `main.ts`, README) use 2000 / 3000, so "live" means what the app ships.
- Harness run: the `final` preset limited to the audio rules at 2000 / 3000 on the quota project (free until Mon 2026-11-23 23:59 PT), logged in the item with the raw results in `docs/evidence/runs/`.
- `docs/evidence/accuracy.md`: "What the app ships" names 2 s + 3 s; the follow-up section becomes the shipped audio numbers; known misses updated.
- Deploy Hosting to `hearthguard-2026` and check the hosted app (an audio trigger produces a cloud decision).

## Left to the builder

Test layout and wording of the docs, within the above.

## Chain instructions

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P55` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-22-p55-audio-clip-window-design.md` in place of `superpowers:writing-plans`.
