# P69 — Custom audio rules over-fire on forest sound

Status lives in the index (`../README.md`), not here.

## Why

P53 scored 8 custom rules beyond the home. The 6 visual rules reach 73-100 % precision, but the 2 custom audio rules over-fire on generic forest audio: on gemini-3.5-flash-lite frogs-calling is 49 % precision (25 FP of 35 negatives) and chainsaw-forest 59 % (16 FP), and on gemini-3.8-flash they are still only 72 % and 76 %. A custom audio rule that fires on any forest ambience weakens the "the engine generalises" story in the README and Devpost table. The fix (prompt wording for custom audio rules, the model used for audio, or the threshold) should be measured on the same P53 clips.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (custom rules), §5.3 (inference router: audio always goes to the cloud), §10.5 (evidence)
- P53's Log in `items/P53-custom-rule-eval-beyond-the-home-generated.md` (the per-rule table) and its runs `docs/evidence/runs/2026-11-22-p53-custom-rules-quota.json`, `docs/evidence/runs/2026-11-22-p53-audio-flash-quota.json`
- `tools/clipgen/review/flags.json` (the model's reasons on each false positive), `tools/harness/clips/custom-rules.json`
- `web/src/inference/cloud/` (cloud prompt and `decide.ts`), `tools/harness/README.md`
- P46's item and Log (how the cost/quality sweep and per-rule model/threshold choices were made)

## Decided

- Re-score on the P53 audio clips as they are in the manifest (60 per rule); no new generation is needed.
- Built-in audio rules (smoke-alarm, baby-crying, glass-breaking, call-for-help) must not get worse: re-run them on the same model and prompt before and after.
- The Sprint 2 quota is free only until Mon 2026-11-23 23:59 PT; runs after that bill the Blaze project (about $0.05-0.10 per audio run), which is fine at this size.

## Open question

Which lever fixes it: custom-audio prompt wording (e.g. the sound must be clearly present, not merely plausible for the setting), routing custom audio rules to gemini-3.8-flash, a higher threshold, or a mix? And does the fix stay generic (any custom audio detect text), not tuned to these two rules?

## Done when

- A harness run on the P53 audio clips shows frogs-calling and chainsaw-forest at ≥ 80 % precision with recall ≥ 85 %, with the change applied generically to custom audio rules.
- A run of the built-in audio rules on the same configuration shows no precision or recall drop of more than 5 points against the P46 baseline.
- `npm --prefix web run test:harness` and the web unit tests pass; the run JSONs are in `docs/evidence/runs/`, and the new table is in this Log for P18/P20.
- If the change touches the hosted app's prompt or Remote Config, it is deployed with the owner's OK.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` extend mode from P53's knowledge-log entry (owner accepted the recommendation).
- 2026-11-23: **in progress, paused** (session `aa741335-7fcd-4986-b972-4b639206e940`; owner shutting down). Spec `docs/superpowers/specs/2026-11-23-p69-custom-audio-over-fire-design.md` (amended: describe-first), plan `docs/superpowers/plans/2026-11-23-p69-custom-audio-over-fire.md` (Tasks 1-3 and 6 done; 4 and 7 run; 5 not started).
  - **Labels.** The owner listened to the 10 negatives that 3.8-flash also heard as the target. Only `gen-p53-frogs-calling-n8-1` has frogs, and it was dropped (manifest, both LICENSES, `assets/generated/P53`).
  - **Code.** Prompt v7 (custom-audio guidance plus a "source" field, only with a custom rule in the call). Prompt v8 (describe-first: the audio call lists sounds without seeing the custom rules, then a text-only call matches them). Calls with only built-in rules are exactly v5 in both. Harness `customAudioWith: "builtin"` and presets P69/P69b. `LATEST_PROMPT_VERSION` is still 5, and nothing is deployed. Tests: web 1718 passed; `test:harness` 124 passed, 1 skipped.
  - **Sweep 1** (`docs/evidence/runs/2026-11-23-p69-sweep-quota.json`; pooled cloud-alone P/R, 2 repeats):

    | config | chainsaw | frogs |
    |---|---|---|
    | flash-lite v5 | 60/92 | 51/96 |
    | flash-lite v7 | 60/92 | 54/94 |
    | 3.8-flash v7 | 84/84 | 59/90 |

    Built-in baseline b-v5 (3 repeats): smoke 65/92, baby 92/92, glass 100/47, help 86/50. b-v7-mixed was stopped after 27 of 441 calls, because v7 cannot ship.
  - **Sweep 2** (`docs/evidence/runs/2026-11-23-p69-sweep2-quota.json`):

    | config | chainsaw | frogs | unscored errors |
    |---|---|---|---|
    | flash-lite v8 | 100/40 | 80/13 | 63 |
    | 3.8-flash v8 | 100/83 | 94/41 | 71 |

    The errors are mostly quota 429s, because describe-first doubles the call rate. b-v8-mixed (flash-lite): smoke 56/83, baby 100/75, glass 86/80, help 83/42. The custom rules in it are worse still, because flash-lite cannot name the sounds.
  - **Findings.** Wording does not move flash-lite. Without the rule text, flash-lite names a chainsaw as "cat meow", "snoring" or "lawn mower". 3.8-flash v8 names the chainsaw well, but calls most frog positives "duck quacking", "bird chirping", "cuckoo" or "cat purring". The generated frog positives may not sound like frogs, since P53's review mostly checked negatives.
  - **Next.**
    1. The owner listens to about 6 frog positives that 3.8-flash v8 named as something else (e.g. p0-0, p3-1, p4-1, p5-1, p4-2, p1-2). If they are not clearly frogs, fix the frog labels or set first.
    2. Re-run the 429-failed clips of `c-v8-flash` slowly, for a complete chainsaw score.
    3. Decide what ships. The leading candidate is 3.8-flash v8 for custom audio only (Task 4b routing), with built-ins left on flash-lite v5.

    The quota stops being free at Mon 2026-11-23 23:59 PT. Later runs bill the Blaze project (owner OK'd this at this size).
- 2026-11-23: **paused again, claim released** (session `4b5eaecd-e597-46af-a330-f850b556e8f3`) so P72 can take `web/src/inference/cloud`. Merged origin/master into the branch (one conflict in `tools/harness/src/main.ts`: kept `customAudioWith` and master's Sun 2026-11-22 23:59 PT quota date). No new runs. The free quota has ended; later runs bill the Blaze project (owner OK'd).
  - **Still open, step 1 (owner).** Listen to the frog positives that 3.8-flash v8 never heard as frogs in either repeat: p1-2 (coughing, speech / squeaking, footsteps), p4-1 (cuckoo, wind / birds), p4-2 (birds / snorting, breathing), p5-1 (cat meowing / cat yowling), plus p0-0 (birds, goose / ducks) and p3-0 (error / cat purring). If they are not frogs, fix the labels or the set, then re-score.
  - Then steps 2-3 of the previous entry: re-run `c-v8-flash`'s 429-failed clips slowly, and decide what ships. Before resuming, merge master, since P72 also edits `web/src/inference/cloud`.
- 2026-11-23: **closed: stopped by the owner, nothing shipped** (session `4ad299e9-29cb-46ae-8bf1-7be5a460ec32`). *Done when* is not met, and on purpose: the owner judged that custom audio rules beyond the home are not needed for the hackathon's must-haves (built-in audio, the demo household and the judge path all stay on flash-lite v5, untouched).
  - **Labels.** The owner listened to the six frog positives that 3.8-flash v8 never named as frogs. Only `gen-p53-frogs-calling-p3-0` has no frogs; it was dropped like n8-1 (review.json Wrong, manifest, both LICENSES, `assets/generated/P53`). The other five are real frogs, so v8's low frog recall comes from the model, not the labels.
  - **Sweep 2 re-scored offline** without n8-1 and p3-0 (no new calls; cloud-alone P/R, unscored errors in brackets): flash-lite v8 chainsaw 100/40 (20), frogs 80/14 (42); 3.8-flash v8 chainsaw 100/83 (47), frogs 94/42 (23). The errors are App Check 429s on the old quota project. A paced, billed re-run of `c-v8-flash` was approved and then dropped with the item.
  - **Left in the code, unused by the app:** prompts v7 and v8 (`LATEST_PROMPT_VERSION` is still 5), `soundsSchema`, the two-call path in `classifyAudio`, the harness `customAudioWith` option and the P69/P69b presets. Nothing was deployed.
  - **Recorded:** `docs/evidence/accuracy.md` ("Known misses": custom audio rules; "What was tried and not shipped": v7 and v8).
  - **Tests:** web 1838 passed + 1 expected fail; `test:harness` 130 passed, 1 skipped; clipgen 41 OK.
  - Spec `docs/superpowers/specs/2026-11-23-p69-custom-audio-over-fire-design.md`, plan `docs/superpowers/plans/2026-11-23-p69-custom-audio-over-fire.md`. Runs: `docs/evidence/runs/2026-11-23-p69-sweep-quota.json`, `docs/evidence/runs/2026-11-23-p69-sweep2-quota.json`.
