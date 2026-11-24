# P77 — Custom audio rules reach the cloud on steady ambient sound

Status lives in the index (`../README.md`), not here.

## Why

P70's live footage showed the app's audio trigger (RMS loudness spikes, plus sustained loud sound) fires on only 13 of 69 real birdsong clips. When it does not fire the app never asks the cloud, so the app's birdsong recall is 20 % while the cloud alone gets 93 % (TP 38, FP 14, FN 3, TN 14). Any custom audio rule for a steady, quiet ambient sound (birdsong, frogs, a running stream) has the same gap.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.1 (audio trigger), §5.2 (custom rules), §5.3 (router)
- P70 item Log (2026-11-24 entry: table and the gate finding), `docs/evidence/runs/2026-11-23-p70-final-quota.json` (per-row `gate.triggered`), `tools/livecap/livecap/score.py`
- `tools/harness/liveclips/` (committed birdsong clips and manifest)
- `web/src/triggers/` (audio trigger), `web/src/inference/router/` (audio path, cooldown from P57, cloud cap from P58)
- P69 item Log (forest-sound over-fire: negatives that must not gain cloud calls)

## Decided

- Owner, 2026-11-24: queue it. Verify offline first: the trigger is local, so trigger counts need no quota. A cloud re-score waits for Sprint 3 (P44).
- Built-in audio rules keep today's trigger behaviour and cloud cost.

## Open question

What wakes a cloud check for a steady quiet sound: a slow per-source audio heartbeat while a custom audio rule is on, a spectral-change trigger, a lower threshold for custom rules only, or something else? How does it stay inside the cooldown (P57) and the cloud cap, and how often may it ask?

## Done when

- Offline (harness or a unit test over the committed liveclips birdsong clips), the trigger, or the new path, sends at least 80 % of the oracle-positive birdsong clips to the cloud.
- Built-in audio rules and P69's forest negatives send no more cloud calls than before (measured, not assumed).
- `npm --prefix web test` and `npm --prefix web run test:harness` pass.
- When Sprint 3 quota exists, the P70 birdsong rows are re-scored on the app column and logged here; until then the item can close with the offline numbers and a note.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-24: added from P70's finding (owner approved).
