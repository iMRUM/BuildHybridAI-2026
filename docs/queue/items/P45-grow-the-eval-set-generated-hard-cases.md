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
- 2026-11-21: **moved to the Pi** (owner: transfer everything and the remaining work to the RPi, so the laptop session can close). The repo is cloned at `~/BuildHybridAI-2026` on the Pi, and P45 is claimed there (worktree `.worktrees/P45`, same branch). The plan ledger is at `.superpowers/sdd/2026-11-21-p45-grow-the-eval-set/progress.md`: Tasks 1-5 are complete, Task 9's tooling (`apply_review.py`) is done, and Tasks 6-10 remain. The execution method is native (`superpowers:executing-plans`), under turbo.
  - State: batches 1-3 were generated on the Pi (raw files in `~/hearthguard-gen/tools/clipgen/.out`). The review page (systemd user service `hearthguard-review`, port 8790) lists 106 clips: 50 audio, the stills built so far (a few variants failed on 429s), and 25 Veo videos. Owner review has not started.
  - To resume: on the Pi, `cd ~/BuildHybridAI-2026 && claude`, then `/super2powers:pick P45` (it resumes this claim). On the Pi itself `sync.sh` talks to the Pi over SSH: `export REVIEW_HOST=127.0.0.1 REVIEW_USER=$USER REVIEW_KEY=~/.ssh/hearthguard_self`.
  - Remaining, in order:
    1. Owner reviews every clip on the page.
    2. `sync.sh fetch`, then `python3 tools/clipgen/apply_review.py --write`.
    3. Relabel, or regenerate the Wrong and Unusable clips (and the missing still variants) until Mon 2026-11-23 09:00 PT. Regeneration needs a quota token on the Pi: its gcloud config `hearthguard-quota` has no account signed in yet. See P53, which is setting up Pi-side sign-in, or push 1-hour tokens with `sync.sh token` from a machine signed in as the quota lab account.
    4. Commit the kept media, the manifest, `LICENSES.md` and `review/review.json`.
    5. One quota cloud run (`npm --prefix web run harness:quota`; Chromium is on the Pi but untested for the harness) before Mon 23:59 PT. Log it here.
    6. `/pick done P45`: turn the 10/15 floor test back on (`it.skip` → `it` in `tools/harness/src/manifest.test.ts`), run the final whole-branch review, then finish.
  - Rulings so far are in the ledger's `Ruling:` lines.
- 2026-11-21: added a `topup` batch (15 stills x 2 variants: fire-attended +, person-fallen +/-, stove-left-on -) because all-kept batches 1-3 sit exactly on the floor (fire-attended 10+, person-fallen 15-). Generating on the Pi (merged into the Pi's prompts.json, not via `sync.sh gen`, which would overwrite P53's entries). Batches 1-3 (106 clips) are on the review page with no verdicts yet. Design waiting for owner review: docs/superpowers/specs/2026-11-21-p45-grow-the-eval-set-design.md (owner reviews the clips on the Pi page; pick P45 only when the owner says so).
- 2026-11-22: resumed from the laptop (merged master, 110 commits, clean). The laptop was off the home LAN, so the Pi was unreachable; parked again at the owner's request. Design waiting for owner review: docs/superpowers/specs/2026-11-21-p45-grow-the-eval-set-design.md (the clip review on the Pi page is still the next step).
- 2026-11-22: resumed from the laptop again (merged master, clean). The laptop was off the home LAN and the Pi is not on the tailnet, so it was unreachable; parked again at the owner's request. Design waiting for owner review: docs/superpowers/specs/2026-11-21-p45-grow-the-eval-set-design.md (the clip review on the Pi page is still the next step).
- 2026-11-22: the Pi joined the owner's tailnet (Tailscale installed from its apt repo via the Raspberry Pi Connect shell), so SSH and `sync.sh` work off the LAN. Review status: 0 of 837 clips reviewed (P45: 127 in batches audio 50, stills 31, video 25, topup 21). Over Tailscale from off the LAN the link is relayed (DERP, ~180 KB/s) and the page's ~300 video metadata preloads stall playback, so the owner will review on the home LAN. The server and clips check out (200/206 with correct types, H.264 High). A few still variants are missing (e.g. p45-nf-hallway-empty-1, p45t-hob-cold-pans-2): regenerate after review. Design waiting for owner review: docs/superpowers/specs/2026-11-21-p45-grow-the-eval-set-design.md (the clip review on the Pi page is still the next step).
