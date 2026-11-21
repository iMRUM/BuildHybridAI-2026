# P45 — Grow the eval set (generated hard cases)

Status lives in the index (`../README.md`), not here.

## Why

The harness set has 59 clips and most rules have only 4-5 positives (person-fallen 3, fire-attended 2, one fall negative), so one clip moves recall by 20-25 points and P32's v5 choice is fragile. It also lacks traps such as a TV playing screams or a sign saying "no fire". The quota pays for Veo 3 (video with sound) and Gemini TTS, which can generate many labelled cases before Monday.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.4 (footage generation, quota only), §10.5 (accuracy report)
- `docs/queue/items/P32-cloud-tuning-on-the-quota-project.md` Log (persistent misses)
- `tools/clipgen/README.md`, `tools/clipgen/generate.py`
- `tools/harness/README.md` "Clips", `tools/harness/clips/manifest.json`, `tools/harness/clips/LICENSES.md`

## Decided

- Owner, 2026-11-21: approved generating more prompts and scenarios on the quota.
- Quota project `fbailogic26vrt-3058` is free only until Mon 2026-11-23 23:59 PT; nothing may run on it after that (billed). The judged app stays on `hearthguard-2026`.
- Generated media is synthetic, listed in `LICENSES.md`, and labelled through the manifest's `labels`.
- Gen runs use the `hearthguard-quota` gcloud configuration (as in P33).

## Open question

Which hard cases come first, and how are labels checked? Candidates: microwave, kettle, oven timer and TV screams (audio negatives); cat meowing vs baby; help shouts in many voices and distances (TTS); sitting or lying on the sofa vs fallen; candle and fireplace vs unattended pan fire; a sign or screen text in the picture ("no fire here"); night/IR, far camera, camera shake.

## Done when

- Every rule has at least 10 positives and 15 negatives in `manifest.json`, each file listed in `LICENSES.md`.
- Labels spot-checked by a person (at least 20% of new clips, logged here).
- `npm --prefix web run test:harness` passes, and one cloud run on the quota over the new clips is logged here.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (quota push: more eval cases, best results at the lowest price, before the quota ends Mon 2026-11-23 23:59 PT).
- 2026-11-21: spec `docs/superpowers/specs/2026-11-21-p45-grow-the-eval-set-design.md`, plan `docs/superpowers/plans/2026-11-21-p45-grow-the-eval-set.md`. Owner asked to merge P45's tooling to master early so P53 can start (the quota ends Mon 23:59 PT). Merged: clipgen `audio`/`still`/`tts` kinds and the deadline guard, `build_generated.py`, the Pi review page (`review/server.py`, `index.html`, `sync.sh push|gen|token|outbox|fetch|status`), `apply_review.py`, `genbatch.sh`, all batch prompts, fire-free cross-labels, and the licence-coverage test. The 10/15 floor test is `it.skip` until the reviewed clips land; `/pick done P45` turns it back on. P45 stays claimed: owner review of batches 1-3, applying the review, the quota cloud run. Tests at merge: test:harness 44 passed + 1 skipped; web 115 files / 1236 passed; clipgen 26 ok; python unittest 28 OK.
- 2026-11-21: added a `topup` batch (15 stills x 2 variants: fire-attended +, person-fallen +/-, stove-left-on -) because all-kept batches 1-3 sit exactly on the floor (fire-attended 10+, person-fallen 15-). Generating on the Pi (merged into the Pi's prompts.json, not via `sync.sh gen`, which would overwrite P53's entries). Batches 1-3 (106 clips) are on the review page with no verdicts yet. Design waiting for owner review: docs/superpowers/specs/2026-11-21-p45-grow-the-eval-set-design.md (owner reviews the clips on the Pi page; pick P45 only when the owner says so).
