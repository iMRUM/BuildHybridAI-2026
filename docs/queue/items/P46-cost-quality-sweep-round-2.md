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
