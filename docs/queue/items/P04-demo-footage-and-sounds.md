# P04 — Demo footage and sounds

Status lives in the index (`../README.md`), not here.

## Why

Lead time: the cat has to cooperate, a fall has to be staged, and third-party footage needs licences (Rules §6 forbid unlicensed content and third-party logos).

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.1 (video-file sources)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §7 (demo footage)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (content rules)

## Decided

- Fire is never lit indoors for real. Use licensed clips, or a safely recorded candle or fireplace.
- The cat footage is recorded by the owner.

## Open question

Which clips do we record ourselves, and which do we source (where from, under which licence)?

## Done when

- `assets/demo/` holds: the cat on the kitchen counter, a staged fall, at least two fire/smoke clips (one with nobody in frame), baby crying audio, and a smoke-alarm beep.
- `assets/sounds/` holds bark, siren, clap and chime.
- `assets/LICENSES.md` lists the source and licence of every file, with no third-party logos visible.
- The files are small enough for the hosted demo (target under 50 MB total).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-18: set to `waiting` (owner turnaround). 8 of 10 files are built on branch `P04-demo-footage-and-sounds-items-p04-demo-f` (worktree `.worktrees/P04` kept). Owner must film `cat-counter`, `fall` and `fire-attended` (shot list in the branch's Log entry). Resume with `/pick P04` once the footage is in `.worktrees/P04/assets/.cache/owner/`.
- 2026-11-21 amendment: P33 generates the `fall` and `fire-attended` clips on the quota account (spec §10.4) and drops them in `.worktrees/P04/assets/.cache/owner/`. The owner now only has to film `cat-counter`. Generated clips are listed as synthetic in `assets/LICENSES.md`.
- 2026-11-18 (paused, waiting for owner footage): spec `docs/superpowers/specs/2026-11-18-p04-demo-footage-and-sounds-design.md`, plan `docs/superpowers/plans/2026-11-18-p04-demo-footage-and-sounds.md`. Done on branch: `assets/build.sh`, `assets/check.sh`, `assets/LICENSES.md`; siren/chime/smoke-alarm (generated), baby-crying/bark/clap (CC0), fire-unattended (NIST, public domain, cropped). `bash assets/check.sh`: 8 OK, 3 MISSING (cat-counter, fall, fire-attended), 1.5 MB. Optional smoke clip dropped. Remaining: owner films the three clips per the shot list (landscape, static, 20–30 s, no logos/other faces; candle large in frame) into `assets/.cache/owner/<name>.*`, then build, logo check, on-device Nano spot-check of every video (plan Task 5), `/pick done P04`. Rulings are in the plan workspace ledger (`.superpowers/sdd/…/progress.md`, gitignored) and summarised here: YouTube CC re-upload channels rejected (licence possibly not theirs); no usable CC fall clip.
- 2026-11-21: P33 delivered synthetic `fall` and `fire-attended` (Veo, quota project) to `assets/.cache/owner/`, with variants `fall-b`, `fall-c`, `fire-attended-b` (candle) beside them. `fire-attended` is the fireplace clip because on-device Nano missed the candle flame. `build.sh` trims both to 8 s; `LICENSES.md` lists them as synthetic. Harness (P33 Log): person-fallen 3/3 cloud and on-device; attended fire never `unattended-fire`, person present 17/17 frames. Only `cat-counter` is left for the owner.
- 2026-11-26: done without `cat-counter` (owner: "leave it out for now"). Session `5eef14a2-9d2d-4dbd-832d-1de0c308756b`. Branch merged with master (158 behind, clean). `assets/check.sh`: the size total now counts only `demo/` and `sounds/` (the merge brought 124 MB of `assets/generated/` under `assets/`, which is not hosted demo media); `demo/cat-counter.mp4` moved to an `OPTIONAL` list, checked when present, `SKIP` when absent, so dropping the owner's clip into `assets/.cache/owner/cat-counter.*` and running `bash assets/build.sh` adds it with no script change (it also needs an `owner` LICENSES row). `bash assets/check.sh`: 9 OK, 1 SKIP (cat-counter), total 3725 KiB, exit 0. Logo check: frame sheets of `fall.mp4` and `fire-attended.mp4` show no logos or text. Nano spot-check (plan Task 5): fall and fire-attended scored in P33 (person-fallen 3/3 cloud and on-device; attended fire person present 17/17); fire-unattended ran live on the hosted hub (knowledge log, P-fire-latch and clip-upload entries). Spec `docs/superpowers/specs/2026-11-18-p04-demo-footage-and-sounds-design.md`, plan `docs/superpowers/plans/2026-11-18-p04-demo-footage-and-sounds.md`.
