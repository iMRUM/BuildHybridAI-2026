# P46 — Cost/quality sweep round 2

Status lives in the index (`../README.md`), not here.

## Why

P32 compared only model and prompt version. The settings that change the price were never measured: image resolution, frames per clip, audio length and sample rate, thinking level, model per rule, and a cheap model first that hands unsure cases to a better one. Measured on the quota, these give the best results at the lowest price for the judged app, and the numbers become the accuracy report.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (inference router), §10.5 (accuracy report)
- `docs/queue/items/P32-cloud-tuning-on-the-quota-project.md` (comparison table, v5)
- `tools/harness/README.md`, `tools/harness/src/pricing.ts`, `tools/harness/src/metrics.ts`
- `web/src/inference/cloud/verifier.ts`, `web/src/inference/cloud/config.ts`, `web/src/inference/cloud/prompts.ts`

## Decided

- Owner, 2026-11-21: approved.
- Quota project `fbailogic26vrt-3058` is free only until Mon 2026-11-23 23:59 PT; nothing may run on it after that (billed). The judged app stays on `hearthguard-2026`.
- Live Remote Config on `hearthguard-2026` changes only with the owner's OK (as in P32).
- Runs in parallel with P45, without depending on it: the final sweep runs on whatever clips are in master by Sun 2026-11-22 night, and is run again if P45 lands before the quota ends.
- The harness window must stay visible while it runs (Chrome stalls hidden video, see P32).

## Open question

Which settings to sweep, in what order, within the time left? Candidates: media resolution, frames per clip (1-5), JPEG size, audio length and mono 16 kHz, thinking level, a model per rule, cheap first with handoff to a better model, a few example sounds in the prompt.

## Done when

- The harness reports $ per correct verdict (real token counts) next to precision and recall.
- A table of the best price/accuracy trade-offs for the sweep is in this Log and the knowledge log.
- The owner accepts a config; if it changes the live app, Remote Config, the template and code defaults are updated and checked on the hosted app.
- `docs/evidence/accuracy.md` holds precision and recall per rule, on-device vs cloud, and cost per call (for P18 and the Devpost text).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (quota push: more eval cases, best results at the lowest price, before the quota ends Mon 2026-11-23 23:59 PT).
- 2026-11-21: spec `docs/superpowers/specs/2026-11-21-p46-cost-quality-sweep-design.md`, plan `docs/superpowers/plans/2026-11-21-p46-cost-quality-sweep.md`. Owner: even split of price and accuracy work, sweep mode, report both "cloud alone" and "app" columns, keep changes up to 2x cost for ≥ 1 clip gained with none lost.
- 2026-11-21: harness sweep mode built. The harness now sends audio as the app does: 16 kHz mono WAV, the app's `TriggerEngine` run over the clip, window 4 s before the trigger + 1 s after. Prices re-checked (unchanged; audio input billed like text).
- 2026-11-21: **baseline** (live config: flash-lite, v5, thinking auto, 5 frames, 640 px, 3 repeats, 189 calls, $0.1756, quota project). Real tokens: audio call ≈ 590 in / 130 out (4 rules ≈ $0.0008); visual 5 frames ≈ $0.001, 1 frame ≈ $0.0005.

  | rule | n+ / n− | cloud P / R | app P / R |
  |---|---|---|---|
  | unattended-fire | 7 / 7 | 100 / 100 | 100 / 100 |
  | stove-left-on | 5 / 10 | 100 / 100 | 100 / 100 |
  | person-fallen | 3 / 1 | 100 / 100 | 100 / 100 (n too small) |
  | fire-attended | 2 / 0 | 100 / 100 | (n too small) |
  | smoke-alarm | 4 / 24 | 73 / 67 | **100** / 67 |
  | baby-crying | 4 / 24 | 100 / 67 | 100 / 67 |
  | glass-breaking | 5 / 23 | 47 / 53 | 47 / 53 |
  | call-for-help | 4 / 24 | 78 / 58 | 78 / 58 |

  The beep-pattern check removes every cloud smoke false alarm (microwave, kettle, piano). Audio is far below P32 (whole clips: glass P100/R73, help P100/R75) because the app's window holds only ~1 s of the event after the trigger. So the window's placement became a sweep axis (`audioAfterMs`). Raw run: `docs/evidence/runs/sweep-2026-11-21T18-32-48-778Z.json`.
