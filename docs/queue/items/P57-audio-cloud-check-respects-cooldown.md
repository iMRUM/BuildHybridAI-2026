# P57 — Audio cloud check respects cooldown

Status lives in the index (`../README.md`), not here.

## Why

P50 measured that looping demo audio is the main cloud cost: every audio trigger is a cloud call (about 6 a minute per looping mic), even while the matching rule's cooldown will drop the event anyway. A judge's tab with two looping sounds spends about $0.004 a minute with Nano and reaches the browser's daily cap far sooner than it needs to.

## Sources

- `docs/evidence/cost.md` (P50): "What drives cost", per-kind table
- `web/src/inference/router/audio.ts`: `handle` calls `tryCall` and the cloud before `write` checks `cooldown.allow`
- `web/src/rules/cooldown.ts`
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (cloud check for audio rules), §5.4 (cooldown)

## Decided

- Owner, 2026-11-22: queued from P50's findings, after P55 (which owns the audio window code in the same files).

## Open question

When every audio rule a mic would ask about is in cooldown for that source, should the trigger skip the cloud entirely, or still ask about the rules that are not cooling down (and how does that interact with the smoke-alarm beep-pattern hold from P47)?

## Done when

- A demo sound looping on one mic while its rule is in cooldown makes no cloud audio calls (unit tests in `audio.test.ts` / `router.test.ts`, and a cost-ledger check with `hearthguardCost.summary()` on a hub).
- A trigger for a rule that is not cooling down still reaches the cloud, and the smoke-alarm pattern hold still works.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` from P50's findings.
- 2026-11-22: done. Spec `docs/superpowers/specs/2026-11-22-p57-audio-cloud-check-respects-cooldown-design.md`, plan `docs/superpowers/plans/2026-11-22-p57-audio-cloud-check-respects-cooldown.md`. `CooldownGate.cooling` peeks without recording; `AudioCoordinator.handle` leaves rules cooling on that mic out of the `classifyAudio` call, and a sound whose rules all cool makes no call and spends no cap slot (one `cooldown` decision, reason "cooling down"). Partial asks carry `heldRuleIds`, and `verdict.ts` keeps the tile's earlier verdict for an audio non-match that left a cooling rule out (a capped ask never sets it). The smoke-alarm pattern hold is unchanged. Tests: `npm --prefix web test` → 126 files, 1432 passed, 1 expected fail; `tsc --noEmit` clean. The router loop test fails on the old code (4 cloud calls) and passes now (1, then 2 after the cooldown). The live `hearthguardCost.summary()` hub check was skipped by owner choice (no env files in the worktree); the cost ledger records only real verifier calls, which the router test shows do not happen during the cooldown. Final whole-branch review by a fresh reviewer: no Critical; one Minor re-graded Important and fixed (capped ask set the tile verdict). Rulings: tile keeps the last verdict during a partial ask (up to the cooling rule's window, 300 s for smoke/baby); rejected/undecided partial asks are held too. Deferred minor: no test pins the rejected/undecided case.
