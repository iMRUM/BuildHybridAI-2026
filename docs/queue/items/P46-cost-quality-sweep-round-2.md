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