- 2026-11-21: **price batch** (9 configs, 700 calls, 2 repeats each, one setting changed from live). Raw: `docs/evidence/runs/sweep-2026-11-21T18-54-28-685Z.json` (saved file name is from its start). App column; "vs base" is the owner's keep rule against live on shared clips.

  | config | changed | audio app P / R (smoke, baby, glass, help) | $/visual call | $/audio call | p50 | vs base |
  |---|---|---|---|---|---|---|
  | live | – | 100/67, 100/67, 47/53, 78/58 | $0.00102 | $0.00081 | 1.8 s | base |
  | audio-2+3 | window 2 s before + 3 s after | 100/100, 100/88, 83/50, 67/50 | – | $0.00081 | 2.1 s | ask |
  | audio-1+4 | window 1 s before + 4 s after | 100/75, 100/88, 100/70, 100/88 | – | $0.00081 | 2.0 s | ask (+6 clips, −1: glass-break-1) |
  | audio-3s | 2 s before + 1 s after | 100/75, 75/38, 100/60, 63/63 | – | $0.00080 | 1.9 s | ask |
  | think-off | no thinking config | 100/88, 100/75, 78/70, 71/63 | $0.00102 | $0.00081 | 1.9 s | ask |
  | think-low | thinking LOW | 100/75, 100/75, 54/70, 86/75 | $0.00103 | $0.00080 | 1.9 s | ask |
  | frames-1 | 1 frame | visual all 100/100 | $0.00055 | – | 1.1 s | **keep** |
  | frames-3 | 3 frames | visual worst R 75 | $0.00087 | – | 1.2 s | drop |
  | jpeg-384 | 384 px | visual worst R 75 | $0.00102 | – | 1.3 s | drop |
  | jpeg-960 | 960 px | visual all 100/100 | $0.00102 | – | 1.2 s | drop |

  Findings: JPEG size does not change the price (fixed tokens per image), and thinking level does not either on flash-lite (output tokens identical). Audio length is not a price lever either (2 s ≈ 64 tokens). The only price lever is the frame count: 1 frame halves visual cost and latency with no loss on these clips. person-fallen has only 3 positives, so one frame for falls is not proven. The accuracy lever is the audio window's placement. Owner (2026-11-21): try both 1+4 and 2+3 in the accuracy batch.
- 2026-11-21: **accuracy batch** (4 configs, 364 calls, 2 repeats). Raw: `docs/evidence/runs/sweep-2026-11-21T19-14-44-498Z.json` (cumulative: every record so far).

  | config | audio app P / R (smoke, baby, glass, help) | visual | $/audio call | p50 |
  |---|---|---|---|---|
  | v5 at 1+4 (price batch) | 100/75, 100/88, 100/70, 100/88 | – | $0.00081 | 2.0 s |
  | v6 at 1+4, 1 frame | 100/63, 100/88, 78/70, 100/50 | all 100/100 at $0.00055 | $0.00085 | 1.9 s |
  | v6 at 2+3 | 100/50, 100/88, 75/60, 100/50 | – | $0.00085 | 1.9 s |
  | v6 + example sounds at 1+4 | 100/25, 100/25, 100/30, 17/100 | – | $0.00092 | 3.1 s |
  | gemini-3.8-flash v6 at 1+4, 1 frame | 100/75, 86/75, 100/30, 100/100 | fire P93, others 100 | $0.00201 | 5.5 s |

  - Prompt v6 (a "source" field first) is worse than v5 at both windows; it stays registered (append-only) but is not recommended.
  - Example sounds confuse flash-lite: it hears the reference shout as the clip (help matches everything). Dropped; no follow-up item.
  - Cheap first with handoff to 3.8-flash gains nothing: flash-lite is almost never unsure (band 0.3–0.7 hands off no call; 0.1–0.9 hands off a few at no gain; always handing off is worse, 212 vs 217 correct). Its mistakes are confident.
  - Model per rule: only call-for-help is better on 3.8-flash (one more clip), at a second call per audio trigger and ~5 s. Not recommended.
