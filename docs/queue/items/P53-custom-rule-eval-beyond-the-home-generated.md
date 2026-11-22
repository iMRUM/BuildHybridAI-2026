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
- 2026-11-22: **done** (resumed in session `23e9fe00-8a36-4af4-b267-e35bcefd651b`). Owner reviewed the 59 flagged disagreements: 1 marked Wrong (`gen-p53-turtle-hatched-p4-1-1`, "those are not turtles"), the other 58 labels stand (31 kept earlier, 27 confirmed by the owner without a per-clip verdict). Six scored clips now carry a non-Keep owner verdict and were dropped from the manifest, both LICENSES files and `assets/generated/P53` (turtle p1-0, p4-1-1, p0-2; waves p1-0, p5-0-1; flooding p4-1). No reserve clips were swapped in, so the scored set stays exactly the cloud runs' clips minus the drops. Fix: `apply_review.py` skips Pi queue entries whose prompts are on another branch (fetch crashed on a P45 keep). Tests: `npm --prefix web run test:harness` 118 passed, 1 skipped (incl. the ≥ 6 rules, ≥ 10/15 floor test); `python3 -m unittest tools/clipgen/test_apply_review.py` 16 OK. Spec `docs/superpowers/specs/2026-11-21-p53-custom-rule-eval-beyond-home-design.md`, plan `docs/superpowers/plans/2026-11-21-p53-custom-rule-eval-beyond-home.md`. Runs: `docs/evidence/runs/2026-11-22-p53-*-quota.json`.

  **Label check:** 1130 P53 clips generated on the Pi (round 3 still running to Mon 09:00 PT); 299 sampled, 201 reviewed so far (190 keep, 4 wrong, 7 unusable: sample error rate 2.0 % wrong, 3.5 % unusable); 325 reviewed in all (293 keep, 14 wrong, 18 unusable). Scored: 448 clips in 8 rules, 249 owner-kept and 199 trusted. Cloud disagreements: 59 flagged, 1 relabelled out, 58 labels stand.

  **README / Devpost table** (rows of the quota runs minus the 6 dropped clips; threshold 0.5, 1 repeat; wildfire/animal/flooding from the clean re-run `visual-rerun3`, the others from `custom-rules`):

  | rule | TP | FP | FN | TN | precision | recall | p50 | p95 | errors | invalid | threshold | $ | $/correct | note |
  |---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
  | turtle-hatched | 22 | 0 | 0 | 35 | 100% | 100% | 1.6 s | 2.2 s | 0 | 0 | 0.5 | $0.0369 | $0.00065 |  |
  | dangerous-waves | 23 | 1 | 0 | 34 | 96% | 100% | 1.9 s | 2.3 s | 0 | 0 | 0.5 | $0.0693 | $0.00122 |  |
  | wildfire-smoke | 25 | 0 | 0 | 35 | 100% | 100% | 1.9 s | 2.3 s | 0 | 0 | 0.5 | $0.0690 | $0.00115 |  |
  | animal-in-field | 25 | 0 | 0 | 35 | 100% | 100% | 1.9 s | 2.6 s | 0 | 0 | 0.5 | $0.0688 | $0.00115 |  |
  | flooding | 24 | 9 | 0 | 26 | 73% | 100% | 1.6 s | 2.4 s | 0 | 0 | 0.5 | $0.0679 | $0.00136 |  |
  | plants-wilting | 11 | 1 | 3 | 19 | 92% | 79% | 1.6 s | 2.0 s | 0 | 0 | 0.5 | $0.0176 | $0.00059 |  |
  | chainsaw-forest | 23 | 16 | 2 | 19 | 59% | 92% | 2.1 s | 2.3 s | 0 | 0 | 0.5 | $0.0260 | $0.00062 |  |
  | frogs-calling | 24 | 25 | 1 | 10 | 49% | 96% | 2.1 s | 2.3 s | 0 | 0 | 0.5 | $0.0260 | $0.00077 |  |

  gemini-3.5-flash-lite, cloud prompt v5, 448 clips, $0.3816 in all.

  Audio rules on gemini-3.8-flash (same prompt, 120 clips, $0.1082; 3 errors not scored):

  | rule | TP | FP | FN | TN | precision | recall | p50 | p95 | errors | invalid | threshold | $ | $/correct | note |
  |---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
  | chainsaw-forest | 22 | 7 | 2 | 28 | 76% | 92% | 4.4 s | 6.7 s | 1 | 0 | 0.5 | $0.0533 | $0.00107 |  |
  | frogs-calling | 21 | 8 | 4 | 25 | 72% | 84% | 4.4 s | 7.1 s | 2 | 0 | 0.5 | $0.0548 | $0.00119 |  |
