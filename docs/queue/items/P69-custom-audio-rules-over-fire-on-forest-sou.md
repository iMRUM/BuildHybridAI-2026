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
