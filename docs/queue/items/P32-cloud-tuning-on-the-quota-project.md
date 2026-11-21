# P32 — Cloud tuning on the quota project

Status lives in the index (`../README.md`), not here.

## Why

The Sprint 2 quota project `fbailogic26vrt-3058` gives free, uncapped Gemini calls until about 2026-11-24. That removes the P06 $1.50 cap, so this item can run the harness at full size (every rule, 3 repeats) and compare models and prompt versions. More accurate cloud verdicts mean fewer false alarms in the demo and the video.

## Sources

- `docs/firebase.md` "Quota project"
- `tools/harness/README.md`
- `web/src/inference/cloud/prompts.ts` (prompt versions and their history)
- `docs/queue/knowledge-log.md`, entry 2026-11-21 "Sprint 2 quota project"

## Decided

- Owner, 2026-11-21: run the big harness comparison on the quota project ("go ahead").
- The live Remote Config on `hearthguard-2026` (`cloud_model_name`, `cloud_prompt_version`) changes only with the owner's OK.
- Shared things this item holds while it runs: the harness on `localhost:5180`, and the Chrome window showing it in the owner's profile. Chrome stalls video decoding when that window is hidden, so other sessions must not close, minimize or cover it.

## Open question

Which model and prompt version give the best audio results (smoke-alarm false alarms on microwave beeps and a kettle whistle; low call-for-help and glass-breaking recall)? Is a new prompt version worth writing?

## Done when

- Runs compared, all 8 rules × 3 repeats: flash-lite with v2, v3 and v4; gemini-3.8-flash with v2, v3 and v4. Results are in this Log and the knowledge log.
- A recommendation goes to the owner. If they accept, Remote Config and `LATEST_PROMPT_VERSION` are updated and checked on the hosted app.

## Log

Append-only, newest last.

- 2026-11-21: created during the run, so parallel `/pick` sessions see the claim. Harness fixes made on the way: `73dbf1a` (video seek timeout; a media error no longer ends a run), `c92f88f` (audio duration without a media element; video players released). Run 1, flash-lite v2 (production): fire and stove 100/100; smoke-alarm P67/R100 (microwave-beeps and kettle-whistle match on every repeat); baby-crying P100/R83; glass-breaking P92/R80; call-for-help P88/R58.
- 2026-11-21: comparison on the quota project, all rules × 3 repeats (174 calls per run). Audio precision / recall:

  | config | smoke-alarm | baby-crying | glass-breaking | call-for-help | audio p50 |
  |---|---|---|---|---|---|
  | flash-lite v2 (live) | 67 / 100 | 100 / 83 | 92 / 80 | 88 / 58 | 1.8 s |
  | flash-lite v4 | 67 / 100 | 100 / 92 | 71 / 67 | 100 / 67 | 1.7 s |
  | flash-lite v3 | 71 / 100 | 100 / 75 | 89 / 53 | 83 / 42 | 1.7 s |
  | 3.8-flash v2 | 67 / 55 | 100 / 92 | 100 / 47 | 100 / 75 | 4.3 s |
  | 3.8-flash v4 | 67 / 73 | 100 / 92 | 92 / 80 | 100 / 100 | 5.5 s |

  Visual (unattended-fire, stove-left-on): 100 / 100 in every config. Many visual calls in later runs are errors ("video never loaded" while Chrome held the window in the background), so the visual model comparison is thin. person-fallen and fire-attended still need P04 footage. 3.8-flash v3 skipped: 3.8-flash misses real smoke alarms and is 3× slower, and v3 was worst on flash-lite. Persistent flash-lite errors: microwave-beeps and kettle-whistle → smoke-alarm (every repeat); help-shout-2, help-shout-far, distress-scream missed; glass-break-far missed.
- 2026-11-21: prompt v5 (`419de22`, v2 plus v4's call-for-help guidance only) on flash-lite, audio rules × 3 repeats (84 calls, quota project): smoke-alarm P67/R100, baby-crying P100/R83, glass-breaking P100/R73, call-for-help P100/R75. Against v2: help R58→75 and P88→100, glass P92→100 but R80→73; smoke and baby unchanged. Remaining misses: microwave-beeps and kettle-whistle → smoke-alarm (every repeat, in every config tried, so wording alone does not fix it), help-shout-2, glass-break-1/-3, baby-crying-2 ("cat meowing"). Recommendation to the owner: keep flash-lite, switch `cloud_prompt_version` to 5 (deploy hosting with v5 first, then Remote Config).
- 2026-11-21: owner accepted v5. `LATEST_PROMPT_VERSION` = 5 and `remoteconfig.template.json` `cloud_prompt_version` = 5 (`46730bb`). Live Remote Config before the change matched the template except the version (2). Tests: `npm --prefix web test` 95 files / 1016 passed; `npm --prefix web run test:harness` 5 files / 44 passed. 3.8-flash v3 was not run (see above). Deploy and the hosted check follow the merge; see the knowledge log.
