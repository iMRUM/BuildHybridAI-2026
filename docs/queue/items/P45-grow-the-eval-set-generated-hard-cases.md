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
- 2026-11-22: **review applied, quota run done, closed** (session `dca08dff-0d14-41fc-860b-05b81c01ad8b`, laptop; Pi over Tailscale).
  - Owner reviewed **all 127** P45 clips on the Pi page (100%, not 20%). The 21 `topup` stills had dropped off the page because P53's `sync.sh gen` replaced the Pi's `prompts.json`; restored by merging `~/hearthguard-gen/topup.json` back in and rebuilding with `build_generated.py --only topup` (P53's entries untouched).
  - Per batch (keep / wrong / unusable; entered = keep minus spare second still variants): audio 46/2/2, 46 entered; stills 27/1/3, 22 entered; video 21/0/4, 21 entered; topup 17/1/3, 13 entered. Total **102 entered**, 9 spare variants not committed, 4 wrong + 12 unusable dropped (owner notes: mostly "looks like a slop", a smoke alarm that sounds like an appliance, a lit-flame still with the stove off, a "fall" onto the bed). No relabel or regeneration was needed: the floor was met without them.
  - Manifest counts (pos / neg): unattended-fire 11/39, fire-attended 15/38, person-fallen 11/18, stove-left-on 11/17, smoke-alarm 10/64, baby-crying 14/60, glass-breaking 13/61, call-for-help 14/60. Every rule meets 10/15.
  - `queue.json` / `review.json` committed are the P45 slice of the shared Pi files (P53 entries filtered out by source).
  - Floor test on (`it.skip` → `it`). `npm --prefix web run test:harness`: 13 files, 109 passed. `python3 -m unittest discover -s tools/clipgen -p 'test_*.py'`: 18 OK.
  - **Quota cloud run** (`npm --prefix web run harness:quota`, 2026-11-22T18:01Z, `gemini-3.5-flash-lite`, prompt v5, all 8 rules, 1 repeat, 161 clips): 196 calls, 418 scored rows, 0 errors, **$0.1424**.

    | rule | TP | FP | FN | TN | precision | recall | app-column recall |
    |---|---|---|---|---|---|---|---|
    | unattended-fire | 11 | 1 | 0 | 38 | 92% | 100% | 100% |
    | stove-left-on | 11 | 0 | 0 | 17 | 100% | 100% | 100% |
    | person-fallen | 10 | 1 | 1 | 17 | 91% | 91% | 91% |
    | smoke-alarm | 6 | 2 | 4 | 62 | 75% | 60% | 40% (P 100%) |
    | baby-crying | 13 | 0 | 1 | 60 | 100% | 93% | 71% |
    | glass-breaking | 6 | 1 | 7 | 60 | 86% | 46% | 46% |
    | call-for-help | 13 | 0 | 1 | 60 | 100% | 93% | 93% |
    | fire-attended | 15 | 0 | 0 | 0 | 100% | 100% | (no negatives scored: "n too small") |

    Misses: smoke-alarm FP microwave-beeps, kettle-whistle; FN gen-p45-smoke-door/-tv/-faint/-chirp-loud. glass-breaking FN glass-break-3, gen-p45-glass-tumbler/-window/-mirror/-wineglass/-far/-tumbler-far; FP gen-p45-trap-tv-scream. unattended-fire FP gen-p45-trap-tv-fire-1. person-fallen FN gen-p45-fall-far, FP gen-p45t-nf-under-sink-2. baby-crying FN gen-p45-baby-cc2-door. call-for-help FN help-shout-2.
  - Takeaway for P46/P47: the hard audio cases expose glass-breaking (46% recall) and smoke-alarm (60% cloud, 40% app column); the visual rules hold up. The harness scores fire-attended only on fire clips, so its 38 negatives are not exercised.
- 2026-11-22 (later): **finishing blocked, not merged.** The full web suite fails 44 cases of P47's `web/src/triggers/alarmStress.test.ts`: it requires every smoke-alarm positive in the manifest to show the T3 pattern. Five Veo alarms (`gen-p45-smoke-tv`, `-faint`, `-two`, `-chirp-loud`, `-kitchen-far`) have no T3 cadence, and `-smoke-door` loses it under the stress variants. Owner chose to replace them with derived T3 variants of a real alarm. Six `t3derive` entries derived from `smoke-alarm-real-2.mp3` (CC0; thin mic, hall echo, noisy kitchen, next room, far, tiled bathroom) pass all 148 stress cases locally (`real-1` derivations do not: its cut is quiet and holds one cycle). They are on the Pi page (batch `t3derive`) waiting for the owner's listen. The "done" status and the quota-run numbers above predate this swap. Next: owner verdicts → apply_review (drop the 6 Veo alarms, add the kept derived ones) → full suite → finish.
- 2026-11-24: **T3 swap applied, closed** (session `2012aa73-3db9-408c-a05e-efb064e8afb3`, laptop; Pi over Tailscale).
  - Merged master (P53's 454 clips, P69, P70, P77): manifest, prompts and review.json merged entry by entry with no clashing entries; README, knowledge log and LICENSES kept both sides.
  - Owner kept all six `t3derive` clips (`gen-p45-smoke-r2-thin/-hall/-noisy/-nextroom/-far/-bathroom`, from `smoke-alarm-real-2.mp3`, CC0) on the Pi page on 2026-11-24. Only those six queue/review entries were added locally (the Pi's files also hold P53 state that is P53's to commit). The committed audio is the Pi's copy, the one the owner heard (same recipe as the laptop's; the pink noise differs per build).
  - `apply_review.py` gains `RETIRED`: the six Veo alarms (`gen-p45-smoke-tv`, `-faint`, `-two`, `-chirp-loud`, `-kitchen-far`, `-door`) leave the manifest and the tree, while their owner Keep stays in review.json. Fixed: licence rows of manifest clips that are not in the committed queue (P53's 446) were dropped on `--write`; they now carry over (`carried_rows`, tested).
  - smoke-alarm stays at 10 positives / 64 negatives; no rule below 10/15; 607 clips, each with a file and a `LICENSES.md` row.
  - Tests: `npm --prefix web test` 150 files, 1967 passed + 1 expected fail (`alarmStress` 148 passed + 1 expected fail); `npm --prefix web run test:harness` 18 files, 154 passed; `python3 -m unittest discover -s tools/clipgen -p 'test_*.py'` 44 OK.
  - The 2026-11-22 quota run's smoke-alarm row (P 75%, R 60%) was measured with the six Veo alarms, which are now gone. No re-run: the Sprint 2 quota lab ended 2026-11-22 23:59 PT. Re-score smoke-alarm when Sprint 3 quota (P44) arrives.
  - Spec: docs/superpowers/specs/2026-11-21-p45-grow-the-eval-set-design.md.
- 2026-11-27: app-path re-score on `hearthguard-2026` (billed, owner OK; Sprint 3 quota has no Firebase): gemini-3.5-flash-lite, prompt v5, custom audio asked with the built-ins, 100 calls, 0 errors, $0.0605. `docs/evidence/runs/2026-11-27-sprint3-rescore-main.json`.

| rule | n+ | n− | cloud P | cloud R | app P | app R |
|---|---|---|---|---|---|---|
| smoke-alarm | 10 | 64 | 67% | 100% | 100% | 100% |
| glass-breaking | 13 | 61 | 75% | 46% | 75% | 46% |
| birdsong | 18 | 8 | 89% | 94% | 89% | 94% |
