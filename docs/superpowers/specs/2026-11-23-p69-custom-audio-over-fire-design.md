# P69 — Custom audio rules over-fire on forest sound (short design)

Item: `docs/queue/items/P69-custom-audio-rules-over-fire-on-forest-sou.md`. Approved approach: owner, 2026-11-23.

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P69` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

P53's two custom audio rules fire on ordinary forest sound: on flash-lite v5, frogs-calling is right only 49% of the times it fires and chainsaw-forest 59%. A custom rule that fires on any ambience undercuts the "the engine generalises" claim in the README and Devpost. Fix it for **any** custom audio rule, not for these two detect texts.

## What we found (2026-11-23)

- The false alarms are mostly similar-sounding sources. For chainsaw: a motorbike, tractor or light aircraft (engines), plus wind, a stream and an axe. For frogs: crickets, grasshoppers, ducks, an owl and birds in the reeds. Raising the threshold is no help: P46 showed flash-lite's mistakes are confident.
- **Label check.** The owner listened to the 10 negatives where gemini-3.8-flash also heard the target. Only `gen-p53-frogs-calling-n8-1` contains frogs (label wrong); the other 9 labels stand. Following P53's precedent, n8-1 is marked Wrong in `tools/clipgen/review/review.json` and dropped from the manifest, both LICENSES files and `assets/generated/P53`. No clip replaces it.
- The app (`web/src/inference/router/audio.ts`) asks the built-in and custom audio rules **in one call**; the P53 harness asks custom audio rules in a call of their own.

## Approaches

- **A. Prompt v7 (chosen as the first step).** v5, plus wording that is added only when the call holds a custom audio rule:
  - Where the sound was recorded (the room or place) is not evidence: sounds typical of the place do not count.
  - A different source that sounds similar (another engine, another animal or insect, water, wind) is not a match. Match a custom rule only when you can name exactly its sound source.
  - The model first writes what it heard (a short field filled before the verdicts), applied only to custom rules.

  Calls with only built-in rules stay word-for-word v5. Same price and speed. Risk: lower recall on faint real sounds.
- **B. Send custom audio rules to gemini-3.8-flash.** About 2.5× the cost, about 4.4 s instead of 2 s, and a second call per sound in the app. Already 72%/76% precision with v5. Kept as the fallback.
- **C. A, then B if A misses (chosen).** Measure v7 on flash-lite and on 3.8-flash in one sweep. Ship flash-lite v7 if it clears the bar; otherwise route custom audio rules to 3.8-flash with v7.
- Threshold only: rejected (confident mistakes, P46).

## Done when (from the item)

- P53 audio clips (minus n8-1): frogs-calling and chainsaw-forest each reach ≥ 80% precision with ≥ 85% recall, using the generic change.
- Built-in audio rules (smoke, baby, glass, help): no precision or recall drop of more than 5 points against the P46 baseline. Measured twice: built-in only, which is v5 by construction, and **with the two custom rules added to the same call**, as the app does.
- `npm --prefix web run test:harness` and the web unit tests pass. Run JSONs are in `docs/evidence/runs/` and the table is in the P69 Log.
- Hosted change (Remote Config `cloud_prompt_version` → 7, `LATEST_PROMPT_VERSION`, any model routing, hosting deploy): only with the owner's OK.

## Constraints

- Prompt versions are append-only (`web/src/inference/cloud/prompts.ts`). v7 is a new entry; v5 is not edited.
- Run on the quota project (`npm --prefix web run harness:quota`) while it is free, until Mon 2026-11-23 23:59 PT. After that, billed runs are fine at this size.
- Flash-lite is not repeatable at temperature 0 (P46). Use enough repeats, and compare pooled numbers.

## Left to the builder

- The exact v7 wording, and whether the "heard" field is a schema field or a note-first instruction. The schema already has `audioSource` for v6, which hurt built-ins, so here it is used only when a custom rule is present.
- How the harness expresses "custom rules in the built-in call", and the per-rule model choice if the fallback is needed.
- Repeat count. At least 2 for the custom set and 3 for the built-ins, as in P46.

## Amendment (2026-11-23, after sweep 1): describe-first, prompt v8

Sweep 1 (`docs/evidence/runs/2026-11-23-p69-sweep-quota.json`) results, pooled cloud-alone, 2 repeats:
- flash-lite v5: chainsaw 60/92, frogs 51/96.
- flash-lite v7: chainsaw 60/92, frogs 54/94.
- 3.8-flash v7: chainsaw 84/84, frogs 59/90.

Extra wording does not move flash-lite. Eight negatives fire in every run on both models, and the owner had already confirmed four of them as true negatives. The model hears the rule's sound because the rule names it. The owner chose **describe-first** (2026-11-23):

- **D. Prompt v8.** When the audio call holds a custom rule, the audio call does not see the custom rules. It fills `"sounds"`: every source it hears, loudest first, naming the specific animal, insect or engine, or "unclear". Built-in rules in the same call are asked as in v5. The room name is left out of a custom-only describe prompt, because the place is not evidence.

  A second, **text-only** call on the same model (no audio) then gets that description and the custom rules. It matches only when the description names the rule's own source. Similar sources, or "unclear", do not count.

  Calls without a custom rule are exactly v5. If the audio call fails, every rule fails. If the text call fails, only the custom rules fail. The custom rules' latency is the sum of both calls, and the summed usage rides on the first result.
- Bar and built-in checks are unchanged. Sweep 2 runs `c-v8-lite`, `c-v8-flash` and `b-v8-mixed` (3 repeats) on the quota.
