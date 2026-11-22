# P53 — Custom-rule eval beyond the home (generated on the Pi)

Status lives in the index (`../README.md`), not here.

## Why

Custom rules take any plain-English detect text ("cat on the kitchen counter"). The same hybrid check should work beyond home safety, for example in field and science monitoring: whether sea-turtle eggs in a nest have hatched or are still buried, or how strong the waves are near a beach (calm, moderate, dangerous). A scored eval of such custom rules on generated scenes shows that the engine generalises, which is a strong judging story. The Sprint 2 quota pays for Veo, Gemini image and TTS generation only until **Mon 2026-11-23 23:59 PT**. The owner's always-on LAN Pi can generate unattended until then.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (custom rules), §10.4 (generation, quota only), §10.5 (accuracy report)
- P45 spec and plan: `docs/superpowers/specs/2026-11-21-p45-grow-the-eval-set-design.md`, `docs/superpowers/plans/2026-11-21-p45-grow-the-eval-set.md` (the Pi pipeline: `tools/clipgen/genbatch.sh`, `review/sync.sh gen|token|fetch`, the review page)
- `tools/harness/README.md` "Clips", `tools/harness/src/plan.ts` (scores built-in rule ids only today)

## Decided

- Owner, 2026-11-21: the RPi generates as many examples as possible with the quota account, from many kinds of video, not only security-camera views: scientific and field uses too (sea-turtle eggs hatched, wave intensity near the beach, and more).
- Owner, 2026-11-21: keep generating for as long as the Pi's storage allows (about 54 GB free on 2026-11-21), and never past the quota deadline (the P45 deadline guard).
- Generation uses P45's Pi pipeline: 1-hour access tokens only on the Pi, raw outputs stay there, and only kept clips come back to the repo.
- Generated media is synthetic, listed in `LICENSES.md`, with no brands, readable text or real people.

## Open question

Which custom rules and scenarios (variety vs. clear labels), and how many examples per rule? How does the harness score a custom detect text (a manifest field for custom rules, or rule definitions in a file)? Who checks labels: all by the owner as in P45, or a sample, given the volume? Do the results go in the README and Devpost accuracy section?

## Done when

- At least 6 custom rules beyond the home, each with at least 10 positives and 15 negatives, generated on the Pi with the quota account before the deadline, and label-checked as decided.
- The harness scores custom rules, and `npm --prefix web run test:harness` passes.
- One quota cloud run over the custom rules is logged here, with a per-rule precision/recall table ready for the README and Devpost.

## Log

Append-only, newest last.

- 2026-11-21: added by `/add` (owner: make the RPi generate as many examples as possible with the quota account, from different kinds of video including scientific uses; keep going as far as the Pi's storage allows). Dep P45: its Pi generation pipeline exists only on P45's branch.
- 2026-11-21: dep P45 removed. P45's Pi generation pipeline is on master (merge `3fd16f7`), and P45 itself stays open for owner review and its cloud run.
- 2026-11-22: resumed (owner asked). Merged master (P46 `maxFrames` + P53 custom rules in `planJobs`; `test:harness` 117 pass, 1 skipped). The Pi loop had stopped early at 2026-11-21 22:01 UTC (a systemd drop-in override) and revoked the quota login; the owner re-authorised `hearthguard-quota` on the Pi, the drop-in was removed and `sync.sh auto` restarted the loop (round 1-3 batches) to the planned cutoff Mon 2026-11-23 09:00 PT. State at restart: 828 queued clips, P53 per rule pos/neg: turtle 54/66, waves 46/46, wildfire 32/38, animal 32/38, flooding 31/36, wilting 14/20, chainsaw 56/79, frogs 54/80; 199 sampled, 0 reviewed.