- 2026-11-21: **final runs.** On this branch's clips: `final-1f-1+4` and `final-2+3`, 3 repeats. Then master merged (`d1f58df`: P45's owner-reviewed labels, fire-free cross-labels; 59 clips, 207 calls per full config) and re-run, 3 repeats each: `m-live`, `m-1f-1+4`, `m-2+3`. Raw: `docs/evidence/runs/sweep-2026-11-21T20-23-17-006Z.json` (cumulative: every record of every batch; the earlier exports named above are subsets, kept in git history only). flash-lite is not repeatable at temperature 0: glass recall at 1+4 was 70% in one 2-repeat run and 33% in the next 3-repeat one, so only pooled numbers are compared. Pooled v5 flash-lite runs per audio window, app column, P / R (TP, FP, FN):

  | window | repeats | smoke | baby | glass | help |
  |---|---|---|---|---|---|
  | 4+1 (live) | 6 | 100/75 (18, 0, 6) | 100/63 (15, 0, 9) | 50/60 (18, 18, 12) | 79/63 (15, 4, 9) |
  | 1+4 | 8 | 100/78 (25, 0, 7) | 100/78 (25, 0, 7) | 95/45 (18, 1, 22) | 100/69 (22, 0, 10) |
  | 2+3 | 8 | 100/97 (31, 0, 1) | 100/94 (30, 0, 2) | 95/45 (18, 1, 22) | 81/66 (21, 5, 11) |

  Visual on master's clips: 100/100 for every rule at 5 frames (`m-live`) and at 1 frame (`m-1f-1+4`); 1 frame $0.00055 vs $0.00100 per call.
- 2026-11-21: on-device (Nano) visual run, master's clips, 1 repeat (`docs/evidence/runs/device-2026-11-21.json`): unattended-fire P67/R67, fire-attended P67/R100, stove-left-on P63/R100, person-fallen P100/R100, presence P82/R100. Six clips (candles, fireplace, one tree frame) failed "video never loaded" while Nano ran and are counted as errors (fix `harness on-device run marks a clip whose video never loads`, this branch). The cloud check removes every on-device false alarm in these clips.
- 2026-11-21: **owner's decisions.** (1) Cloud visual check: 1 frame for fire and stove, 5 for falls (custom rules also keep 5, never measured). Shipped on this branch (`11d9856`): `cloudFramesFor` in `web/src/inference/cloud/verifier.ts`, and the router slices before the call so "frames that left the home" counts what was sent. This departs from plan Task 9 step 2 ("capture settings are follow-ups"): the frame count lives in P46's own `web/src/inference/cloud`, not in `web/src/triggers`. (2) Audio window: 2 s before + 3 s after, as a follow-up item after P47 merges (P47 owns `web/src/triggers/defaults.ts` `clipBeforeMs`/`clipAfterMs`). Remote Config and `remoteconfig.template.json` are unchanged: model and prompt stay flash-lite v5. Hosted deploy and check on `hearthguard-2026`: pending, after the merge.
- 2026-11-21: report `docs/evidence/accuracy.md`. Final whole-branch review: no critical findings. Its report and test findings were fixed: attended-fire "n too small", fail-open wording, thinking claim, falls latency, glass false-alarm comparison, known misses, raw-file pointer, and the sweep runner moved to `tools/harness/src/runner.ts` with unit tests.
- 2026-11-21: **closed** (`/pick done P46`). Tests: `npm --prefix web test -- --run` 120 files / 1287 passed; `npm --prefix web run test:harness` 13 files / 107 passed, 1 skipped; `tsc --noEmit` clean. Spec `docs/superpowers/specs/2026-11-21-p46-cost-quality-sweep-design.md`, plan `docs/superpowers/plans/2026-11-21-p46-cost-quality-sweep.md`, report `docs/evidence/accuracy.md`, raw runs `docs/evidence/runs/`. Quota spend for P46: $1.82 at list prices from real token counts (saved sweep records $1.79; free on the quota project). Owner approved the merge and a hosting-only deploy to `hearthguard-2026`; the hosted check is logged in the knowledge log. Session: resume with `claude --resume 24cecdac-beef-4d5f-ae07-5f45d8adbd37`.
