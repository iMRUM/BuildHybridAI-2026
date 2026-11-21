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
